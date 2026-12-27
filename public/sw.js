/* Notifications only: no caching, so the app always loads fresh. */
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* an empty push still has to show something */ }
  e.waitUntil(self.registration.showNotification(m.title || 'SmartStock',
    { body: m.body || '', icon: '/icon-192.png', badge: '/icon-192.png', data: { url: m.url || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) =>
    list[0] ? list[0].focus().then((c) => c.navigate(url)).catch(() => {}) : self.clients.openWindow(url)));
});
