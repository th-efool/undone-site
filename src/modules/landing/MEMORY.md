# landing — module memory

> Read on demand (not auto-loaded). Current truth only; update in the same turn as the code. Budget ≤ 300 lines.

## The investor film is off the page

- The film section and its player were removed on 2026-12-23. The files stay in the repo, unused: `public/videos/undone-investor-film.mp4` and `public/videos/hls/` (normal Git, not LFS: `.gitattributes` has exact overrides), poster `public/images/hero-poster.webp`.
- Sections take their accents from `--lp-accent`, `--lp-accent-soft`, `--lp-line`, `--lp-tint`, set in `src/app/(landing)/page.module.css`.

## Words on the page

- Write for someone who has never heard of Undone. Everything after the hero follows one person and one pile: a book, PDFs, videos and articles they saved about space. Never present Undone as video-only. Each section opens on a problem everyone knows (a pile of unfinished things, a good part nobody reaches, an evening lost to choosing), then shows it gone. Never open on a doubt about Undone ("Will I ever finish it?", "So it’s a summary?"): it plants the doubt and sounds defensive.
- Sell the experience, never the machinery. The page shows the right thing arriving and how it feels. It never says what the feed weighs, names a score, a vector, a signal or an algorithm, and never says "AI". The same goes for `metadata` and the JSON-LD in `src/app/(landing)`. Equally, do not shrink the feed to one simple rule ("you’ve slept, so now it’s the hard one").
- No product words without their meaning beside them: channels carry a gloss (`means` in `CHANNELS`), a cohort is "your friends" with a link and a group chat, a chunk is "a piece". No match percentages, no season or episode codes, no counts of pieces: a number needs a reason a stranger would care about (minutes free on a bus do, "20 clips" does not).
- Give the reason before the feature (her light goes out before anyone sends a link).
- Claim only what works: YouTube videos and playlists, text PDFs, public articles and web pages, pasted notes. No audio or podcast files yet, no private friend groups, no seeing a friend’s progress.

## The hero

- The idea: name an obsession or drop something in, and it comes back as a feed you fall into. Two ways it went wrong before: questions in the box (reads as a search engine) and dated steps like "Today, your first chord" (reads as a course). No schedules, levels, lessons or equal rows of steps, and don’t list what people may bring as if it were a limit ("a hobby or a subject").
- `Hero/worlds.ts` holds the four worlds: what someone throws in, four finds from the feed (a clip, a page, a sound, a friend; the facts must be true), tone, and the words that open each one. Guitar plays first. To add one: a 16:9 painting with its subjects at the edges, an upright one in `hand/` (avif and webp), a cut-out of her (avif and webp), and a CSS block for sky, ground and her place.
- `useWorlds.ts` types each goal into the empty box and then opens its world. It waits while the box is in use, the tab is hidden or the hero is off screen, and stops for good once the visitor chooses. No autoplay with reduced motion.
- Words take their colour from the sky (`data-tone`), not the theme; only Egypt is a light sky, and the dark theme turns it to night.
- `public/images/hero-collage/` is no longer used by the hero, but other pages use some of it.

## Loading

- `Hero/Curtain.tsx` is the loading screen: she falls down a rabbit hole of cut-paper layers, inside the logo ring, which closes at one steady speed whatever is loading: real progress came in jumps. When section 1 is complete the ring carries on from its own speed and glides shut (0.45 to 1.2 s; `way` and `close` in `pageOpen.ts`). It is made of turning halves, so the browser moves it without the page’s help. Then she drops into the light and the layers fly past until the page is what is at the bottom. Drawn in code apart from two small cut-outs (`public/images/landing/fall/`, 32 KB). Night blue on purpose: her mustard, red and the cat are the warm things, with one gold rim at the light (an all-warm version was turned down). Move only transforms and opacity here: the page is busy starting up underneath. Reduced motion: still picture, plain fade. It lifts when every picture visible in section 1 is decoded and the fonts are in, at most after 10 s. `pageOpen.ts` decides, as an inline script, because waiting for React would hold it seconds longer on a slow phone. The page is locked and at its top until she has fallen through (`data-page-held`): without that a scroll during loading came out in section 2 or below, and a reload in the old place. There is no `loading.tsx` for this route: the curtain does that job.
- Order: the first world, then (`whenOpen`) the other worlds one by one, and each section below when it is two screens away (`Screens`, `data-near`). A world is never shown before both its pictures have arrived. Anything new that is heavy must wait for `whenOpen` too.
- Measured on the production build at 1.6 Mbit/s with a 4x slower processor: section 1 complete at 3.3 s (first paint alone was 5.1 s before).

## In the hand (phones and upright tablets)

- Taller than 11/10 is a different composition, not a rearranged desktop. `sections/Screens.tsx` picks: the server sends both, CSS shows the right one, and once alive only that one stays. Each section keeps its two versions side by side (`HandStory`, `HandPile`, `HandChoosing`) with shared words in `story.ts`, `pile.ts`, `pieces.ts`. The cinema and the building are one picture for both, played by `sections/Played.tsx`: it moves the beat with the wheel on a computer, and plays to the scene swiped to in the hand (hurrying, never skipping). Give it a `Stage` with `paint(beat)`, its rests and its times; test the timeline as a pure function. Change copy there and both follow. The hero is one component with its own upright block of CSS.
- The idea: the phone in the visitor's hand is her phone. A painting fills the screen, she taps a button, and the piece opens out of that button as a sheet under the words.
- Nobody may have to look for the next sentence. Undone's voice is always top left and turns over in place; the words come before the picture they are about; one thing moves at a time (words, then the tap, then the result); a tap answers where the finger is; anything spoken is written on the thing that speaks, and lights up word by word (`Spoken`).
- Only the visitor's own tap on the box opens the keyboard (`typesByTouch` in `LearningPromptBar`). Picking a place in the hero fills the box, opens the world from under the finger (`--from`) and slides the chosen chip to the middle. An empty box sends the example it shows (`suggestion`).
- One swipe is one stop. Under a coarse pointer the page snaps at `#hero`, `#faq` and every `data-stop` (`src/app/(landing)/page.module.css`), with one screen of scroll for each beat of the story. The snap rule alone is not enough: Chrome lets hard swipes through, so `pace/useHandPage.ts` leaves only the neighbouring stops in place while a finger is down. A new section needs a `data-stop` on its first child, never on the tall section itself, and no `overflow: hidden` around stops (use `clip`). The story also plays every beat it passes, a second each (`follow` in `HandStory`). Never move the scroll by script against a swipe: it bounces.
- Drawings and other effects start once you have come to rest on them, not from scroll position. The browser bar takes the scene’s colour from `--bar`; set it on every new section.
- What you touch is at the bottom, targets are 44px or more, and body text is at least 14px. `--u` is one pixel of 390x720 (600x900 from 600px wide). Stages use `svh` so the browser bar does not make them jump.
- `HandBar` slides in when you scroll back up by half a screen, and never over the story. `MobileMenu` serves every width under 1100px.
- Art is in `public/images/landing/hand/` (864x1536, plain top third for the words). Reduced motion: the story is one screen with two arrows.
- A phone held sideways gets the wide version.

## The pace on a computer

- `pace/ride.ts` moves the wide page: it follows the hand at once and by as much, a scene that is under way carries on at its own pace, and it comes to rest at the next picture. A scene can be pushed to 3 times its pace, and what the hand asks beyond that is dropped, not remembered. `pace/useWidePage.ts` feeds it the wheel, trackpad and keys.
- Two earlier versions counted pushes and played one scene for each. Both felt broken in a real hand (dead pushes, too much effort, then racing). Never go back to deciding what is a push, and never swallow input: test with uneven, human input (`cadence.test.ts` plays it), not with single neat notches. Something visible has to move within about 0.2 s, so the page rests a hair before the next change (`READY` in `story.ts`).
- Never run `npm run build` while someone is trying the dev preview of the same folder: the build rewrites `generated/`, Turbopack panics and the page keeps reloading.
- The numbers are in `pace/cadence.ts` and in `CADENCE` in the story and the pile (`restsOf`: place on the section, milliseconds to get there). Every other section rests at its top, and at its lower edge if it is taller than the screen. A new pinned section needs its own `restsOf`. Each push has to change the picture, not only the words.
- The questions at the end scroll freely. Left to the browser: reduced motion, touch, the scrollbar, Home and End, zoom, header links, and anything that scrolls by itself. Buttons that move the page use `glideTo`, which plays a single scene at its own pace and hurries only past several.

## The day story (section after the hero)

- `sections/DayStorySection/`: one pinned section (945vh, 13.2 beats) that replaced CoreFlip, PlayerShowcase and SmartSegments. Ids `how-it-works` and `player-showcase` are kept for menu and footer links.
- `story.ts` holds the script: five scenes, the parts of the strip, and `frameAt(p)`. Everything on screen is painted from scroll progress by `paint`, so words, room, clip and lit part cannot disagree. Change times and copy there; `__tests__/story.test.ts` guards the sums.
- The first frame states the whole premise to a stranger: headline, the pile (`sources.webp`), and four small moments it fits into (`gap-*` pictures). Keep it readable without scrolling.
- Nothing changes without a cause the visitor has just seen. Every moment runs in the same order (`frameAt`): the place changes, she wishes for something, her hand taps the round button, the menu fans out from it, she taps the channel that says what she wished for, and the piece opens out of that channel (`veil`, `fan`, `hole`, `hand`). It rests twice: on the wish (`WISHES`) and on the piece (`RESTS`). `wish` repeats the channel’s `means` word for word; the words on the left never tell the result before the tap. The desk opens the menu once, only to show it (`PICK`).
- Bus is Listen (a book page read aloud), coffee queue is Quick (video), dusk walk is Explore (video), sofa is Spark (article). `clip.kind` decides whether the player shows film or a page in the reader’s look. Names, order, icons and the quarter-circle fan match `ChannelSelector` in the player; the phone version copies the menu of `PlayMobileHeader`. Build and Deep Dive are shown but have no scene, so they cannot be pressed.
- The woman and her words hold still while each room's wall wipes past them. A swipe on the player moves the same day. `--u` is one pixel of the 1440x900 design : size everything with it.
- `FeedPlayer` copies the look of `/play`, minus the match percentages and episode code, which mean nothing to a visitor. If the real player's layout changes, update it here too.
- On a phone the same order plays by itself after a swipe to a piece (about 1.4 s of keyframes in `HandStory.module.css`); going back, or swiping on before it has begun, skips it (`data-brief`).
- Art is in `public/images/landing/day/`: `hand` (her hand; the fingertip is at 32.6% of its top edge), `her-*` (cut-outs, one scale), `place-*` (rooms; the bus windows are see-through and `explore/world/town.webp` rolls behind them), `gap-*` (small pictures for the first frame, composed from the other two), `clip-*` (photographic, so the player reads as real video).
- Reduced motion: no pinning and no sliding; two arrows change a still scene.

## Below the day story (each section makes one point with one mechanism)

- `PileSection` (`the-pile`), right after the day story: pinned (420vh). Four things she started are constellations with three stars out; sparks from her light the rest and the drawing appears. `pile.ts` holds the drawings and `pileAt(p)`.
- `GoodPartsSection` (`good-parts`): one lecture shown twice. From slide one, the hall empties before the good part; the curtain falls, and Undone opens with the good part, people come back, ask, and each question pulls up the bit that answers it, until the whole lecture is seen. `Cinema.tsx` is the hall for both screens; `hallAt(beat)` in `hall.ts` decides everything from one number, `READY`/`TIMES` are its rests. Reduced motion: arrows. People are cells of `audience.webp` (11 people, then the empty seat); the top 58% of a cell is the person, the seat always stays.
- `ChoosingSection` (`why-the-feed`): four moments at home; the pile circles her in 3D and the right piece rises to her. `pieces.ts` holds the order for each moment, which is the real answer of `generateFeed`; `pieces.test.ts` reruns the engine and fails if they part ways. That is a check for us, not something the page may say.
- `NeighboursSection` (`community`, the header link): two weeks at one building, where a lit window means somebody is at it. Alone, her light is off by Thursday; the next week she sends the link, two friends’ windows come on, they meet the same thing in their own minutes, answer her in the group chat, and call her into the study room on the night she’d have skipped; then every light is on and the study room’s timer hangs where the moon was. `houseAt(beat)` in `week.ts` decides everything. Friends are big paintings (`house-*.webp`), neighbours are cells of `windows.webp`; their place on the wide and upright wall is in `NEIGHBOURS`. It says no invented names or member numbers; keep it so.
- `FaqClosingSection` (`faq`): questions, the call to action and the footer links. The same five questions are in the JSON-LD in `src/app/(landing)/page.tsx`.
- Art is in `public/images/landing/after/`; hills and clouds come from `explore/world/`. Reduced motion: every section rests on its finished picture and still answers to its control.

## The waitlist (`/waitlist`)

- The idea: "Soon, your phone will buzz for a good reason." At 2:47 she sleeps while her phone buzzes with junk. Each good answer warms the phone and stops the junk; signing up wakes her, and what she always meant to get into bursts out of it. Asking for a number is the story, so keep both together. A visitor's own phone vibrates where it can.
- `client/waitlist/`: one screen, no scrolling. `data-step` (ask, sending, in) and `data-warmth` (0 to 3) on `main` drive all the CSS. `--u` is one pixel of 1440x900, upright of 390x760; the scene stands on the floor and is measured from `--px`, the middle of the phone. Upright the wave is mirrored (`--way`). Check 1440x900, 390x844, 360x640 and 844x390.
- `shared/waitlist.ts` holds the rules for form and server, and `CONSENT`: change its version with its words. The email is required, the number is not.
- `POST /api/waitlist` → `server/waitlist.ts` → table `waitlist_signups` (`prisma/sql/landing/waitlist-signups.sql`, run by hand). One row for each email and number together, so a stranger cannot replace someone's number. 60 an hour for one address (a campus shares one), counted in `rate_limit_buckets`. Nothing is sent out yet: the messages on opening day still have to be built.
- Idle, every fourth buzz is a good one (`isGood`, `data-stirring`): it opens the phone on a piece and brings the sleeping picture (`.asleep`, `.dormant`: the same `burst.webp`) into colour, so a stranger sees the product before signing up.
- The form stays disabled until the page is alive, and then reads what was already typed.
- Art is in `public/images/waitlist/`; `hole.webp` is the final phone screen and the link preview is `public/images/share/waitlist.jpg`. Every other page shares `SHARE_IMAGE` (`src/shared/lib/shareImage.ts`), except cohorts with a cover.
