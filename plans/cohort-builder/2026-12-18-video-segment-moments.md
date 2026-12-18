# Video sources → timed 60–240 s moments

## Finding
- Chunks already carry time: `splitSource` groups timed `locations` (transcript captions, Gemini observations) into ≥60 s windows; `deriveChunkVideoInterval` maps any chunk to start/end seconds (interpolating inside an observation).
- The player already plays a segment: each feed item has `startSeconds`/`endSeconds` (`delivery-feed.ts`), and `usePlayback.ts` loads YouTube with that range.
- The gap was lesson grouping: `buildGeneratedLessons` made one lesson per video, so a 25-min video was one moment. The metadata fallback (`journey-video-adapter.ts`) also yields one observation for the whole video → one chunk.

## Change
1. `groupVideoChunksIntoSegments`: tile chunks into segments, closing at 180 s, never over 240 s; a <60 s tail merges back. One lesson per segment (id `grounded:video:<first chunk id>`), title = segment's opening words; one segment or untimed video keeps the old single lesson.
2. `splitSource`/`pushTimedSpan`: a timed span over 240 s is cut at sentence ends into ~180 s pieces (coverage unchanged).
3. Delivery: 15 s overlap only into the next part of the same lesson; video `durationSeconds` = own span.

## Limits
- A timed span with no sentence punctuation (raw auto-captions in one observation) can't be cut and stays one longer moment.
- Interpolated times inside one observation are estimates, as before.
