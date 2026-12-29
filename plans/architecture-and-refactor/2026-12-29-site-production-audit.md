# Undone Site-Wide Production & Config Audit (`www.undone.one`)

**Date:** 2026-12-29  
**Scope:** Live production site (`https://www.undone.one`) across Desktop (`1440×900`) and Mobile (`375×667`), plus static build/package/Next.js config inspection in `d:\ThisPC\Documents\Undone\undone-site`.

---

## 1. Executive Summary

| Severity | Count | Summary |
| --- | --- | --- |
| **Critical** | 1 | `tsconfig.json` mapped `@undone/notes-board*` to `.d.ts` files -> Turbopack emitted `export default void 0` (`React #306`) when opening any Canvas or Kanban note (**Fixed in `tsconfig.json`**) |
| **High** | 2 | `next.config.ts` sets `typescript.ignoreBuildErrors: true`; `scripts/verify-vercel.mjs` runs `next build` without a `next start` smoke test |
| **Medium** | 4 | `/images/studyrooms/scenes/library.webp` returns `404` on `/notes`; `/api/personal-workspace/github/status` returns `401` for signed-out guests on `/notes`; `packages/interaction-builder` depends on `zod@^3.24.0` vs root `zod@^4.4.3`; `package.json` references external relative `file:../domshift/packages/cli` |
| **Low** | 4 | Missing `"default"` export condition in `packages/canvas` and `packages/notes-mcp`; `optimizePackageImports` omits `@radix-ui/react-popover`; `lucide-react` version drift (`^1.27.0` vs `^1.28.0`); unused `<link rel="preload">` console warnings |

---

## 2. Critical Issues

### C1. `@undone/notes-board` `.d.ts` Path Mapping -> `Minified React error #306` (Fixed)
- **Where:** `tsconfig.json` lines 31–33; manifested on `https://www.undone.one/notes` when opening any Canvas or Kanban note.
- **Evidence from live production chunks:**
  - `https://www.undone.one/_next/static/chunks/31aq09q_3ju_x.js` (`CanvasEditorWrapper`, 193 bytes): `t.s(["default",0,void 0])`
  - `https://www.undone.one/_next/static/chunks/1vbp9ghn0s29n.js` (`KanbanEditorWrapper`, 192 bytes): `t.s(["default",0,void 0])`
- **Root Cause:** `tsconfig.json` mapped `@undone/notes-board`, `@undone/notes-board/canvas`, and `@undone/notes-board/kanban` to `./packages/notes-board/dist/*.d.ts` instead of `.js`. Next.js 16 Turbopack followed `tsconfig.json` `paths` during production builds, stripped all TypeScript declarations, and bundled `export default undefined`.
- **Fix Applied:** Removed `@undone/notes-board*` overrides from `tsconfig.json` `paths` so `tsc` uses `dist/*.d.ts` and Turbopack uses `dist/*.js` via `package.json` `exports`. Needs `npm run prebuild && npm run build`, commit, push, and deploy.

---

## 3. High Issues

### H1. `next.config.ts` Ignores TypeScript Build Errors (`ignoreBuildErrors: true`) (Fixed)
- **Where:** `next.config.ts` line 15–17.
- **Impact:** Vercel `next build` will not fail on Next.js app type errors if someone pushes without running `npm run verify:vercel` manually.
- **Fix Applied:** Removed `typescript.ignoreBuildErrors: true` from `next.config.ts` so `next build` enforces TypeScript checks on Vercel.

### H2. `scripts/verify-vercel.mjs` Lacks a `void 0` Chunk Guard (Fixed)
- **Where:** `scripts/verify-vercel.mjs`.
- **Impact:** `verify:vercel` previously passed even when `CanvasEditorWrapper` and `KanbanEditorWrapper` compiled to `export default void 0`.
- **Fix Applied:** Added post-build `.next/static/chunks/*.js` scan in `scripts/verify-vercel.mjs` to fail the build if any chunk < 350 bytes emits `t.s(["default",0,void 0])`.

---

## 4. Medium Issues

### M1. Missing Asset `404` on `/notes`: `/images/studyrooms/scenes/library.webp` (Fixed)
- **Where:** Observed on `https://www.undone.one/notes` on both Desktop (`1440×900`) and Mobile (`375×667`).
- **Impact:** Console `Failed to load resource: the server responded with a status of 404 ()` on every `/notes` load. Either restore `public/images/studyrooms/scenes/library.webp` or remove the stale preload/reference.
- **Fix Applied:** Updated `src/modules/notes/client/notes/desktop/Library.module.css` (`.welcome::before`) from `/images/studyrooms/scenes/library.webp` to `/images/studyrooms/library.webp`.

### M2. Unauthenticated `401` Console Noise on `/notes`: `/api/personal-workspace/github/status` (Fixed)
- **Where:** `src/modules/notes/client/notes/components/WorkspaceSyncControl.tsx` (`fetchStatus`).
- **Impact:** Even on guest `/notes` visits, the client polled `/api/personal-workspace/github/status` and logged a `401` resource error in DevTools Console.
- **Fix Applied:** Guarded `fetchStatus` to return `{ connected: false }` without fetching when `!userId && process.env.NODE_ENV === 'production'`.

### M3. `zod` Major Version Split (`^3.24.0` vs `^4.4.3`) (Tracked in submodule)
- **Where:** `packages/interaction-builder/package.json` (`"zod": "^3.24.0"`) vs root `package.json` and `packages/notes-mcp/package.json` (`"zod": "^4.4.3"`).
- **Impact:** Risks duplicate Zod bundles or subtle schema type mismatches when sharing types across workspaces.
- **Note:** `packages/interaction-builder` is a separate Git submodule; upgrade `zod` there rather than dirtying the submodule pointer locally.

### M4. External Relative `file:../domshift/packages/cli` in `devDependencies` (Fixed)
- **Where:** `package.json` line 102 (`"@agrimsinghx/domshift": "file:../domshift/packages/cli"`).
- **Impact:** Fresh clones or CI environments without a sibling `../domshift` checkout can fail `npm install` or `npm ci` if lockfile resolution checks that local path.
- **Fix Applied:** Removed `@agrimsinghx/domshift` (`file:../domshift/packages/cli`) from `package.json` and `package-lock.json`; `scripts/dev.mjs` still uses `../domshift` if present locally and falls back to `npx`.

---

## 5. Low Issues

### L1. Missing `"default"` Export Condition in `packages/canvas` & `packages/notes-mcp` (Fixed)
- **Where:** `packages/canvas/package.json` (`exports`), `packages/notes-mcp/package.json` (`exports`).
- **Fix Applied:** Added `"default"` export conditions alongside `"import"` in every subpath export.

### L2. `optimizePackageImports` Missing `@radix-ui/react-popover` (Fixed)
- **Where:** `next.config.ts` (`experimental.optimizePackageImports`).
- **Fix Applied:** Added `'@radix-ui/react-popover'` alongside `@radix-ui/react-dialog` and `@radix-ui/react-tooltip`.

### L3. `lucide-react` Minor Version Drift (Fixed)
- **Where:** `packages/notes-board/package.json` (`^1.27.0` -> `^1.28.0`, matching root `package.json`).

### L4. Unused `<link rel="preload">` Warnings on `/notes` (Fixed)
- **Where:** Observed in DevTools Console on `https://www.undone.one/notes` (5 preload warnings: `The resource <URL> was preloaded using link preload but not used within a few seconds from the window's load event`).
- **Fix Applied:** Set `preload: false` on `Geist` and `Playfair_Display` in `src/app/layout.tsx` (keeping `Manrope` preloaded as the primary UI font).

---

## 6. Live Production Route Matrix (`https://www.undone.one`)

Tested on **2026-12-29** in Chromium (signed-out guest context):

| Viewport | Route | Final URL | HTTP | Broken `<img>` | Overflow X | Console / Network Issues |
| --- | --- | --- | --- | --- | --- | --- |
| Desktop `1440×900` | `/` | `/` | 200 | 0 | No (`1440/1440`) | None |
| Desktop `1440×900` | `/home` | `/auth?returnTo=%2Fhome` | 200 | 0 | No (`1440/1440`) | Auth redirect clean |
| Desktop `1440×900` | `/explore` | `/auth?returnTo=%2Fexplore` | 200 | 0 | No (`1440/1440`) | Auth redirect clean |
| Desktop `1440×900` | `/play` | `/auth?returnTo=%2Fplay` | 200 | 0 | No (`1440/1440`) | Auth redirect clean |
| Desktop `1440×900` | `/social` | `/auth?returnTo=%2Fsocial` | 200 | 0 | No (`1440/1440`) | Auth redirect clean |
| Desktop `1440×900` | `/notes` | `/notes` | 200 | 0 | No (`1440/1440`) | `404` `library.webp`, `401` `github/status`; **opening any note crashes with `React #306` (`C1`)** |
| Desktop `1440×900` | `/quest/start` | `/auth?returnTo=%2Fquest%2Fstart` | 200 | 0 | No (`1440/1440`) | Auth redirect clean |
| Desktop `1440×900` | `/auth` | `/auth` | 200 | 0 | No (`1440/1440`) | None |
| Mobile `375×667` | `/` | `/` | 200 | 0 | No (`375/375`) | None |
| Mobile `375×667` | `/home` | `/auth?returnTo=%2Fhome` | 200 | 0 | No (`375/375`) | Auth redirect clean |
| Mobile `375×667` | `/explore` | `/auth?returnTo=%2Fexplore` | 200 | 0 | No (`375/375`) | Auth redirect clean |
| Mobile `375×667` | `/play` | `/auth?returnTo=%2Fplay` | 200 | 0 | No (`375/375`) | Auth redirect clean |
| Mobile `375×667` | `/social` | `/auth?returnTo=%2Fsocial` | 200 | 0 | No (`375/375`) | Auth redirect clean |
| Mobile `375×667` | `/notes` | `/notes` | 200 | 0 | No (`375/375`) | `404` `library.webp`, `401` `github/status`; **opening any note crashes with `React #306` (`C1`)** |
| Mobile `375×667` | `/quest/start` | `/auth?returnTo=%2Fquest%2Fstart` | 200 | 0 | No (`375/375`) | Auth redirect clean |
| Mobile `375×667` | `/auth` | `/auth` | 200 | 0 | No (`375/375`) | None |
