// Service worker of the customer store: lets phones install it as an app and shows a friendly page without internet.
// The store itself is never kept here, so customers always get the latest version, prices and stock.
const CACHE = "aura-offline-v1";
const OFFLINE_PAGE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([OFFLINE_PAGE, "/icon-192.png"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name.startsWith("aura-offline-") && name !== CACHE).map((name) => caches.delete(name)));
      // Start loading the page without waiting for this file to wake up
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return (await event.preloadResponse) || (await fetch(request));
        } catch (e) {
          return (await caches.match(OFFLINE_PAGE)) || Response.error();
        }
      })()
    );
  } else if (new URL(request.url).pathname === "/icon-192.png") {
    // The logo on the offline page
    event.respondWith(fetch(request).catch(async () => (await caches.match("/icon-192.png")) || Response.error()));
  }
  // Everything else goes straight to the network
});
