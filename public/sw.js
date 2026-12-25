/* ChaosBit service worker — app shell offline support.
 * Same-origin app shell and hashed assets are cached; the catalog API and
 * audio streams are always fetched from the network, and offline downloads
 * live in IndexedDB so they keep working without this worker's help.
 */

const VERSION = "chaosbit-v1";
const SHELL_CACHE = `${VERSION}-shell`;
const ASSET_CACHE = `${VERSION}-assets`;

const SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/logo.jpg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.all(
        SHELL.map(async (url) => {
          try {
            await cache.add(new Request(url, { cache: "reload" }));
          } catch {
            /* a single missing file must not fail the install */
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "chaosbit:skip-waiting") self.skipWaiting();
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: event.data ? event.data.text() : "New release" };
  }
  const artist = data.artist || "ChaosBit";
  const title = data.title || "New release";
  const body = `${artist} — ${title}`;
  const icon = data.artwork || "/icons/icon-192.png";
  event.waitUntil(
    self.registration.showNotification(`${artist}`, {
      body: title,
      icon,
      badge: "/icons/icon-96.png",
      tag: `release:${artist}`,
      renotify: false,
      data: { url: "/", artist, title, artwork: data.artwork },
      actions: [{ action: "mute", title: "Mute this artist" }],
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  if (event.action === "mute" && data.artist) {
    // Tell any open client to mute this artist.
    event.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        for (const client of clients) client.postMessage({ type: "mute-artist", artist: data.artist });
        if (!clients.length) return;
      })
    );
    return;
  }
  const target = data.url || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) { client.focus(); return; }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});

/** Vite dev server URLs must never be served from cache. */
function isDevRequest(url) {
  return (
    url.pathname.startsWith("/@") ||
    url.pathname.startsWith("/src/") ||
    url.pathname.startsWith("/node_modules/") ||
    url.searchParams.has("t") ||
    url.searchParams.has("import")
  );
}

function isStaticAsset(url) {
  return /\.(?:css|m?js|png|jpe?g|svg|webp|gif|woff2?|ttf|json|webmanifest)$/i.test(url.pathname);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // catalog + audio stream directly
  if (isDevRequest(url)) return;

  // Navigations: network first, fall back to the cached shell when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          const cache = await caches.open(SHELL_CACHE);
          cache.put("/index.html", response.clone());
          return response;
        } catch {
          const cache = await caches.open(SHELL_CACHE);
          return (
            (await cache.match("/index.html")) ||
            (await cache.match("/")) ||
            new Response("<h1>ChaosBit is offline</h1>", {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            })
          );
        }
      })()
    );
    return;
  }

  if (!isStaticAsset(url)) return;

  const hashed = url.pathname.startsWith("/assets/");
  event.respondWith(
    (async () => {
      const cache = await caches.open(hashed ? ASSET_CACHE : SHELL_CACHE);
      const cached = await cache.match(request);
      if (cached) {
        // stale-while-revalidate for immutable-ish assets
        fetch(request)
          .then((fresh) => {
            if (fresh.ok) cache.put(request, fresh.clone());
          })
          .catch(() => undefined);
        return cached;
      }
      try {
        const fresh = await fetch(request);
        if (fresh.ok) cache.put(request, fresh.clone());
        return fresh;
      } catch {
        return new Response("", { status: 504, statusText: "Offline" });
      }
    })()
  );
});
