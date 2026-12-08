# Landing pass 3: the adaptive feed (not a video sorter)

Status: implemented 2026-12-06. This replaces the messaging of pass 2 (`2026-12-06-landing-visual-first-pass.md`). The user approved it.

## What went wrong in pass 2
- It pitched Undone as "sort my videos into moods" (On the go / 10-min break / Tired / Curious). That's wrong: the product is an algorithm that works with zero setup, and the default feed alone gives great results. The mood dial is an optional extra.
- It never set up the premise. It showed "2h" and "Summary app" out of nowhere, so even someone who knows the product couldn't follow it.
- Terse icon-and-number labels with no context read as random.

## Core message
**Undone turns the courses and playlists you saved into a feed you actually finish.**
- Feeds are easy to keep coming back to; courses are easy to abandon. Undone gives your real courses the feed's pull without cutting their depth.
- It works on its own. You paste playlists and it decides what plays next, how much fits right now, and when to bring the heavy part back. You never sort, schedule or plan.
- Steering (the dial) is optional.

## Writing rules
- Every section: a headline of about 8 words or fewer, plus one plain sentence that sets up the scene. Write the way a normal person talks; no slogans.
- Never mention moods, "break", "tired" or "curious" anywhere except the player dial (which is already done and must not be touched).
- Never frame Undone as sorting, categorising, filtering or scheduling. Say the feed or algorithm does it for you.
- Use real names in visuals:
  - **The playlist:** "Distributed Systems — Full Course", 18 videos, 2h 14m, saved 3 months ago, 3% watched.
  - **Also saved:** a Udemy course at 12% and a "System Design Interview" PDF.
- Images come from `public/images/landing/player/*.jpg` (real YouTube frames: lecture-intro, ten-min-hashing, load-balancing-basics, load-balancers-deep, hashing-ring) and `public/mock/thumbnails/*` (system-design.jpeg, docker.avif, machine-learning.avif, javascript.jpeg, react.webp, data-science.avif). Show them as plain images; don't draw HTML over the video frames.
- Every visual must be understandable from its own labels. Labels can be short phrases ("Saved 3 months ago", "3% watched", "Up next").

## Story and section mapping (ids, `data-sky` and file locations unchanged)
1. **core-flip (dawn): the pile.**
   - Headline: "You saved it. You never finished it."
   - Visual: a realistic "Saved" library panel listing the playlist (thumbnail grid of real frames, 18 videos, 3% progress bar), the Udemy course at 12%, and the PDF, each with "Saved 3 months ago"-style stamps. Gentle motion: items settle in and the progress bars stay stuck.
2. **why-the-feed (day): why feeds win.**
   - Headline: "You finish a feed. You quit a course."
   - Sentence: a feed adapts to you every time you open it; a course makes you adapt to it.
   - Visual: side by side, a phone feed (thumbnails scrolling smoothly, "Up next" always ready) next to the course (a long lecture list, a 2h 14m video with the playhead parked at 3%). Plain labels: "Social feed", "Your saved course".
3. **how-it-works (day): what Undone is.**
   - Headline: "Undone turns your saved courses into a feed."
   - Sentence: paste a playlist; Undone breaks it into short, complete parts and lines them up for you — nothing cut.
   - Visual: the playlist card goes in, then the same videos come out as a vertical feed of parts ("Part 1 of 9 · 6 min", "Up next"). Use real frames. Mark it clearly as automatic ("No setup").
4. **player-showcase:** DONE, do not touch.
5. **flexible-order (day): it handles the hard part.**
   - Headline: "Hit a heavy lecture? It comes back later."
   - Sentence: when a part is dense and you're not in the zone, the feed keeps you moving and brings it back when it fits — you still finish everything.
   - Visual: the same two-track idea, but labelled in plain words: "Regular player: stuck on Lecture 3 (45 min)" vs "Undone feed: moves on, returns to Lecture 3 later ✓". No moods.
6. **everyday-moments: whenever you open it.**
   - Headline: "Open it any time. It knows what's next."
   - Sentence: on the train, on a break, before bed — you just open it and the next right part is already waiting.
   - Visual: the existing photo prints, each paired with a phone-sized "Up next" card showing a real frame + part title + length. Keep the morning→night sky bands. No mood icons and no mood words.
7. **compounding-payoff (night): the payoff.**
   - Headline: "The course you abandoned, finished."
   - Visual: that same playlist's progress going 3% → 100% across a week of short sessions (Mon–Sun with minutes), then "Distributed Systems — Full Course · Completed".
8. **faq:** unchanged.

Keep the existing engineering contracts listed in MEMORY/landing-page.md: pinning, function-form useTransform with mapRange, a reduced-motion/mobile final state, system hooks, and one `role="img"` label per figure.
