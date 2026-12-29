// HushHawk app worker: lets the app be installed on computers and phones and shows team alerts
// even when HushHawk is closed. It does not cache pages, so the app is always current.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') return;
    event.respondWith(fetch(event.request));
});
self.addEventListener('push', event => {
    let m = {};
    try { m = event.data ? event.data.json() : {}; } catch (e) { m = { body: event.data ? event.data.text() : '' }; }
    event.waitUntil(self.registration.showNotification(m.title || 'HushHawk', {
        body: m.body || '', tag: m.tag || undefined, data: { url: m.url || '/home' },
        icon: '/icons/app-192.png', badge: '/icons/app-192.png'
    }));
});
self.addEventListener('notificationclick', event => {
    event.notification.close();
    const url = new URL((event.notification.data && event.notification.data.url) || '/home', self.location.origin).href;
    event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
        for (const c of list) if (c.url.startsWith(self.location.origin) && 'focus' in c) { c.navigate(url); return c.focus(); }
        return self.clients.openWindow(url);
    }));
});
