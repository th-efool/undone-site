# Unified Overlay & Surface System (`--ud-surface-*`)

> **Date:** 2026-12-31  
> **Goal:** Replace 9 fragmented overlay/menu/dialog styling systems with one theme-adaptive base surface contract inspired by `/notes` canvas `.ut-menu` / `.ut-style-pop` DNA, while preserving intentional domain-specific widgets.

---

## 1. Shared Surface Contract (`src/app/styles/surfaces.css`)

All menus, popovers, dialogs, bottom sheets, and toasts inherit from `--ud-surface-*` tokens in `@layer components`:

- **Light Paper (default / `[data-surface='paper']`):** `#ffffff` surface, `#18141c` ink, `#6d6a73` muted, `1px` `rgba(24, 20, 28, 0.09)` ring, `rgba(24, 20, 28, 0.055)` hover, `#b3261e` danger, `18px` menu radius / `22px` modal radius / `12px` item radius.
- **Dark Graphite (`:root[data-theme='dark']`, `[data-theme='dark']`, `[data-surface='dark']`):** `#1a1c24` surface, `#f5f1ea` ink, `#9a968e` muted, `1px` `rgba(245, 241, 234, 0.10)` ring, `rgba(245, 241, 234, 0.075)` hover, `#ff8b80` danger, deep diffuse shadow.
- **Base Utility Classes:** `.ud-menu-surface`, `.ud-menu-item`, `.ud-dialog-surface`, `.ud-popover-surface`, `.ud-toast-surface`.

## 2. 4-Scout Inventory & Classification

### Platform Primitives (`src/client/components/ui/`)
- `PaperMenu` -> upgraded with `:global([data-theme='dark'])` `--ud-surface-*` adaptation, optional `shortcut`, and `surface?: 'auto' | 'paper' | 'dark'`. Re-exported from `ui/index.ts`.
- `PaperSheet` -> upgraded with `:global([data-theme='dark'])` `--ud-surface-*` adaptation and `surface?: 'auto' | 'paper' | 'dark'`. Re-exported from `ui/index.ts`.
- `Popover` -> upgraded `Popover.module.css` to use `--ud-surface-*` tokens.
- `Dialog` & `Tooltip` -> already in `ui/index.ts`; `Dialog` uses `--ud-color-surface-elevated`.

### Migrated / Unified Surfaces
- **Notes Desktop & Sync:** `desktop/ui.module.css` (`Menu`, `ItemMenu`, `Dialogs`, `NotebookStyleDialog`, `.toast`), `Notes.module.css` (`.canvasMenu`), `Library.module.css` (`.movePop`), `ShareDialog.module.css`, `CaptureSettingsDialog.module.css`, `connect-github-modal.tsx` (Cloud Sync), `sync-status-badge.tsx`, `conflict-panel.tsx`, `WorkspaceSyncControl.tsx` toasts.
- **Notes Mobile:** `src/client/mobile/screens/Notes/components/Sheet.module.css`.
- **Boards (`packages/notes-board`):** `surfaces.ts` (`--note-danger`), `tiles.css` (`.ut-menu[data-danger]`, `.ut-fmt`, `.ut-peek`), `NotesKanban.module.css` (`.floatingMenu`, `.menu`, `.modalBox`, `.panel`, `.sheet` inheriting `--note-pill-bg` / `--note-pill-ink` / `--ud-surface-shadow`).
- **Site-Wide Standalone Overlays:** `UpgradePromptModal` (portaled + `--ud-surface-*`), `ShortcutsDialog`, `PlayDock` `.speedMenu`, `ReadingMode` `.menu`, `StudyRoom/Sheet.module.css` (radius/shadow/backdrop tokens), `Social/PersonCard.module.css`.

### Explicit Special-Case Exceptions (Kept Custom by Necessity)
- **Canvas Tile Engine (`packages/notes-board/src/NotesTiles/engine.ts`):** Imperative DOM engine for sub-frame pointer/canvas menus (the visual reference itself).
- **Kanban Card Inspector & Phone Two-Detent Sheet:** Non-modal side panel + velocity-based two-detent touch sheet.
- **Messaging `EmojiPicker` & `Viewer`:** 2D spatial arrow-key grid + scroll-spy; pinch-zoom FLIP media lightbox.
- **Social `PhotoSheet` & `CreatureSheet`:** Interactive `<canvas>` image crop/rotate; multi-axis avatar builder.
- **Play `ChannelSelector`, `QueuePanel`, & Mobile `SidePanel`:** 8-way radial constellation, persistent side rail, rotated landscape drawer.
- **Study Room `Widget` & `RoomClock`:** Free-floating draggable stage windows that stay mounted for live timers/YouTube/audio.
- **Cohort Builder Mobile Chat Rail:** CSS transform of persistent desktop chat without unmounting SSE state.
