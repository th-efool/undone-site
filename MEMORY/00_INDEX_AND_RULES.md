# Undone — Memory Index & Rules

> Open this file first, then **one** file, then **one** section. Nothing else is required reading.

## 1. Routing Table

| Touching… | Read | Section |
| :--- | :--- | :--- |
| A feature in `src/modules/<m>/` | `src/modules/<m>/CLAUDE.md`, then `src/modules/<m>/MEMORY.md` if present | relevant `##` |
| Module boundaries, platform code, routes, workers, DBs | [02_ARCHITECTURE.md](02_ARCHITECTURE.md) | §1 Modules, §2 Platform |
| CSS, tokens, UI primitives, themes, portals | [03_FRONTEND_UI_AND_CSS.md](03_FRONTEND_UI_AND_CSS.md) | Hot Facts, then section |
| Cache headers, ETags, pools, AI cache, perf/cost | [04_API_CACHING_AND_PERF.md](04_API_CACHING_AND_PERF.md) | Hot Facts |
| Build / test / deploy, any failing command | [05_BUILD_TEST_AND_GOTCHAS.md](05_BUILD_TEST_AND_GOTCHAS.md) | §1 Commands, Gotchas |
| Scope or "should we add X?" | [01_OVERVIEW_AND_SCOPE.md](01_OVERVIEW_AND_SCOPE.md) | §Scope |
| Starting or finishing a session | [06_STATUS_AND_CHANGELOG.md](06_STATUS_AND_CHANGELOG.md) | §1 Current Status |

Module memories: `cohort-builder`, `cohort`, `feed-home`, `landing`, `messaging`, `notes`, `social`, `studyroom` (each `src/modules/<m>/MEMORY.md`). `auth-user` has none yet.

## 2. Read Protocol (token budget)

1. Read this index → pick the row matching your task.
2. In the target file, read `## Hot Facts`, then `grep -n '^## '` and read only the needed section (Read with offset/limit).
3. Read code only after memory tells you where to look. Don't open other MEMORY files "for context".

## 3. Write Protocol (same turn as the code change)

| You changed… | Update |
| :--- | :--- |
| Module boundary, platform path, route, worker, DB contract | 02 §1–§3 |
| Module-internal contract, value, flow | that module's `MEMORY.md` (create it only if the module has none) |
| Build/test command, tool version, env setup | 05 §1 Commands |
| Hit a pitfall that cost >10 min | owning file's `## Gotchas` (1 bullet: symptom → cause → fix) |
| Anything finished | 1 line in 06 §3 Changelog |

Rules:
- **Current truth, not history.** Overwrite stale facts; history lives in the changelog and git.
- **Pointers, not copies.** Reference `path/file.ext:symbol`; never paste code bodies.
- **No new `.md` files** for a feature, bug, or task. New numbered file only for a new cross-cutting domain, plus a routing row here.
- **Memory contradicts code?** Code wins; fix the memory in the same turn.
- Never store secrets, tokens, or personal preferences here.

## 4. Hygiene Budgets (enforce when you touch a file)

- Domain file and module `MEMORY.md` ≤ 300 lines. Over → delete stale, collapse prose to tables.
- This index ≤ 80 lines. `AGENTS.md` ≤ 60, `CLAUDE.md` ≤ 20, module `CLAUDE.md` ≤ 60.
- Changelog: 1 line per entry (≤ 300 chars), newest last, keep 30. On adding #31, move the oldest to `archive/CHANGELOG_ARCHIVE.md`.
- `archive/` is search-ignored and never required reading (holds the old meta-issue catalog and chat/Centrifugo log).
