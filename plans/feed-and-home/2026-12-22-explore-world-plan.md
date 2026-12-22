# Explore = the world map (replaces `/explore`)

Design source: Figma `Cn7DGfAndV4W6lK2itQdUr`, page "Search page". Status: building 2026-12-22.

## The rule

Nothing on the page is written by hand. One list of real public cohorts comes in, and every section is a different view of that list. Mock cohorts, mock learner counts and mock rooms are gone. If there is no data, the section says so or hides.

## What happens when someone publishes a cohort

1. The release route clears the `explore-catalog` cache tag, so the next visitor gets the new list.
2. It is sorted into one **topic** (see below).
3. It becomes the carriage right behind the engine. Older carriages move back one place. The train holds the newest 8.
4. If its topic had no cohorts yet, that landmark moves to the top of the globe. Every landmark is always in full colour, with no counts or "new" tags.
5. It is offered on the suitcase as a way to earn its topic's label, and gets a place among the random moments (short pieces of its lessons) and a capsule in the machine.
6. If people join, it climbs into "Talk of the town".

## A new kind of topic

- `topics.ts` has a fixed list of topics. Each has a name, matching words, a landmark, and fallback cover art. Matching reads `primaryTopic`, `categories`, `tags`, then `title`.
- A cohort that matches nothing goes to "Wild cards" (hot-air balloon). It still works everywhere. Adding a real topic later is one new entry plus one drawing.
- Places with no cohorts stay on the globe, further round. Clicking one offers to make the first cohort there. The world fills in as the catalogue grows.

## Cohort cards

Undone's own campaigns ride a Ferris wheel ("Hop on a side quest") after the town, over a promenade drawn like the town, using the shared `CohortCard`. On phones one card sits at the top and swiping turns the wheel. Picking one fills the home prompt bar.

The train and the town billboards both carry `CohortTile`, the old Explore course card: a clear cover, with title, source, learner photos and learner count in a dark strip at the bottom, and the length in a pill on top. It works for any subject. The shared `CohortCard` is for campaign templates only. No topic props on the wagons; those landmarks belong to the globe.

Motion: the train pulls in from the left once, then "runs" on the spot: wheels and rods turn, sleepers and hills slide past, steam puffs, wagons rock. It never stops while on screen. Drag, arrows or keyboard to see older wagons. Reduced motion: parked.

## What each old Explore section became

| Old Explore | New page |
| --- | --- |
| Search bar | Same bar, live results as you type, `?q=` and `?topic=` in the URL |
| Topic chips | Globe landmarks, and the places on the suitcase |
| People finishing carousel, Talk of the town | The three most-joined cohorts on billboards over a town street |
| Fresh batch | The train |
| Infinite list | Gone. Every cohort is reached through its place (globe or suitcase) or search. The suitcase holds one label per topic, earned by finishing a cohort about it |
| Study rooms (mock) | Lit windows at night, from the real rooms API |
| Build a cohort | Search-bar row, "Make it yourself", and every empty state |
| Empty state | "Not on the map yet", with the make button |
| Inert bookmark button | Dropped. It did nothing |

New: the capsule machine (random real cohort) and random short moments hung in a picture gallery.

## 1 cohort, 5 cohorts, 500 cohorts

- 0: globe only, no train, make button leads.
- 1 to 5 (today): landmarks with cohorts sit at the top of the globe, the short train is centred, the moments show what there is, billboards show up to 3.
- 500: catalogue query is capped at 500 compact rows (no descriptions over 180 characters, never `Lesson.chunks`). Lengths come from one grouped SQL query. Past 500, add server-side search; not built now.

## Data

`GET /api/explore` returns `{ cohorts: ExploreCohort[] }`, newest first. `unstable_cache`, tag `explore-catalog`, 5 minute refresh for learner counts. An error is a 503, and the page offers a retry instead of invented cohorts.
