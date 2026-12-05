const CACHE_NAME = "spesasumisura-v2.08.0";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./src/main.js",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./CarrelloSpesa.webp"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        ASSETS.map((asset) => {
          const req = asset.endsWith(".css")
            ? new Request(asset, { headers: { Accept: "text/css,*/*;q=0.1" }, cache: "no-cache" })
            : new Request(asset, { cache: "no-cache" });
          return fetch(req)
            .then((res) => (res && res.ok ? cache.put(asset, res.clone()) : null))
            .catch(() => {});
        })
      )
    ).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;
  if (reqUrl.pathname.startsWith("/@") || reqUrl.pathname.startsWith("/node_modules/")) return;

  const isCss = event.request.destination === "style" || reqUrl.pathname.endsWith(".css");
  const networkReq = isCss
    ? new Request(event.request.url, {
        headers: { Accept: "text/css,*/*;q=0.1" },
        cache: "no-cache",
        credentials: "same-origin"
      })
    : event.request;

  event.respondWith(
    fetch(networkReq)
      .then((response) => {
        if (response && response.ok) {
          const ct = (response.headers.get("content-type") || "").toLowerCase();
          if (!isCss || ct.includes("text/css")) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});