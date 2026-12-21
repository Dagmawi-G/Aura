// Gifts a package can contain and what customers personalise on each (must match backend/models/foodModel.js)
export const COMPONENT_TYPES = [
  { value: "mug", label: "Mug", icon: "☕", hint: "You upload a photo of each mug; customer picks one by its look, plus stickers and an optional name (+100 when sold alone, free in a package)" },
  { value: "mirror", label: "Mirror", icon: "🪞", hint: "You upload its photo; customer may add one initial letter (optional)" },
  { value: "keychain", label: "Keychain", icon: "🔑", hint: "Customer picks a colour" },
  { value: "scrunchy", label: "Scrunchy", icon: "🎀", hint: "Customer picks a colour" },
  { value: "minibag", label: "Mini Bag", icon: "👜", hint: "Customer picks a colour" },
  { value: "hairpin", label: "Hair Pin", icon: "📌", hint: "Customer picks a colour" },
  { value: "candle", label: "Candle", icon: "🕯️", hint: "Customer picks a candle from its photos" },
  { value: "chocolate", label: "Chocolate", icon: "🍫", hint: "Customer picks a chocolate type" },
  { value: "wineglass", label: "Wine Glasses (Couples)", icon: "🍷", hint: "You upload its photo; optional initials, date and wine" }
];

export const COLOR_TYPES = ["keychain", "scrunchy", "minibag", "hairpin"];

// Takes a gift, or just its type. Kinds the admin added carry their own name and icon.
export const componentInfo = (gift) => {
  const type = typeof gift === "string" ? gift : gift?.type;
  const own = gift?.custom;
  if (own?.label) return { value: type, label: own.label, icon: own.icon || "🎁" };
  return COMPONENT_TYPES.find((t) => t.value === type) || { value: type, label: "Item", icon: "🎁" };
};

// Gifts always appear in this order (mug first, kinds added by the admin last)
export const sortComponents = (list) => {
  const order = COMPONENT_TYPES.map((t) => t.value);
  const rankOf = (type) => (order.includes(type) ? order.indexOf(type) : order.length);
  return [...list].sort((a, b) => rankOf(a.type) - rankOf(b.type));
};

// The gifts in a package (items saved before packages are a single mug)
export const componentsOf = (item) =>
  item?.components && item.components.length > 0 ? sortComponents(item.components) : [{ type: "mug" }];

// "☕ Mug · 🪞 Mirror · 🍫 Chocolate"
export const componentsLabel = (item) =>
  componentsOf(item).map((c) => `${componentInfo(c).icon} ${componentInfo(c).label}`).join(" · ");

// Which list of choices each gift uses, and how many can still be sold (null = no limit).
// Must match backend/utils/packageStock.js
const OPTION_FIELD = { mug: "mugOptions", mirror: "mirrorOptions", candle: "candleOptions", chocolate: "chocolateOptions", wineglass: "wineOptions" };
export const giftChoices = (gift) =>
  gift[gift.custom ? "customOptions" : COLOR_TYPES.includes(gift.type) ? "colorOptions" : OPTION_FIELD[gift.type]] || [];

// Optional extras of a kind the admin added, e.g. a gift box for a bracelet
export const extraChoices = (gift) =>
  gift.custom?.extras ? (gift.extraOptions || []).filter((opt) => opt.active !== false) : [];

// Gifts with nothing to pick have one quantity of their own: the wine glasses, and some added kinds
export const hasOwnStock = (gift) => gift.type === "wineglass" || gift.custom?.choice === "none";

const giftLeft = (gift) => {
  const limits = typeof gift.stock === "number" ? [gift.stock] : [];
  // Wines are an optional extra, so running out of them does not stop the package
  const choices = hasOwnStock(gift) ? [] : giftChoices(gift).filter((opt) => opt.active !== false);
  if (choices.length > 0 && choices.every((opt) => typeof opt.stock === "number")) {
    limits.push(choices.reduce((sum, opt) => sum + Math.max(0, opt.stock), 0));
  }
  return limits.length > 0 ? Math.min(...limits) : null;
};

// How many of a package can still be sold: the lowest of its gifts (null = no limit)
export const packageStockLeft = (item) => {
  const gifts = componentsOf(item);
  const limits = gifts.length > 1 ? gifts.map(giftLeft).filter((n) => n !== null) : [];
  return limits.length > 0 ? Math.max(0, Math.min(...limits)) : null;
};

// Sold out: marked by the admin, or one of the package's gifts has run out
export const isSoldOut = (item) => item?.soldOut === true || packageStockLeft(item) === 0;
