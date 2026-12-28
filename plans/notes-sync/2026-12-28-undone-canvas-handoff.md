# `@undone/canvas` — Native Open-Source Canvas Engine & Zero-Breakage Excalidraw Replacement Handoff

> **Artifact type:** `IdiotHandOffGuide` (execution-ready implementation handoff; **do not** apply changes unless the user asks to execute).  
> **Destination:** `plans/notes-sync/2026-12-28-undone-canvas-handoff.md` (placed under `plans/<genre>/` per `AGENTS.md`).

---

## Concept, Architecture & 5-Phase Build/Integration Blueprint

### 1. Why Replace Excalidraw with `@undone/canvas` (MIT)
Excalidraw is a pure Canvas 2D sketching app. Undone's learning workspace is **~70% interactive spatial knowledge blocks** (lesson captures, playable video/audio, Markdown/LaTeX/code, flashcards, links) and **~30% freehand sketching & connectors**. Fighting Excalidraw forced parallel DOM overlays (`MediaOverlay.tsx`), scratch `<canvas>` `measureText` hard-wrapping (`blocks.ts`), capture-phase event hijacking, 400 ms polling loops, and 50-key `appState` sanitizers.

`@undone/canvas` is a standalone, **MIT-licensed**, framework-free core package (`packages/canvas`) that inverts the architecture:
- **First-class `block` objects:** `type: 'block'` (`blockType` + `props`) renders as real React components in the same world coordinate space and fractional-`z` paint order as ink, shapes, and connectors.
- **Pure invertible `Op` algebra:** Every mutation is a list of ops (`put`, `patch`, `remove`, `putAsset`, `removeAsset`, `page`). `applyOps(doc, ops)` is pure and returns `{ doc, applied, inverse }`, so local undo/redo, drag coalescing (`history: 'merge'`), non-history external writes (`origin: 'remote'` for lesson captures and GitHub/multi-tab sync), per-object cross-device merge, and future `/studyroom` collaboration all use one mechanism.
- **Zero volatile view state in `CanvasDoc`:** Camera (`scrollX`, `scrollY`, `zoom`), hover, and selection live outside the document, eliminating idle GitHub sync loops.
- **Strict 4-layer DAG enforced by tests:**
  - `core/` (no dependencies, no DOM, no host concepts)
  - `import-excalidraw/` (depends on `core/` only)
  - `react/` (Phase 2 — depends on `core/` only)
  - `blocks/` (Phase 3 — depends on `core/` only)
  `boundaries.test.ts` fails if any file imports outside the package, omits `.js` ESM extensions, or violates layer direction.

### 2. Five-Phase Build & Zero-Breakage Integration Plan

| Phase | Scope | Live App Impact |
| :--- | :--- | :--- |
| **Phase 1 (This Handoff)** | `@undone/canvas` foundation (`core` + `import-excalidraw` + 56 tests + monorepo `prebuild`/`tsconfig`/`vitest` wiring + `MEMORY` updates) | **Zero risk.** Live `/notes` continues running Excalidraw untouched. |
| **Phase 2 (`@undone/canvas/react`)** | Camera rig (wheel-to-cursor, trackpad, right-click drag, space+drag, Capacitor Android pinch-zoom), world-space `dots`/`lines`/`none` grid, viewport-culled SVG/Canvas2D layer (`perfect-freehand` ink + optional `roughjs` sketch mode + magnetic port-bound connectors) + viewport-culled React DOM layer, selection/marquee/8-handle resize/rotate/snap guides, shortcut scoping (never stealing `N`/`Shift+N`/`O`/`/`), PNG/SVG export. | Still isolated in `packages/canvas`. |
| **Phase 3 (`@undone/canvas/blocks`)** | `BlockRegistry` (`registerBlock`), pointer/focus isolation (single-click selects/drags card, double-click/`Enter` edits inside card), semantic `docToPlainText` / `docToMarkdown`, pure-SVG `docToThumbnailSvg`. | Still isolated in `packages/canvas`. |
| **Phase 4 (Zero-Breakage Cutover)** | Dual-version schema (`schemaVersion: 1 \| 2`) in `contracts.ts` and `canvas.adapter.ts`; native Undone blocks (`undone:markdown`, `undone:media`, `undone:capture`, `undone:frame`) in `packages/notes-board`; feature-flagged rollout (`NEXT_PUBLIC_UNDONE_CANVAS_V2`); lazy `fromExcalidraw()` upgrade on open keeping v1 backup in IndexedDB; update `NotePreview.tsx`, `noteCopy.ts`, `/notes/s/<id>`, and per-object GitHub sync merge; then delete `@excalidraw/excalidraw`, `ExcalidrawWrapper.tsx`, `MediaOverlay.tsx`, `excalidraw.css`, and `src/types/excalidraw.d.ts`. | Seamless migration; every existing note survives intact. |
| **Phase 5 (Learning OS)** | `undone:chunk` playable micro-lesson block, `undone:flashcard` active-recall card synced to 12D feed vectors, `undone:kanban` inline mini-board, `[[note]]` backlinks & notebook graph, selection-aware AI synthesis emitting `Op[]`, and `/studyroom` multiplayer over Centrifugo. | Pure additive block plugins. |

---

## A. Execution contract

- **Requested outcome:** Land Phase 1 (`@undone/canvas` foundation package in `packages/canvas`, monorepo wiring in `package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.mts`, and `MEMORY/` updates) without modifying live Excalidraw or `src/modules/notes`.
- **Repository root:** `d:\ThisPC\Documents\SideQuestHQ\undone-site`
- **OS & Shell:** Windows, **Windows PowerShell 5.1** (`powershell`). Do **not** use `&&` or `||` in PowerShell commands; run commands separately or use `;` and check `$LASTEXITCODE`.
- **Observed baseline:**
  - Branch: `master`
  - Commit: `9329160dbe73353cf145bda562990b6dfc2503ec`
  - Runtime: Node `v24.14.1` (`>=24 <25`), npm `11.11.0`
  - Existing untracked file to preserve untouched: `plans/feed-and-home/2026-12-24-trailer-brief.md`
- **Readiness:** `READY`
- **Required environment variables / secrets:** None.
- **External side effects:** None (do not run `git commit`, `git push`, or `npm publish`).

### Operational sequence
1. Verify the stated baseline (`git status --short`, `node -v`, `npm -v`) before editing.
2. Apply steps `S1` through `S25` in exact order using the supplied payloads verbatim.
3. Run verification checks `V1` through `V8` and compare results to expected outcomes.
4. Report changed files, actual check outputs, and any unresolved blockers.

### Failure / resume rules
- If any edit target is missing or its exact anchor block does not match, **stop** dependent steps and report the file path and mismatch.
- If resuming a partially applied run, verify each step's postcondition in order and resume at the first unapplied step.
- On an unfamiliar failure, report the exact command, exit code, error text, and failing step ID.

---

## B. Requirements and acceptance map

| Req ID | Observable behavior | Implementing steps | Verification IDs |
| :--- | :--- | :--- | :--- |
| `R1` | Standalone MIT package `@undone/canvas` exists at `packages/canvas` with `package.json`, `tsconfig.json`, `tsconfig.build.json`, `.gitignore`, `LICENSE`, `README.md`. | `S1`–`S6` | `V1`, `V2`, `V3` |
| `R2` | Framework-free `core/` layer defines `CanvasDoc` (`schemaVersion: 2`), 7 typed object kinds (`shape`, `ink`, `connector`, `text`, `media`, `frame`, `block`), `Asset`, `Page`, and `emptyDoc()`. | `S7`, `S14` | `V1`, `V3`, `V4` |
| `R3` | Pure invertible `Op` engine (`put`, `patch`, `remove`, `putAsset`, `removeAsset`, `page`) returns `{ doc, applied, inverse }` without mutating input. | `S8` | `V4` |
| `R4` | `createStore` manages undo/redo history, drag coalescing (`history: 'merge'`), non-history external ops (`origin: 'remote'`), `load()`, and `subscribe()`. | `S9` | `V4` |
| `R5` | Pure geometry (`boundsOf`, `intersects`, `contains`, `containsPoint`, `unionOf`), `SpatialIndex` (grid culling + oversized fallback), and fractional `z` paint-order helpers (`paintOrder`, `zBetween`, `zOnTop`, `normalizeZ`). | `S10`, `S11`, `S12` | `V4` |
| `R6` | `parseCanvasDoc` validates untrusted JSON documents and rejects malformed objects/assets/page grids with descriptive errors. | `S13` | `V4` |
| `R7` | `fromExcalidraw` converts Excalidraw scenes to `CanvasDoc` v2 preserving ids, bound labels, frame `parentId`, pressure ink, bindings, assets, and `meta`, plus skip report. | `S15`, `S16` | `V3`, `V4` |
| `R8` | Unit tests (`ops`, `store`, `space`, `validate`, `fromExcalidraw`) and layer-boundary enforcement (`boundaries.test.ts`) pass (6 files, 56 tests). | `S17`–`S23` | `V4` |
| `R9` | Monorepo wiring integrates `@undone/canvas` into `package.json` (`build:canvas`, `prebuild`, dependency), `package-lock.json`, `tsconfig.json`, and `vitest.config.mts`. | `S24` | `V6`, `V7` |
| `R10` | Project memory (`MEMORY/02_ARCHITECTURE.md`, `MEMORY/05_BUILD_TEST_AND_GOTCHAS.md`, `MEMORY/06_STATUS_AND_CHANGELOG.md`, `MEMORY/archive/CHANGELOG_ARCHIVE.md`) updated within hygiene budgets. | `S25` | `V8` |
| `R11` | Existing `src/modules/notes` and Excalidraw integration remain completely untouched and passing. | All (`S1`–`S25`) | `V5`, `V8` |

### Deferred roadmap requirements (out of scope for this handoff)
- `D1` (Phase 2): `@undone/canvas/react` viewport, pan/zoom, grid, ink/shape/connector tools, selection, PNG/SVG export.
- `D2` (Phase 3): `@undone/canvas/blocks` `BlockRegistry`, focus/edit isolation, Markdown/SVG thumbnail export.
- `D3` (Phase 4): Host cutover in `packages/notes-board` & `src/modules/notes`, lazy v1→v2 upgrade, removal of `@excalidraw/excalidraw`.
- `D4` (Phase 5): Learning OS blocks (`undone:chunk`, `undone:flashcard`, `undone:kanban`, backlinks, AI ops, Centrifugo multiplayer).

---

## C. File-change manifest

| Path | Operation | Step | Notes |
| :--- | :--- | :--- | :--- |
| `packages/canvas/package.json` | Create | `S1` | Package manifest & subpath exports |
| `packages/canvas/tsconfig.json` | Create | `S2` | Strict TS config (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`) |
| `packages/canvas/tsconfig.build.json` | Create | `S3` | Declaration + JS emit config |
| `packages/canvas/.gitignore` | Create | `S4` | Ignores `dist/`, `node_modules/`, `*.tsbuildinfo` |
| `packages/canvas/LICENSE` | Create | `S5` | MIT license |
| `packages/canvas/README.md` | Create | `S6` | Public package documentation |
| `packages/canvas/src/core/types.ts` | Create | `S7` | Document & object types |
| `packages/canvas/src/core/ops.ts` | Create | `S8` | Invertible op reducer |
| `packages/canvas/src/core/store.ts` | Create | `S9` | Store with undo/redo & origins |
| `packages/canvas/src/core/geometry.ts` | Create | `S10` | Box & rotation math |
| `packages/canvas/src/core/spatial.ts` | Create | `S11` | Uniform grid spatial index |
| `packages/canvas/src/core/order.ts` | Create | `S12` | Paint order & fractional `z` |
| `packages/canvas/src/core/validate.ts` | Create | `S13` | Runtime JSON validator |
| `packages/canvas/src/core/index.ts` | Create | `S14` | Core barrel export |
| `packages/canvas/src/import-excalidraw/index.ts` | Create | `S15` | One-way Excalidraw importer |
| `packages/canvas/src/index.ts` | Create | `S16` | Package root barrel export |
| `packages/canvas/src/core/__tests__/fixtures.ts` | Create | `S17` | Shared test helper |
| `packages/canvas/src/core/__tests__/ops.test.ts` | Create | `S18` | Op & inverse tests |
| `packages/canvas/src/core/__tests__/store.test.ts` | Create | `S19` | Store, undo/redo, origin tests |
| `packages/canvas/src/core/__tests__/space.test.ts` | Create | `S20` | Geometry, spatial index, paint order tests |
| `packages/canvas/src/core/__tests__/validate.test.ts` | Create | `S21` | Validator tests |
| `packages/canvas/src/import-excalidraw/__tests__/fromExcalidraw.test.ts` | Create | `S22` | Excalidraw importer tests |
| `packages/canvas/src/__tests__/boundaries.test.ts` | Create | `S23` | Package isolation & layer DAG tests |
| `package.json` | Modify | `S24` | Add `build:canvas`, update `prebuild`, add `@undone/canvas` |
| `package-lock.json` | Modify (generated) | `S24` | Regenerated via `npm install --package-lock-only --ignore-scripts` |
| `tsconfig.json` | Modify | `S24` | Add `@undone/canvas` path mappings |
| `vitest.config.mts` | Modify | `S24` | Add `@undone/canvas` Vite test aliases |
| `MEMORY/02_ARCHITECTURE.md` | Modify | `S25` | Register `packages/canvas` |
| `MEMORY/05_BUILD_TEST_AND_GOTCHAS.md` | Modify | `S25` | Note `packages/canvas` in `prebuild` |
| `MEMORY/06_STATUS_AND_CHANGELOG.md` | Modify | `S25` | Append 1 changelog line & cap at 30 entries |
| `MEMORY/archive/CHANGELOG_ARCHIVE.md` | Modify | `S25` | Receive rotated overflow changelog entries |
| `packages/canvas/dist/**` | Generated | `V2`, `V6` | Gitignored build output (`.js`, `.d.ts`, `.map`) |

---

## D. Ordered implementation steps

### S1 — Create `packages/canvas/package.json`
- **Prerequisites:** None. Target must not already exist.
- **Target:** `packages/canvas/package.json`
- **Action:** Create.

```json
{
  "name": "@undone/canvas",
  "version": "0.1.0",
  "description": "A local-first infinite canvas engine: typed objects, invertible ops, undo/redo, spatial index. Framework-free core.",
  "license": "MIT",
  "private": true,
  "type": "module",
  "sideEffects": false,
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    },
    "./core": {
      "types": "./dist/core/index.d.ts",
      "import": "./dist/core/index.js"
    },
    "./import-excalidraw": {
      "types": "./dist/import-excalidraw/index.d.ts",
      "import": "./dist/import-excalidraw/index.js"
    }
  },
  "files": [
    "dist",
    "README.md",
    "LICENSE"
  ],
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "typecheck": "tsc -p tsconfig.json"
  },
  "engines": {
    "node": ">=20"
  }
}
```
- **Postcondition:** `packages/canvas/package.json` exists with valid JSON and subpath exports `.`, `./core`, `./import-excalidraw`.

### S2 — Create `packages/canvas/tsconfig.json`
- **Prerequisites:** `S1`. Target must not already exist.
- **Target:** `packages/canvas/tsconfig.json`
- **Action:** Create.

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022"],
    "types": ["node"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src/**/*"]
}
```
- **Postcondition:** `packages/canvas/tsconfig.json` exists.

### S3 — Create `packages/canvas/tsconfig.build.json`
- **Prerequisites:** `S2`. Target must not already exist.
- **Target:** `packages/canvas/tsconfig.build.json`
- **Action:** Create.

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "types": [],
    "noEmit": false,
    "rootDir": "src",
    "outDir": "dist",
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src/**/*"],
  "exclude": ["src/**/__tests__/**", "src/**/*.test.ts"]
}
```
- **Postcondition:** `packages/canvas/tsconfig.build.json` exists.

### S4 — Create `packages/canvas/.gitignore`
- **Prerequisites:** `S1`. Target must not already exist.
- **Target:** `packages/canvas/.gitignore`
- **Action:** Create.

```gitignore
dist/
node_modules/
*.tsbuildinfo
```
- **Postcondition:** `packages/canvas/.gitignore` exists.

### S5 — Create `packages/canvas/LICENSE`
- **Prerequisites:** `S1`. Target must not already exist.
- **Target:** `packages/canvas/LICENSE`
- **Action:** Create.

```text
MIT License

Copyright (c) 2026 Undone contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
- **Postcondition:** `packages/canvas/LICENSE` exists.

### S6 — Create `packages/canvas/README.md`
- **Prerequisites:** `S1`. Target must not already exist.
- **Target:** `packages/canvas/README.md`
- **Action:** Create.

````markdown
# Undone Canvas

A local-first infinite canvas engine for notes that mix drawing with real, interactive content.

Most whiteboard libraries are a drawing app with a plugin hole. Undone Canvas starts from the other end:
a small, typed document model where a sketch stroke, a sticky label, a picture and a live React component
are all just objects on the same page, changed only through invertible operations.

> Status: **0.1, foundation**. The framework-free core and the Excalidraw importer are done and tested.
> The React renderer, tools and block registry come next (see Roadmap). The API may change before 1.0.

## Why

- **Blocks are first-class.** `block` objects carry a `blockType` and `props`; a host renders them with its
  own components. No overlays, no fake image elements, no polling.
- **Every change is an op.** `put`, `patch`, `remove`, `putAsset`, `removeAsset`, `page`. Applying ops is pure
  and returns the ops that undo them, so undo/redo, sync, multi-tab and collaboration use one mechanism.
- **Local-first friendly.** Documents are plain JSON with stable ids and no volatile view state, so
  fingerprints only change when content changes.
- **No dependencies in the core.** It runs in browsers, workers, Node and tests.

## Install

Not on npm yet. Inside the Undone repository it lives at `packages/canvas`.

## Use

```ts
import { createStore, emptyDoc, zOnTop, parseCanvasDoc } from '@undone/canvas/core';

const store = createStore(emptyDoc());

store.subscribe(({ doc, ops, origin }) => {
  if (origin !== 'remote') save(doc); // your persistence
});

store.apply([
  {
    op: 'put',
    object: {
      id: 'idea-1', type: 'shape', kind: 'rect',
      x: 0, y: 0, w: 200, h: 80, rotation: 0, z: zOnTop(store.getDoc()),
      parentId: null, locked: false, opacity: 1, meta: {},
      stroke: { color: '#e9ecef', width: 2, style: 'solid', sketch: 1 },
      fill: null, label: 'Big idea',
    },
  },
]);

// A drag: the first move starts an undo step, the rest join it.
store.apply([{ op: 'patch', id: 'idea-1', set: { x: 10 } }]);
store.apply([{ op: 'patch', id: 'idea-1', set: { x: 20 } }], { history: 'merge' });
store.undo(); // back to x = 0

// Changes from sync or other people never enter undo history.
store.apply(remoteOps, { origin: 'remote' });

// Untrusted JSON in:
const parsed = parseCanvasDoc(JSON.parse(text));
if (parsed.ok) store.load(parsed.doc);
```

### Coming from Excalidraw

```ts
import { fromExcalidraw } from '@undone/canvas/import-excalidraw';

const { doc, report } = fromExcalidraw({ elements, appState, files });
// report.skipped lists elements with no equivalent (for example laser strokes).
```

Element ids are kept. Bound text becomes the `label` of its shape or arrow, `customData`, `link` and
`groupIds` are kept in `meta`, files that are used become `assets`.

## Document model

| Type | What it is | Own fields |
| :--- | :--- | :--- |
| `shape` | rectangle, ellipse, diamond | `kind`, `stroke`, `fill`, `label` |
| `ink` | freehand stroke with pressure | `points: [x, y, pressure][]`, `stroke` |
| `connector` | line or arrow, optionally attached to objects | `points`, `start`, `end`, `stroke`, `label` |
| `text` | free text | `text`, `fontSize`, `font`, `align`, `color` |
| `media` | picture, GIF, video or sound | `assetId`, `mime`, `alt` |
| `frame` | a titled region that holds objects | `title` |
| `block` | anything the host renders | `blockType`, `props` |

Every object also has `id, x, y, w, h, rotation, z, parentId, locked, opacity, meta`.

## Layers

```
src/
  core/               types, ops, store, geometry, spatial index, paint order, validation (no deps, no DOM)
  import-excalidraw/  one-way importer (depends on core only)
  react/              renderer, camera, tools (next)
  blocks/             block registry (next)
```

A boundary test fails the build if a layer imports anything but itself and `core`, or anything outside the package.

## Roadmap

1. Foundation: core model, ops, undo, spatial index, validation, Excalidraw import. **Done.**
2. React renderer: camera, SVG/DOM layers, culling, selection, pen, shapes, arrows, text, frames, export.
3. Block registry: host components as canvas objects, with focus/edit rules and text export.
4. Collaboration helpers: op transport adapters, presence.

## Develop

From the Undone repository root:

```bash
npx vitest run packages/canvas
npm --prefix packages/canvas run typecheck
npm --prefix packages/canvas run build
```

## License

MIT
````
- **Postcondition:** `packages/canvas/README.md` exists.

### S7 — Create `packages/canvas/src/core/types.ts`
- **Prerequisites:** `S2`. Target must not already exist.
- **Target:** `packages/canvas/src/core/types.ts`
- **Action:** Create.

```ts
/**
 * The canvas document: a flat map of typed objects, a map of assets, and page settings.
 * Plain JSON. No framework, no DOM, no host app concepts.
 */

export const SCHEMA_VERSION = 2 as const;

export type Id = string;

export interface Vec {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';

export interface Stroke {
  color: string;
  width: number;
  style: StrokeStyle;
  /** 0 draws clean geometry; 1 and 2 draw a hand-drawn wobble. */
  sketch: number;
}

interface BaseObject {
  id: Id;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Radians, clockwise, around the centre of the object's box. */
  rotation: number;
  /** Paint order: larger paints on top. Equal values paint in id order. */
  z: number;
  /** The frame that holds this object, if any. */
  parentId: Id | null;
  locked: boolean;
  /** 0 to 1. */
  opacity: number;
  /** Whatever a host or importer keeps with the object. The engine never reads it. */
  meta: Record<string, unknown>;
}

export type ShapeKind = 'rect' | 'ellipse' | 'diamond';

export interface ShapeObject extends BaseObject {
  type: 'shape';
  kind: ShapeKind;
  stroke: Stroke;
  fill: string | null;
  label: string;
}

/** Relative to the object's x and y. Pressure is 0 to 1. */
export type InkPoint = [x: number, y: number, pressure: number];

export interface InkObject extends BaseObject {
  type: 'ink';
  points: InkPoint[];
  stroke: Stroke;
}

export type Arrowhead = 'none' | 'arrow' | 'triangle' | 'dot' | 'bar';

export interface Endpoint {
  /** The object this end is attached to. */
  bind: Id | null;
  head: Arrowhead;
}

export interface ConnectorObject extends BaseObject {
  type: 'connector';
  /** Relative to the object's x and y. */
  points: Array<[x: number, y: number]>;
  start: Endpoint;
  end: Endpoint;
  stroke: Stroke;
  label: string;
}

export type FontFamily = 'sans' | 'serif' | 'mono' | 'hand';
export type TextAlign = 'left' | 'center' | 'right';

export interface TextObject extends BaseObject {
  type: 'text';
  text: string;
  fontSize: number;
  font: FontFamily;
  align: TextAlign;
  color: string;
}

export interface MediaObject extends BaseObject {
  type: 'media';
  assetId: Id;
  mime: string;
  alt: string;
}

export interface FrameObject extends BaseObject {
  type: 'frame';
  title: string;
}

/** The extension point: any React (or other) component a host registers under `blockType`. */
export interface BlockObject extends BaseObject {
  type: 'block';
  blockType: string;
  props: Record<string, unknown>;
}

export type CanvasObject =
  | ShapeObject
  | InkObject
  | ConnectorObject
  | TextObject
  | MediaObject
  | FrameObject
  | BlockObject;

export type ObjectType = CanvasObject['type'];

export const OBJECT_TYPES: readonly ObjectType[] = ['shape', 'ink', 'connector', 'text', 'media', 'frame', 'block'];

export interface Asset {
  id: Id;
  mime: string;
  /** Inline data, until the host moves the bytes into its own store. */
  dataUrl?: string;
  hash?: string;
  width?: number;
  height?: number;
}

export type GridMode = 'none' | 'dots' | 'lines';

export interface Page {
  background: string;
  grid: { mode: GridMode; size: number };
}

export interface CanvasDoc {
  schemaVersion: typeof SCHEMA_VERSION;
  objects: Record<Id, CanvasObject>;
  assets: Record<Id, Asset>;
  page: Page;
}

export const DEFAULT_PAGE: Page = { background: '#000000', grid: { mode: 'dots', size: 20 } };

export function emptyDoc(page: Partial<Page> = {}): CanvasDoc {
  return { schemaVersion: SCHEMA_VERSION, objects: {}, assets: {}, page: { ...DEFAULT_PAGE, ...page } };
}
```
- **Postcondition:** `packages/canvas/src/core/types.ts` exists.

### S8 — Create `packages/canvas/src/core/ops.ts`
- **Prerequisites:** `S7`. Target must not already exist.
- **Target:** `packages/canvas/src/core/ops.ts`
- **Action:** Create.

```ts
/**
 * Every change to a document is a list of ops. Applying ops is pure and returns the ops that undo them,
 * so undo, redo, sync and remote merges all speak the same language.
 */
import type { Asset, CanvasDoc, CanvasObject, Id, Page } from './types.js';

export type Op =
  | { op: 'put'; object: CanvasObject }
  | { op: 'patch'; id: Id; set: Readonly<Record<string, unknown>> }
  | { op: 'remove'; id: Id }
  | { op: 'putAsset'; asset: Asset }
  | { op: 'removeAsset'; id: Id }
  | { op: 'page'; set: Partial<Page> };

export interface Applied {
  doc: CanvasDoc;
  /** Ops that changed something, in the order given. */
  applied: Op[];
  /** Ops that undo `applied` when applied to `doc`. */
  inverse: Op[];
}

const FIXED_KEYS = new Set(['id', 'type']);

/**
 * Applies ops in order without touching `doc`. A patch or remove whose target is missing changes nothing
 * and is left out of `applied`. A patch value of `undefined` deletes that key.
 */
export function applyOps(doc: CanvasDoc, ops: readonly Op[]): Applied {
  let objects = doc.objects;
  let assets = doc.assets;
  let page = doc.page;
  let ownObjects = false;
  let ownAssets = false;
  const writableObjects = () => {
    if (!ownObjects) {
      objects = { ...objects };
      ownObjects = true;
    }
    return objects;
  };
  const writableAssets = () => {
    if (!ownAssets) {
      assets = { ...assets };
      ownAssets = true;
    }
    return assets;
  };

  const applied: Op[] = [];
  const inverse: Op[] = [];

  for (const op of ops) {
    switch (op.op) {
      case 'put': {
        const prev = objects[op.object.id];
        writableObjects()[op.object.id] = op.object;
        inverse.push(prev ? { op: 'put', object: prev } : { op: 'remove', id: op.object.id });
        applied.push(op);
        break;
      }
      case 'patch': {
        const prev = objects[op.id] as (CanvasObject & Record<string, unknown>) | undefined;
        if (!prev) break;
        const before: Record<string, unknown> = {};
        const next: Record<string, unknown> = { ...prev };
        let changed = false;
        for (const [key, value] of Object.entries(op.set)) {
          if (FIXED_KEYS.has(key)) throw new Error(`A patch cannot change "${key}".`);
          if (Object.is(prev[key], value)) continue;
          before[key] = prev[key];
          if (value === undefined) delete next[key];
          else next[key] = value;
          changed = true;
        }
        if (!changed) break;
        writableObjects()[op.id] = next as unknown as CanvasObject;
        inverse.push({ op: 'patch', id: op.id, set: before });
        applied.push(op);
        break;
      }
      case 'remove': {
        const prev = objects[op.id];
        if (!prev) break;
        delete writableObjects()[op.id];
        inverse.push({ op: 'put', object: prev });
        applied.push(op);
        break;
      }
      case 'putAsset': {
        const prev = assets[op.asset.id];
        writableAssets()[op.asset.id] = op.asset;
        inverse.push(prev ? { op: 'putAsset', asset: prev } : { op: 'removeAsset', id: op.asset.id });
        applied.push(op);
        break;
      }
      case 'removeAsset': {
        const prev = assets[op.id];
        if (!prev) break;
        delete writableAssets()[op.id];
        inverse.push({ op: 'putAsset', asset: prev });
        applied.push(op);
        break;
      }
      case 'page': {
        const before: Partial<Page> = {};
        let changed = false;
        for (const key of Object.keys(op.set) as Array<keyof Page>) {
          if (Object.is(page[key], op.set[key])) continue;
          (before as Record<string, unknown>)[key] = page[key];
          changed = true;
        }
        if (!changed) break;
        page = { ...page, ...op.set };
        inverse.push({ op: 'page', set: before });
        applied.push(op);
        break;
      }
    }
  }

  inverse.reverse();
  if (applied.length === 0) return { doc, applied, inverse };
  return { doc: { ...doc, objects, assets, page }, applied, inverse };
}

/** Ids of the objects an op list touches. */
export function touchedIds(ops: readonly Op[]): Set<Id> {
  const ids = new Set<Id>();
  for (const op of ops) {
    if (op.op === 'put') ids.add(op.object.id);
    else if (op.op === 'patch' || op.op === 'remove') ids.add(op.id);
  }
  return ids;
}
```
- **Postcondition:** `packages/canvas/src/core/ops.ts` exists.

### S9 — Create `packages/canvas/src/core/store.ts`
- **Prerequisites:** `S8`. Target must not already exist.
- **Target:** `packages/canvas/src/core/store.ts`
- **Action:** Create.

```ts
/**
 * Holds one document, applies ops, keeps undo/redo, and tells listeners what changed and who changed it.
 * Remote changes (sync, other tabs, lesson captures) never enter the undo history.
 */
import { applyOps, type Op } from './ops.js';
import { emptyDoc, type CanvasDoc } from './types.js';

/** `local`: the person, `remote`: anyone else, `history`: undo or redo, `load`: a whole new document. */
export type Origin = 'local' | 'remote' | 'history' | 'load';

/** `push` starts a new undo step, `merge` joins the latest step (a drag), `skip` stays out of history. */
export type HistoryMode = 'push' | 'merge' | 'skip';

export interface Change {
  prev: CanvasDoc;
  doc: CanvasDoc;
  ops: readonly Op[];
  origin: Origin;
}

export interface ApplyOptions {
  origin?: Exclude<Origin, 'history' | 'load'>;
  history?: HistoryMode;
}

export interface CanvasStore {
  getDoc(): CanvasDoc;
  /** Returns the ops that changed something. Remote ops default to `history: 'skip'`. */
  apply(ops: readonly Op[], options?: ApplyOptions): Op[];
  undo(): boolean;
  redo(): boolean;
  canUndo(): boolean;
  canRedo(): boolean;
  /** Swaps in another document and clears history. */
  load(doc: CanvasDoc): void;
  subscribe(listener: (change: Change) => void): () => void;
}

interface Step {
  undo: Op[];
  redo: Op[];
}

export function createStore(initial: CanvasDoc = emptyDoc(), options: { historyLimit?: number } = {}): CanvasStore {
  const limit = Math.max(1, options.historyLimit ?? 200);
  let doc = initial;
  let undoStack: Step[] = [];
  let redoStack: Step[] = [];
  const listeners = new Set<(change: Change) => void>();

  const emit = (change: Change) => {
    for (const listener of [...listeners]) listener(change);
  };

  const run = (ops: readonly Op[], origin: Origin) => {
    const prev = doc;
    const result = applyOps(doc, ops);
    doc = result.doc;
    if (result.applied.length) emit({ prev, doc, ops: result.applied, origin });
    return result;
  };

  const record = (stack: Step[], step: Step) => {
    stack.push(step);
    if (stack.length > limit) stack.shift();
  };

  return {
    getDoc: () => doc,

    apply(ops, { origin = 'local', history = origin === 'remote' ? 'skip' : 'push' } = {}) {
      const result = run(ops, origin);
      if (!result.applied.length || history === 'skip') return result.applied;
      const top = undoStack[undoStack.length - 1];
      if (history === 'merge' && top) {
        top.undo = [...result.inverse, ...top.undo];
        top.redo = [...top.redo, ...result.applied];
      } else {
        record(undoStack, { undo: result.inverse, redo: result.applied });
      }
      redoStack = [];
      return result.applied;
    },

    undo() {
      const step = undoStack.pop();
      if (!step) return false;
      const result = run(step.undo, 'history');
      record(redoStack, { undo: step.undo, redo: result.inverse });
      return true;
    },

    redo() {
      const step = redoStack.pop();
      if (!step) return false;
      const result = run(step.redo, 'history');
      record(undoStack, { undo: result.inverse, redo: step.redo });
      return true;
    },

    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,

    load(next) {
      const prev = doc;
      doc = next;
      undoStack = [];
      redoStack = [];
      emit({ prev, doc, ops: [], origin: 'load' });
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
```
- **Postcondition:** `packages/canvas/src/core/store.ts` exists.

### S10 — Create `packages/canvas/src/core/geometry.ts`
- **Prerequisites:** `S7`. Target must not already exist.
- **Target:** `packages/canvas/src/core/geometry.ts`
- **Action:** Create.

```ts
import type { Box, CanvasObject, Vec } from './types.js';

/** The box around a list of points, each starting with x and y. */
export function pointsBox(points: ReadonlyArray<readonly number[]>): Box {
  if (points.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    const x = point[0] ?? 0;
    const y = point[1] ?? 0;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** The unrotated box an object occupies in page coordinates. Ink and connectors follow their points. */
export function localBox(object: CanvasObject): Box {
  if (object.type === 'ink' || object.type === 'connector') {
    const box = pointsBox(object.points);
    return { x: object.x + box.x, y: object.y + box.y, w: box.w, h: box.h };
  }
  return { x: object.x, y: object.y, w: object.w, h: object.h };
}

/** The axis-aligned box that contains the object after rotation. */
export function boundsOf(object: CanvasObject): Box {
  const box = localBox(object);
  if (!object.rotation) return box;
  const cos = Math.abs(Math.cos(object.rotation));
  const sin = Math.abs(Math.sin(object.rotation));
  const halfW = (box.w / 2) * cos + (box.h / 2) * sin;
  const halfH = (box.w / 2) * sin + (box.h / 2) * cos;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return { x: cx - halfW, y: cy - halfH, w: halfW * 2, h: halfH * 2 };
}

/** Touching edges count, so lines with no height can still be found. */
export function intersects(a: Box, b: Box): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

export function contains(outer: Box, inner: Box): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

export function containsPoint(box: Box, point: Vec): boolean {
  return point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
}

export function unionOf(boxes: Iterable<Box>): Box | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const box of boxes) {
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.w);
    bottom = Math.max(bottom, box.y + box.h);
  }
  return left === Infinity ? null : { x: left, y: top, w: right - left, h: bottom - top };
}
```
- **Postcondition:** `packages/canvas/src/core/geometry.ts` exists.

### S11 — Create `packages/canvas/src/core/spatial.ts`
- **Prerequisites:** `S8`, `S10`. Target must not already exist.
- **Target:** `packages/canvas/src/core/spatial.ts`
- **Action:** Create.

```ts
/**
 * A uniform grid over the page, so viewport culling and hit testing look at nearby objects only.
 */
import { boundsOf, intersects } from './geometry.js';
import { touchedIds, type Op } from './ops.js';
import type { Box, CanvasDoc, Id } from './types.js';

/** A box covering more cells than this is kept aside and checked on every query. */
const MAX_CELLS_PER_BOX = 1024;

export class SpatialIndex {
  private readonly cells = new Map<string, Set<Id>>();
  private readonly boxes = new Map<Id, Box>();
  private readonly oversized = new Set<Id>();

  constructor(readonly cellSize = 512) {}

  get size(): number {
    return this.boxes.size;
  }

  has(id: Id): boolean {
    return this.boxes.has(id);
  }

  set(id: Id, box: Box): void {
    this.delete(id);
    this.boxes.set(id, box);
    const cells = this.cellsOf(box);
    if (cells === null) {
      this.oversized.add(id);
      return;
    }
    for (const key of cells) {
      let ids = this.cells.get(key);
      if (!ids) this.cells.set(key, (ids = new Set()));
      ids.add(id);
    }
  }

  delete(id: Id): void {
    const box = this.boxes.get(id);
    if (!box) return;
    this.boxes.delete(id);
    if (this.oversized.delete(id)) return;
    for (const key of this.cellsOf(box) ?? []) {
      const ids = this.cells.get(key);
      if (!ids) continue;
      ids.delete(id);
      if (ids.size === 0) this.cells.delete(key);
    }
  }

  clear(): void {
    this.cells.clear();
    this.boxes.clear();
    this.oversized.clear();
  }

  /** Ids whose boxes touch `area`, each once, in no particular order. */
  query(area: Box): Id[] {
    const found = new Set<Id>();
    const consider = (id: Id) => {
      const box = this.boxes.get(id);
      if (box && intersects(box, area)) found.add(id);
    };
    const cells = this.cellsOf(area);
    if (cells === null) {
      for (const id of this.boxes.keys()) consider(id);
      return [...found];
    }
    for (const key of cells) for (const id of this.cells.get(key) ?? []) consider(id);
    for (const id of this.oversized) consider(id);
    return [...found];
  }

  private cellsOf(box: Box): string[] | null {
    const x0 = Math.floor(box.x / this.cellSize);
    const y0 = Math.floor(box.y / this.cellSize);
    const x1 = Math.floor((box.x + box.w) / this.cellSize);
    const y1 = Math.floor((box.y + box.h) / this.cellSize);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS_PER_BOX) return null;
    const keys: string[] = [];
    for (let i = x0; i <= x1; i += 1) for (let j = y0; j <= y1; j += 1) keys.push(`${i}:${j}`);
    return keys;
  }
}

/** Fills `index` with every object in `doc`. */
export function indexDoc(doc: CanvasDoc, index = new SpatialIndex()): SpatialIndex {
  index.clear();
  for (const object of Object.values(doc.objects)) index.set(object.id, boundsOf(object));
  return index;
}

/** Brings `index` up to date after `ops` produced `doc`. */
export function updateIndex(index: SpatialIndex, doc: CanvasDoc, ops: readonly Op[]): void {
  for (const id of touchedIds(ops)) {
    const object = doc.objects[id];
    if (object) index.set(id, boundsOf(object));
    else index.delete(id);
  }
}
```
- **Postcondition:** `packages/canvas/src/core/spatial.ts` exists.

### S12 — Create `packages/canvas/src/core/order.ts`
- **Prerequisites:** `S8`. Target must not already exist.
- **Target:** `packages/canvas/src/core/order.ts`
- **Action:** Create.

```ts
import type { Op } from './ops.js';
import type { CanvasDoc, CanvasObject } from './types.js';

const byPaint = (a: CanvasObject, b: CanvasObject) => a.z - b.z || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Objects bottom to top. */
export function paintOrder(doc: CanvasDoc): CanvasObject[] {
  return Object.values(doc.objects).sort(byPaint);
}

/** A z value between two neighbours; either may be missing. */
export function zBetween(below?: number, above?: number): number {
  if (below === undefined && above === undefined) return 1;
  if (below === undefined) return (above as number) - 1;
  if (above === undefined) return below + 1;
  return (below + above) / 2;
}

/** A z value above everything in the document. */
export function zOnTop(doc: CanvasDoc): number {
  let top = 0;
  for (const object of Object.values(doc.objects)) top = Math.max(top, object.z);
  return top + 1;
}

/** Patches that renumber z as 1, 2, 3… in paint order, for when repeated halving runs out of precision. */
export function normalizeZ(doc: CanvasDoc): Op[] {
  return paintOrder(doc).flatMap((object, index) =>
    object.z === index + 1 ? [] : [{ op: 'patch' as const, id: object.id, set: { z: index + 1 } }],
  );
}
```
- **Postcondition:** `packages/canvas/src/core/order.ts` exists.

### S13 — Create `packages/canvas/src/core/validate.ts`
- **Prerequisites:** `S7`. Target must not already exist.
- **Target:** `packages/canvas/src/core/validate.ts`
- **Action:** Create.

```ts
/**
 * Checks untrusted JSON (storage, sync, files) before it becomes a document. Unknown extra fields are kept.
 */
import { OBJECT_TYPES, SCHEMA_VERSION, type CanvasDoc, type ObjectType } from './types.js';

export type ParseResult = { ok: true; doc: CanvasDoc } | { ok: false; error: string };

const GRID_MODES = new Set(['none', 'dots', 'lines']);
const NUMBER_FIELDS = ['x', 'y', 'w', 'h', 'rotation', 'z', 'opacity'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const fail = (error: string): ParseResult => ({ ok: false, error });

function objectProblem(key: string, value: unknown): string | null {
  if (!isRecord(value)) return 'must be an object';
  if (value.id !== key) return 'id must match its key';
  if (!OBJECT_TYPES.includes(value.type as ObjectType)) return `unknown type "${String(value.type)}"`;
  for (const field of NUMBER_FIELDS) {
    if (!isFiniteNumber(value[field])) return `${field} must be a finite number`;
  }
  if (value.parentId !== null && typeof value.parentId !== 'string') return 'parentId must be a string or null';
  if (typeof value.locked !== 'boolean') return 'locked must be a boolean';
  if (!isRecord(value.meta)) return 'meta must be an object';
  switch (value.type) {
    case 'ink':
    case 'connector':
      return Array.isArray(value.points) ? null : 'points must be an array';
    case 'text':
      return typeof value.text === 'string' && isFiniteNumber(value.fontSize) ? null : 'text and fontSize are required';
    case 'media':
      return typeof value.assetId === 'string' ? null : 'assetId must be a string';
    case 'block':
      return typeof value.blockType === 'string' && isRecord(value.props) ? null : 'blockType and props are required';
    default:
      return null;
  }
}

export function parseCanvasDoc(input: unknown): ParseResult {
  if (!isRecord(input)) return fail('the canvas must be an object');
  if (input.schemaVersion !== SCHEMA_VERSION) return fail(`schemaVersion must be ${SCHEMA_VERSION}`);
  if (!isRecord(input.objects) || !isRecord(input.assets) || !isRecord(input.page)) {
    return fail('objects, assets and page are required');
  }
  for (const [key, value] of Object.entries(input.objects)) {
    const problem = objectProblem(key, value);
    if (problem) return fail(`objects.${key}: ${problem}`);
  }
  for (const [key, value] of Object.entries(input.assets)) {
    if (!isRecord(value) || value.id !== key || typeof value.mime !== 'string') {
      return fail(`assets.${key}: needs an id matching its key and a mime string`);
    }
  }
  const { background, grid } = input.page;
  if (typeof background !== 'string') return fail('page.background must be a string');
  if (!isRecord(grid) || !GRID_MODES.has(grid.mode as string) || !isFiniteNumber(grid.size) || grid.size <= 0) {
    return fail('page.grid needs a mode (none, dots, lines) and a positive size');
  }
  return { ok: true, doc: input as unknown as CanvasDoc };
}
```
- **Postcondition:** `packages/canvas/src/core/validate.ts` exists.

### S14 — Create `packages/canvas/src/core/index.ts`
- **Prerequisites:** `S7`–`S13`. Target must not already exist.
- **Target:** `packages/canvas/src/core/index.ts`
- **Action:** Create.

```ts
export * from './types.js';
export * from './ops.js';
export * from './store.js';
export * from './geometry.js';
export * from './spatial.js';
export * from './order.js';
export * from './validate.js';
```
- **Postcondition:** `packages/canvas/src/core/index.ts` exists.

### S15 — Create `packages/canvas/src/import-excalidraw/index.ts`
- **Prerequisites:** `S7`. Target must not already exist.
- **Target:** `packages/canvas/src/import-excalidraw/index.ts`
- **Action:** Create.

```ts
/**
 * One-way import of an Excalidraw scene. Ids are kept, so anything that refers to an element by id
 * (bindings, frames, host metadata) still finds it. Excalidraw `customData`, `link` and `groupIds`
 * are kept in `meta`.
 */
import {
  SCHEMA_VERSION,
  type Arrowhead,
  type Asset,
  type CanvasDoc,
  type CanvasObject,
  type FontFamily,
  type Page,
  type Stroke,
  type TextAlign,
} from '../core/types.js';

export interface ExcalidrawScene {
  elements: readonly unknown[];
  appState?: Record<string, unknown> | null;
  files?: Record<string, unknown> | null;
}

export interface ImportReport {
  converted: number;
  skipped: Array<{ id: string; type: string; reason: string }>;
}

type Raw = Record<string, unknown>;

const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const num = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const str = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);

const FONTS: Record<number, FontFamily> = { 1: 'hand', 2: 'sans', 3: 'mono', 5: 'hand', 6: 'sans', 7: 'sans', 8: 'mono' };
const ALIGNS = new Set<TextAlign>(['left', 'center', 'right']);
const HEADS: Record<string, Arrowhead> = {
  arrow: 'arrow',
  triangle: 'triangle',
  triangle_outline: 'triangle',
  diamond: 'triangle',
  diamond_outline: 'triangle',
  dot: 'dot',
  circle: 'dot',
  circle_outline: 'dot',
  bar: 'bar',
};

const headOf = (value: unknown): Arrowhead => (value == null ? 'none' : HEADS[String(value)] ?? 'arrow');
const textOf = (el: Raw) => str(el.originalText, str(el.text, ''));

function strokeOf(el: Raw): Stroke {
  const style = el.strokeStyle === 'dashed' || el.strokeStyle === 'dotted' ? el.strokeStyle : 'solid';
  return { color: str(el.strokeColor, '#1e1e1e'), width: num(el.strokeWidth, 2), style, sketch: num(el.roughness, 1) };
}

function metaOf(el: Raw): Record<string, unknown> {
  const meta: Record<string, unknown> = {};
  if (isRaw(el.customData)) meta.customData = el.customData;
  if (typeof el.link === 'string' && el.link) meta.link = el.link;
  if (Array.isArray(el.groupIds) && el.groupIds.length) meta.groupIds = [...el.groupIds];
  if (typeof el.assetHash === 'string') meta.assetHash = el.assetHash;
  return meta;
}

function pointList(value: unknown): Array<[number, number]> {
  if (!Array.isArray(value)) return [];
  return value.filter((p): p is unknown[] => Array.isArray(p)).map((p) => [num(p[0], 0), num(p[1], 0)]);
}

export function fromExcalidraw(scene: ExcalidrawScene): { doc: CanvasDoc; report: ImportReport } {
  const report: ImportReport = { converted: 0, skipped: [] };
  const live = scene.elements.filter(isRaw).filter((el) => !el.isDeleted && typeof el.id === 'string');
  const byId = new Map(live.map((el) => [el.id as string, el]));
  const isLabel = (el: Raw) => el.type === 'text' && typeof el.containerId === 'string' && byId.has(el.containerId);
  const labels = new Map<string, string>();
  for (const el of live) if (isLabel(el)) labels.set(el.containerId as string, textOf(el));
  const bindingOf = (value: unknown) =>
    isRaw(value) && typeof value.elementId === 'string' && byId.has(value.elementId) ? value.elementId : null;

  const files = isRaw(scene.files) ? scene.files : {};
  const objects: Record<string, CanvasObject> = {};
  const assets: Record<string, Asset> = {};

  live.forEach((el, index) => {
    if (isLabel(el)) return;
    const id = el.id as string;
    const type = str(el.type, 'unknown');
    const base = {
      id,
      x: num(el.x, 0),
      y: num(el.y, 0),
      w: num(el.width, 0),
      h: num(el.height, 0),
      rotation: num(el.angle, 0),
      z: index + 1,
      parentId: typeof el.frameId === 'string' && byId.has(el.frameId) ? el.frameId : null,
      locked: el.locked === true,
      opacity: num(el.opacity, 100) / 100,
      meta: metaOf(el),
    };

    let object: CanvasObject | null = null;
    switch (type) {
      case 'rectangle':
      case 'ellipse':
      case 'diamond': {
        const fill = str(el.backgroundColor, 'transparent');
        object = {
          ...base,
          type: 'shape',
          kind: type === 'rectangle' ? 'rect' : type,
          stroke: strokeOf(el),
          fill: fill === 'transparent' || fill === '' ? null : fill,
          label: labels.get(id) ?? '',
        };
        break;
      }
      case 'text':
        object = {
          ...base,
          type: 'text',
          text: textOf(el),
          fontSize: num(el.fontSize, 20),
          font: FONTS[num(el.fontFamily, 2)] ?? 'sans',
          align: ALIGNS.has(el.textAlign as TextAlign) ? (el.textAlign as TextAlign) : 'left',
          color: str(el.strokeColor, '#1e1e1e'),
        };
        break;
      case 'freedraw': {
        const pressures = Array.isArray(el.pressures) ? el.pressures : [];
        object = {
          ...base,
          type: 'ink',
          points: pointList(el.points).map(([x, y], i) => [x, y, num(pressures[i], 0.5)]),
          stroke: strokeOf(el),
        };
        break;
      }
      case 'line':
      case 'arrow':
        object = {
          ...base,
          type: 'connector',
          points: pointList(el.points),
          start: { bind: bindingOf(el.startBinding), head: headOf(el.startArrowhead) },
          end: {
            bind: bindingOf(el.endBinding),
            head: type === 'arrow' && el.endArrowhead === undefined ? 'arrow' : headOf(el.endArrowhead),
          },
          stroke: strokeOf(el),
          label: labels.get(id) ?? '',
        };
        break;
      case 'image': {
        if (typeof el.fileId !== 'string') break;
        const file = files[el.fileId];
        const fileMime = isRaw(file) ? str(file.mimeType, '') : '';
        const mime = str(el.assetMimeType, fileMime || 'image/png');
        if (isRaw(file) && !assets[el.fileId]) {
          assets[el.fileId] = {
            id: el.fileId,
            mime: fileMime || mime,
            ...(typeof file.dataURL === 'string' && { dataUrl: file.dataURL }),
          };
        }
        object = { ...base, type: 'media', assetId: el.fileId, mime, alt: '' };
        break;
      }
      case 'frame':
      case 'magicframe':
        object = { ...base, type: 'frame', title: str(el.name, 'Frame') };
        break;
      case 'embeddable':
      case 'iframe':
        object = { ...base, type: 'block', blockType: 'embed', props: { url: str(el.link, '') } };
        break;
    }

    if (!object) {
      report.skipped.push({ id, type, reason: type === 'image' ? 'image without a fileId' : 'no matching object type' });
      return;
    }
    objects[id] = object;
    report.converted += 1;
  });

  const app = isRaw(scene.appState) ? scene.appState : {};
  const background = str(app.viewBackgroundColor, '');
  const gridSize = num(app.gridSize, 20);
  const page: Page = {
    background: background && background !== 'transparent' ? background : '#000000',
    grid: { mode: app.gridModeEnabled === false ? 'none' : 'dots', size: gridSize > 0 ? gridSize : 20 },
  };

  return { doc: { schemaVersion: SCHEMA_VERSION, objects, assets, page }, report };
}
```
- **Postcondition:** `packages/canvas/src/import-excalidraw/index.ts` exists.

### S16 — Create `packages/canvas/src/index.ts`
- **Prerequisites:** `S14`, `S15`. Target must not already exist.
- **Target:** `packages/canvas/src/index.ts`
- **Action:** Create.

```ts
export * from './core/index.js';
export * from './import-excalidraw/index.js';
```
- **Postcondition:** `packages/canvas/src/index.ts` exists.


### S17 — Create `packages/canvas/src/core/__tests__/fixtures.ts`
- **Prerequisites:** `S7`. Target must not already exist.
- **Target:** `packages/canvas/src/core/__tests__/fixtures.ts`
- **Action:** Create.

```ts
import type { ShapeObject } from '../types.js';

export const rect = (id: string, extra: Partial<ShapeObject> = {}): ShapeObject => ({
  id,
  type: 'shape',
  kind: 'rect',
  x: 0,
  y: 0,
  w: 100,
  h: 50,
  rotation: 0,
  z: 1,
  parentId: null,
  locked: false,
  opacity: 1,
  meta: {},
  stroke: { color: '#fff', width: 2, style: 'solid', sketch: 0 },
  fill: null,
  label: '',
  ...extra,
});
```
- **Postcondition:** `packages/canvas/src/core/__tests__/fixtures.ts` exists.

### S18 — Create `packages/canvas/src/core/__tests__/ops.test.ts`
- **Prerequisites:** `S8`, `S17`. Target must not already exist.
- **Target:** `packages/canvas/src/core/__tests__/ops.test.ts`
- **Action:** Create.

```ts
import { describe, expect, it } from 'vitest';
import { applyOps, touchedIds, type Op } from '../ops.js';
import { emptyDoc, type CanvasDoc, type ShapeObject } from '../types.js';
import { rect } from './fixtures.js';

const withObjects = (...objects: ShapeObject[]): CanvasDoc => {
  const doc = emptyDoc();
  for (const object of objects) doc.objects[object.id] = object;
  return doc;
};

describe('applyOps', () => {
  it('applies put, patch and remove, and the inverse restores the original exactly', () => {
    const doc = withObjects(rect('a'), rect('b', { x: 10 }));
    const ops: Op[] = [
      { op: 'put', object: rect('c', { z: 3 }) },
      { op: 'patch', id: 'a', set: { x: 40, label: 'hi' } },
      { op: 'remove', id: 'b' },
      { op: 'putAsset', asset: { id: 'f1', mime: 'image/png' } },
      { op: 'page', set: { background: '#123456' } },
    ];
    const result = applyOps(doc, ops);
    expect(result.doc.objects.a).toMatchObject({ x: 40, label: 'hi' });
    expect(result.doc.objects.b).toBeUndefined();
    expect(result.doc.objects.c?.z).toBe(3);
    expect(result.doc.assets.f1?.mime).toBe('image/png');
    expect(result.doc.page.background).toBe('#123456');
    expect(result.applied).toHaveLength(5);

    const undone = applyOps(result.doc, result.inverse);
    expect(undone.doc).toEqual(doc);
  });

  it('never mutates the input document', () => {
    const doc = withObjects(rect('a'));
    const snapshot = JSON.stringify(doc);
    applyOps(doc, [{ op: 'patch', id: 'a', set: { x: 99 } }, { op: 'remove', id: 'a' }]);
    expect(JSON.stringify(doc)).toBe(snapshot);
  });

  it('ignores ops on missing targets and returns the same document when nothing changed', () => {
    const doc = withObjects(rect('a'));
    const result = applyOps(doc, [
      { op: 'patch', id: 'zzz', set: { x: 1 } },
      { op: 'remove', id: 'zzz' },
      { op: 'removeAsset', id: 'nope' },
      { op: 'patch', id: 'a', set: { x: 0 } },
      { op: 'page', set: { background: doc.page.background } },
    ]);
    expect(result.doc).toBe(doc);
    expect(result.applied).toEqual([]);
    expect(result.inverse).toEqual([]);
  });

  it('deletes a key patched to undefined and restores it on undo', () => {
    const doc = withObjects(rect('a', { meta: {} }));
    const withExtra = applyOps(doc, [{ op: 'patch', id: 'a', set: { extra: 1 } }]);
    expect((withExtra.doc.objects.a as unknown as Record<string, unknown>).extra).toBe(1);
    const back = applyOps(withExtra.doc, withExtra.inverse);
    expect('extra' in (back.doc.objects.a as object)).toBe(false);
  });

  it('refuses to patch id or type', () => {
    const doc = withObjects(rect('a'));
    expect(() => applyOps(doc, [{ op: 'patch', id: 'a', set: { type: 'text' } }])).toThrow(/type/);
    expect(() => applyOps(doc, [{ op: 'patch', id: 'a', set: { id: 'b' } }])).toThrow(/id/);
  });

  it('lists touched object ids', () => {
    const ids = touchedIds([
      { op: 'put', object: rect('a') },
      { op: 'patch', id: 'b', set: {} },
      { op: 'remove', id: 'c' },
      { op: 'putAsset', asset: { id: 'f', mime: 'x' } },
    ]);
    expect([...ids].sort()).toEqual(['a', 'b', 'c']);
  });
});
```
- **Postcondition:** `packages/canvas/src/core/__tests__/ops.test.ts` exists.

### S19 — Create `packages/canvas/src/core/__tests__/store.test.ts`
- **Prerequisites:** `S9`, `S17`. Target must not already exist.
- **Target:** `packages/canvas/src/core/__tests__/store.test.ts`
- **Action:** Create.

```ts
import { describe, expect, it, vi } from 'vitest';
import { createStore, type Change } from '../store.js';
import { emptyDoc } from '../types.js';
import { rect } from './fixtures.js';

describe('createStore', () => {
  it('undoes and redoes a local change', () => {
    const store = createStore();
    store.apply([{ op: 'put', object: rect('a') }]);
    expect(store.getDoc().objects.a).toBeDefined();
    expect(store.undo()).toBe(true);
    expect(store.getDoc().objects.a).toBeUndefined();
    expect(store.redo()).toBe(true);
    expect(store.getDoc().objects.a).toBeDefined();
    expect(store.canRedo()).toBe(false);
  });

  it('merges a drag into one undo step', () => {
    const store = createStore();
    store.apply([{ op: 'put', object: rect('a') }]);
    store.apply([{ op: 'patch', id: 'a', set: { x: 10 } }]);
    store.apply([{ op: 'patch', id: 'a', set: { x: 20 } }], { history: 'merge' });
    store.apply([{ op: 'patch', id: 'a', set: { x: 30 } }], { history: 'merge' });
    store.undo();
    expect(store.getDoc().objects.a?.x).toBe(0);
    store.redo();
    expect(store.getDoc().objects.a?.x).toBe(30);
  });

  it('keeps remote changes out of history and still undoes the person’s own step', () => {
    const store = createStore();
    store.apply([{ op: 'put', object: rect('mine') }]);
    store.apply([{ op: 'put', object: rect('theirs') }], { origin: 'remote' });
    store.undo();
    expect(store.getDoc().objects.mine).toBeUndefined();
    expect(store.getDoc().objects.theirs).toBeDefined();
    expect(store.canUndo()).toBe(false);
  });

  it('clears redo after a new local step', () => {
    const store = createStore();
    store.apply([{ op: 'put', object: rect('a') }]);
    store.undo();
    store.apply([{ op: 'put', object: rect('b') }]);
    expect(store.canRedo()).toBe(false);
  });

  it('tells listeners what changed and who changed it, and nothing when nothing changed', () => {
    const store = createStore();
    const listener = vi.fn<(change: Change) => void>();
    const stop = store.subscribe(listener);
    store.apply([{ op: 'put', object: rect('a') }]);
    store.apply([{ op: 'remove', id: 'missing' }]);
    store.apply([{ op: 'patch', id: 'a', set: { x: 5 } }], { origin: 'remote' });
    store.undo();
    expect(listener.mock.calls.map(([change]) => change.origin)).toEqual(['local', 'remote', 'history']);
    stop();
    store.apply([{ op: 'remove', id: 'a' }]);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('caps history and clears it on load', () => {
    const store = createStore(emptyDoc(), { historyLimit: 2 });
    for (const id of ['a', 'b', 'c']) store.apply([{ op: 'put', object: rect(id) }]);
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(false);
    expect(store.getDoc().objects.a).toBeDefined();
    store.load(emptyDoc());
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(false);
  });
});
```
- **Postcondition:** `packages/canvas/src/core/__tests__/store.test.ts` exists.

### S20 — Create `packages/canvas/src/core/__tests__/space.test.ts`
- **Prerequisites:** `S10`, `S11`, `S12`, `S17`. Target must not already exist.
- **Target:** `packages/canvas/src/core/__tests__/space.test.ts`
- **Action:** Create.

```ts
import { describe, expect, it } from 'vitest';
import { boundsOf, contains, containsPoint, intersects, pointsBox, unionOf } from '../geometry.js';
import { SpatialIndex, indexDoc, updateIndex } from '../spatial.js';
import { normalizeZ, paintOrder, zBetween, zOnTop } from '../order.js';
import { applyOps } from '../ops.js';
import { emptyDoc, type InkObject } from '../types.js';
import { rect } from './fixtures.js';

describe('geometry', () => {
  it('grows the bounds of a rotated object', () => {
    const box = boundsOf(rect('a', { x: 0, y: 0, w: 100, h: 100, rotation: Math.PI / 4 }));
    expect(box.w).toBeCloseTo(Math.SQRT2 * 100);
    expect(box.x + box.w / 2).toBeCloseTo(50);
  });

  it('follows points for ink, including points left of and above the origin', () => {
    const ink: InkObject = {
      ...rect('i'),
      type: 'ink',
      x: 100,
      y: 100,
      points: [[0, 0, 0.5], [-20, 30, 0.5], [40, -10, 0.5]],
      stroke: { color: '#fff', width: 2, style: 'solid', sketch: 0 },
    } as InkObject;
    expect(boundsOf(ink)).toEqual({ x: 80, y: 90, w: 60, h: 40 });
  });

  it('answers box questions', () => {
    const a = { x: 0, y: 0, w: 10, h: 10 };
    expect(intersects(a, { x: 10, y: 0, w: 5, h: 0 })).toBe(true);
    expect(intersects(a, { x: 11, y: 0, w: 5, h: 5 })).toBe(false);
    expect(contains(a, { x: 1, y: 1, w: 2, h: 2 })).toBe(true);
    expect(containsPoint(a, { x: 5, y: 11 })).toBe(false);
    expect(unionOf([a, { x: 20, y: -5, w: 1, h: 1 }])).toEqual({ x: 0, y: -5, w: 21, h: 15 });
    expect(unionOf([])).toBeNull();
    expect(pointsBox([])).toEqual({ x: 0, y: 0, w: 0, h: 0 });
  });
});

describe('SpatialIndex', () => {
  it('finds what is in view, follows moves and forgets removals', () => {
    let doc = emptyDoc();
    doc = applyOps(doc, [
      { op: 'put', object: rect('near', { x: 10, y: 10 }) },
      { op: 'put', object: rect('far', { x: 5000, y: 5000 }) },
    ]).doc;
    const index = indexDoc(doc, new SpatialIndex(256));
    const view = { x: 0, y: 0, w: 800, h: 600 };
    expect(index.query(view)).toEqual(['near']);

    const moved = applyOps(doc, [
      { op: 'patch', id: 'far', set: { x: 300, y: 300 } },
      { op: 'remove', id: 'near' },
    ]);
    updateIndex(index, moved.doc, moved.applied);
    expect(index.query(view)).toEqual(['far']);
    expect(index.has('near')).toBe(false);
    expect(index.size).toBe(1);
  });

  it('returns an object spanning many cells once, and finds huge objects anywhere', () => {
    const index = new SpatialIndex(10);
    index.set('wide', { x: 0, y: 0, w: 95, h: 5 });
    index.set('huge', { x: -1e6, y: -1e6, w: 2e6, h: 2e6 });
    expect(index.query({ x: 0, y: 0, w: 100, h: 10 }).sort()).toEqual(['huge', 'wide']);
    expect(index.query({ x: 500, y: 500, w: 1, h: 1 })).toEqual(['huge']);
    index.delete('huge');
    expect(index.query({ x: 500, y: 500, w: 1, h: 1 })).toEqual([]);
  });
});

describe('paint order', () => {
  it('sorts by z, then id, and finds room between neighbours', () => {
    const doc = applyOps(emptyDoc(), [
      { op: 'put', object: rect('b', { z: 1 }) },
      { op: 'put', object: rect('a', { z: 1 }) },
      { op: 'put', object: rect('c', { z: 0.5 }) },
    ]).doc;
    expect(paintOrder(doc).map((o) => o.id)).toEqual(['c', 'a', 'b']);
    expect(zBetween(1, 2)).toBe(1.5);
    expect(zBetween(undefined, 1)).toBe(0);
    expect(zBetween(3)).toBe(4);
    expect(zBetween()).toBe(1);
    expect(zOnTop(doc)).toBe(2);
    const renumbered = applyOps(doc, normalizeZ(doc)).doc;
    expect(paintOrder(renumbered).map((o) => [o.id, o.z])).toEqual([['c', 1], ['a', 2], ['b', 3]]);
  });
});
```
- **Postcondition:** `packages/canvas/src/core/__tests__/space.test.ts` exists.

### S21 — Create `packages/canvas/src/core/__tests__/validate.test.ts`
- **Prerequisites:** `S13`, `S17`. Target must not already exist.
- **Target:** `packages/canvas/src/core/__tests__/validate.test.ts`
- **Action:** Create.

```ts
import { describe, expect, it } from 'vitest';
import { parseCanvasDoc } from '../validate.js';
import { emptyDoc } from '../types.js';
import { rect } from './fixtures.js';

describe('parseCanvasDoc', () => {
  it('accepts a valid document', () => {
    const doc = emptyDoc();
    doc.objects.a = rect('a');
    doc.assets.f = { id: 'f', mime: 'image/png' };
    expect(parseCanvasDoc(JSON.parse(JSON.stringify(doc)))).toEqual({ ok: true, doc });
  });

  it.each([
    ['not an object', 'x', /must be an object/],
    ['old schema', { ...emptyDoc(), schemaVersion: 1 }, /schemaVersion/],
    ['missing maps', { schemaVersion: 2 }, /required/],
    ['id mismatch', { ...emptyDoc(), objects: { b: rect('a') } }, /objects\.b: id must match/],
    ['unknown type', { ...emptyDoc(), objects: { a: { ...rect('a'), type: 'blob' } } }, /unknown type "blob"/],
    ['NaN coordinate', { ...emptyDoc(), objects: { a: { ...rect('a'), x: Number.NaN } } }, /x must be a finite number/],
    ['block without props', { ...emptyDoc(), objects: { a: { ...rect('a'), type: 'block', blockType: 'x' } } }, /props/],
    ['bad asset', { ...emptyDoc(), assets: { f: { id: 'g', mime: 'x' } } }, /assets\.f/],
    ['bad grid', { ...emptyDoc(), page: { background: '#000', grid: { mode: 'hex', size: 20 } } }, /page\.grid/],
  ])('rejects %s', (_name, input, error) => {
    const result = parseCanvasDoc(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(error);
  });
});
```
- **Postcondition:** `packages/canvas/src/core/__tests__/validate.test.ts` exists.

### S22 — Create `packages/canvas/src/import-excalidraw/__tests__/fromExcalidraw.test.ts`
- **Prerequisites:** `S13`, `S15`. Target must not already exist.
- **Target:** `packages/canvas/src/import-excalidraw/__tests__/fromExcalidraw.test.ts`
- **Action:** Create.

```ts
import { describe, expect, it } from 'vitest';
import { fromExcalidraw } from '../index.js';
import { parseCanvasDoc } from '../../core/validate.js';

const common = {
  angle: 0,
  strokeColor: '#e9ecef',
  backgroundColor: 'transparent',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  opacity: 100,
  groupIds: [],
  frameId: null,
  isDeleted: false,
  locked: false,
};

const scene = {
  elements: [
    { ...common, id: 'frame1', type: 'frame', x: -50, y: -50, width: 900, height: 700, name: 'Week 1' },
    { ...common, id: 'box', type: 'rectangle', x: 0, y: 0, width: 200, height: 80, backgroundColor: '#228be6', frameId: 'frame1' },
    { ...common, id: 'boxLabel', type: 'text', x: 10, y: 10, width: 180, height: 25, text: 'Idea', originalText: 'Idea', containerId: 'box', fontSize: 20, fontFamily: 5 },
    { ...common, id: 'note', type: 'text', x: 0, y: 200, width: 300, height: 50, text: 'wrapped\nline', originalText: 'wrapped line', fontSize: 16, fontFamily: 2, textAlign: 'center', groupIds: ['cap1'], customData: { capture: { id: 'cap1', kind: 'quote' } }, link: 'https://undone.dev/play?t=3' },
    { ...common, id: 'pen', type: 'freedraw', x: 400, y: 0, width: 30, height: 20, points: [[0, 0], [10, 5], [30, 20]], pressures: [0.2, 0.9] },
    { ...common, id: 'arrow1', type: 'arrow', x: 200, y: 40, width: 200, height: 0, points: [[0, 0], [200, 0]], startBinding: { elementId: 'box' }, endBinding: { elementId: 'gone' }, startArrowhead: null, endArrowhead: 'triangle_outline' },
    { ...common, id: 'plainArrow', type: 'arrow', x: 0, y: 300, width: 50, height: 0, points: [[0, 0], [50, 0]] },
    { ...common, id: 'pic', type: 'image', x: 0, y: 400, width: 320, height: 180, fileId: 'file1', assetMimeType: 'image/gif', angle: 0.5 },
    { ...common, id: 'orphanPic', type: 'image', x: 0, y: 600, width: 10, height: 10, fileId: 'missing', assetHash: 'abc' },
    { ...common, id: 'video', type: 'embeddable', x: 500, y: 400, width: 480, height: 270, link: 'https://youtu.be/x' },
    { ...common, id: 'trash', type: 'rectangle', x: 0, y: 0, width: 1, height: 1, isDeleted: true },
    { ...common, id: 'weird', type: 'laser', x: 0, y: 0, width: 1, height: 1 },
    { ...common, id: 'noFile', type: 'image', x: 0, y: 0, width: 1, height: 1 },
  ],
  appState: { viewBackgroundColor: '#101010', gridSize: 24, gridModeEnabled: true },
  files: {
    file1: { id: 'file1', mimeType: 'image/gif', dataURL: 'data:image/gif;base64,R0lG', created: 1 },
    unused: { id: 'unused', mimeType: 'image/png', dataURL: 'data:image/png;base64,iVBO', created: 1 },
  },
};

describe('fromExcalidraw', () => {
  const { doc, report } = fromExcalidraw(scene);

  it('produces a valid document and reports what it could not convert', () => {
    expect(parseCanvasDoc(doc)).toEqual({ ok: true, doc });
    expect(report.converted).toBe(9);
    expect(report.skipped.map((s) => s.id)).toEqual(['weird', 'noFile']);
    expect(doc.objects.trash).toBeUndefined();
    expect(doc.objects.boxLabel).toBeUndefined();
  });

  it('turns a shape with bound text into one labelled shape inside its frame', () => {
    expect(doc.objects.frame1).toMatchObject({ type: 'frame', title: 'Week 1' });
    expect(doc.objects.box).toMatchObject({ type: 'shape', kind: 'rect', fill: '#228be6', label: 'Idea', parentId: 'frame1', opacity: 1 });
  });

  it('keeps unwrapped text and host metadata', () => {
    expect(doc.objects.note).toMatchObject({
      type: 'text',
      text: 'wrapped line',
      font: 'sans',
      align: 'center',
      meta: { customData: { capture: { id: 'cap1', kind: 'quote' } }, link: 'https://undone.dev/play?t=3', groupIds: ['cap1'] },
    });
  });

  it('keeps pen pressure, defaulting where Excalidraw had none', () => {
    expect(doc.objects.pen).toMatchObject({ type: 'ink', points: [[0, 0, 0.2], [10, 5, 0.9], [30, 20, 0.5]] });
  });

  it('keeps arrow bindings that still exist and maps arrowheads', () => {
    expect(doc.objects.arrow1).toMatchObject({
      type: 'connector',
      start: { bind: 'box', head: 'none' },
      end: { bind: null, head: 'triangle' },
    });
    expect(doc.objects.plainArrow).toMatchObject({ end: { head: 'arrow' }, start: { head: 'none' } });
  });

  it('moves used files into assets and keeps media whose data is not on this device', () => {
    expect(doc.objects.pic).toMatchObject({ type: 'media', assetId: 'file1', mime: 'image/gif', rotation: 0.5 });
    expect(doc.assets).toEqual({ file1: { id: 'file1', mime: 'image/gif', dataUrl: 'data:image/gif;base64,R0lG' } });
    expect(doc.objects.orphanPic).toMatchObject({ type: 'media', assetId: 'missing', mime: 'image/png', meta: { assetHash: 'abc' } });
  });

  it('turns embeds into blocks and keeps paint order and page settings', () => {
    expect(doc.objects.video).toMatchObject({ type: 'block', blockType: 'embed', props: { url: 'https://youtu.be/x' } });
    expect(doc.objects.frame1!.z).toBeLessThan(doc.objects.video!.z);
    expect(doc.page).toEqual({ background: '#101010', grid: { mode: 'dots', size: 24 } });
  });

  it('copes with an empty or broken scene', () => {
    const empty = fromExcalidraw({ elements: [null, 3, 'x'], appState: null, files: null });
    expect(empty.report).toEqual({ converted: 0, skipped: [] });
    expect(empty.doc.page).toEqual({ background: '#000000', grid: { mode: 'dots', size: 20 } });
  });
});
```
- **Postcondition:** `packages/canvas/src/import-excalidraw/__tests__/fromExcalidraw.test.ts` exists.

### S23 — Create `packages/canvas/src/__tests__/boundaries.test.ts`
- **Prerequisites:** `S14`, `S15`, `S16`. Target must not already exist.
- **Target:** `packages/canvas/src/__tests__/boundaries.test.ts`
- **Action:** Create.

```ts
/**
 * Keeps the package publishable on its own: no imports outside it, no host app code,
 * and every layer depends only on itself and `core`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const importsOf = (code: string) =>
  [...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)].map((match) => match[1] as string);

/** `core`, `import-excalidraw`, …, or `.` for files directly in src. */
const layerOf = (path: string) => {
  const parts = relative(SRC, path).split(sep);
  return parts.length > 1 ? (parts[0] as string) : '.';
};

const files = sourceFiles(SRC);

describe('package boundaries', () => {
  it('has source files to check', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it.each(files.map((file) => [relative(SRC, file), file]))('%s imports only relative .js paths that exist', (_name, file) => {
    for (const spec of importsOf(readFileSync(file, 'utf8'))) {
      expect(spec.startsWith('./') || spec.startsWith('../'), `bare import "${spec}"`).toBe(true);
      expect(spec.endsWith('.js'), `"${spec}" needs a .js extension for Node ESM`).toBe(true);
      const target = resolve(dirname(file), spec.replace(/\.js$/, '.ts'));
      expect(existsSync(target), `"${spec}" does not exist`).toBe(true);
      expect(target.startsWith(SRC), `"${spec}" leaves the package`).toBe(true);
    }
  });

  it.each(files.filter((file) => layerOf(file) !== '.').map((file) => [relative(SRC, file), file]))(
    '%s depends only on its own layer and core',
    (_name, file) => {
      const layer = layerOf(file);
      for (const spec of importsOf(readFileSync(file, 'utf8'))) {
        const target = layerOf(resolve(dirname(file), spec));
        expect([layer, 'core'], `${layer} imports ${target}`).toContain(target);
      }
    },
  );
});
```
- **Postcondition:** `packages/canvas/src/__tests__/boundaries.test.ts` exists.

### S24 — Wire `@undone/canvas` into monorepo configuration and `package-lock.json`
- **Prerequisites:** `S1`–`S16`.

#### S24.1 — `package.json` (Replace block × 2)
- **Target:** `package.json`
- **Edit 1 (scripts):**
  - Original:
```json
    "build:notes": "npm --prefix packages/notes-board run build",
    "build:notes:force": "npm --prefix packages/notes-board run build",
    "build:interaction": "npm --prefix packages/interaction-builder run build",
    "build:interaction:force": "npm --prefix packages/interaction-builder run build",
    "prebuild": "npm run build:notes && npm run build:interaction",
```
  - Replacement:
```json
    "build:canvas": "npm --prefix packages/canvas run build",
    "build:notes": "npm --prefix packages/notes-board run build",
    "build:notes:force": "npm --prefix packages/notes-board run build",
    "build:interaction": "npm --prefix packages/interaction-builder run build",
    "build:interaction:force": "npm --prefix packages/interaction-builder run build",
    "prebuild": "npm run build:canvas && npm run build:notes && npm run build:interaction",
```
- **Edit 2 (dependencies):**
  - Original:
```json
    "@tanstack/react-query": "^5.101.4",
    "@undone/notes-board": "file:./packages/notes-board",
    "ai": "7.0.133",
```
  - Replacement:
```json
    "@tanstack/react-query": "^5.101.4",
    "@undone/canvas": "file:./packages/canvas",
    "@undone/notes-board": "file:./packages/notes-board",
    "ai": "7.0.133",
```

#### S24.2 — `tsconfig.json` (Replace block)
- **Target:** `tsconfig.json`
- **Original:**
```json
    "paths": {
      "@/*": ["./*"],
      "@undone/notes-board": ["./packages/notes-board/dist/index.js"],
      "@undone/notes-board/canvas": ["./packages/notes-board/dist/canvas.js"],
      "@undone/notes-board/kanban": ["./packages/notes-board/dist/kanban.js"],
      "@undone/notes-board/*": ["./packages/notes-board/*"]
    }
```
- **Replacement:**
```json
    "paths": {
      "@/*": ["./*"],
      "@undone/canvas": ["./packages/canvas/dist/index.js"],
      "@undone/canvas/core": ["./packages/canvas/dist/core/index.js"],
      "@undone/canvas/import-excalidraw": ["./packages/canvas/dist/import-excalidraw/index.js"],
      "@undone/notes-board": ["./packages/notes-board/dist/index.js"],
      "@undone/notes-board/canvas": ["./packages/notes-board/dist/canvas.js"],
      "@undone/notes-board/kanban": ["./packages/notes-board/dist/kanban.js"],
      "@undone/notes-board/*": ["./packages/notes-board/*"]
    }
```

#### S24.3 — `vitest.config.mts` (Replace block)
- **Target:** `vitest.config.mts`
- **Original:**
```ts
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
    },
  },
```
- **Replacement:**
```ts
  resolve: {
    alias: {
      '@undone/canvas/core': path.resolve(__dirname, './packages/canvas/src/core/index.ts'),
      '@undone/canvas/import-excalidraw': path.resolve(__dirname, './packages/canvas/src/import-excalidraw/index.ts'),
      '@undone/canvas': path.resolve(__dirname, './packages/canvas/src/index.ts'),
      '@': path.resolve(__dirname, './'),
    },
  },
```

#### S24.4 — Update `package-lock.json`
- **Working directory:** `d:\ThisPC\Documents\SideQuestHQ\undone-site`
- **Shell:** PowerShell 5.1
- **Command:**
```powershell
npm install --package-lock-only --ignore-scripts
```
*(If offline or registry unreachable, run `npm install --package-lock-only --ignore-scripts --prefer-offline`.)*
- **Postcondition:** `package-lock.json` contains `"node_modules/@undone/canvas"` with `"resolved": "packages/canvas"` and `"link": true`; exit code `0`.

### S25 — Update `MEMORY/` files within hygiene budgets
- **Prerequisites:** `S24`.

#### S25.1 — `MEMORY/02_ARCHITECTURE.md` (Replace block)
- **Target:** `MEMORY/02_ARCHITECTURE.md`
- **Original:**
```markdown
- Workspace packages: `packages/interaction-builder` (git submodule, durable runtime/store), `packages/notes-board` (canvas/kanban UI), `packages/mobile` (Capacitor).
```
- **Replacement:**
```markdown
- Workspace packages: `packages/canvas` (`@undone/canvas`, MIT local-first canvas engine, foundation only), `packages/interaction-builder` (git submodule, durable runtime/store), `packages/notes-board` (canvas/kanban UI), `packages/mobile` (Capacitor).
```

#### S25.2 — `MEMORY/05_BUILD_TEST_AND_GOTCHAS.md` (Replace block)
- **Target:** `MEMORY/05_BUILD_TEST_AND_GOTCHAS.md`
- **Original:**
```markdown
- Build: `npm run build` = `prisma generate` + Next build (4 GB heap). `prebuild` builds `packages/notes-board` and `packages/interaction-builder`.
```
- **Replacement:**
```markdown
- Build: `npm run build` = `prisma generate` + Next build (4 GB heap). `prebuild` builds `packages/canvas`, `packages/notes-board`, and `packages/interaction-builder`.
```

#### S25.3 — Rotate & append `MEMORY/06_STATUS_AND_CHANGELOG.md`
Create `.tmp/canvas-changelog.mjs` temporarily, run it from repo root, and remove it immediately after:

```js
// Appends one changelog line to MEMORY/06 and moves the oldest entries to the archive so 30 remain.
// Usage (repo root): node .tmp/canvas-changelog.mjs   Optional: node .tmp/canvas-changelog.mjs <log> <archive>
import { readFileSync, writeFileSync } from 'node:fs';

const ENTRY =
  '- 2026-12-28: `packages/canvas` (`@undone/canvas`, MIT): framework-free canvas engine (typed objects, invertible ops, undo, spatial index, validation, Excalidraw import) to replace Excalidraw. Not used by the app yet; plan `plans/notes-sync/2026-12-28-undone-canvas-handoff.md`.';
const KEEP = 30;
const [logPath, archivePath] = process.argv.length > 3
  ? process.argv.slice(2, 4)
  : ['MEMORY/06_STATUS_AND_CHANGELOG.md', 'MEMORY/archive/CHANGELOG_ARCHIVE.md'];

const text = readFileSync(logPath, 'utf8');
const eol = text.includes('\r\n') ? '\r\n' : '\n';
let lines = text.replace(/(\r?\n)+$/, '').split(/\r?\n/);
if (lines.includes(ENTRY)) {
  console.log('Entry already present.');
} else {
  lines.push(ENTRY);
}

const heading = lines.findIndex((line) => line.startsWith('## 3. Changelog'));
if (heading < 0) throw new Error('No "## 3. Changelog" heading in ' + logPath);
const entries = lines.flatMap((line, index) => (index > heading && line.startsWith('- ') ? [index] : []));
const extra = entries.length - KEEP;
const moving = new Set(extra > 0 ? entries.slice(0, extra) : []);
const moved = lines.filter((_, index) => moving.has(index));
lines = lines.filter((_, index) => !moving.has(index));
writeFileSync(logPath, lines.join(eol) + eol, 'utf8');

if (moved.length) {
  const archive = readFileSync(archivePath, 'utf8');
  const archiveEol = archive.includes('\r\n') ? '\r\n' : '\n';
  writeFileSync(archivePath, archive.replace(/(\r?\n)+$/, '') + archiveEol + moved.join(archiveEol) + archiveEol, 'utf8');
}
console.log(`Changelog: ${Math.min(entries.length, KEEP)} entries kept, ${moved.length} moved to the archive.`);
```

- **Command (PowerShell 5.1, repo root):**
```powershell
node .tmp/canvas-changelog.mjs
Remove-Item .tmp/canvas-changelog.mjs
```
- **Postcondition:** `MEMORY/06_STATUS_AND_CHANGELOG.md` has exactly 30 `- ` entries under `## 3. Changelog`, the newest entry is the 2026-12-28 `@undone/canvas` line, and rotated entries are appended to `MEMORY/archive/CHANGELOG_ARCHIVE.md`.

---

## E. Verification and failure handling

Run all checks from `d:\ThisPC\Documents\SideQuestHQ\undone-site` in **Windows PowerShell 5.1**.

| Check | Command | Expected outcome | Proves |
| :--- | :--- | :--- | :--- |
| `V1` | `npm --prefix packages/canvas run typecheck` | Exit `0`, zero TypeScript errors | `R1`, `R2` |
| `V2` | `npm --prefix packages/canvas run build` | Exit `0`; `packages/canvas/dist/index.js` and `packages/canvas/dist/index.d.ts` exist | `R1` |
| `V3` | `node -e "import('./packages/canvas/dist/index.js').then(m=>{const s=m.createStore();s.apply([{op:'put',object:{id:'a',type:'text',x:0,y:0,w:1,h:1,rotation:0,z:1,parentId:null,locked:false,opacity:1,meta:{},text:'hi',fontSize:20,font:'sans',align:'left',color:'#fff'}}]);console.log('node-esm ok',Object.keys(s.getDoc().objects),m.parseCanvasDoc(s.getDoc()).ok,typeof m.fromExcalidraw)})"` | Prints `node-esm ok [ 'a' ] true function` and exits `0` | `R1`, `R2`, `R7` |
| `V4` | `npx vitest run packages/canvas` | 6 test files passed, 56 tests passed, 0 failed | `R2`–`R8` |
| `V5` | `npx vitest run src/modules/notes` | All existing `src/modules/notes` tests pass with 0 regressions | `R11` |
| `V6` | `npm run prebuild` | Builds `packages/canvas`, `packages/notes-board`, and `packages/interaction-builder` with exit `0` | `R9` |
| `V7` | `npx tsc --noEmit --incremental false` | Exit `0`, zero type errors across the entire monorepo | `R9` |
| `V8` | `git status --short` + PowerShell line/entry check: `(Get-Content MEMORY\02_ARCHITECTURE.md).Count; (Get-Content MEMORY\05_BUILD_TEST_AND_GOTCHAS.md).Count; $c = Get-Content MEMORY\06_STATUS_AND_CHANGELOG.md; ($c[14..($c.Count-1)] | Where-Object { $_ -match '^- ' }).Count` | `MEMORY/02` ≤ 300 lines, `MEMORY/05` ≤ 300 lines, `MEMORY/06` changelog entries = `30`; `git status --short` shows **no** edits under `packages/notes-board/` or `src/modules/notes/` | `R10`, `R11` |

### Failure & recovery
- If `V4` fails on `boundaries.test.ts`, inspect the failing import path: every import inside `packages/canvas/src/` must be relative (`./` or `../`), end with `.js`, and target only the same layer or `core/`.
- If `V6` fails on `packages/interaction-builder` because the submodule is missing, run `node scripts/ensure-submodules.mjs` and re-run `V6`.
- **Non-destructive rollback:** Because Phase 1 touches zero existing runtime code, reverting is simply `Remove-Item -Recurse -Force packages\canvas` followed by `git checkout -- package.json package-lock.json tsconfig.json vitest.config.mts MEMORY\02_ARCHITECTURE.md MEMORY\05_BUILD_TEST_AND_GOTCHAS.md MEMORY\06_STATUS_AND_CHANGELOG.md MEMORY\archive\CHANGELOG_ARCHIVE.md`.

---

## F. Completion report contract

The executor must report:
1. Applied step IDs (`S1`–`S25`) and any skipped steps or blockers.
2. Exact list of created, modified, and generated files.
3. Exact commands run for `V1`–`V8`, their exit codes, and observed pass/fail counts.
4. Confirmation that `packages/notes-board/` and `src/modules/notes/` were untouched and `plans/feed-and-home/2026-12-24-trailer-brief.md` was preserved.

### Author validation status (prior to handoff)
- All 16 package/source files (`S1`–`S16`), 7 test/fixture files (`S17`–`S23`), and `canvas-changelog.mjs` (`S25.3`) were staged and verified in an isolated `.tmp/canvas-check/` sandbox during authoring:
  - Strict `tsc` (`S2` config): exit `0`.
  - Package build (`S3` config): exit `0`, emitted all `.js` and `.d.ts` files.
  - Node ESM runtime import smoke test (`V3`): `node-esm ok [ 'a' ] true function`.
  - Vitest (`V4` equivalent): 6 files, 56/56 tests passing (including negative tests verifying `boundaries.test.ts` catches `core -> import-excalidraw` and bare `'react'` imports).
  - Changelog rotation dry-run on copied files: 30 entries kept, 5 overflow entries rotated to archive, idempotent on re-run.
- Working-tree project files (`packages/canvas/`, `package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.mts`, `MEMORY/*`) remain **unmodified** awaiting executor application.
