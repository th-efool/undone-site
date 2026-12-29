# Board: what to add next

**Date:** 2026-12-29. **Status:** being built; section 8 says what is done. **Basis:** a read of the board's code, using the board at 1280 px and at phone size with emulated touch, and two research passes over eleven other apps. Most outside claims come from help pages, not from using the apps. Where a page was seen only as a search summary, section 10 says so.

Size: **S** hours, **M** about a day, **L** several days. When: **1** first, then **2**, **3**, **Later**.

What the board does already is in `2026-12-29-board-concept.md`. Nothing from there is listed here as new.

---

## 1. The idea that keeps it calm

One sentence decides every gesture: **the place you touch is the thing you change, and you always see what happened.**

### With a mouse and keyboard

| Where you point | Click | Double-click | Right-click | Drag |
|---|---|---|---|---|
| Empty part of a column, or below it | Clear selection | Write a card there | Add here, Paste | - |
| Empty page beside the columns | Clear selection | - | Board menu | - |
| Column name | - | Rename | Column menu | Move the column |
| A card | Open it | - | Card menu | Move it |
| A card's box | Finish or reopen | - | Card menu | - |
| Free time in Week | Plan the picked card | Write a card at that time | - | - |
| A planned card in Week | Open it | - | Card menu | Change its time |
| A filter chip | Remove it | - | - | - |

### With a finger

Its own set, not the mouse table made small. A finger has no hover and no right-click, and covers what it touches.

| Where you touch | Tap | Swipe | Hold | Drag |
|---|---|---|---|---|
| A card | Open it | Right: finish. Left: its options | Lift it | Move it, also onto a column name |
| A card while picking | Pick or drop it | - | - | - |
| Column name | Go there; again for its options | Slide along to flick through | - | - |
| The page | - | Next column, or next day | - | - |
| The + button | Write a card for the place you are looking at | - | - | Carry it to the exact place the card should go |
| A sheet | - | Down closes it | - | Follows the finger |

**Rules for everything below**

1. One place has one main action.
2. Every change you may not have meant shows one short message with Undo, on the phone too.
3. A gesture is never the only way. Menus and buttons do the same (WCAG 2.5.7 asks for this).
4. The board never hides, moves or deletes a card without saying so.
5. Menus hide what does not apply. Delete is last.
6. A new always-visible button must replace an old one.
7. A detail shows on a card only once it is used.
8. Plain words. No streaks, no scolding, no red apart from late and urgent.

---

## 2. What is rough today

Found by using it. Each was reproduced, or read in the code where marked (code).

### 2.1 Trust (round 1)

| # | Now | Change | Size |
|---|---|---|---|
| R1 | Deleting a column also deletes its **archived** cards for good, and the message does not count them | Its cards go to the archive. The message says so, with Undo | S |
| R2 | Ticking a card says nothing. On a phone the only undo is inside Board tools | "Finished" with Undo, everywhere | S |
| R3 | A card finished from Doing goes back to To do when you reopen it | It goes back where it came from | S |
| R4 | With a filter on, a new card that does not match disappears without a word | "Added, but your filter hides it", with Show | S |
| R5 | A filtered column still shows its full count, and an emptied one shows nothing | "2 of 9 cards" and Clear all beside the chips; "No matches" in the column | S |
| R6 | Dragging several cards leaves no message and no history (code) | Same message and history as moving them by menu | S |

### 2.2 Hands (round 1)

| # | Now | Change | Size |
|---|---|---|---|
| H1 | Double-click and right-click on empty space do nothing | As in the table above | S |
| H2 | Right-click on a column name opens the browser's menu | The column's menu | S |
| H3 | A new card can only go to the bottom | "Add a card below" in the card menu, or Shift N while pointing at a card | M |
| H4 | The day limit, and the day count and column in Automations, change by clicking through values blind | A small list to choose from | S |
| H5 | The front of a card shows raw Markdown (`Some **notes** - a`) | The same words, without the signs | S |
| H6 | Trello help says "paste JSON"; kinds of custom field are in capitals | Plain words | S |

### 2.3 Phone (round 1)

| # | Now | Change | Size |
|---|---|---|---|
| P1 | + in Week or List throws you back to Board | It writes a card where you are: on the shown day in Week, in the first column in List | M |
| P2 | No way to change several cards at once | "Pick cards" in the card's options, then tap; a bar in thumb reach moves, dates, labels or archives them | M |
| P3 | A new card always lands at the end | Drag + to the exact place; the add bar opens there | M |
| P4 | Length is missing from the card's options | Add it beside due day | S |

---

## 3. The long list

### 3.1 Cards
| # | Feature | Size | When |
|---|---|---|---|
| C1 | "Not now": hide a card until a day; it comes back by itself. A quiet line says how many are away | M | 2 |
| C2 | Copy a link to one card; opening it opens the card | S | 3 |
| C3 | Turn steps into cards, and a card into a step of another | M | 3 |
| C4 | "Waiting for" with a name, shown as a small mark | S | 3 |
| C5 | Card face: small, normal | S | 3 |
| C6 | Merge two cards | S | Later |

### 3.2 Columns
| # | Feature | Size | When |
|---|---|---|---|
| L1 | Finished columns show the latest 20; "Show 34 older" opens the rest | S | 2 |
| L2 | "Archive cards finished over 30 days ago" as a rule, off until chosen | S | 2 |
| L3 | Finished cards sort by when they were finished | S | 2 |
| L4 | Keep a column sorted. While on, dragging inside it is off and the heading says why, as in GitHub | M | 3 |
| L5 | One line of help under a column name ("only what I can do this week") | S | 3 |
| L6 | Join two columns | S | Later |

### 3.3 Adding
| # | Feature | Size | When |
|---|---|---|---|
| A1 | Recognised words light up while typing; a click on one keeps it as plain words | M | 2 |
| A2 | Paste a link and its title becomes the card, link kept | S | 3 |
| A3 | Add from anywhere in the app: Ctrl K, "new card in..." | M | 3 |
| A4 | Hand over a syllabus or a photo and choose which cards to keep | L | Later |
| A5 | Phone share sheet: text or link becomes a card. Android only; iPhone browsers do not offer it | M | Later |

### 3.4 Moving
| # | Feature | Size | When |
|---|---|---|---|
| V1 | "To the top" and "To the bottom" in Move to | S | 2 |
| V2 | Move or copy a card to another board | M | 3 |
| V3 | Shift-click picks everything between two cards | S | 2 |

### 3.5 Views
| # | Feature | Size | When |
|---|---|---|---|
| W1 | People reading a shared board can use Week, Table and Filter for themselves | M | 2 |
| W2 | Save a view: filter, rows and shown details, under a name | M | 3 |
| W3 | Rows by due day (late, this week, later) | S | 3 |
| W4 | Several boards in one Week | L | Later |

### 3.6 Week and time
| # | Feature | Size | When |
|---|---|---|---|
| T1 | **"You usually need 1.6x."** Once five finished cards have both a guess and a real time, the card panel offers a better guess. One tap takes it | M | 2 |
| T2 | Missed times: a card whose planned day has passed returns to "Not planned yet" under "Missed", with one button to plan them again | M | 2 |
| T3 | Double-click a free time to write a card there | S | 2 |
| T4 | Drag the end of a planned card to change its length | M | 2 |
| T5 | Earlier and later hours when a card needs them (today 8am to 10pm is fixed) | M | 3 |
| T6 | Weekly class times as grey blocks, so a day's room is honest | M | 3 |
| T7 | "Plan my week": suggests times for what is due, you accept or undo | L | 3 |
| T8 | Look back: finished cards, hours by label, guess against real. Opened from the board menu, never by itself | M | 2 |

### 3.7 Timer
| # | Feature | Size | When |
|---|---|---|---|
| F1 | At the end: finished, 10 more minutes, or stop | S | 3 |
| F2 | Correct the time spent by typing it | S | 3 |
| F3 | Next step shown beside the running time | S | 3 |

### 3.8 Studying and revision
| # | Feature | Size | When |
|---|---|---|---|
| S1 | **Exam day on a label.** The label shows "12 days", and revision of its cards fits before that day | M | 3 |
| S2 | After a revision: easy, fine, hard; it moves the next one | S | 3 |
| S3 | Study cards from linked notes open from the card | M | 3 |
| S4 | "Break this down": suggests steps for a big card, you pick | M | Later |

### 3.9 Filters and finding
| # | Feature | Size | When |
|---|---|---|---|
| Q1 | "Today": late, due today or planned today, in one press | S | 2 |
| Q2 | Filter by priority, and by length ("under 30 minutes") | S | 2 |
| Q3 | Words are also searched in steps and custom fields | S | 2 |
| Q4 | Cards appear in the app's own search | M | 3 |

### 3.10 Automations
| # | Feature | Size | When |
|---|---|---|---|
| X1 | Rules from sentences: when a card arrives in / is due / gets a label, then move / label / date | L | 3 |
| X2 | "What the board did": the last things rules changed, with undo | S | 3 |

### 3.11 Templates
| # | Feature | Size | When |
|---|---|---|---|
| Y1 | Save this board's columns and labels as my own template | M | 3 |
| Y2 | Card template per column (lab report always has the same five steps) | M | 3 |

### 3.12 In and out
| # | Feature | Size | When |
|---|---|---|---|
| I1 | Bring in a CSV, with a look at the result first | M | 3 |
| I2 | Print a week or a column | S | 3 |
| I3 | Notion and Todoist files | M | Later |

### 3.13 Notes, tile pages and tasks
| # | Feature | Size | When |
|---|---|---|---|
| N1 | Make a page from a card, joined both ways | S | 3 |
| N2 | A tile page shows the cards that link to it | M | 3 |
| N3 | Drag a task from Tasks onto the board | M | Later |

### 3.14 Working together
Needs database changes. Planned in `2026-12-29-kanban-phase6-collab-plan.md`: members, comments, live editing. Not started without your word.

### 3.15 History and trust
| # | Feature | Size | When |
|---|---|---|---|
| Z1 | Redo (Ctrl Shift Z) | M | 2 |
| Z2 | "Yesterday's board": keep a copy a day for two weeks, look and bring back | L | 3 |
| Z3 | Deleting for good from the archive asks once more | S | 1 |

### 3.16 Phone
| # | Feature | Size | When |
|---|---|---|---|
| M1 | Choose what a left swipe does: options, tomorrow, not now | S | 3 |
| M2 | "One at a time": go through late and undated cards, each with today, tomorrow, not now, finish | M | 3 |
| M3 | Follow the phone's text size | M | 3 |
| M4 | Reminder at the time. iPhone allows it only once Undone is on the Home Screen | L | Later |

### 3.17 Comfort and access
| # | Feature | Size | When |
|---|---|---|---|
| E1 | Dark board | M | 3 |
| E2 | Shortcut sheet you can search | S | 3 |
| E3 | A clear focus ring and spoken result for every move, checked with a screen reader | M | 2 |

---

## 4. Tiny things people feel
- The message about a card never covers the card, or the button you are about to press.
- After adding between two cards, the next one goes right below it, so a list can be written in order.
- Undo brings the card back and shows it.
- The view stays where it is after a move. Trello users complain that it jumps.
- Ticking the last card in a column gives no party, only an empty column.
- A card finished by swipe closes the gap softly instead of blinking away.
- Holding a card near a column's edge scrolls only when you wait there.
- An empty board says one thing to do, not five.
- The browser's back button closes what is on top.
- Late cards say "Yesterday", not "1 day overdue".

## 5. Settings
No settings window. Display holds what you see, Automations holds what the board does, the day limit sits in Week. If a new choice fits none of the three, it should probably not exist.

## 6. Leave out on purpose
- Points, sprints, burndown and swimlane rules.
- Streaks, scores, badges, or red counts of what you failed to do.
- Promises of better marks. A study of over 9,000 students given planning help and reminders found no measurable gain in grades.
- Automatic closing of cards. Fizzy moves untouched ones away after 30 days; here that stays an offer you switch on.
- An inbox panel beside the columns. Trello users complained that it squeezes the board.
- Reactions, covers that fill the card, or animated backgrounds.
- AI buttons in every menu.

## 7. Order of work

| Round | What it feels like | Items |
|---|---|---|
| **1. Trust and hands** | Nothing surprises you, and you can add and fix right where you point | 2.1, 2.2, 2.3, Z3 |
| **2. Honest time** | The board knows how long things really take, and lets go of what is not for now | C1, L1 to L3, A1, V1, V3, W1, T1 to T4, T8, Q1 to Q3, Z1, E3 |
| **3. Study and depth** | Exams, own templates, saved views, more rules | the rest of "3" |

**How we know a round worked:** a new person adds, moves, finishes and takes back a card without being told how, on a computer and on a phone; no card is ever "lost"; an old board opens and saves with nothing missing; the number of always-visible buttons has not gone up; 1,000 cards still drag smoothly.

## 8. Built so far
**Round 1, all of it** (2026-12-29): R1 to R6, H1 to H6, P1 to P4, Z3. Also Ctrl V on the board makes cards of copied lines.

**Round 2, all of it** (2026-12-29): C1, L1 to L3, V1, V3, W1, T1 to T4, T8, Q1 to Q3, Z1. Two differ from the list:
- A1: what was understood stands below the field as chips, and a press on one keeps it as plain words. The words in the field itself do not light up.
- E3: a card that leaves its column hands the keyboard's place to the next one, and moves are announced. **Not** tried with a real screen reader.

**From round 3** (2026-12-29): S1 (exam day on a label), F2 (correct the time worked), and the first half of C3 (steps become cards; a card does not yet become a step).

Finished columns always stand latest first, so a card dropped there goes on top.

## 9. Decisions to make
The suggested answer is used until you say otherwise.
1. **Deleted column:** archive its cards, or ask each time? Suggested: archive.
2. **"Not now":** hide the card, or a column for it? Suggested: hide, with a line saying how many are away.
3. **Real pace:** show it only in the card panel, or on every card? Suggested: panel only.
4. **Old finished cards:** archive by themselves? Suggested: off until chosen.
5. **Shared boards:** may readers use Week and filters? Suggested: yes, for themselves only.
6. **Working together** needs a database change. Start it? Suggested: after round 2.

## 10. Main sources
**Opened** (read through a summarising tool, so paraphrased):
- Things: carrying + to the exact place, picking several by swipe https://culturedcode.com/things/support/articles/2803582/ and a review that praises it https://www.macstories.net/reviews/things-3-beauty-and-delight-in-a-task-manager/
- Fizzy: untouched cards move away, few choices in a column https://help.fizzy.do/3/fizzy-help-guide.md
- Trello Planner https://support.atlassian.com/trello/docs/trello-planner/ and Notion boards https://www.notion.com/help/boards
- Swipe that can be switched off, to avoid accidents (TickTick, old post) https://blog.ticktick.com/?p=72
- Every drag needs a tap route https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html, swipes too https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html, touch size https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- Limits of a web page on phones: vibration https://developer.mozilla.org/en-US/docs/Web/API/Navigator/vibrate, share sheet https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/share_target, iPhone https://firt.dev/notes/pwa-ios/ and https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/, keyboard https://developer.chrome.com/blog/viewport-resize-behavior

**Seen only as search summaries**, open before quoting:
- Trello complaints: view jumps after a move https://community.atlassian.com/forums/Trello-questions/Trello-move-card-gt-The-view-jumps-also/qaq-p/2514101, layout squeezed by the inbox https://community.atlassian.com/forums/Trello-questions/Feedback-about-new-Trello-layout/qaq-p/3064339, a forgotten filter as the usual reason for "lost" cards https://community.atlassian.com/t5/Trello-articles/Can-t-find-your-Trello-cards-Try-these-troubleshooting-tips/ba-p/2947608
- Linear snooze https://linear.app/docs/triage and board https://linear.app/docs/board-layout, GitHub sorted boards https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-board-layout, KanbanFlow timer https://kanbanflow.com/time-tracking, MeisterTask pinboard https://support.meistertask.com/hc/en-us/articles/360015801179, Vikunja sorting Done by latest https://community.vikunja.io/t/kanban-sort-done-bucket-by-most-recently-completed-tasks/2525, Todoist rescheduling https://www.todoist.com/help/articles/plan-your-day-with-the-today-view-UVUXaiSs
- Guesses against real time: 37 students guessed 33.9 days for a thesis and took 55.5 https://bear.warrington.ufl.edu/brenner/mar7588/Papers/buehler-et-al-1994.pdf. The 1.6x in T1 is only an example from those numbers; the hint itself is untested
- Fewer things at once went with shorter times in five software teams, not a proof for one person https://www.sintef.no/en/publications/publication/1637884/
- Revision gaps depend on the exam day https://pubmed.ncbi.nlm.nih.gov/19076480/
- Planning help without better grades https://jhr.uwpress.org/content/57/1/1

We searched little for complaints, and found no proof that students in particular praise any of these. Sizes, day counts and the "five cards" limit are starting points to try by hand.
