const CACHE = "wordme-offline-shell-v1";
const SHELL = "/offline";
let refresh;

function updateShell() {
  refresh ??= (async () => {
    const cache = await caches.open(CACHE);
    const page = await fetch(SHELL, { cache: "no-store", credentials: "omit" });
    if (!page.ok || !page.headers.get("content-type")?.startsWith("text/html")) throw new Error("Missing offline shell");
    const html = await page.clone().text();
    const assets = new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?#]+)"/g)].map((match) => match[1]));
    if (!assets.size || assets.size > 100) throw new Error("Invalid offline assets");
    await Promise.all([...assets].map(async (asset) => {
      if (!await cache.match(asset)) await cache.add(new Request(asset, { credentials: "omit" }));
    }));
    await cache.put(SHELL, page);
    const keys = await cache.keys();
    await Promise.all(keys.filter((key) => {
      const path = new URL(key.url).pathname;
      return path !== SHELL && !assets.has(path);
    }).map((key) => cache.delete(key)));
  })().finally(() => { refresh = undefined; });
  return refresh;
}

self.addEventListener("install", (event) => {
  event.waitUntil(updateShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("wordme-offline-shell-") && key !== CACHE)
      .map((key) => caches.delete(key)))),
  ]));
});

self.addEventListener("message", (event) => {
  if (event.data === "refresh-shell") event.waitUntil(updateShell().catch(() => {}));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (path.startsWith("/_next/static/")) {
    event.respondWith(caches.open(CACHE).then(async (cache) => await cache.match(request) ?? fetch(request)));
  } else if (request.mode === "navigate" && !path.startsWith("/api/")) {
    event.respondWith(fetch(request).catch(async () => {
      if (path === SHELL) {
        const cached = await (await caches.open(CACHE)).match(SHELL);
        return cached ?? new Response("Open Wordme online first to enable offline reading.", { status: 503 });
      }
      const destination = new URL(SHELL, url.origin);
      const match = path.match(/^\/word\/([a-z]+(?:-[a-z]+)*)$/);
      if (match && match[1].length <= 100) destination.searchParams.set("word", match[1]);
      return Response.redirect(destination.href, 302);
    }));
  }
});
