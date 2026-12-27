# Friends section on the landing page: one screen instead of seven

Section: `NeighboursSection` (`#community`). Status: built 2026-12-27. The one screen stays; its content (link, group chat, study room) was turned down the same day and replaced, see `NeighboursSection` in `src/modules/landing/MEMORY.md`.

## Problem

- It drags (visitor review, owner agrees). It is the last long story after three others, when people already get the product.
- Seven stops. On a phone that is six swipes inside it and one more to leave, and the scenes add up to 14 seconds before any reading.
- Two weeks, seven headlines, nine day names, ten speech bubbles and three lesson cards, to say: you can do this with friends.
- The best picture, every light on, comes last. Whoever gives up early never sees it.

## Decision

Start with the last picture. One screen, no pinned scroll, nothing to finish. Three levels, each complete by itself:

1. Two seconds: the building full of lit windows, one headline. "This is something I can do with friends."
2. About three seconds more, by itself, once: her link goes out, two friends light up, the rest of the building follows, the shared timer comes on.
3. Only if they want: press one of three buttons to see how it works.

## What is on screen

Headline (h2, the only one): "It's easy to stop on your own. *So bring your friends.*"

On arrival, once, about 3 s:

| At | What happens |
|---|---|
| 0 s | Only her window is lit. Headline is already there. |
| 0.5 s | Her bubble: "Come do this one with me?" |
| 1.3 s | The two friends' windows light: "I'm in!", "Me too!" |
| 2.1 s | The other windows light up in a wave, the timer comes on above the roof. |
| 3 s | Bubbles leave, the three buttons are there. Everything rests. |

Three buttons, nothing open to begin with:

| Button | Opens at | Shows |
|---|---|---|
| Send the link | her window | The invitation: "Everything about space. Join on Undone." |
| Ask the group chat | the three windows | "Wait, why does the ring glow?" / "Hot gas, going nearly as fast as light!" |
| Sit down together | the timer | "25 minutes. One timer, everyone's on it." |

One open at a time; pressing it again, or another, closes it. Nothing opens by itself: `ChoosingSection` right above already plays by itself.

## Goes, stays

- Goes: both weeks, day names, six of the seven headlines, her lamp going out, the sleeping picture, the three lesson cards, the zoom in and out, "Saved you a seat", "No spoilers!".
- Stays: the building, roof, cat, city, every window painting, the timer with its running clock, the link card, the first two chat lines. No new art.
- Neighbours' labels ("Guitar, finally") show only under the pointer on a computer, and not on a phone. Twelve labels compete with the headline.

## Phone

- One screen, one `data-stop`: one swipe in, one swipe out. Never holds the page (`holdPage` is not used), also not during the first 3 s.
- Headline above the roof, three friends one under the other as now, buttons in one row at the bottom in reach of the thumb.

## Build

1. `week.ts` becomes `night.ts`: headline, three buttons with their lines, `NEIGHBOURS`, `rankOf`. `houseAt`, `READY`, `TIMES`, `DAYS`, `PIECES` go.
2. `House.tsx`: `lit` (0 to 3, by timers started once by an IntersectionObserver) and `open` (which button). Buttons use `aria-expanded`. No `Stage`, no `paint`.
3. `NeighboursSection.tsx` renders `House` directly, without `Played`. `Played` stays for the rooftop and the best friend.
4. `House.module.css`: remove zoom, lamp and piece rules; full wall in the wide version; section is one screen high.
5. Remove `house-asleep.webp` once nothing uses it.
6. Reduced motion and no script: everything lit, buttons there.
7. Update `src/modules/landing/MEMORY.md` and the changelog.

## Done when

- 390x844, 360x640, 768x1024, 1440x900, 1920x955: all of it on one screen, nothing covered.
- On a phone, one swipe leaves it at any moment, also 0.2 s after arriving.
- Each button works by touch, mouse and keyboard, and only one is open.
- Someone who presses nothing can still say what it is: tested by covering everything but the resting picture.

## Not in this plan

The best friend section now has the most stops on a phone (nine). If the next review says the page is long, look there first.
