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

export const componentInfo = (type) => COMPONENT_TYPES.find((t) => t.value === type) || { value: type, label: type, icon: "🎁" };

// Gifts always appear in this order (mug first)
export const sortComponents = (list) => {
  const order = COMPONENT_TYPES.map((t) => t.value);
  return [...list].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
};

// The gifts in a package (items saved before packages are a single mug)
export const componentsOf = (item) =>
  item?.components && item.components.length > 0 ? sortComponents(item.components) : [{ type: "mug" }];

// "☕ Mug · 🪞 Mirror · 🍫 Chocolate"
export const componentsLabel = (item) =>
  componentsOf(item).map((c) => `${componentInfo(c.type).icon} ${componentInfo(c.type).label}`).join(" · ");

// How many of a package can still be sold: the lowest stock among its gifts (null = no limit).
// Must match backend/utils/packageStock.js
export const packageStockLeft = (item) => {
  const gifts = componentsOf(item);
  const limits = gifts.length > 1 ? gifts.map((c) => c.stock).filter((n) => typeof n === "number") : [];
  return limits.length > 0 ? Math.max(0, Math.min(...limits)) : null;
};

// Sold out: marked by the admin, or one of the package's gifts has run out
export const isSoldOut = (item) => item?.soldOut === true || packageStockLeft(item) === 0;
