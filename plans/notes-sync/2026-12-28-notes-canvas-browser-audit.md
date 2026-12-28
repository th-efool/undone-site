# Notes Canvas (`@undone/canvas`) Live Browser QA & Performance Audit

**Date:** 2026-12-28  
**Target:** `/notes` (`@undone/canvas` + `@undone/notes-board` + `src/modules/notes`)  
**Tooling:** Playwright MCP (`playwright`) controlling Chromium against the local Next.js dev server (`scripts/dev.mjs`).

---

## 1. Executive Summary

Live Chromium testing of `/notes` after replacing `@excalidraw/excalidraw` with `@undone/canvas` confirmed **zero `@excalidraw` network requests or runtime references**, working drawing tools, Learning OS interactive blocks, XSS escaping, image paste persistence across hard reloads, and viewport spatial culling at 512 objects.

Five bugs were uncovered and fixed during the audit (4 from live Chromium QA and 1 phantom dependency uncovered by full `tsc --noEmit` verification). After all fixes, `npm run prebuild`, `npx vitest run packages/canvas packages/notes-board src/modules/notes` (50/50 files, 496/496 tests), `npx vitest run src/client/components/ui/__tests__/primitives.test.tsx` (1/1 file, 16/16 tests), and `npx tsc --noEmit --incremental false` all exited with code `0`.

---

## 2. Cold Boot, Console & Network Audit

- **Canvas & React Runtime:** 0 canvas or React runtime errors on `/notes`.
- **Excalidraw Removal:** 0 `@excalidraw` network requests or references observed.
- **Pre-existing Local Dev Findings (Non-Canvas):**
  - `404` on `/images/studyrooms/scenes/library.webp`
  - `503` on `/api/personal-workspace/github/status` (expected when GitHub App environment variables are unset)
  - `500` on `/api/auth/session` and `/auth` (local Postgres offline, plus empty `node_modules/mongoose` and `node_modules/pg` directories on disk that were repaired via `npm install`)
  - Next.js dev-mode CSS preload warnings (`not-found.css`, `error.css`, `loading.css`)

---

## 3. Bugs Found & Fixed

| # | Severity | Symptom | Root Cause | Fix & Commit | Live Verification |
| --- | --- | --- | --- | --- | --- |
| 1 | Critical | Canvas world DOM (`[data-canvas-world="true"]`) stayed empty (`worldChildCount: 0`) in Next.js dev mode while `SelectionOverlay` rendered | React 19 StrictMode simulated unmount ran `controller.destroy()`, unsubscribing `SpatialIndex` from `store` | Added `reconnect()` to `CanvasController` (`packages/canvas/src/react/tools.ts`) and called `controller.reconnect()` in `CanvasView.tsx` `useEffect` (`66a710d5`) | Re-verified in Chromium: shapes, connectors, ink, and frames render on `/notes` |
| 2 | High | Creating a text box with the Text (`T`) tool immediately lost focus before typing | `mousedown` on `[data-canvas-root="true"]` (`tabIndex={0}`) fired after `pointerDown`, stealing focus from the newly mounted `<textarea>` and triggering `onBlur` -> `onExitEdit()` | Added `AutoFocusTextarea` (`requestAnimationFrame` focus + `onMouseDown` `stopPropagation()`) in `packages/canvas/src/react/ObjectLayer.tsx` and `justEnteredEditRef` + `onMouseDown` `preventDefault()` guard in `CanvasView.tsx` (`66a710d5`) | Re-verified in Chromium: `activeTag: "TEXTAREA"`, `typedTexts: ["Typed Text Works"]` |
| 3 | Medium | `.blockBar` risked horizontal overflow on narrow mobile viewports | `.blockBar` lacked `flex-wrap: wrap` and `max-width: calc(100% - 24px)` in `packages/notes-board/src/NotesCanvas/NotesCanvas.module.css` | Added `flex-wrap: wrap` and `max-width: calc(100% - 24px)` (`66a710d5`) | Re-verified at `390×844`: zero right-edge overflow and zero overlap with `.toolbar` |
| 4 | Low | Dev server launcher did not pre-check `@undone/canvas` build output | `scripts/dev.mjs` checked `packages/notes-board/dist/index.js` and `packages/interaction-builder/dist/index.js`, omitting `packages/canvas/dist/index.js` | Added `packages/canvas/dist/index.js` prebuild check in `scripts/dev.mjs` (`66a710d5`) | Verified `npm run prebuild` builds `@undone/canvas` before `@undone/notes-board` |
| 5 | High | `npx tsc --noEmit --incremental false` failed on `Popover.tsx` and `primitives.test.tsx` after Excalidraw removal | `src/client/components/ui/Popover/Popover.tsx` relied on `@radix-ui/react-popover` being hoisted transitively from `@excalidraw/excalidraw` | Declared `@radix-ui/react-popover` directly in `package.json` / `package-lock.json` (`1fccb555`) | `npx tsc --noEmit --incremental false` exited `0`; `primitives.test.tsx` passed `16/16` |

---

## 4. Feature & Interaction Matrix (Live Chromium)

| Area | Tested Flow | Observed Result |
| --- | --- | --- |
| Drawing Tools & Geometry | Rect (`R`), Ellipse (`E`), Diamond (`D`), Bound Arrow (`A`), Line (`L`), Pen (`P`), Frame (`F`), Text (`T`), Select (`V`) | All rendered cleanly (`countsAfterDraw: { shape: 3, connector: 2, ink: 1, frame: 1, text: 1 }`) |
| Manipulation & History | Resize handle (`[data-resize-handle="se"]`), `Ctrl+D`, `Delete`, `Ctrl+Z` | Resize, duplicate, delete, and undo all operated as expected |
| Viewport & Styling | Color swatch, sketch mode, grid mode, zoom (`125%` -> reset) | Visual modes and zoom controls updated canvas state cleanly |
| Host Shortcut Isolation | Host keys (`n`, `o`, `/`, `[`) | Ignored by canvas keybindings; no unintended tool switches |
| Learning OS Blocks | Flashcard flip + mastery cycle; Mini-Kanban task add | `flippedVisible: true`; `taskAdded: true` |
| Security (XSS) | Text/block payload `<img src=x onerror="window.__xss=1">` | Safely escaped (`xssTriggered: false`) |
| Media & Persistence | Synthetic GIF paste (`data:image/gif`) + hard `page.reload()` | `beforeReloadCount: 14`, `afterReloadCount: 14`, `afterReloadGifPreserved: true` |

---

## 5. Performance, Spatial Culling & Mobile Layout

### 512-Object Stress Test & Culling
- **Objects at Origin:** `totalRenderedAtOrigin: 512`
- **Offscreen Culling:** Panning away from the 512 objects reduced rendered DOM nodes to `culledRenderedCount: 0` via `SpatialIndex`.
- **45-Frame `requestAnimationFrame` Wheel-Pan Benchmark:**
  - Average frame time: `19.43ms` (`51.5 FPS`)
  - P95 frame time: `45.8ms`
  - Max frame time: `75.4ms`
  - Long tasks: `2`
  - Heap delta: `11026 KB`

### Mobile Layout (`390×844`)
- `mobileBlockBar`: `{ x: 12, y: 69, width: 366, height: 68 }`
- `mobileToolbar`: `{ x: 97.5, y: 594, width: 195, height: 234 }`
- `blockBarRightOverflow`: `false`
- `toolbarRightOverflow`: `false`
- `overlap`: `false`

---

## 6. Final Automated Verification

All checks ran after the final code/dependency fixes (`1fccb555`, `66a710d5`):

1. `npm run prebuild` — **Exited `0`** (`@undone/canvas`, `@undone/notes-board`, `interaction-builder` all built).
2. `npx vitest run packages/canvas packages/notes-board src/modules/notes` — **50/50 test files passed, 496/496 tests passed** (including `src/modules/notes/server/sharing/__tests__/sharing.test.ts` after repairing `node_modules/{mongoose,pg}`).
3. `npx vitest run src/client/components/ui/__tests__/primitives.test.tsx` — **1/1 test file passed, 16/16 tests passed**.
4. `npx tsc --noEmit --incremental false` — **Exited `0`** (zero TypeScript errors).
