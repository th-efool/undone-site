# Board: concept and build plan

Status: **phases 1 to 5 built 2026-12-29**, with a separate phone interface. Phase 6 (members, comments, live editing) is only planned: `2026-12-29-kanban-phase6-collab-plan.md`. Touch was tested with emulated fingers in Chromium, not on a real phone.

## The idea

Trello shows where work is. Undone's board also shows whether it fits in your week, and helps you do it.

One card goes from idea, to a time in the week, to a running timer, to done, to coming back for revision, without leaving the board. In our research (Trello, Linear, Notion, Fizzy, KanbanFlow, MeisterTask, GitHub Projects, Vikunja, TickTick) we found no product that joins all of these.

Rules for every decision:
1. A new board is three columns and titles. A detail appears on a card only once it is used.
2. Every action is reachable by pointing and pressing a key, by right-click, and by touch.
3. Everything can be undone. Nothing is deleted without a way back.
4. No panel opens by itself.

## Look

- Page: mist `#D3E2E1`, ink `#241326`, Manrope, same as tile pages. Backgrounds: Mist, Paper, Lilac, Dusk.
- Column: a tinted panel in its own hue. White cards. Folded columns become a slim coloured tube with name and count, and still accept drops.
- Labels carry colour and text, never colour alone. Overdue and urgent are the only red.
- A card untouched for 14 days gets a small "Quiet for 14 days" stamp.
- Phone: its own design, see "Phone" below.

## Features

| Area | What it does |
|---|---|
| Add | Type `Lab report #lab friday 90m !` and it becomes label, due day, length and priority. Paste many lines for many cards. |
| Card | Title, notes in Markdown, steps with progress, labels, due day, length, time spent, priority, planned time, repeat, cover, files, linked notes, history. |
| Point and press | N new, Enter open, W work, M move, `<` `>` next column, L labels, D due, T length, P priority, X pick, C archive, F filter, V display, Ctrl Z undo, ? help. |
| Many at once | Pick cards, then move, label, date or archive them from one bar, or drag them together. |
| Column menu | Rename, colour, limit, sort, move, move all cards, cards here are finished, archive all, delete. |
| Limits | "4 of 3" turns red. It never blocks. |
| Views | Board, Week, Table. Rows by label or priority. |
| Week | Drag a card onto a time. Each day shows its planned hours; a day over four hours turns red (the number is a setting). |
| Timer | Start from the card. It moves to Doing and adds the time to the card, so real time sits beside the guess. |
| Filter | Words, labels, due. Shown as removable chips. |
| Board menu | Automations, labels, archive, templates, bring in from Trello, export, fold all, shortcuts. |
| Automations | Plain sentences with a switch: tick steps when done, move on timer start, move quiet cards, bring finished work back after 1, 3, 7 and 21 days. |

## Phone

Designed for a thumb from the start, not the desktop board made narrow. It shares data and actions with the desktop, not its layout. The clickable design does not show this yet; its phone view is only a squeezed desktop.

Starting point, to be tried on a touch screen and improved:

- **One column at a time**, full width, paged by swipe. Its name, count and colour sit in a strip of columns that follows the finger; tap or slide along the strip to jump.
- **Controls at the bottom**, in thumb reach: Board, Week, List, and a large add button. The top holds only the board name and one menu.
- **Swipe a card** right to finish it, left to pick where it goes. The action shows under the card as it moves, and letting go early cancels.
- **Hold to lift.** The card rises under the finger with a small vibration where supported; the column strip grows into large drop targets, and holding at a screen edge turns the page.
- **Card as a sheet** that follows the finger between half and full height, and closes by pulling down. The keyboard never covers the field being typed in.
- **Add** opens a bar above the keyboard with tappable day, label and length chips, and stays open for the next card.
- **Week becomes a day**: a strip of days on top, one day's hours below, unplanned cards in a pull-up tray.
- **Menus are bottom sheets**, targets at least 44 px, no hover-only control, back gesture closes the top layer, safe areas respected.
- Gestures always have a button that does the same, and must not fight page scroll or the system back swipe.

## Against Trello

- Paid there, included here: folding columns, column colours, calendar and table views, custom fields (phase 5).
- Not built in there: rows, limits, a timer on the card, planned hours against the day, revision after done.
- **Trello stays ahead on working together.** Shared Undone boards are read-only today. Members, comments and live editing need server work; they are phase 6 and must not be advertised before that.

## Data

`src/modules/notes/shared/personal-workspace/contracts.ts` drops unknown fields, so the contract and `kanban.adapter.ts` change first. All new fields are optional; old boards open unchanged.

- Column: `hue`, `limit`, `folded`, `finishes`.
- Card: `labelIds`, `minutes`, `spentMinutes`, `plannedAt`, `doneAt`, `repeat`, `archivedAt`, `history` (last 50), `noteIds`. Already stored but with no way to edit today: `checklists`, `cover`, `attachments`.
- Board: `labels`, `background`, `automations`, `dayLimitMinutes`. View, rows, filter and what cards show are kept per browser, not synced.
- Check before phase 1: what an older app version or the MCP tool does when it saves a board that has the new fields. If it strips them, that is data loss and needs a guard first.

## Build order

Each phase can ship alone.

1. **Data and look.** Contract, adapter, round-trip tests; new page, columns, cards, folding; column dragging.
2. **Card and speed.** Side panel, typed adding, labels, steps, keys, right-click, picking many, undo, archive, filter.
3. **Time.** Week view, timer on the card, dated cards in Tasks and calendar links. Reuse `notes/tasks/{focusTimer,calendar,pageTasks}.ts` and `readTask`.
4. **Views and automation.** Table, rows, automations, repeats and revision, templates.
5. **Moving in and out.** Trello import, exports, covers and files, custom fields.
6. **Together.** Members, comments, live editing. Needs its own plan.

Keep: `.track` as the only positioned ancestor of cards, read-only boards, phone paging, Alt+arrows. Phase 1 overlaps `NotesDesktop.tsx` and `CanvasScreen.tsx`, which another branch is editing; rebase on it first.

## Done means

- 1,000 cards: dragging stays smooth on a mid-range phone (measure, then add virtualising if needed).
- An old board opens, saves and syncs with nothing lost.
- Everything works by keyboard and by touch, and with reduced motion.
- `NotesKanban`, `readOnlyBoard`, `noteCopy` and `NotesMobile` tests pass, plus new ones for the contract, typed adding and undo.
