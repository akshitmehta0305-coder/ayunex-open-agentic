# Developer Guide — AYUNEX 5.0

## Folder Structure
- `public/` — Open Agentic Web manifests, A2A card, `llms.txt`, PWA manifest, Service Worker.
- `src/types/` — Shared TypeScript interfaces.
- `src/core/` — Pure, testable runtime engines (`security`, `storage`, `memory`, `modelRouter`, `openAgentic`, `tools`, `plugins`, `agents`, `pwa`).
- `src/components/` — Lazy-loaded React UI views.
- `tests/` — Vitest unit & integration suites.
- `docs/` & `devpost/` — Technical docs and submission package.

## Scripts
- `npm run dev` — Local Vite dev server (`http://127.0.0.1:5173`).
- `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`).
- `npm run build` — Production build with manual vendor chunking.
- `npm test` — Execute all automated Vitest suites.

## Performance Notes (8 GB RAM / Dual-Core i3)
- Secondary views load via `React.lazy` + `Suspense`.
- Vectors use compact sparse term-frequency maps instead of large dense float arrays.
- Ollama requests cap `num_ctx=2048` and `maxTokens=512` in low-memory mode.
