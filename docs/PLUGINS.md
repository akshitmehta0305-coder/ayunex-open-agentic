# Sandboxed Plugin SDK

AYUNEX 5.0 supports installable, hot-reloadable JavaScript plugins that execute inside an **isolated Blob Web Worker**.

## Contract
Every plugin must provide a manifest with:
- `id`: lowercase alphanumeric + hyphens (`3–41` chars)
- `name`: display name
- `version`: semver (`1.0.0`)
- `permissions`: `["compute"]` or `["compute", "format"]`
- `entryCode`: JavaScript defining `function run(input) { ... }`

## Blocked APIs (Static Guard + Runtime Shadowing)
`importScripts`, `fetch`, `XMLHttpRequest`, `WebSocket`, `indexedDB`, `localStorage`, `document`, `window`, `globalThis`, `eval`, `Function`.
Workers are forcibly terminated after **`2,500 ms`**.

## Example
```js
function run(input) {
  const words = String(input || "").trim().split(/\s+/).filter(Boolean);
  return { wordCount: words.length, uniqueCount: new Set(words.map(w => w.toLowerCase())).size };
}
```
