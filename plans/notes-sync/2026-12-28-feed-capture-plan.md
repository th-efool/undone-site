# Taking notes while watching

Status: built 2026-12-28 on `feat/lesson-capture`. How things organise themselves is §10, which replaces §3.2 and the settings parts of §5.2. Current behaviour is in `src/modules/notes/MEMORY.md`.

Asked for: make the four tools beside the player (camera, pen, mic, bookmark) work, "seamlessly without user needing to leave screen or having to check on their /notes". Each cohort has its own notebook, each new lesson or season its own note, and people can choose how it is organised.

## 1. What it is

You press a tool, the thing is kept, and a small card beside the tools says where it went. The lesson goes on. In Notes, a notebook with the cohort's name is already waiting, with one note per lesson, in lesson order.

Rules we hold on to:
1. **We know the place, so we never ask.** The player always knows the cohort, season, lesson, piece and second.
2. **Say where it went, every time**, with Undo and Move on the same card.
3. **Never move what somebody put down.** New things only go into empty space.
4. **Found by id, never by name.** Renaming, moving or restyling a note or notebook breaks nothing.
5. **Never lose a capture.** If it cannot be saved yet, it waits and says so.

## 2. What is there today

| Thing | Today | Means for us |
|---|---|---|
| Camera, pen, mic | Disabled buttons in `PlayToolsRail.tsx` | Build them |
| Bookmark | Works, but only as `sidequest_bookmark_<chunkId>` in this browser; no page lists them | Give it a place to live |
| Notes | On the device (IndexedDB), as drawings (Excalidraw) or boards. A `markdown` type exists in the contract but has no editor | A lesson's note is a drawing |
| Other devices | Only through the person's own GitHub, and syncing only runs while `/notes` is open | Sync must also run from the player |
| Voice | A finished recorder in `messaging/client/chat/write/useRecorder.ts` | Move it to shared code, use it twice |
| Sound and pictures in a drawing | `MediaOverlay.tsx` shows them, but pasted and dropped ones are blanked when the note is reopened (§5.3, 0), and sound cannot be clicked | Fix first, then reuse |
| Feed item | Has cohort, lesson, piece, both orders; lacks season id and title (the feed's input has them) | Pass two more fields through |

## 3. Where a capture goes

### 3.1 The default
- **Notebook:** one per cohort, named after it, made at the first capture (never before).
- **Note:** one per lesson, "1.3 But what is a neural network?".
- **Column:** one per piece of the lesson, with the piece's name on top. The column's place comes from the piece's order, so watching piece 3 before piece 1 still ends up in order.
- **Spot:** below the lowest thing in that column, including things the person drew there. Watching again adds at the bottom; every capture shows its time.

### 3.2 The choice
One setting per cohort, "Start a new note for", in the notebook's menu and behind Move on the card:

| Choice | Notes | Columns | Good for |
|---|---|---|---|
| **Every lesson** (default) | one per lesson | pieces, in order | most cohorts |
| Every season | one per season | lessons, in order | many short lessons |
| Whole cohort | one | lessons, in the order first used | small cohorts |

And "Keep them in": this cohort's own notebook (default) or any notebook they already have. That covers "one notebook for everything" too: point several cohorts at the same one.

A change counts from now on. Notes already made stay as they are.

### 3.3 Deciding, in this order
One pure function, `resolvePlace(item, settings, existing)`, used by every tool:
1. The person moved this lesson's captures somewhere: use that.
2. A note already belongs to this lesson, season or cohort: use it, wherever it is and whatever it is called.
3. Otherwise make it, and the notebook if needed.

### 3.4 The awkward cases
| Case | What happens |
|---|---|
| Note or notebook renamed or moved | Still found by id |
| Note in the trash or deleted | A new note starts; nothing goes into the trash |
| Notebook deleted | A new one starts at the next capture |
| Cohort renamed | The notebook follows only if the person never renamed it |
| Left the cohort, or it was deleted | Notes stay theirs; the "watch this again" link says the lesson is gone |
| Lessons reordered later | Existing columns stay; a taken place means the next free one to the right |
| Feed jumps to the next lesson while typing or recording | The capture belongs to where it was started |
| Two devices make the same lesson's note before syncing | Same id on both, so one note, and the two are merged (§5.3) |
| Note is shared with a cohort or by link | The card says "Others can read this note". Voice stays on the device, as today |
| Shared guest account | Tools say "Log in to keep notes" and save nothing |

## 4. The four tools

### Camera (`S`)
Takes the picture, without the player's buttons on it.
- **Our own video files:** straight from the video, when its server allows it (CORS).
- **YouTube:** a web page cannot read pixels out of YouTube's player, so the tab is shared once (§8). YouTube puts its title and buttons on the video for the first seconds of playing and whenever it is paused, and they end up in the picture. So the picture is taken while playing. To try in phase 4: when paused, use the last clean frame from before the pause.
- **Phones and browsers that cannot:** a "moment" card with the video's cover, the time and a link back. It says it is the cover, never pretends to be the frame.

### Pen (`N`)
A small writing box opens beside the tools; the video pauses and goes on afterwards if it was playing. Enter keeps it, Shift+Enter is a new line, Esc closes and keeps the draft for that piece. The time is when the box was opened. Drawing on top of a picture comes later (phase 5).

### Mic (`V`)
Press to start, press to stop, up to 5 minutes. The video pauses so it is not recorded too. The rail shows the time and a moving wave. Asks for the microphone only at the first press.

### Bookmark (`B`)
Keeps this second as a moment card in the same note. Filled while the piece has one; pressing again removes it. Old browser-only bookmarks keep showing as filled and become cards the next time that piece is played.

### The card after saving
Beside the tools, about 5 seconds, longer while the pointer is on it, never over the video:

> [small picture] **But what is a neural network?** in *Neural Networks, Visually*
> Undo · Move

Move lists their notebooks and notes, then: "Just this" or "Everything from this lesson".

### This lesson's notes, without leaving
A fifth button opens a narrow panel over the right side: everything kept from this lesson by time, with delete, and tapping the time goes to that second. "Open in Notes" opens a new tab. This is what makes checking `/notes` unnecessary.

### Reading lessons and phones
Reading lessons have no picture to take: selecting text offers "Keep this", stored as a quote. Phones get the same tools inside the existing player options sheet.

## 5. The backbone

### 5.1 Who does what
```
player (cohort)            notes/shared/capture             notes storage
tool pressed  ──────────▶  resolvePlace → build blocks ──▶  append in one step ──▶ GitHub sync
              ◀──────────  receipt: where, how to undo
```
- `src/modules/notes/shared/capture/`: `contracts.ts`, `resolvePlace.ts`, `layout.ts`, `blocks.ts`, `useCapture.ts`. The cohort module imports only from here.
- `cohort/client/play/components/PlayToolsRail/`: buttons, writing box, recorder, card, panel.
- Opened at the first press of a tool, not with the page: opening the workspace reads every stored picture into memory.
- No new table and no new server route.

### 5.2 What is stored
- **On a note and a notebook:** `source: { cohortId, seasonId?, lessonId?, scope }`. On the notebook also `captureBy` and `keepIn`.
- **On every block:** Excalidraw's `customData.capture: { id, kind, cohortId, lessonId, chunkId, second, at }`. The panel, Undo, Move and the links all read this.
- **Ids are worked out, not random:** notebook `cohort-<cohortId>`, note `lesson-<lessonId>`; `-2` when the first was trashed.
- **Waiting captures:** a small store on the device, for a recording in progress or a failed save. Emptied when saved, tried again on the next visit.

The new fields must be added in every place that rebuilds a record field by field, or the next save erases them: the schemas in `contracts.ts`, `saveCanvasScene` and `refreshStateFromRepo` in `facade.ts`, and the notebook save in `notes.repository.ts`.

### 5.3 Four ways things get lost today, to fix first
0. **Fixed 2026-12-28.** **Opening a note blanked its pasted pictures.** Pasted and dropped media is an `embeddable` whose `link` is the data itself. Excalidraw refuses `data:` links when it loads a drawing and writes `about:blank`; the editor sees a change and saves it. Tried with the real hooks: opening is enough, no edit needed. The bytes stay stored and the element keeps `assetHash`, so they can be brought back. Fix: keep the bytes in `files` under a `fileId` (an `image` element), as Excalidraw's own pictures do; on load, turn old `asset://` links and `about:blank` with an `assetHash` into that form.
1. **The note is open in another tab.** An open drawing does not reload when another tab changes it, and its next save writes the whole drawing, erasing the capture. Fix: on save, blocks that are stored but that this editor never saw are merged in; an open drawing with no unsaved edits reloads.
2. **Two tabs save at once.** Each tab works from its own copy in memory. Fix: `appendToCanvasAtomic` takes a Web Lock, reads the disk again, adds the blocks and saves, in one go.
3. **Two devices add to the same note.** Sync compares whole notes, so both sides changing means a conflict. Fix: when both sides only added different blocks, keep both and ask nothing. Real clashes still go to the conflict panel.

### 5.4 Sync from the player
Take starting and stopping the sync out of `WorkspaceSyncControl.tsx` into one hook, used by Notes and by the player after the first capture. Only one tab syncs, as now. Someone without GitHub gets one quiet line in the panel, once: "These notes are on this device only", with Connect.

### 5.5 Sizes
- Pictures: WebP, at most 1600 px wide; about 30 to 130 KB in the tests. Always WebP: the dark editor washes out PNG, while WebP is drawn by our overlay in its true colours. Voice: 48 kbit/s, so 5 minutes is about 1.8 MB, under the 3 MB limit for one file.
- `media.ts` does not know `audio/webm` and `audio/mp4` and would store them as `.bin`: add both.

## 6. Order of work

| Phase | What | Done when |
|---|---|---|
| 0. Try the risky parts | Done, see §9 | |
| 1a. Pasted pictures (done) | §5.3, 0, on its own, before anything else | A pasted picture survives opening twice, and an already blanked one comes back |
| 1b. Safe storage | The rest of §5.3, and §5.2 | A capture survives an open editor, two tabs and two devices, each with a test |
| 2. Places | `resolvePlace`, columns, making notebooks and notes | Every row of §3.2 and §3.4 is a test |
| 3. Pen and bookmark, the card, Undo, Move | First usable release | Ten captures over three lessons land right, and `/notes` was never opened |
| 4. Camera, mic, the panel, sync from the player | | Same check, with GitHub connected, seen on a second device |
| 5. The rest | Settings in the notebook menu, reading lessons, phones, drawing on a picture | |

Also in phase 3: delete `PlayerToolbar/` (nothing uses it) and the unused `saveNotes`, `notesText` and `activeTool` in `usePlayback.ts`; carry any `sidequest_note_*` text over first.

Phases 1 and 2 change nothing people can see, and everything else stands on them.

## 7. Not in this plan
Turning voice into text, AI summaries, quizzes from notes, cohort-wide notes, a new text editor.

## 8. To decide: pictures from YouTube

| | How | Good | Bad |
|---|---|---|---|
| **A. Ask to share this tab (recommended)** | The browser asks once per visit; after that each press is instant and cropped to the video | The real frame | Chrome and Edge on computers only; the browser shows a "sharing" bar; YouTube's rules on saving frames need reading before release |
| B. Moment card only | Cover, time and link back | Works everywhere, no question asked | Not the picture they saw |

A falls back to B wherever it cannot work or the person says no, so B is built either way.

## 9. What the tests showed (2026-12-28)

Real editor, real storage code, empty test workspace. YouTube in a separate Chromium with the sharing question accepted automatically.

| Question | Answer | What it means |
|---|---|---|
| Do blocks made without Excalidraw look right? | Yes. Position, size and `customData` survive loading | Use the dark ink `#1e1e1e`; the dark editor turns it light. White ink is invisible |
| Does long text wrap? | Yes, if we measure with the font really loaded. Otherwise line ends are cut off | Load the note font before measuring. Long links, Hindi, Japanese and emoji are fine |
| Does voice work? | As an `embeddable`: no, the sound is lost. As a file on an `image` element without a link: yes, still plays after three rounds of opening and saving | Store it as a file. The link back to the second goes on the caption, because a link on the block replaces the sound |
| Can you press play on it? | No, the drawing layer catches the click | `MediaOverlay` needs its own play button. The browser's bar also does not fit in 320 px |
| Can you draw on a WebP picture? | No, the picture covers the line | Must be solved in phase 5 |
| Real YouTube frame, cropped? | Yes, 1600 × 900, 0.1 to 0.35 s a press; starting the share took 1 to 8 s | Use element capture (`restrictTo`): it leaves out our buttons over the video. Region capture (`cropTo`) keeps them, so it is the second choice |

Captions that are on are in the picture too.

Not tried: the browser's real sharing question and its bar, Edge, full screen, a real microphone, and the player on `/play` itself.


## 10. Organising itself (2026-12-28)

The example this has to get right: somebody watches lecture 4, then 2, and later 3.
- **By place in the cohort:** 2 stands before 4. When 3 comes, 4 and everything after it moves aside and 3 goes in the middle.
- **By when I watched it:** 4, 2, 3. New ones always go at the end.

### 10.1 Who wants what

| Somebody who... | Sets |
|---|---|
| follows a course and wants one page per lecture (default) | new note per lesson, headings by piece, in cohort order |
| wants a whole season on one page | new note per season, headings by lesson, in cohort order |
| jumps around and remembers things by when they saw them | headings in the order watched |
| keeps a diary: "what did I do on Tuesday" | new note per day, or headings by day |
| revises from pictures, or listens to their voice notes in a row | headings by kind |
| watches the same part twice and wants both times together | under a heading by video time (default) |
| wants the newest on top | under a heading, newest first |
| reads on a phone or prints | one long page instead of side by side |
| just wants a list | no headings |
| has several small cohorts on one subject | keep them in one notebook |
| settled on a way and wants it for every cohort | "Use this for new cohorts too" |
| changes their mind halfway | "Rearrange what is already there" sorts the old notes the new way too |

### 10.2 The settings
On the notebook, in Notes and from the player.

| Setting | Choices |
|---|---|
| Start a new note for | each lesson, each season, the whole cohort, each day |
| Headings | pieces, lessons, seasons, days, kinds, none |
| Order of headings | place in the cohort, when I watched it |
| Under a heading | time in the video, when I kept it, newest first |
| Layout | side by side, one long page |

A note keeps the settings it was made with. Changing them never rearranges an old note by itself; "Rearrange what is already there" does, and says so.

### 10.3 Making room without wrecking anything
- A new column opens a gap: everything to its right moves over, drawings too, so what was drawn next to a capture stays next to it. Inside a column, everything below moves down.
- A box, circle, line or arrow drawn across the gap grows instead of being torn from one side.
- A capture somebody moved by hand is theirs: it is never used to work out a place, and nothing puts it back. Only "Tidy up" does.
- New things never land on a drawing; they go to the next free spot.
- "Tidy up" (note menu) lays the whole note out again. Drawings follow the capture they are on or under.
- Moving between notes takes the drawings on the capture along.

### 10.4 Merging
The same `insert` puts a capture from another tab or device into a drawing that changed meanwhile, so both sides end up in order. Captures taken out are remembered on the note (`removed`), so another device does not bring them back.
