// Installing the admin on a phone (or computer) as an app.
import { useSyncExternalStore } from "react";

let installEvent = null; // Chrome, Edge and Samsung Internet hand us this when the admin can be installed
let installed = false;
const listeners = new Set();
const changed = () => listeners.forEach((listener) => listener());

// Called once, before the page is drawn: the browser can send its install event very early
export const startInstallSupport = () => {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // our own button asks instead
    installEvent = e;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    installEvent = null;
    installed = true;
    changed();
  });
  // Also registered by NotificationModal after signing in; here so it can be installed from the sign-in page too
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }
};

const ua = navigator.userAgent || "";
const isIos = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(ua);
// Pages opened inside Instagram, Facebook, TikTok or Telegram cannot be installed from there
const isInsideOtherApp =
  /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|Telegram|; wv\)/i.test(ua) || (isIos && !/Safari\//.test(ua));

const runsAsApp = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

// "prompt" = the browser can install it now; otherwise which steps to show; "" = nothing to offer
const installWay = () => {
  if (installed || runsAsApp()) return "";
  if (installEvent) return "prompt";
  if (isIos) return isInsideOtherApp ? "ios-other-app" : "ios";
  if (isAndroid) return isInsideOtherApp ? "android-other-app" : "android";
  return "";
};

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// iPhones only allow notifications inside the installed app
export const needsInstallForAlerts = () => isIos && !runsAsApp();

export const useInstallWay = () => useSyncExternalStore(subscribe, installWay);

// Opens the browser's own "Install app?" question. It can be asked only once per event.
export const askToInstall = async () => {
  const event = installEvent;
  if (!event) return;
  installEvent = null;
  try {
    await event.prompt();
    await event.userChoice;
  } catch (e) {
    // The browser refused to ask: the button then shows the steps instead, or hides
  }
  changed();
};
