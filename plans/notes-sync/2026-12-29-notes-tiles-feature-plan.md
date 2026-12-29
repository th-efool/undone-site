# Notes tiles: what to add next

**Date:** 2026-12-29. **Status:** proposal, nothing here is built. **Basis:** a read of the current code and five research passes over about 35 apps (canvas, notes, study, productivity, interaction design). Most outside claims come from help pages, not from using the apps.

Size: **S** hours, **M** about a day, **L** several days. When: **1** first, then **2**, **3**, **Later**.

---

## 1. The idea that keeps it calm

One sentence decides every gesture: **what you get depends on where you point.**

| Where you point | Click | Double-click | Right-click / long press | Drag |
|---|---|---|---|---|
| Empty page | Clear selection | Write here | Page menu | Move the page |
| Just outside an edge | Add joined, right there | Same | "Add here" menu: choose the type | Move the page |
| Border between two notes | Scissors, or + to insert | Insert a note between | Border menu | Move the shape |
| On a note | Select | Write in it | Note menu | Move, push to join |
| On a link line | Small bar | Write a label | Link menu | Move the page |
| Several selected | - | - | Group menu | Move them all |

**Rules for everything below**

1. One place has one main action. Never two meanings for a click on the same spot.
2. Hover shows a preview of the result, not a new button.
3. Hover controls: faint edge at once, control after about 0.3 s of rest, gone after about 0.5 s. Never while typing, dragging or panning. Escape hides them.
4. Menus have 4 to 8 items in at most three groups, and hide what does not apply. Delete is last.
5. Nothing exists only as a hidden gesture: there is always a menu route, for touch and keyboard too.
6. Things move as little as possible: 150 to 250 ms, no bounce, instant with reduced motion.
7. Everything is one undo step. No message when the result is plain to see.
8. A new always-visible button must replace an old one.

---

## 2. What you asked for, designed

### 2.1 Cutting (round 1)
**Now:** the cut piece jumps a fixed 40, then moves down again if something is in its way.

| # | Change | Size |
|---|---|---|
| C1 | Gap of about 14 instead of 40: clearly apart, still neighbours | S |
| C2 | The smaller piece moves; the bigger one stays still | S |
| C3 | If something is in the way, that thing moves over by just enough. The cut piece never jumps past it | M |
| C4 | On hover, a dashed line shows exactly where it will cut | S |
| C5 | The piece slides apart in about 180 ms and its corners round as it goes | S |
| C6 | Drop the "Separated" message; Ctrl Z is enough because the result is visible | S |
| C7 | Scissors turn up after a short rest, so they don't flash when you pass over | S |
| C8 | Pushing the two back together remembers how they were lined up | S |

### 2.2 Adding beside a note (round 1)
**Now:** a new note always lines up with the top or left corner, wherever you clicked.

| # | Change | Size |
|---|---|---|
| A1 | The new note docks where you clicked: its first line sits level with the pointer | S |
| A2 | It snaps to the top, middle or end of the edge when you are close to one | S |
| A3 | If that spot is taken, it uses the nearest free stretch of the same edge | M |
| A4 | A narrow gap gets a narrower note (down to 160) instead of pushing things away | M |
| A5 | A faint ghost of the note shows its place and size before you click; it replaces the thick edge line | M |
| A6 | Remove the two + buttons beside a selected note | S |
| A7 | Right-click by an edge picks what to add: Write, Tasks, Table, Board, Maths, Picture, Draw | S |
| A8 | Paste while pointing at an edge joins the pasted thing there | S |
| A9 | Drop a file on an edge to join it there | S |

### 2.3 Inserting between two joined notes (round 1)
The + stays only here, as you said.

| # | Change | Size |
|---|---|---|
| I1 | The border shows one small control in two halves: **scissors and +** | M |
| I2 | + opens a space the width of the border and starts a note joined to both | M |
| I3 | Short borders (under about 56 px) show scissors only; insert stays in the menu and on double-click | S |
| I4 | Drag a loose note onto a border to slot it in between | M |
| I5 | Deleting a middle note closes the gap, so the neighbours stay joined | M |

### 2.4 Graph links between separate notes (round 2)
Joined means "one thing". A link means "these relate".

| # | Change | Size |
|---|---|---|
| L1 | A selected note shows **one** small dot at its corner. Drag it onto another note to link | M |
| L2 | Drop it on empty page to make a new linked note | S |
| L3 | "Link to..." in the note menu, then click the other note (touch and keyboard) | S |
| L4 | With two notes selected, "Link" sits next to "Join" | S |
| L5 | Look: one thin soft curve behind the notes, no arrow; it finds the nearest sides again when notes move | M |
| L6 | Double-click a line to label it ("because", "leads to"). Emptying the label removes it | S |
| L7 | Click a line for a tiny bar: arrow none / one way / both, go to other end, cut | S |
| L8 | Hovering the middle of a line shows the same scissors as borders | S |
| L9 | Push linked notes together and the line hides; cut them apart and it returns | S |
| L10 | Selecting a note keeps its linked notes clear and gently fades the rest | S |
| L11 | Links appear in pictures, PDF and Markdown exports ("Related: ...") | M |
| L12 | Link to a note in **another** page; a small mark on the tile opens it | L |

**Not doing:** dots on every side when hovering. It is the loudest complaint found about Miro (accidental lines).

### 2.5 Menus by place (round 1)
The page has no right-click menu of its own today.

- **Empty page:** Write here, Add (submenu: Tasks, Table, Board, Maths, Picture or file, Draw), Paste | Tidy up, Select all | Fit everything
- **By an edge:** the types from A7
- **A note:** Write or Open, Turn into (submenu), Colour (a row of dots) | Link to..., Copy link, Find related, Pull out | Duplicate, Move to another note..., Export this | Delete
- **Extra on a picture:** Get its text, Add a caption, Cover parts. **On a table or board:** row and column actions for the cell you clicked
- **A border:** Insert between, Separate, Swap the two
- **A link:** Label, Arrow, Go to other end | Cut
- **Several notes:** Join, Link (when two), Tidy these, Colour | Duplicate, Move to another note..., Export these | Delete
- **Selected words:** the browser's own menu stays, so spelling fixes still work

---

## 3. The long list

### 3.1 Moving, joining and arranging
| # | Feature | Size | When |
|---|---|---|---|
| M1 | Hold a key while dragging to place notes close without joining | S | 2 |
| M2 | Alt-drag duplicates, as in most canvas apps (today it pulls a note out; that moves to scissors and the menu) | S | 2 |
| M3 | Light guide lines when edges line up; snap within 8 px | M | 2 |
| M4 | Arrow keys nudge a selected note, Shift for bigger steps | S | 2 |
| M5 | Swap two joined notes | S | 2 |
| M6 | Tidy only what is selected | S | 2 |
| M7 | Resize from the left edge and corners; double-click the edge to fit the words | M | 2 |
| M8 | Resizing a border between two notes makes one wider and the other narrower | M | 3 |
| M9 | Lock a note or a whole shape in place | S | 3 |
| M10 | Fold a shape to its title with a count ("+4"), one click opens it | M | 3 |
| M11 | Named area: a soft background with a title that carries what is on it | M | 3 |
| M12 | Dragging to the screen edge scrolls the page | S | 2 |
| M13 | Lasso with the pen tool to select handwriting and notes | M | Later |

### 3.2 Getting around
| # | Feature | Size | When |
|---|---|---|---|
| G1 | Shift 1 fits everything, Shift 2 goes to the selection, Shift 0 is 100% | S | 1 |
| G2 | Hold Space and drag to move the page (tap Space still finds related) | S | 2 |
| G3 | "Back to where I was" after a jump from Find or a link | S | 2 |
| G4 | An arrow at the screen edge when everything is out of view; click to return | S | 2 |
| G5 | Contents: headings and titles of the page as a list, inside Find | M | 2 |
| G6 | Arrow keys walk between joined and linked notes | M | 3 |
| G7 | Remember the view for each device (built, 2026-12-29) | - | done |
| G8 | Present: step through shapes one at a time, full screen | M | 3 |

### 3.3 Writing
| # | Feature | Size | When |
|---|---|---|---|
| W1 | **Backspace right after auto-formatting gives back what you typed.** Makes automatic Markdown safe | S | 1 |
| W2 | Turn into: words, heading, bullets, tasks, quote, code, study card | S | 1 |
| W3 | Markdown inside table cells and board cards | M | 1 |
| W4 | Drag a line up or down by a small handle at its left; drop it outside to make a new note | M | 2 |
| W5 | Alt Up / Alt Down moves the current line | S | 2 |
| W6 | Split a note at the cursor into two joined notes; merge two joined notes into one | M | 2 |
| W7 | Fold a heading and everything under it | M | 2 |
| W8 | After pasting, a small fading chip: keep style, plain, or link as title | S | 2 |
| W9 | Text pasted from the web keeps a quiet link to its source (can be turned off) | S | 2 |
| W10 | Two highlight colours more, for example "important" and "ask about this" | S | 2 |
| W11 | Callout: `!` and space makes a boxed line | S | 3 |
| W12 | Code colours and a copy button on code blocks | M | 3 |
| W13 | Pasting a Markdown table makes a real table | S | 1 |
| W14 | Smart quotes, dashes and arrows (`->`), with W1 to undo them | S | 3 |
| W15 | Footnotes | M | Later |
| W16 | Emoji by `:name` | S | 3 |

### 3.4 Links between pages
| # | Feature | Size | When |
|---|---|---|---|
| P1 | `[[` finds a page or makes a new one; the link follows renames | M | 2 |
| P2 | "Linked from" at the end of the page, hidden when empty | M | 2 |
| P3 | Rest on a link to preview the page (with Ctrl while writing) | M | 3 |
| P4 | Copy a link to one note on the page | S | 2 |
| P5 | Move or copy a note to another page | M | 2 |
| P6 | Merge two pages; turn a shape into its own page | M | 3 |

### 3.5 Studying
| # | Feature | Size | When |
|---|---|---|---|
| S1 | "Make a card" on selected words. Highlighting alone is weak; recalling is strong | S | 1 |
| S2 | Hide words: selected words become a gap to recall | M | 1 |
| S3 | "Test me" on the page: answers and gaps are covered, tap to reveal | M | 2 |
| S4 | Cover parts of a picture; suggest boxes from the text it already reads | M | 2 |
| S5 | Type the answer, and "both ways", as options on a card | S | 3 |
| S6 | Exam date on a notebook; reviews space themselves to finish in time | M | 2 |
| S7 | "12 cards ready, about 4 minutes" in place of red counts | S | 2 |
| S8 | Missed days rearrange quietly. No streak-loss messages | S | 2 |
| S9 | Cornell and "Explain it simply" as starting pages | S | 3 |
| S10 | Study several pages, or one notebook, together | M | 3 |
| S11 | Import and export Anki decks | M | Later |

### 3.6 Lectures, PDFs and slides
| # | Feature | Size | When |
|---|---|---|---|
| D1 | A PDF opens as pages you can lay out as joined notes | L | 3 |
| D2 | Mark words in a PDF and drag them out as a note that remembers its page | L | 3 |
| D3 | Write on top of slides and pictures | M | 3 |
| D4 | "Lost here" key in a lecture: marks the spot to revisit | S | 2 |
| D5 | Phone photo straightens and brightens a whiteboard | M | Later |
| D6 | Recording tied to what you were writing; tap words to hear that moment. Needs a consent notice and storage | L | Later |
| D7 | Cite: paste a DOI or book number, get the reference | M | 3 |

### 3.7 Maths, tables and boards
| # | Feature | Size | When |
|---|---|---|---|
| T1 | Chemistry and units in formulas (`\ce`, `\pu`), if the maths library's extension fits | S | 1 |
| T2 | Column total, average or count at the foot, shown only once chosen | S | 2 |
| T3 | Click a column heading for sort and filter, with a clear mark when on | M | 2 |
| T4 | Column kinds: number, date, tick box, choice | M | 3 |
| T5 | Drag rows and columns; resize columns | M | 2 |
| T6 | Chart from a table | M | 3 |
| T7 | Graph from a formula, with sliders | M | 3 |
| T8 | Open a board card for longer notes, a day and a tick list. Filled details stay visible, empty ones hide | M | 2 |
| T9 | Colour or limit per board column | S | 3 |
| T10 | Diagram from a few typed lines (`a -> b`) made of real linked notes | M | Later |

### 3.8 Drawing and pictures
| # | Feature | Size | When |
|---|---|---|---|
| V1 | Pen colours, two thicknesses, highlighter, rubber | M | 2 |
| V2 | Hold at the end of a stroke to straighten it into a line, box or circle | M | 3 |
| V3 | Crop and rotate a picture | M | 2 |
| V4 | Handwriting to text | L | Later |
| V5 | Smooth, pressure-aware lines with a stylus; ignore the palm | M | 3 |

### 3.9 Tasks and time
| # | Feature | Size | When |
|---|---|---|---|
| K1 | Repeats from words: "every mon", "every 2 weeks" | M | 2 |
| K2 | Two kinds: on schedule, or counted from when you finish. No pile of missed copies | S | 2 |
| K3 | Snooze: tonight, tomorrow, next week, pick | S | 2 |
| K4 | Steps inside a task | S | 2 |
| K5 | Recognised dates light up while typing; Backspace undoes it | S | 2 |
| K6 | Reminder at the time, in the browser, asked for only when first used | M | 2 |
| K7 | Tasks carry over between devices (known gap today) | M | 1 |
| K8 | Gentle end-of-day look: done, time focused, move the rest. Never opens by itself | M | 3 |
| K9 | Start the focus timer from any task line in a page | S | 2 |
| K10 | Two-way calendar. Needs account sign-in | L | Later |

### 3.10 Finding and doing
| # | Feature | Size | When |
|---|---|---|---|
| F1 | Ctrl K also runs actions ("new table", "export", "tidy"), not only finds. One home for rare things, no extra buttons | M | 2 |
| F2 | Filters in Find: pictures, tables, tasks, highlights, colour | M | 2 |
| F3 | Find and replace on a page | S | 3 |
| F4 | Recent searches | S | 3 |
| F5 | Shortcut sheet you can search, kept current from one list | S | 2 |

### 3.11 Library and capture
| # | Feature | Size | When |
|---|---|---|---|
| B1 | Quick note shortcut that continues the last scrap | M | 2 |
| B2 | Sort: last changed, name, made. Favourites on top | S | 2 |
| B3 | Archive for finished terms, apart from Trash | M | 2 |
| B4 | Starting pages: lecture, lab report, revision, meeting, project. Save your own | M | 2 |
| B5 | Today page beside today's tasks; made only when you write in it | M | 3 |
| B6 | Notebooks inside notebooks, one level | M | 3 |
| B7 | Select several notes to move, archive or export | M | 2 |
| B8 | Phone share sheet: send a photo, link or text into Notes | M | 3 |
| B9 | Import from Notion, Obsidian, Apple Notes, OneNote (Markdown and HTML first) | L | 3 |
| B10 | Browser clipper | L | Later |

### 3.12 Trust, sharing and history
| # | Feature | Size | When |
|---|---|---|---|
| H1 | Earlier versions of a page: preview, restore, or copy one note back | L | 2 |
| H2 | Undo that survives closing the page | M | 3 |
| H3 | Clear "saved on this device / synced" wording, with what to do when it fails | S | 2 |
| H4 | Share one shape instead of the whole page | M | 3 |
| H5 | Comments on a shared note | L | Later |
| H6 | Live cursors on tile pages (known gap today) | L | Later |
| H7 | Lesson additions stay on tile pages (today they switch the page to the old editor) | L | 2 |

### 3.13 Comfort and access
| # | Feature | Size | When |
|---|---|---|---|
| E1 | Dark page to match the app, with the same contrast test | M | 2 |
| E2 | Page colour: mist, paper, slate, white | S | 2 |
| E3 | Text size, line spacing and letter spacing | S | 2 |
| E4 | Read aloud, with the line marked | M | 3 |
| E5 | Focus: fade everything but the note you are in | S | 2 |
| E6 | Everything reachable by keyboard and announced to screen readers | L | 2 |
| E7 | Dictation, with a plain note on whether audio leaves the device | M | Later |
| E8 | Phone: long press opens the same menus; tap a note and the border and edge controls appear | M | 1 |

---

## 4. Tiny things people feel
- The caret is already in a new note, always.
- Empty notes vanish without asking (already so); a note with only a title stays.
- New notes take the neighbour's colour family but a different shade (already so).
- Typing never moves other notes until you stop.
- Escape always steps back one level: menu, writing, selection.
- The bar over a note never covers words you are reading.
- Dropping something shows where it will land before you let go.
- Deleting closes the space it left.
- Copying notes and pasting into Word, mail or chat gives clean text with real tables.
- Pasting a link over words links them (already so).
- Double-click a border drag handle to even out two notes.
- Ticking the last task in a list gives a small, quiet mark, no confetti.
- Hints appear once, at the first border or edge you meet, and go for good once used.
- No tour. Tours showed no measurable benefit in the study we found.

---

## 5. Settings
One window, four groups, most people never open it.

- **Look:** theme, page colour, text size, spacing, font
- **Writing:** automatic Markdown on or off, smart punctuation, spelling, keep web source links, ticked tasks move down
- **Page:** join when close (on, or only with a key), guide lines, hover controls (on, or only on selection), mouse wheel moves or zooms, less motion
- **Study and tasks:** cards a day, reminder time, timer lengths, first day of the week, quiet hours
- **Data** stays where it is: sync, export everything, storage used

---

## 6. Leave out on purpose
- A map of all your notes. In the discussions we found people mostly admire it, then switch it off.
- Link types, link colour panels, layers, align and distribute rows.
- A database inside notes.
- AI buttons in every menu.
- Streak warnings and overdue badges.
- A minimap that is always there.

---

## 7. Order of work
| Round | What it feels like | Items |
|---|---|---|
| **1. Hands** | Cutting, adding and inserting feel right, and every place has its menu | 2.1, 2.2, 2.3, 2.5, G1, W1, W2, W3, W13, S1, S2, T1, K7, E8 |
| **2. Links** | Ideas connect, on the page and between pages | 2.4, P1, P2, P4, P5, M1 to M7, W4 to W10, F1 |
| **3. Study and trust** | Notes become revision, and nothing can be lost | S3, S4, S6 to S8, H1, H3, H7, B1 to B4, B7, E1 to E3, E5, E6 |
| **4. Depth** | The rest of "2" (tasks, tables, pen), then "3" | remaining |

Round 1 is large, so split it: **1a** borders, edges, menus, phone (2.1, 2.2, 2.3, 2.5, G1, E8), then **1b** the rest.

**How we know a round worked:** a new person adds, cuts, inserts and undoes without being told how; no accidental joins, cuts or links in ten minutes of real writing; the number of always-visible buttons has not gone up.

## 8. Decisions to make
1. **Alt-drag:** duplicate (as elsewhere) or pull out (as now)? Suggested: duplicate.
2. **Border control:** scissors and + together, or scissors with + only on double-click? Suggested: together.
3. **Dark page:** follow the app's theme, or stay light by default? Suggested: stay light, offer dark.

## 9. Main sources
- Obsidian Canvas https://obsidian.md/help/plugins/canvas, Freeform https://support.apple.com/guide/freeform/frfm1e6c3d3e/mac, Milanote https://help.milanote.com/en/articles/111391-lines, Scrintal https://scrintal.gitbook.io/scrintal-support-docs/working-with-blocks
- Accidental lines in Miro https://community.miro.com/ideas/be-able-to-turn-off-the-automatic-connection-lines-6787
- Menus https://developer.apple.com/design/human-interface-guidelines/context-menus, hover timing https://www.nngroup.com/articles/timing-exposing-content/, tours https://www.nngroup.com/articles/mobile-tutorials/
- Practice testing and spacing https://www.aft.org/ae/fall2013/dunlosky, https://pubmed.ncbi.nlm.nih.gov/19076480/, streaks https://udel.edu/udaily/2024/march/power-of-streaks-motivation-jackie-silverman
- Backspace undoes formatting https://workspaceupdates.googleblog.com/2014/09/automated-lists-backspace-to-undo.html, repeats https://www.todoist.com/help/articles/introduction-to-recurring-dates, unused features in Arc https://browsercompany.substack.com/p/letter-to-arc-members-2025

The hover times, pixel sizes and gaps are starting points to try by hand. No source gave a distance for cutting apart.
