// Keeps the app's own files so it opens without a signal. Shop data and the key are never stored here.
const SHELL = "shell-10", FILES = ["./", "app.js", "shop.js", "app.css", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "reload"})))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("shell-") && x !== SHELL).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || !u.pathname.startsWith(new URL("./", location).pathname)) return;
  e.respondWith(fetch(e.request, {cache: "no-cache"}).then(r => { if (r.ok) { const c = r.clone(); caches.open(SHELL).then(k => k.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, {ignoreSearch: true})));
});
// Alerts from the shop. Only this phone can read them; a tap opens the tab they are about.
const TABS = ["designs", "live", "listings", "claude", "today", "controls"];
self.addEventListener("push", e => {
  let a = {}; try { a = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(String(a.title || "MugsnTees").slice(0, 80), {body: String(a.body || "").slice(0, 200), icon: "icon-192.png", tag: String(a.title || "shop"), renotify: true, data: {tab: TABS.includes(a.tab) ? a.tab : "designs"}}));
});
self.addEventListener("notificationclick", e => {
  e.notification.close(); const tab = e.notification.data?.tab || "designs";
  e.waitUntil((async () => { const w = (await clients.matchAll({type: "window", includeUncontrolled: true}))[0]; if (w) { try { await w.focus(); w.postMessage({tab}); return; } catch {} } await clients.openWindow("./#" + tab); })());
});
