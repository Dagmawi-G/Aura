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
    send_page_view: false, // sent by trackPage, because pages change without loading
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
  start();
  gtag("event", "page_view", { ...address, page_title: document.title });
};
