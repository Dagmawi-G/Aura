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

export const componentInfo = (type) => COMPONENT_INFO[type] || { label: type, icon: "🎁" };

// Gifts always appear in this order (mug first)
const COMPONENT_ORDER = Object.keys(COMPONENT_INFO);
export const sortComponents = (list) =>
  [...list].sort((a, b) => COMPONENT_ORDER.indexOf(a.type) - COMPONENT_ORDER.indexOf(b.type));

// The gifts in a package (items saved before packages are a single mug)
export const componentsOf = (item) =>
  item?.components && item.components.length > 0 ? sortComponents(item.components) : [{ type: "mug" }];

// "☕ Mug · 🪞 Mirror · 🍫 Chocolate"
export const componentsLabel = (item) =>
  componentsOf(item).map((c) => `${componentInfo(c.type).icon} ${componentInfo(c.type).label}`).join(" · ");

// Active choices of one gift: mug looks, colours, chocolate types or wines
export const getComponentOptions = (comp) => {
  const pick = (list) => (list || []).filter((opt) => opt.active !== false);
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
    (sum, c) => sum + (Number(c.selectedOption?.extraPrice) || 0),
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
        // The gift heading already says what it is, so a colour or chocolate shows just its name
        comp.selectedOption?.name ? (comp.selectedOption.kind === "wine" ? `🍷 Wine: ${comp.selectedOption.name}` : comp.selectedOption.name) : "",
        comp.type === "wineglass" && !comp.selectedOption?.name ? "No wine" : ""
      ].filter(Boolean);
      const info = componentInfo(comp.type);
      if (parts.length === 0 && comps.length === 1) return "";
      return `${info.icon} ${info.label}${parts.length ? ": " + parts.join(" • ") : ""}`;
    })
    .filter(Boolean);
};

// How many of a package can still be sold: the lowest stock among its gifts (null = no limit).
// Must match backend/utils/packageStock.js
export const packageStockLeft = (item) => {
  const gifts = componentsOf(item);
  const limits = gifts.length > 1 ? gifts.map((c) => c.stock).filter((n) => typeof n === "number") : [];
  return limits.length > 0 ? Math.max(0, Math.min(...limits)) : null;
};

// Sold out: marked by the admin, or one of the package's gifts has run out
export const isSoldOut = (item) => item?.soldOut === true || packageStockLeft(item) === 0;
