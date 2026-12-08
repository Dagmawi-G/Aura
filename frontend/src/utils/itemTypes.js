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

// Active choices of one gift: colours, chocolate types or wines
export const getComponentOptions = (comp) => {
  const pick = (list) => (list || []).filter((opt) => opt.active !== false);
  if (COLOR_TYPES.includes(comp.type)) return { kind: "color", options: pick(comp.colorOptions) };
  if (comp.type === "candle") return { kind: "candle", options: pick(comp.candleOptions) };
  if (comp.type === "chocolate") return { kind: "chocolate", options: pick(comp.chocolateOptions) };
  if (comp.type === "wineglass") return { kind: "wine", options: pick(comp.wineOptions) };
  return { kind: "", options: [] };
};

// Extra charge when a name is written on the mug (must match backend/controllers/orderController.js)
export const MUG_NAME_FEE = 100;
export const mugNameFee = (text) => (String(text || "").trim() ? MUG_NAME_FEE : 0);

// Price of one cart item: package price + chosen options + the mug name fee.
// Items saved before basePrice existed keep their stored price.
export const cartItemUnitPrice = (item, customText = item?.customText) => {
  if (item?.basePrice == null) return Number(item?.price) || 0;
  const optionExtras = (item.components || []).reduce(
    (sum, c) => sum + (Number(c.selectedOption?.extraPrice) || 0),
    0
  );
  const hasMug = (item.components || []).some((c) => c.type === "mug") || !(item.components || []).length;
  return Number(item.basePrice) + optionExtras + (hasMug ? mugNameFee(customText) : 0);
};

// Swatch colour: the one the admin picked, else the colour name itself ("Pink", "Navy Blue"), else grey
export const swatchColor = (opt) => {
  if (opt?.hex) return opt.hex;
  const name = String(opt?.name || "").toLowerCase().replace(/\s+/g, "");
  if (name && typeof CSS !== "undefined" && CSS.supports("color", name)) return name;
  return "#cccccc";
};

export const OPTION_LABELS = {
  color: "🎨 Colour",
  candle: "🕯️ Candle",
  chocolate: "🍫 Chocolate",
  wine: "🍷 Wine"
};

// "KD" -> "K & D" for wine glasses
export const formatInitials = (comp) =>
  comp?.type === "wineglass" && comp?.initials?.length === 2 ? `${comp.initials[0]} & ${comp.initials[1]}` : comp?.initials || "";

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
