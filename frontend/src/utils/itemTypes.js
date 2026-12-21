// Gifts a package can contain (must match backend/models/foodModel.js)
export const COLOR_TYPES = ["keychain", "scrunchy", "minibag", "hairpin"];

export const COMPONENT_INFO = {
  mug: { label: "Mug", icon: "☕" },
  mirror: { label: "Mirror", icon: "🪞" },
  keychain: { label: "Keychain", icon: "🔑" },
  scrunchy: { label: "Scrunchy", icon: "🎀" },
  minibag: { label: "Mini Bag", icon: "👜" },
  hairpin: { label: "Hair Pin", icon: "📌" },
  candle: { label: "Candle", icon: "🕯️" },
  chocolate: { label: "Chocolate", icon: "🍫" },
  wineglass: { label: "Wine Glasses", icon: "🍷" }
};

// Takes a gift, or just its type. Kinds the admin added carry their own name and icon.
export const componentInfo = (gift) => {
  const own = gift?.custom;
  if (own?.label) return { label: own.label, icon: own.icon || "🎁" };
  return COMPONENT_INFO[typeof gift === "string" ? gift : gift?.type] || { label: "Item", icon: "🎁" };
};

// Gifts always appear in this order (mug first, kinds added by the admin last)
const COMPONENT_ORDER = Object.keys(COMPONENT_INFO);
const rankOf = (type) => (COMPONENT_ORDER.includes(type) ? COMPONENT_ORDER.indexOf(type) : COMPONENT_ORDER.length);
export const sortComponents = (list) => [...list].sort((a, b) => rankOf(a.type) - rankOf(b.type));

// The gifts in a package (items saved before packages are a single mug)
export const componentsOf = (item) =>
  item?.components && item.components.length > 0 ? sortComponents(item.components) : [{ type: "mug" }];

// "☕ Mug · 🪞 Mirror · 🍫 Chocolate"
export const componentsLabel = (item) =>
  componentsOf(item).map((c) => `${componentInfo(c).icon} ${componentInfo(c).label}`).join(" · ");

// Active choices of one gift: mug looks, colours, chocolate types or wines
export const getComponentOptions = (comp) => {
  const pick = (list) => (list || []).filter((opt) => opt.active !== false);
  // Kinds the admin added: one by its photo, a colour, or nothing
  if (comp.custom) {
    const { choice } = comp.custom;
    return choice === "none" ? { kind: "", options: [] } : { kind: choice, options: pick(giftChoices(comp)) };
  }
  if (comp.type === "mug") return { kind: "mug", options: pick(comp.mugOptions) };
  if (comp.type === "mirror") return { kind: "mirror", options: pick(comp.mirrorOptions) };
  if (COLOR_TYPES.includes(comp.type)) return { kind: "color", options: pick(comp.colorOptions) };
  if (comp.type === "candle") return { kind: "candle", options: pick(comp.candleOptions) };
  if (comp.type === "chocolate") return { kind: "chocolate", options: pick(comp.chocolateOptions) };
  if (comp.type === "wineglass") return { kind: "wine", options: pick(comp.wineOptions) };
  return { kind: "", options: [] };
};

// Extra charge for a name written on a mug sold on its own; free when the mug is in a package (must match backend/controllers/orderController.js)
export const MUG_NAME_FEE = 100;
export const mugNameFee = (text, isPackage = false) => (!isPackage && String(text || "").trim() ? MUG_NAME_FEE : 0);

// Price of one cart item: its price + chosen options + the name fee (single mug only).
// Items saved before basePrice existed keep their stored price.
export const cartItemUnitPrice = (item, customText = item?.customText) => {
  if (item?.basePrice == null) return Number(item?.price) || 0;
  const optionExtras = (item.components || []).reduce(
    (sum, c) =>
      sum +
      (Number(c.selectedOption?.extraPrice) || 0) +
      (c.selectedExtras || []).reduce((s, e) => s + (Number(e.extraPrice) || 0), 0),
    0
  );
  const hasMug = (item.components || []).some((c) => c.type === "mug") || !(item.components || []).length;
  const isPackage = (item.components || []).length > 1;
  return Number(item.basePrice) + optionExtras + (hasMug ? mugNameFee(customText, isPackage) : 0);
};

// Swatch colour: the one the admin picked, else the colour name itself ("Pink", "Navy Blue"), else grey
export const swatchColor = (opt) => {
  if (opt?.hex) return opt.hex;
  const name = String(opt?.name || "").toLowerCase().replace(/\s+/g, "");
  if (name && typeof CSS !== "undefined" && CSS.supports("color", name)) return name;
  return "#cccccc";
};

export const OPTION_LABELS = {
  mug: "☕ Mug",
  mirror: "🪞 Mirror",
  color: "🎨 Colour",
  candle: "🕯️ Candle",
  chocolate: "🍫 Chocolate",
  wine: "🍷 Wine"
};

// "KD" -> "K & D" for wine glasses
export const formatInitials = (comp) =>
  comp?.type === "wineglass" && comp?.initials?.length === 2 ? `${comp.initials[0]} & ${comp.initials[1]}` : comp?.initials || "";

// Photo of the mug the customer picked (mugs are told apart by their look, not a name)
export const chosenMugImage = (item) =>
  (item?.components || []).find((c) => c.type === "mug" && c.selectedOption?.image)?.selectedOption.image || "";

// The customer photos in a cart / order item
export const componentPhotos = (item) => (item?.components || []).filter((c) => c.uploadedImage);

// Short text lines describing what was chosen for each gift of a cart / order item
// e.g. ["🪞 Mirror: 📷 Photo • 🔤 K", "🔑 Keychain: Red", "🍷 Wine Glasses: 🔤 K & D • 💞 2020-02-14 • 🍷 Wine: Rift Red"]
export const describeComponents = (item) => {
  const comps = item?.components || [];
  return comps
    .map((comp) => {
      const parts = [
        comp.uploadedImage ? "📷 Photo" : "",
        comp.initials ? `🔤 ${formatInitials(comp)}` : "",
        comp.memorableDate ? `💞 ${comp.memorableDate}` : "",
        comp.type !== "mug" && comp.customText ? `✍️ "${comp.customText}"` : "",
        // The gift heading already says what it is, so a colour or chocolate shows just its name
        comp.selectedOption?.name ? (comp.selectedOption.kind === "wine" ? `🍷 Wine: ${comp.selectedOption.name}` : comp.selectedOption.name) : "",
        comp.type === "wineglass" && !comp.selectedOption?.name ? "No wine" : "",
        ...(comp.selectedExtras || []).map((e) => `➕ ${e.name}`)
      ].filter(Boolean);
      const info = componentInfo(comp);
      if (parts.length === 0 && comps.length === 1) return "";
      return `${info.icon} ${info.label}${parts.length ? ": " + parts.join(" • ") : ""}`;
    })
    .filter(Boolean);
};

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

// One choice (a mug, a colour...) that has run out
export const isChoiceOut = (opt) => typeof opt?.stock === "number" && opt.stock <= 0;

// Sold out: marked by the admin, or one of the package's gifts has run out
export const isSoldOut = (item) => item?.soldOut === true || packageStockLeft(item) === 0;
