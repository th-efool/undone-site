# Undone — Overview & Scope

> Owns: product intent, scope, glossary · Related: [02_ARCHITECTURE.md](02_ARCHITECTURE.md)

## Hot Facts
- Undone turns long-form resources (YouTube playlists, videos, articles, GitHub repos, Notion) into adaptive bite-sized learning feeds.
- Unit hierarchy: Cohort → Season → Lesson → Chunk (60–240 s micro-lesson).
- Chunks are scored on a 12-dimension vector (novelty, scope, depth, rigor, density, abstraction, pacing, guidance, constraint, continuity, connectivity, format) to drive the feed.
- Social layer: cohort community channels, DMs, study rooms with ambient audio.
- Personal workspace: local-first notes with GitHub sync.
- Product docs: `README.md`, `docs/` (philosophy, architecture, feed math, schemas, Android).

## 1. Surfaces
| Surface | Route | Module |
| :--- | :--- | :--- |
| Marketing | `/` | landing |
| Create a cohort | `/quest` | cohort-builder |
| Running a cohort | `/cohort/manage`, `/cohort/manage/[id]/*` | cohort |
| Cohort page / player | `/cohort/[id]`, `/play` | cohort |
| Home, Explore | `/home`, `/explore` | feed-home |
| Messages | `/message` | messaging |
| Study rooms | `/studyroom` | studyroom |
| Notes | `/notes` | notes |
| Sign-in, profiles | `/auth`, `/[person]` | auth-user |
| Android shell | `packages/mobile` | (Capacitor) |

## 2. Scope
- In: self-directed learning from existing internet material, adaptive sequencing, light social accountability.
- Out: authoring original course video, paid marketplace, live classes. Ask before adding features outside the surfaces above.

## 3. Glossary
- **Cohort**: a curriculum built from sources, with members. **Chunk**: smallest playable unit. **Frontier**: next unlocked chunks given prerequisites.
- **Studio / quest**: cohort-builder creation flow. **Composer**: chat-style prompt bar used to start creation.
- **Outbox**: messaging durability pattern (Postgres → Centrifugo).
