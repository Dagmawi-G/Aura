import mongoose from "mongoose";

// The gifts a package can contain. The admin picks which ones each package includes.
export const COMPONENT_TYPES = ["mug", "mirror", "keychain", "scrunchy", "minibag", "hairpin", "candle", "chocolate", "wineglass"];
// Gifts whose customer picks a colour
export const COLOR_TYPES = ["keychain", "scrunchy", "minibag", "hairpin"];
// Kinds of items the admin added (models/giftKindModel.js) have a type like "x_<id>"
export const isCustomType = (type) => /^x_[0-9a-f]{24}$/.test(String(type || ""));

// A choice the admin sets up: a mug look, a colour, a chocolate type or a wine
const optionSchema = new mongoose.Schema({
  name: { type: String, required: true },
  image: { type: String, default: "" },
  extraPrice: { type: Number, default: 0 }, // added to the package price when chosen
  hex: { type: String, default: "" },       // colour swatch shown to customers (colours only)
  active: { type: Boolean, default: true },
  stock: { type: Number, default: null, min: 0 }, // how many are left, in packages only (null = no limit)
  isDefault: { type: Boolean, default: false } // already chosen when customers open the item (at most one per list)
});

// One gift inside a package, with the choices customers get for it
const componentSchema = new mongoose.Schema({
  type: { type: String, required: true, validate: (t) => COMPONENT_TYPES.includes(t) || isCustomType(t) },
  // Only for kinds the admin added: a copy of its name and what customers pick
  custom: {
    type: new mongoose.Schema({
      label: String, icon: String, choice: String,
      text: Boolean, textMax: Number, textNumbers: Boolean,
      extras: Boolean, extrasLabel: String, extrasMany: Boolean
    }, { _id: false }),
    default: undefined
  },
  customOptions: [optionSchema],    // its choices (by photo or by colour)
  extraOptions: [optionSchema],     // its optional extras
  image: { type: String, default: "" }, // photo of this gift set by the admin (mug, mirror, wine glasses)
  stock: { type: Number, default: null, min: 0 }, // quantity of a gift without choices, e.g. wine glasses (null = no limit)
  mugOptions: [optionSchema],       // mug looks (each with its own photo)
  mirrorOptions: [optionSchema],    // mirror looks (each with its own photo); customers pick one
  colorOptions: [optionSchema],     // keychain, scrunchy, mini bag, hair pin
  candleOptions: [optionSchema],    // candle (each with its own photo)
  chocolateOptions: [optionSchema], // chocolate
  wineOptions: [optionSchema]       // wine glass (optional add-on)
}, { _id: false });

const foodSchema = new mongoose.Schema({
  name: { type: String, required: true },
  description: { type: String, default: "" },
  price: { type: Number, required: true },
  // Prepayment (ቀብድ) for one of this item. null = use the store-wide amount from Settings
  prepayment: { type: Number, default: null },
  image: { type: String, required: true }, // package photo shown on the collection page
  category: { type: String, default: "General" },
  // What the package contains. Items saved before packages existed have none and are a single mug.
  components: [componentSchema],
  stickers: [{ type: String }], // IDs or names of stickers customers can pick for the mug
  order: { type: Number, default: 0 },
  hidden: { type: Boolean, default: false },  // hidden from customers (the admin still sees it)
  soldOut: { type: Boolean, default: false }, // shown with a "Sold Out" tag and cannot be ordered
  // No store pickup: always delivered, free, to a spot the customer marks on the map
  noPickup: { type: Boolean, default: false },
}, { timestamps: true });

// Gifts always appear in this order (mug first, kinds added by the admin last)
const rankOf = (type) => (COMPONENT_TYPES.includes(type) ? COMPONENT_TYPES.indexOf(type) : COMPONENT_TYPES.length);
export const sortComponents = (list) => [...list].sort((a, b) => rankOf(a.type) - rankOf(b.type));

// The gifts in a package (older items are a single mug)
export const componentsOf = (food) =>
  food?.components && food.components.length > 0 ? sortComponents(food.components) : [{ type: "mug" }];

const foodModel = mongoose.models.item || mongoose.models.items || mongoose.model("item", foodSchema, "items");

export default foodModel;
