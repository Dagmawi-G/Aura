// Service Worker for Aura Admin: Web Push Notifications, and a friendly page without internet (for the installed app).
// The admin itself is never kept here, so it always shows the latest version and orders.
const CACHE = "aura-admin-offline-v1";
const OFFLINE_PAGE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([OFFLINE_PAGE, "/icon-192.png"]))
      .catch(() => {}) // notifications must work even if this fails
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name.startsWith("aura-admin-offline-") && name !== CACHE).map((name) => caches.delete(name)));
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

self.addEventListener("push", (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data = { title: "Aura Admin Notification", body: event.data.text() };
    }
  }

  const isUrgent = Boolean(data.data?.isUrgent || data.title?.toLowerCase().includes("urgent"));
  const title = data.title || (isUrgent ? "⚡ New Urgent Order" : "📦 New Order");
  const body = data.body || (isUrgent ? "⚡ Urgent Order has arrived on Aura Collection." : "A new customer order has arrived on Aura Collection.");

  // Icons for normal vs urgent orders
  const icon = isUrgent ? "/order-urgent-icon.png" : "/order-normal-icon.png";

  const options = {
    body: body,
    icon: data.icon || icon,
    badge: icon,
    vibrate: isUrgent ? [300, 100, 300, 100, 400] : [200, 100, 200],
    tag: data.data?.orderNumber ? `order-${data.data.orderNumber}` : "aura-order-notif",
    renotify: true,
    requireInteraction: isUrgent, // Keep on screen on phone until dismissed if urgent
    data: data.data || {}
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  let rawUrl = event.notification.data?.url || "/#/orders";

  // Ensure the URL always uses HashRouter format '/#/orders/...'
  let targetPath = rawUrl;
  if (!targetPath.startsWith("http")) {
    if (targetPath.startsWith("/#")) {
      // already has /#
    } else if (targetPath.startsWith("#")) {
      targetPath = "/" + targetPath;
    } else {
      // e.g. /orders/123 -> /#/orders/123
      targetPath = "/#" + (targetPath.startsWith("/") ? targetPath : "/" + targetPath);
    }
  }

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      // If a window is already open, navigate & focus it
      for (const client of windowClients) {
        if ("focus" in client) {
          const clientOrigin = client.url ? new URL(client.url).origin : self.location.origin;
          const fullUrl = targetPath.startsWith("http") ? targetPath : `${clientOrigin}${targetPath}`;
          if ("navigate" in client) {
            client.navigate(fullUrl);
          }
          return client.focus();
        }
      }
      // Otherwise open a new window
      if (self.clients.openWindow) {
        const fullUrl = targetPath.startsWith("http") ? targetPath : `${self.location.origin}${targetPath}`;
        return self.clients.openWindow(fullUrl);
      }
    })
  );
});
