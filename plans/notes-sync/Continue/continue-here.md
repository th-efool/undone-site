# Continue here: new look for the capture menus

You are the builder. The designs are chosen and drawn; nothing is built yet. Build them, look at the result in the real app, score it, fix it, and repeat until every screen scores **at least 9 out of 10** (§7).

This is separate from `../continue-here.md`, which is about an older /notes refactor.

## 1. What the user asked for

> "for the new menus n settings n stuff that was created in last few commits in /notes /play n all i want you to rework its design. MAKE IT GOOD. GO AS FAR AS YOU CAN"

The menus came in with commit `f35b7a93` (saving pictures, words, voice and bookmarks from the player into Notes). They work. Only their design is the problem: five dropdowns in a row, a riddle as an example ("If you watch lesson 4, then 2, then 3…"), and grey boxes with no order to them.

**Do not** commit, push, open a PR or merge until the user says so.

## 2. What is in this folder

| File | What it is |
| :--- | :--- |
| `designs/designs.html` | **The design.** Open it in a browser. The settings really work: click the choices and watch the notes slide. |
| `designs/design.css` | Every size, colour and timing. Take values from here instead of guessing from pictures. |
| `designs/*.png` | A picture of each part: `settings`, `settings-more`, `saved`, `cards`, `menus`, `keys`, `phone` |
| `designs/shoot.cjs` | Takes those pictures again (run from the repo root) |
| `rejected/` | Round 1, with the options that lost. Do not go back to them. |

If words here and the drawing disagree, the drawing wins on looks and this file wins on behaviour. The small layout code inside `designs.html` is only for the demo: the app has the real rules (§4.1).

## 3. Why these designs won

| Option | Score | Reason |
| :--- | :--- | :--- |
| Settings A: picture cards above a preview | 6.5 | Shows the same thing twice |
| Settings B: one sentence with words you can change | 5.5 | Charming, but slow to scan and to use |
| **Settings C: live notebook on the left, named choices on the right** | 7.5, now 8.5 | You see your notebook before you save. Most people pick a name and are done. |
| **Saved list 1: a timeline by time in the lesson** | 7.5, now 8.5 | Reads like the lesson |
| Saved list 2: a strip under the video | 5 | Collides with the player's dock |
| Saved list 3: a grid | 5 | The order gets lost |

These scores are the designer's own, for drawings. The missing half point is what a drawing cannot have: movement, real content and how it feels. That is your part.

## 4. What to build

Work in this order. Paths are from the repo root. `capture/` means `src/modules/notes/shared/capture/`.

### 4.1 Settings: `capture/CaptureSettingsDialog.tsx` and its `.module.css`

Keep the props, loading, `saveSettings` call, `<dialog>` and all its event handling. Replace what is drawn.

**Choices** (radio group, title "How notes are sorted"):

| Name | Line under it | `CaptureSettings` |
| :--- | :--- | :--- |
| A note for each lesson | A heading for every part of it | `DEFAULT_SETTINGS`: lesson, piece, course, video, across |
| One note for the whole cohort | A heading for every lesson | cohort, lesson, course, video, across |
| Like a diary | A note for each day, in the order you watched | day, lesson, watched, saved, down |
| Pictures, writing and voice apart | One note, the same kind together | cohort, kind, course, video, across |
| My own way | Choose every detail | whatever is set; opens the five rows |

(Order of values: `noteFor, groupBy, groupOrder, itemOrder, direction`.)

- Put these and a `lookOf(settings)` in one small file, `capture/looks.ts`; the Notes menus need the name too (§4.4). Settings saved earlier that match none are "My own way". When comparing, ignore `groupOrder` if `groupBy` is `none`, `kind` or `day`, because it does nothing there.
- Choosing "My own way" keeps the current values, opens the rows and scrolls them into view. It stays open while the person edits, even if the values happen to match a named choice.
- The five rows stay real `<select>`s, styled as in `.own`. Labels: New note for, Headings, Order of headings, Under a heading (just "Order" when there are no headings), Layout. Hide "Order of headings" as today.
- Radio keys: arrow keys move and choose, Tab leaves the group.
- Two switches: "Sort the notes I already have too" (`rearrange`, on) and "Do the same for new cohorts" (`forNew`). Real checkboxes underneath.
- The existing "Keep “…” in" choice is not drawn. Keep it, under the same condition, as a row above the switches in the style of the `.own` rows.

**The preview** is the heart of it:

- Keep using the real rules: `buildBlock`, `insert`, `noteKey`, `noteTitle`, as `Example` does now. Never copy the demo's layout code.
- New sample, as in `KEPT` in `designs.html`: two lessons (Black holes, The dark sky), six things, two days. Two pictures, two written, two voice, so no choice leaves an empty column. Pictures already in the repo: `/images/landing/day/clip-blackhole.webp` and `clip-dark.webp`.
- Draw each thing once, with its capture id as the React key, in **one flat layer** over all notes, and place it with `transform`. That is what makes a picture slide from one note to another. If things are children of their note, they jump instead.
- Notes and headings may fade in and out. Things move for 520 ms with `cubic-bezier(.2,.8,.2,1)`. No movement with `prefers-reduced-motion`, and none on the first drawing.
- Size: `scale = min(width / notesWidth, 0.6)`. If it is then too tall, start at the top and let it fade out at the lower edge. Never shrink it to fit the height; that made it unreadable on phones.
- Top left: the notebook's own name and colour. While it loads, show the preview without a name.
- It is a picture for people who cannot see it: one `role="img"` with a short label, everything inside hidden.

### 4.2 The player's cards and saved list: `capture/CaptureTray.tsx` and its `.module.css`

- **Saved list:** time on the left, the thing on the right. The part's name is a small heading and only appears when there is more than one part. Clicking an item goes to that moment. The bin shows on hover and on keyboard focus with a mouse, and always on touch.
- **Height:** as tall as its content, at most the screen minus 48 px. Header and "Open in Notes" stay, only the list scrolls. With several notes, one row per note, as today.
- **Voice note:** play button, a line that fills while playing, the length.
- **Nothing saved yet:** the four tools as rows that work when clicked, with their keys. Leave out "Save a picture" where it cannot be done (readings, most phones) and the keys on touch. Pass `tools` in from `useLessonCapture`.
- Keep the "Only on this device. Connect GitHub in Notes" line and the "Log in" card; give both the new style.
- **Writing:** no box inside a box. The text area is the card; it grows to 40vh. Enter saves with a mouse and keyboard, as today.
- **Recording:** one pill. The button reads "Save" with `aria-label="Stop and save"`.
- **Saved card:** the picture across the full width, then "Saved", where it went (a link to that note), Move and Undo. Without a picture, only the lower part. The thin line shrinks over the time left and stops while the card is hovered or focused, exactly when the timer stops.
- **Move to:** "Only this" or "The whole lesson". With the second, say under it: "Also what you save from it later". Notes are grouped under their notebook's name. Search only with more than six notes, as today.

### 4.3 The rail: `src/modules/cohort/client/play/components/PlayToolsRail/`

- Four tools, a thin line, then the notebook. Buttons are 44 px.
- The hint shows the name and its key as a key cap. It appears on hover and on focus.
- Add `count: number` (`items.length`) to `CaptureTools` and show it on the notebook button when it is above 0. When it goes up, the badge gives one small bump. Say the number in the button's `aria-label`.
- `items` are only loaded after the first save or the first opening of the list. Leave that: a lesson must cost nothing before the tools are used.
- `ReadingMode.tsx` has its own row of the same tools. Give it the same hints and the count, in its own colours, since readings can be on light paper.

### 4.4 Menus in Notes

- `src/modules/notes/client/notes/desktop/Menu.tsx`, `ItemMenu.tsx`, `ui.module.css`: add an optional `hint` (a second line) to `MenuItem`, and use the look of `menus.png`. Order and lines as drawn.
- "How lessons are organised" becomes **"How notes are sorted"**, with the current choice's name from `lookOf` as its second line. "Tidy up" gets "Line everything up again".
- `ui.module.css` is shared by all menus and dialogs on the page. Check the rename, delete and share dialogs and the message at the bottom afterwards.
- Phone, `src/client/mobile/screens/Notes/components/ItemSheets.tsx`: the same words; `SheetAction` already takes a `hint`.

### 4.5 Phone player: `src/client/mobile/screens/Play/components/ToolsSheet.tsx`

- Order: Save to notes (Write, Voice, Picture if possible), "Saved from this lesson" with its count, Speed, Mute and Full screen, Your queue.
- The drawing shows two queue rows. The real queue can be long and keeps its ticks, numbers and arrows. The match line at the end stays too.
- The saved list opens as a sheet from below, with the same grip and corners as the other sheets. The other cards float above the player's controls.
- Settings on a phone: a sheet from below, nearly full height. The preview stays on top, everything under it scrolls as one, Cancel and Save stay at the bottom.

### 4.6 Shortcuts: `src/modules/cohort/client/play/components/ShortcutsDialog/`

Two columns, no purple, no "Close" button besides the ×. Use the wording in `keys.png`. One column on narrow screens. The ×, not the old button, now gets the first focus.

## 5. Rules that must hold

**The user's taste.** Plain everyday words. Nothing said twice. Numbers say what they count. No icons in pastel tiles, no glow, no gradients, no gems, no painted figures. Calm and clean, like the rest of the app. Little empty space, little text.

**Looks.** Cream (`#f5f1ea`) on near-black is the only accent; colour comes from the person's own pictures. Playfair Display only for titles, Manrope (`--font-sans`) for the rest. Nothing below 13 px except the count and the text inside the preview. On touch every target is at least 44 px and inputs are 16 px, or iPhones zoom in.

**Code.** Read `src/modules/notes/CLAUDE.md` and "Keeping things from lessons" in `src/modules/notes/MEMORY.md` first. No new npm packages. Never touch `packages/interaction-builder` or `package-lock.json`. Leave `arrange.ts`, `store.ts` and the saving itself alone: this is a redesign. The tray must keep `data-no-swipe` and its `stopPropagation` handlers, or typing and dragging in it swipes the video. It must stay inside `layer`, or it disappears in full screen.

**Afterwards.** One line in `MEMORY/06_STATUS_AND_CHANGELOG.md` (30 dated lines at most; move the oldest to `MEMORY/archive/CHANGELOG_ARCHIVE.md`), and the settings line in `src/modules/notes/MEMORY.md`.

## 6. Getting it running

The work belongs in the worktree `.tmp/wt-menus`, branch `feat/capture-menus`, cut from `origin/master` at `5e9facab`. The main folder holds somebody else's unsaved work: do not build there. `.env` is already in place and points at local databases only.

Already done and checked: the npm packages are installed, `packages/notes-board` is built, the Prisma client is generated.

1. **Missing: the submodule `packages/interaction-builder`.** New worktrees start without it, which is why `npm ci` ended with an error in its last step. The folder now holds only a `node_modules` with a copy of `zod`, and git refuses to clone into a folder that is not empty. Move that `node_modules` aside, run `git submodule update --init packages/interaction-builder`, move it back, then `npm run build:interaction`. Fetching it was blocked for the designer by a permission rule, so ask the user if it is blocked for you too. Only fetch it; never edit it.
2. Databases. A throwaway Postgres (port 54444) and Mongo (port 27444) are in `C:/Users/agrim/AppData/Local/Temp/claude/s/000824092855/scratchpad/db`. Run `node up3.mjs` and `node mongo.mjs` there, each in the background. `up3.mjs` starts a second Mongo on another port; ignore it. The schema matches this code, and the eight test people and five cohorts are in it. If the folder is gone, see "Local DB copy" in `MEMORY/05_BUILD_TEST_AND_GOTCHAS.md`.
3. No need for `npm run db:seed-dev`. It currently stops with an error, because `prisma/seedChat.ts` uses pictures in `public/images/landing/worlds` that commit `19f0329a` removed. That is a separate bug, not part of this job.
4. `npm run dev:bare -- -p 3491`
5. Sign in at `http://maya.localhost:3491/auth` with `maya@undone.dev` and the test password in `AGENTS.md`. Guests cannot save notes, so do not test as a guest.

Steps 1, 4 and 5 were not tried in this worktree. No picture of the current menus exists either, so take some first, for a before and after.

Lessons in the test data are YouTube videos. Saving a picture there makes the browser ask to share the tab, which an automatic browser cannot answer unless started with `--auto-accept-this-tab-capture`. To fill the list without it: press N, type, Enter; press B; and start Chrome with `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` for V.

## 7. Build, look, score, repeat

Look at these at 1440×900 and 1280×720 on a computer and 390×844 on a phone:

1. Settings, all five choices, opened from the player and from a notebook's menu
2. Saved list: empty, one thing, twenty things, very long titles and texts
3. Writing, recording, saved with and without a picture, failed, moving
4. The rail: resting, hint showing, a tool on, count at 1, 9 and 100
5. The three menus in Notes, also near the edges of the screen
6. The phone sheets, and the shortcuts
7. A reading on light paper, and the player in full screen

Give each a score from 0 to 10 on every line. **A screen's score is its lowest line, not the average.**

| Line | A 9 looks like this |
| :--- | :--- |
| Clear | Somebody new knows what to do within three seconds, without reading the small lines |
| True | It matches the drawing side by side: spacing, sizes, weights. What the preview shows is what the notes then look like |
| Whole | It belongs to the same family as the other screens |
| Calm | Nothing can be taken away. Nothing overlaps, is cut off or stands alone in empty space |
| Moves well | Movement explains what happened, never makes you wait, never stutters |
| Holds up | Long names, no pictures, many things, small screens, keyboard only, reduced motion |

After each round write down the lowest line of every screen, fix that first, and look again. Compare the screenshot with the drawing side by side, not from memory. If you find something better than the drawing, take it and say so. Stop when every screen is at 9 or above; if one stays below after five rounds, tell the user which and why instead of raising the score.

### Where the last points most likely are

- The slide in the preview. Check the middle of the movement, not only its end.
- The moment after saving: the card, the shrinking line and the bump on the count should feel like one event.
- The saved list covers part of the video. Try moving the video over while the list is open; keep it only if it is smooth.
- With "Pictures, writing and voice apart" the preview is the smallest of the five and leaves space above and below. Try narrower gaps or a larger sample.
- Three-line titles in the settings on a 360 px phone.

## 8. Before you say it is done

- `npx vitest run src/modules/notes src/modules/cohort/client/play src/client/mobile`
- `npx tsc --noEmit --incremental false` and `npx eslint` on the changed files
- Tests that will need a change because of this design, not because of a bug: `PlayToolsRail.test.tsx` (its `tools()` helper needs `count`) and `useLessonCapture.test.tsx` (looks for the text "C / 1.1 L" on the saved card; keep that format and it passes).
- Add tests for `lookOf`: every named choice finds itself, `groupOrder` is ignored where it does nothing, anything else is "My own way".
- Save settings once for real, with and without "Sort the notes I already have too", then Undo, and check the notes.
- Show the user before and after pictures and your scores.
