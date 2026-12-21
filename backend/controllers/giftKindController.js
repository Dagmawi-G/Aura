import mongoose from "mongoose";
import foodModel, { COMPONENT_TYPES, isCustomType } from "../models/foodModel.js";
import giftKindModel, { snapshotOfKind, typeOfKind } from "../models/giftKindModel.js";
import { DEFAULT_TEXT_MAX, TEXT_MAX_LIMIT } from "../utils/giftText.js";

// Names and icons of the built-in kinds (must match admin/src/assets/itemTypes.js)
const BUILT_INS = {
  mug: { name: "Mug", icon: "☕" },
  mirror: { name: "Mirror", icon: "🪞" },
  keychain: { name: "Keychain", icon: "🔑" },
  scrunchy: { name: "Scrunchy", icon: "🎀" },
  minibag: { name: "Mini Bag", icon: "👜" },
  hairpin: { name: "Hair Pin", icon: "📌" },
  candle: { name: "Candle", icon: "🕯️" },
  chocolate: { name: "Chocolate", icon: "🍫" },
  wineglass: { name: "Wine Glasses", icon: "🍷" }
};

// Every kind as the admin form shows it: the built-in ones first, then the added ones
const allKinds = async () => {
  const docs = await giftKindModel.find({}).sort({ createdAt: 1 });
  const builtIns = COMPONENT_TYPES.map((type) => {
    const doc = docs.find((d) => d.builtIn === type);
    return {
      _id: type,
      type,
      builtIn: true,
      removed: doc?.removed === true,
      ...BUILT_INS[type]
    };
  });
  const added = docs
    .filter((d) => !d.builtIn)
    .map((d) => {
      const { label, ...rest } = snapshotOfKind(d);
      return { _id: String(d._id), type: typeOfKind(d), builtIn: false, removed: false, name: label, ...rest };
    });
  return [...builtIns, ...added];
};

const readKind = async (body, ownId) => {
  const name = String(body.name || "").trim().replace(/\s+/g, " ").slice(0, 30);
  if (!name) return { error: "Please enter a name for the item" };
  const taken = (await allKinds()).some((k) => k._id !== ownId && !k.removed && k.name.toLowerCase() === name.toLowerCase());
  if (taken) return { error: `There is already an item called "${name}"` };
  const max = Math.floor(Number(body.textMax));
  if (body.text === true && body.textMax !== undefined && !(max >= 1 && max <= TEXT_MAX_LIMIT)) {
    return { error: `The number of characters must be between 1 and ${TEXT_MAX_LIMIT}` };
  }
  return {
    values: {
      name,
      icon: [...String(body.icon || "").trim()].slice(0, 8).join("") || "🎁",
      choice: ["photo", "color"].includes(body.choice) ? body.choice : "none",
      text: body.text === true,
      textMax: max >= 1 && max <= TEXT_MAX_LIMIT ? max : DEFAULT_TEXT_MAX,
      textNumbers: body.textNumbers !== false,
      extras: body.extras === true,
      extrasLabel: String(body.extrasLabel || "").trim().replace(/\s+/g, " ").slice(0, 30) || "Extras",
      extrasMany: body.extrasMany === true
    }
  };
};

const isBuiltIn = (id) => Object.hasOwn(BUILT_INS, String(id));
const findAdded = (id) =>
  mongoose.Types.ObjectId.isValid(id) ? giftKindModel.findOne({ _id: id, builtIn: { $in: ["", null] } }) : null;
// A built-in kind is only stored once it has been deleted
const setBuiltInRemoved = (type, removed) =>
  giftKindModel.updateOne({ builtIn: type }, { $set: { removed, name: BUILT_INS[type].name } }, { upsert: true });

// Every kind, with the catalog items that use it (inPackages / soldAlone)
const listGiftKinds = async (req, res) => {
  try {
    const [kinds, foods] = await Promise.all([allKinds(), foodModel.find({}).select("name components.type")]);
    const contents = foods.map((f) => ({
      name: f.name,
      types: f.components?.length > 0 ? f.components.map((c) => c.type) : ["mug"]
    }));
    const data = kinds.map((kind) => {
      const users = contents.filter((f) => f.types.includes(kind.type));
      return {
        ...kind,
        inPackages: users.filter((f) => f.types.length > 1).map((f) => f.name),
        soldAlone: users.filter((f) => f.types.length === 1).map((f) => f.name)
      };
    });
    res.json({ success: true, data });
  } catch (error) {
    console.error("Error listing gift kinds:", error);
    res.status(500).json({ success: false, message: "Error loading items" });
  }
};

const addGiftKind = async (req, res) => {
  try {
    const { error, values } = await readKind(req.body);
    if (error) return res.status(400).json({ success: false, message: error });
    const kind = await giftKindModel.create(values);
    res.json({ success: true, data: { _id: kind._id, type: typeOfKind(kind), builtIn: false, ...values } });
  } catch (error) {
    console.error("Error adding gift kind:", error);
    res.status(500).json({ success: false, message: "Error saving the item" });
  }
};

// Changing a kind the admin added updates every catalog item that uses it
const updateGiftKind = async (req, res) => {
  try {
    const { id } = req.body;
    const kind = await findAdded(id);
    if (!kind) return res.status(404).json({ success: false, message: "Item not found" });
    const { error, values } = await readKind(req.body, String(id));
    if (error) return res.status(400).json({ success: false, message: error });

    Object.assign(kind, values);
    await kind.save();
    const type = typeOfKind(kind);
    await foodModel.updateMany(
      { "components.type": type },
      { $set: { "components.$[gift].custom": snapshotOfKind(kind) } },
      { arrayFilters: [{ "gift.type": type }] }
    );
    res.json({ success: true, data: { _id: kind._id, type, builtIn: false, ...values } });
  } catch (error) {
    console.error("Error updating gift kind:", error);
    res.status(500).json({ success: false, message: "Error saving the item" });
  }
};

// Deleting a kind takes it out of every package. An item that is only this kind has nothing left to sell,
// so it is hidden from customers instead. Orders keep their own copy. A built-in kind can be brought back.
const removeGiftKind = async (req, res) => {
  try {
    const { id } = req.body;
    // The whole store is built around mugs
    if (id === "mug") return res.status(400).json({ success: false, message: "This item cannot be deleted" });
    const builtIn = isBuiltIn(id);
    const kind = builtIn ? null : await findAdded(id);
    if (!builtIn && !kind) return res.status(404).json({ success: false, message: "Item not found" });
    const type = builtIn ? id : typeOfKind(kind);

    // First, so an item saved meanwhile cannot bring it back
    if (builtIn) await setBuiltInRemoved(id, true);
    else await kind.deleteOne();

    const single = { components: { $size: 1 }, "components.type": type };
    const alone = await foodModel.updateMany(single, { $set: { hidden: true } });
    const packages = await foodModel.updateMany(
      { "components.type": type, "components.1": { $exists: true } },
      { $pull: { components: { type } } }
    );
    res.json({ success: true, data: { packages: packages.modifiedCount, hidden: alone.modifiedCount } });
  } catch (error) {
    console.error("Error deleting gift kind:", error);
    res.status(500).json({ success: false, message: "Error deleting the item" });
  }
};

// Bring a deleted built-in kind back to the list (packages and hidden items are not changed)
const restoreGiftKind = async (req, res) => {
  try {
    const { id } = req.body;
    if (!isBuiltIn(id)) return res.status(404).json({ success: false, message: "Item not found" });
    const { name } = BUILT_INS[id];
    const taken = (await allKinds()).some((k) => k._id !== id && !k.removed && k.name.toLowerCase() === name.toLowerCase());
    if (taken) return res.status(400).json({ success: false, message: `There is already an item called "${name}"` });
    await setBuiltInRemoved(id, false);
    res.json({ success: true });
  } catch (error) {
    console.error("Error restoring gift kind:", error);
    res.status(500).json({ success: false, message: "Error restoring the item" });
  }
};

// What an item being saved may contain. A kind deleted meanwhile is only kept if the item already had it.
//   custom:  type -> copy of an added kind
//   removed: built-in types that are deleted and were not on the item
export const kindsForSaving = async (current = []) => {
  const had = new Set((current || []).map((c) => c.type));
  const custom = new Map();
  const removed = new Set();
  for (const comp of current || []) if (isCustomType(comp.type) && comp.custom) custom.set(comp.type, comp.custom);
  for (const kind of await giftKindModel.find({})) {
    const type = typeOfKind(kind);
    if (!kind.builtIn) custom.set(type, snapshotOfKind(kind));
    else if (kind.removed && !had.has(type)) removed.add(type);
  }
  return { custom, removed };
};

export { listGiftKinds, addGiftKind, updateGiftKind, removeGiftKind, restoreGiftKind };
