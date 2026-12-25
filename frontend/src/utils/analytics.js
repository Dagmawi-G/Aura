// Counts visitors with Google Analytics 4.
// It only runs on the live site, and only when VITE_GA_ID (e.g. "G-ABC123XYZ") is set where the store is built.
const GA_ID = import.meta.env.VITE_GA_ID || "";
const enabled = import.meta.env.PROD && /^G-[A-Z0-9]+$/.test(GA_ID);

let started = false;

const gtag = function () {
  // Google's script reads the arguments object itself, so this cannot be an arrow function or an array
  window.dataLayer.push(arguments);
};

const start = () => {
  if (started) return;
  started = true;
  window.dataLayer = window.dataLayer || [];
  gtag("js", new Date());
  gtag("config", GA_ID, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(script);
};

// Names of the pages, without anything personal: the tracking page's address can hold a phone number
const PAGE_NAMES = [
  [/^\/cart\/./, "/cart/item"],
  [/^\/cart/, "/cart"],
  [/^\/order$/, "/order"],
  [/^\/(track|my-?orders|orders)/, "/track"]
];

export const trackPage = (pathname) => {
  if (!enabled) return;
  const page = PAGE_NAMES.find(([pattern]) => pattern.test(pathname))?.[1] || "/";
  // Set before Google's script loads, so the full address is never sent
  const address = { page_location: window.location.origin + page, page_path: page };
  window.dataLayer = window.dataLayer || [];
  gtag("set", address);
  // Google counts the first page by itself, even when told not to. Only the pages after it are sent from here,
  // because they change without loading. Sending the first one too would count it twice.
  if (!started) {
    start();
    return;
  }
  gtag("event", "page_view", { ...address, page_title: document.title });
};

// ----- What customers do. Never put a name, phone, order number or written text in these. -----

const trackEvent = (name, params = {}) => {
  if (!enabled) return;
  // A moment later, so the page it happened on is always counted first
  setTimeout(() => {
    window.dataLayer = window.dataLayer || [];
    gtag("event", name, params);
  }, 0);
};

// Google only accepts 3-letter currency codes
const currencyCode = (currency) => (/^[A-Z]{3}$/.test(currency || "") ? currency : "ETB");

const toItems = (items) =>
  items.map((i) => ({
    item_id: String(i.foodId || i._id),
    item_name: i.name,
    price: Number(i.price) || 0,
    quantity: Number(i.quantity) || 1
  }));

const itemsWithValue = (items, currency) => {
  const list = toItems(items);
  return { currency: currencyCode(currency), value: list.reduce((sum, i) => sum + i.price * i.quantity, 0), items: list };
};

// Opened an item to customise it
export const trackViewItem = (product, currency) => trackEvent("view_item", itemsWithValue([product], currency));

export const trackAddToCart = (item, currency) => trackEvent("add_to_cart", itemsWithValue([item], currency));

// Opened checkout. Going back to change the item and returning is still the same checkout.
let lastCheckout = "";
export const trackBeginCheckout = (items, currency) => {
  const key = items.map((i) => i.foodId).join(",");
  if (!key || key === lastCheckout) return;
  lastCheckout = key;
  trackEvent("begin_checkout", itemsWithValue(items, currency));
};

// Uploaded the payment screenshot
export const trackPaymentProof = (items, currency, paymentMethod) =>
  trackEvent("add_payment_info", { ...itemsWithValue(items, currency), payment_type: paymentMethod || "" });

// Sent the order. Google needs an id for it: a random one, because the order number opens the order's details.
export const trackPurchase = (items, currency, deliveryFee, paymentMethod) => {
  lastCheckout = "";
  trackEvent("purchase", {
    transaction_id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    ...itemsWithValue(items, currency),
    shipping: Number(deliveryFee) || 0,
    payment_type: paymentMethod || ""
  });
};

// Looked up an order
export const trackOrderLookup = () => trackEvent("track_order");

// Installed the store as an app (iPhones do not tell us)
export const trackInstall = () => trackEvent("install_app");
