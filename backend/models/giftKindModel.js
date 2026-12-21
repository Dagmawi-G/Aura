import mongoose from "mongoose";
import { DEFAULT_TEXT_MAX, TEXT_MAX_LIMIT } from "../utils/giftText.js";

// Kinds of items. Two sorts are stored here:
// - kinds the admin added, e.g. Bracelet. Catalog items use them with the component type "x_<id>".
// - built-in kinds the admin deleted (builtIn: "mirror", "candle"..., removed: true).
const giftKindSchema = new mongoose.Schema({
  builtIn: { type: String, default: "" },
  removed: { type: Boolean, default: false },
  name: { type: String, required: true, trim: true, maxlength: 30 },
  icon: { type: String, default: "🎁" },
  // What customers pick: nothing, one of several by its photo, or a colour
  choice: { type: String, enum: ["none", "photo", "color"], default: "none" },
  text: { type: Boolean, default: false }, // customers may write a name or text for it
  textMax: { type: Number, default: DEFAULT_TEXT_MAX, min: 1, max: TEXT_MAX_LIMIT }, // characters, spaces not counted
  textNumbers: { type: Boolean, default: true },
  // Optional extras customers can add for this item, e.g. a gift box. Their list is in each product.
  extras: { type: Boolean, default: false },
  extrasLabel: { type: String, default: "Extras", trim: true, maxlength: 30 },
  extrasMany: { type: Boolean, default: false } // customers may add more than one
}, { timestamps: true });

const giftKindModel = mongoose.models.giftkind || mongoose.model("giftkind", giftKindSchema);

export const typeOfKind = (kind) => kind.builtIn || `x_${kind._id}`;
// Copied into every item and order that uses the kind, so they still show it after it is deleted
export const snapshotOfKind = (kind) => ({
  label: kind.name,
  icon: kind.icon,
  choice: kind.choice,
  text: kind.text,
  textMax: kind.textMax,
  textNumbers: kind.textNumbers,
  extras: kind.extras,
  extrasLabel: kind.extrasLabel,
  extrasMany: kind.extrasMany
});

export default giftKindModel;
