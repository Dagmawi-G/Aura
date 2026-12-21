import foodModel, { componentsOf } from "../models/foodModel.js";

// Stock of the gifts inside a package. Each gift can have its own quantity (null = no limit),
// and one package uses one of each. When any gift runs out, the package is sold out.

// "", null or anything that is not a number means "no limit"
export const parseStock = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
};

// The gifts with a limited quantity. Only packages (two gifts or more) have one.
const trackedGifts = (food) => {
  const gifts = componentsOf(food);
  return gifts.length > 1 ? gifts.filter((c) => typeof c.stock === "number") : [];
};

export const isOutOfStock = (food) => trackedGifts(food).some((c) => c.stock <= 0);

// Which quantity to save for each gift of an edited item.
// `components` come from the admin form, with the typed quantity (stock) and the one the form opened with
// (stockWas). A quantity the admin did not touch keeps the current one, so orders placed while the form
// was open are not undone.
export const resolveStock = (components, current = []) => {
  const now = new Map((current || []).map((c) => [c.type, typeof c.stock === "number" ? c.stock : null]));
  return components.map(({ stock, stockWas, ...comp }) => {
    if (components.length < 2) return { ...comp, stock: null };
    const typed = parseStock(stock);
    const untouched = stock === undefined || (stockWas !== undefined && typed === parseStock(stockWas));
    return { ...comp, stock: untouched && now.has(comp.type) ? now.get(comp.type) : typed };
  });
};

// Give back what an order took: [{ foodId, quantity, types }]
export const releasePackageStock = async (taken) => {
  for (const { foodId, quantity, types } of taken || []) {
    if (!types?.length || !(quantity > 0)) continue;
    await foodModel.updateOne(
      { _id: foodId, "components.0": { $exists: true } },
      { $inc: { "components.$[gift].stock": quantity } },
      { arrayFilters: [{ "gift.type": { $in: [...types] }, "gift.stock": { $type: "number" } }] }
    );
  }
};

// Take one of every gift for each package ordered, or take nothing. Each package is updated in one step
// that only succeeds if every gift has enough left, so two customers cannot both get the last one.
export const reservePackageStock = async (items) => {
  const needs = new Map();
  for (const itm of items || []) {
    if (itm.foodId) needs.set(String(itm.foodId), (needs.get(String(itm.foodId)) || 0) + itm.quantity);
  }
  const taken = [];
  for (const [foodId, quantity] of needs) {
    const food = await foodModel.findById(foodId);
    const types = trackedGifts(food || { components: [{ type: "mug" }] }).map((c) => c.type);
    if (types.length === 0) continue;
    const result = await foodModel.updateOne(
      { _id: foodId, components: { $not: { $elemMatch: { type: { $in: types }, stock: { $lt: quantity } } } } },
      { $inc: { "components.$[gift].stock": -quantity } },
      { arrayFilters: [{ "gift.type": { $in: types }, "gift.stock": { $type: "number" } }] }
    );
    if (result.modifiedCount === 1) {
      taken.push({ foodId, quantity, types });
      continue;
    }
    await releasePackageStock(taken);
    const fresh = await foodModel.findById(foodId);
    const left = Math.min(...trackedGifts(fresh).map((c) => c.stock));
    return {
      ok: false,
      message: left <= 0 ? `"${food.name}" is sold out.` : `Only ${left} of "${food.name}" left, but ${quantity} needed.`
    };
  }
  return { ok: true, taken };
};
