# Undone Canvas

A local-first infinite canvas engine for notes that mix drawing with real, interactive content.

Most whiteboard libraries are a drawing app with a plugin hole. Undone Canvas starts from the other end:
a small, typed document model where a sketch stroke, a sticky label, a picture and a live React component
are all just objects on the same page, changed only through invertible operations.

> Status: **0.4, Collaboration & full stack ready**. The framework-free core, Excalidraw importer, React renderer (`@undone/canvas/react`), Block Registry (`@undone/canvas/blocks`), and collaboration layer (`@undone/canvas/collab`) are done and tested.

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

### React renderer (`@undone/canvas/react`)

```tsx
import { createStore, emptyDoc } from '@undone/canvas/core';
import { CanvasView } from '@undone/canvas/react';

const store = createStore(emptyDoc());

export function Board() {
  return (
    <CanvasView
      store={store}
      renderBlock={({ object }) => <div>{object.blockType}</div>}
    />
  );
}
```

### Block registry (`@undone/canvas/blocks`)

```tsx
import { createBlockRegistry, createReactBlockRenderer, BUILTIN_BLOCKS } from '@undone/canvas/blocks';
import { CanvasView } from '@undone/canvas/react';

const registry = createBlockRegistry(BUILTIN_BLOCKS);
const renderBlock = createReactBlockRenderer(registry);

<CanvasView store={store} renderBlock={renderBlock} />
```

### Collaboration (`@undone/canvas/collab`)

```ts
import { createCollabSession, createMemoryTransportHub, mergeCanvasDocs } from '@undone/canvas/collab';

const hub = createMemoryTransportHub();
const session = createCollabSession(store, hub.connect('peer-1'), {
  peerId: 'peer-1',
  name: 'Maya',
  color: '#38bdf8',
});
```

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
  react/              camera, SVG/DOM layers, culling, tools, selection, export (peer: react)
  blocks/             block registry, focus isolation, Markdown/plain-text & SVG thumbnail export
  collab/             transport-agnostic op sync, presence sessions, 3-way per-object merge
```

A boundary test fails the build if a layer imports anything but itself and `core`, or anything outside the package.

## Roadmap

1. Foundation: core model, ops, undo, spatial index, validation, Excalidraw import. **Done.**
2. React renderer: camera, SVG/DOM layers, culling, selection, pen, shapes, arrows, text, frames, export. **Done.**
3. Block registry: host components as canvas objects, with focus/edit rules and text export. **Done.**
4. Collaboration helpers: op transport adapters, presence. **Done.**

## Develop

From the Undone repository root:

```bash
npx vitest run packages/canvas
npm --prefix packages/canvas run typecheck
npm --prefix packages/canvas run build
```

## License

MIT
