// مرسى الأعمال CRM: the installed app (home-screen icon) and phone notifications.
// Pages and data always come from the network; only the app files are kept for a fast start.
const CACHE = 'bh-v50';
const SHELL = ['/', '/css/app.css?v=50', '/js/core.js?v=50', '/js/i18n-en.js?v=50', '/js/i18n.js?v=50', '/js/dash.js?v=50', '/js/leads.js?v=50', '/js/lead.js?v=50', '/js/inbox.js?v=50', '/js/tasks.js?v=50', '/js/deals.js?v=50', '/js/pr.js?v=50', '/js/admin.js?v=50', '/js/main.js?v=50', '/js/mobile.js?v=50', '/icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/brand/') || u.pathname === '/sw.js') return; // live data: never cached
  if (r.mode === 'navigate') { // the page: network first, the saved copy only when offline
    e.respondWith(fetch(r).catch(() => caches.match('/')));
    return;
  }
  if (/^\/(css|js|icons)\//.test(u.pathname)) { // versioned app files: saved copy first
    e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => {
      if (res.ok) { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(r, cp)); }
      return res;
    })));
  }
});

const IOS = /iPhone|iPad|iPod/.test(self.navigator.userAgent);
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    // the app is open on screen: it already shows the alert itself (iOS always needs a visible notification)
    if (!IOS && cs.some((c) => c.visibilityState === 'visible' && c.focused)) return;
    return self.registration.showNotification(d.title || 'مرسى الأعمال', {
      body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag, data: { url: d.url || '/#dash' },
      icon: '/app-icon.png', badge: '/icons/icon-192.png', dir: 'auto', lang: 'ar',
    });
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/#dash', location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => new URL(x.url).origin === location.origin);
    if (c) return c.focus().then((w) => (w || c).navigate ? (w || c).navigate(url) : null).catch(() => self.clients.openWindow(url));
    return self.clients.openWindow(url);
  }));
});
