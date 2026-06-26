// Sotto service worker: background push notifications. Payloads are generic
// ("New message") by design - no content, no sender. The app fetches the real,
// still-encrypted message when it next connects.

self.addEventListener("push", (event) => {
  let data = { title: "Sotto", body: "New message" };
  try { if (event.data) data = event.data.json(); } catch { /* keep default */ }
  event.waitUntil(
    self.registration.showNotification(data.title || "Sotto", {
      body: data.body || "New message",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: "sotto-msg",
      renotify: true
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("/");
    })
  );
});
