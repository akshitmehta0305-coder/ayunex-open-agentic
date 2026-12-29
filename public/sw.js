/* AYUNEX Open Agentic Cloud OS — Offline-First Service Worker */
const CACHE_NAME = "ayunex-cloud-shell-v2";
const CORE_ASSETS = [
  "/",
  "/index.html",
  "/icon.svg",
  "/manifest.webmanifest",
  "/agent-manifest.json",
  "/.well-known/agent.json",
  "/agentic/ayunex_assistant.network.json",
  "/llms.txt",
  "/llms-full.txt",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Never cache local LLM, MCP, or third-party API calls.
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.port === "11434" ||
    url.port === "47825"
  ) {
    return;
  }

  // Network-first for HTML & agent manifests so updates propagate immediately.
  const isDocOrSpec =
    req.mode === "navigate" ||
    url.pathname.endsWith(".json") ||
    url.pathname.endsWith(".txt");

  if (isDocOrSpec) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match("/index.html"))),
    );
    return;
  }

  // Cache-first for hashed static assets (JS, CSS, SVG).
  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
