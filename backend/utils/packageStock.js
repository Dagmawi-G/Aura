import mongoose from "mongoose";
import foodModel, { COLOR_TYPES, componentsOf, isCustomType } from "../models/foodModel.js";

// Stock inside a package. Every choice of a gift (Mug 1, Mug 2, a colour, a candle...) has its own quantity,
// and an order uses up the one the customer picked. A gift without choices (e.g. the wine glasses) has one
// quantity of its own. null = no limit.
// A package is sold out when any of its gifts has nothing left to choose.
// Single items are not limited.

// Which list of choices each gift uses
const OPTION_FIELD = {
  mug: "mugOptions",
  mirror: "mirrorOptions",
  candle: "candleOptions",
  chocolate: "chocolateOptions",
  wineglass: "wineOptions"
};
const optionFieldOf = (type) =>
  isCustomType(type) ? "customOptions" : COLOR_TYPES.includes(type) ? "colorOptions" : OPTION_FIELD[type];

// The list a picked choice is in: the gift's own choices, or its optional extras
const fieldOfPick = ({ type, extra }) => (extra ? "extraOptions" : optionFieldOf(type));

// "", null or anything that is not a number means "no limit"
export const parseStock = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
};

const isNumber = (n) => typeof n === "number";

// How many of one gift can still be sold (null = no limit)
const giftLeft = (gift) => {
  const limits = isNumber(gift.stock) ? [gift.stock] : [];
  // Wines are an optional extra, so running out of them does not stop the package
  // (a gift with nothing to choose has one quantity too)
  if (gift.type !== "wineglass" && gift.custom?.choice !== "none") {
    const choices = (gift[optionFieldOf(gift.type)] || []).filter((opt) => opt.active !== false);
    if (choices.length > 0 && choices.every((opt) => isNumber(opt.stock))) {
      limits.push(choices.reduce((sum, opt) => sum + Math.max(0, opt.stock), 0));
    }
  }
  return limits.length > 0 ? Math.min(...limits) : null;
};

export const isOutOfStock = (food) => {
  const gifts = componentsOf(food);
  return gifts.length > 1 && gifts.some((gift) => giftLeft(gift) !== null && giftLeft(gift) <= 0);
};

// The quantity to save, from what the admin typed (stock) and what the form opened with (stockWas).
// A quantity the admin did not touch keeps the current one, so orders placed while the form was open
// are not undone.
const settle = ({ stock, stockWas, ...rest }, current) => {
  const typed = parseStock(stock);
  const untouched = stock === undefined || (stockWas !== undefined && typed === parseStock(stockWas));
  return { ...rest, stock: untouched && current ? (isNumber(current.stock) ? current.stock : null) : typed };
};

// Quantities for every gift and choice of an edited item (`current` = the gifts saved now)
export const resolveStock = (components, current = []) => {
  const isPackage = components.length > 1;
  return components.map((comp) => {
    const field = optionFieldOf(comp.type);
    const now = (current || []).find((c) => c.type === comp.type);
    const gift = isPackage ? settle(comp, now) : { ...settle(comp), stock: null };
    for (const list of [field, "extraOptions"]) {
      gift[list] = (comp[list] || []).map((opt) =>
        isPackage
          ? settle(opt, opt._id && (now?.[list] || []).find((o) => String(o._id) === String(opt._id)))
          : { ...settle(opt), stock: null }
      );
    }
    return gift;
  });
};

// Give back what an order took: [{ foodId, quantity, types, options: [{ type, id, quantity, extra }] }]
export const releasePackageStock = async (taken) => {
  for (const { foodId, quantity, types, options } of taken || []) {
    if (types?.length > 0 && quantity > 0) {
      await foodModel.updateOne(
        { _id: foodId, "components.0": { $exists: true } },
        { $inc: { "components.$[gift].stock": quantity } },
        { arrayFilters: [{ "gift.type": { $in: [...types] }, "gift.stock": { $type: "number" } }] }
      );
    }
    for (const opt of options || []) {
      const field = fieldOfPick(opt);
      if (!field || !(opt.quantity > 0) || !mongoose.Types.ObjectId.isValid(opt.id)) continue;
      await foodModel.updateOne(
        { _id: foodId, components: { $elemMatch: { type: opt.type, [`${field}._id`]: opt.id } } },
        { $inc: { [`components.$[gift].${field}.$[choice].stock`]: opt.quantity } },
        {
          arrayFilters: [
            { "gift.type": opt.type },
            { "choice._id": new mongoose.Types.ObjectId(opt.id), "choice.stock": { $type: "number" } }
          ]
        }
      );
    }
  }
};

// What the ordered packages need: foodId -> { quantity, choices: Map("mug:<id>" -> { type, id, quantity }) }
const packageNeeds = (items) => {
  const needs = new Map();
  for (const itm of items || []) {
    if (!itm.foodId) continue;
    const key = String(itm.foodId);
    const need = needs.get(key) || { quantity: 0, choices: new Map() };
    need.quantity += itm.quantity;
    for (const comp of itm.components || []) {
      const picks = [
        { id: comp.selectedOption?.id, extra: false },
        ...(comp.selectedExtras || []).map((e) => ({ id: e.id, extra: true }))
      ];
      for (const { id, extra } of picks) {
        if (!id) continue;
        const key = `${comp.type}:${id}`;
        const choice = need.choices.get(key) || { type: comp.type, id: String(id), quantity: 0, extra };
        choice.quantity += itm.quantity;
        need.choices.set(key, choice);
      }
    }
    needs.set(key, need);
  }
  return needs;
};

const shortMessage = (name, left, needed) =>
  left <= 0 ? `${name} is sold out.` : `Only ${left} of ${name} left, but ${needed} needed.`;

// Take the chosen gifts of every package ordered, or take nothing. Each package is updated in one step that
// only succeeds if everything it needs is left, so two customers cannot both get the last one.
export const reservePackageStock = async (items) => {
  const taken = [];
  for (const [foodId, need] of packageNeeds(items)) {
    const food = await foodModel.findById(foodId);
    const gifts = food ? componentsOf(food) : [];
    if (gifts.length < 2) continue;

    const types = gifts.filter((g) => isNumber(g.stock)).map((g) => g.type);
    const findChoice = (list, { type, id, extra }) =>
      (list.find((g) => g.type === type)?.[fieldOfPick({ type, extra })] || []).find((o) => String(o._id) === id);
    const options = [...need.choices.values()].filter((c) => isNumber(findChoice(gifts, c)?.stock));
    if (types.length === 0 && options.length === 0) continue;

    const conditions = types.map((type) => ({ components: { $elemMatch: { type, stock: { $gte: need.quantity } } } }));
    const inc = {};
    const arrayFilters = [];
    if (types.length > 0) {
      inc["components.$[gift].stock"] = -need.quantity;
      arrayFilters.push({ "gift.type": { $in: types } });
    }
    options.forEach(({ type, id, quantity, extra }, i) => {
      const field = fieldOfPick({ type, extra });
      conditions.push({
        components: { $elemMatch: { type, [field]: { $elemMatch: { _id: id, stock: { $gte: quantity } } } } }
      });
      inc[`components.$[gift${i}].${field}.$[choice${i}].stock`] = -quantity;
      arrayFilters.push({ [`gift${i}.type`]: type }, { [`choice${i}._id`]: new mongoose.Types.ObjectId(id) });
    });

    const result = await foodModel.updateOne({ _id: foodId, $and: conditions }, { $inc: inc }, { arrayFilters });
    if (result.modifiedCount === 1) {
      taken.push({ foodId, quantity: need.quantity, types, options });
      continue;
    }

    await releasePackageStock(taken);
    const fresh = componentsOf(await foodModel.findById(foodId));
    const shortChoice = options.find((c) => (findChoice(fresh, c)?.stock ?? 0) < c.quantity);
    if (shortChoice) {
      const choice = findChoice(fresh, shortChoice);
      return {
        ok: false,
        message: shortMessage(`"${choice?.name || "A choice"}" in "${food.name}"`, choice?.stock ?? 0, shortChoice.quantity)
      };
    }
    const left = Math.min(...fresh.filter((g) => isNumber(g.stock)).map((g) => g.stock));
    return { ok: false, message: shortMessage(`"${food.name}"`, left, need.quantity) };
  }
  return { ok: true, taken };
};
