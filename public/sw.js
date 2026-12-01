/* VGR Billing service worker.
 * Pages and API calls always go to the network. Cached: immutable build assets, the offline notice
 * page and, on a laptop set up for offline billing, the offline bill page /offline-bill and its files
 * (ADR 0007). A page that can't load with no internet opens /offline-bill if it is cached. */
const VERSION = "v2";
const OFFLINE_BILL_URL = "/offline-bill";
const STATIC_CACHE = `vgr-static-${VERSION}`;
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll([OFFLINE_URL, "/icons/icon-192.png"])),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Hashed build assets never change: cache first.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((c) => c.put(request, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Page navigations: network. With no connection: the offline bill page if this laptop kept it,
  // otherwise the offline notice.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_BILL_URL)) || (await caches.match(OFFLINE_URL))),
    );
  }
});

/** Keep /offline-bill and every file it loads, so it opens with no internet. Asked for by the app. */
async function cacheOfflineBill() {
  const cache = await caches.open(STATIC_CACHE);
  const res = await fetch(OFFLINE_BILL_URL, { cache: "no-store" });
  if (!res.ok) return;
  const html = await res.clone().text();
  await cache.put(OFFLINE_BILL_URL, res);
  const assets = new Set(html.match(/\/_next\/static\/[^"'\s)]+/g) || []);
  await Promise.all(
    [...assets].map((url) =>
      cache.match(url).then((hit) => hit || fetch(url).then((r) => (r.ok ? cache.put(url, r) : undefined)).catch(() => undefined)),
    ),
  );
}

self.addEventListener("message", (event) => {
  if (event.data === "cache-offline-bill") event.waitUntil(cacheOfflineBill().catch(() => undefined));
});
