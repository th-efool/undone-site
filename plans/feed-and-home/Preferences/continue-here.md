# Continue here: preference & management screens for Feed, Home, Social & more

You are the builder. The inventory, feature specification, cruciality ratings, and designs are chosen and drawn; nothing is built in `src/` yet. Build them in priority order (`P0` → `P1` → `P2`), look at the result in the real app, score it, fix it, and repeat until every screen scores **at least 8.5 out of 10** (§8).

## 1. What the user asked for

> "okay so for feed as well & in /home as well i want to add similar type of design screen but for feed managment & social & toher things as well
> SO I WANT YOU TO COMPLETELY PLAN IT OUT !
> the features that arent there yet need to be added
> THE PREFERENCE menus & stuff they'd require , cruciality n everyth ing n their designs!"

**Do not** commit, push, open a PR, or merge until the user says so.

## 2. What is in this folder

| File | What it is |
| :--- | :--- |
| `designs/designs.html` | **The interactive design.** Open in a browser. Clicking presets slides the live Feed queue, toggles Home preview sections, and switches Social's "See your profile as" preview. |
| `designs/design.css` | Every size, colour, surface token (dark `/settings` & `/play` + warm paper `/home` & `/social`), and timing. |
| `designs/*.png` | Rendered boards: `hub`, `feed`, `feed-more`, `queue`, `home`, `social`, `notifications`, `phone`, `components`. |
| `designs/shoot.cjs` | Takes those screenshots again (run from `.tmp/wt-menus`). |
| `designs/pictures/` & `designs/art/` | Real Undone lesson stills (`pictures/`) + real world illustrations, badges, cohort thumbs, and study room scenes (`art/`, copied from `public/images/`) for the previews. |
| `rejected/*.png` | Round 1 A/B/C ideation boards + Round 3 Soul Pass ideation (`soul-paper-ideation.png`, `soul-cinema-ideation.png`) generated via Figma MCP `generate_image` (`fileKey: Vfaj8o8QC8TsYil9F0O0SB`). Do not go back to the losing options. |

## 3. Existing Preference Inventory & Gaps

| Area | Existing setting | Where stored | Where surfaced in UI | Gap |
| :--- | :--- | :--- | :--- | :--- |
| **Feed & Channels** | Active channel (`default`, `spark`, `explore`, `build`, `listen`, `deep_dive`, `quick`), 3 sliders per channel, `weekly_goal`, `learning_allocation`, `reminder_window` | `localStorage` (`sidequest_channel_config_v2:<userId>`) + `channelPreferences.ts` + `homeStorageAdapter.ts` | `ChannelSelector.tsx` (radial switcher in `/play`) & `ChannelHub.tsx` (right rail on `/home`) | No flow presets (`Steady` / `Deep dive` / `Quick sampler`), no live "Up next" preview, no format mix (video/reading/audio), no topic weights/mutes, no source include/exclude, no "Why this?" toggle, no history reset, no DB sync across devices. |
| **Queue** | Next/prev chunk list (`feedItems`), `goToIndex`, `fitScore` | In-memory in `usePlayback.ts` | Mobile `ToolsSheet.tsx` ("Your queue"); **none on desktop `/play`** | No desktop queue panel, no Pin, Snooze (1d/1w), Skip/Remove, drag reorder, or "Why this?" explanation card. |
| **Home** | Cohort `Active` / `Paused` / `Finished` tabs, `pausedUntil`, `dailyGoalMinutes`, `schedule.days`, `orderStyle` (`Balanced` / `Sequential`), `pickLook` hill scene | `CohortMember` + `homeProgress.ts` + `SubscribedCohortCard.tsx` | `/home` (`Home.tsx`, `ActiveCohorts.tsx`, `ProgressHero.tsx`) | No "Make Home yours" sheet: cannot hide/reorder sections, set default cohort tab, choose scene style (`Seasonal` / `Pinned` / `Minimal`), or set card density. |
| **Social & Privacy** | `open` follow, `findable`, 6 `Privacy` parts (`about`, `days`, `badges`, `photos`, `people`, `here`), `goal` (1/3/5 pieces), `UserBlock` | `SocialProfile.privacy` (Json), `SocialProfile.goal`, `UserBlock` | `PrivacySheet.tsx` (`/u/[username]`), `MySheet.tsx` (`/social`), `Trouble.tsx` | No message audience filter (`Everyone`/`Followers`/`Friends`/`Nobody`), no nudge frequency (`Normal`/`Gentle`/`Off`), no Together/body-doubling defaults, no unified Blocked & Muted manager, no "See it as" live preview inside the sheet. |
| **Notifications** | `emailNotifications`, `pushNotifications`, `mentionOnly`, `mutedScopes` | `NotificationPreference` (`prisma/schema.prisma`) + `/api/notifications/preferences` | Only `PushOffer.tsx` prompt in `/social`; **no full settings UI** | No per-event channel matrix (In-app / Push / Email), no quiet hours (`22:00–07:00`), no email digest cadence (`Off`/`Daily`/`Weekly`). |
| **Study Rooms** | Room title, listing, capacity, rules, tags, Pomodoro `focusMinutes` / `shortBreakMinutes` / `longBreakMinutes` / `autoStartNext` / `chimeEnabled` | `StudyRoom` + `TimerSettingsPanel.tsx` (local state) | `RoomSettingsModal.tsx` & `TimerSettingsPanel.tsx` inside `/studyroom/[slug]` | No user-level default rhythm (`25/5`, `50/10`, `90/15`) or auto-join/mic/camera defaults. |
| **Notes** | Capture sorting (`noteFor`, `groupBy`, `groupOrder`, `itemOrder`, `direction`, `forNew`, `keepIn`), GitHub sync connection | IndexedDB (`workspace_<userId>`) + `PersonalWorkspaceGitHubConnection` | `CaptureSettingsDialog.tsx` (`looks.ts`), `NotebookMenu` | Complete (`feat/capture-menus`); link directly from Settings Hub → Notes. |
| **Appearance & Account** | `undone_theme` (`light`/`dark`), `useReadingPrefs` (`size`, `theme`, `select`), `User` (`name`, `bio`, `image`, `username`) | `localStorage` (`undone_theme`, `undone_reading_prefs_v2`) + `User` + `/api/user/profile` | `ReadingMode.tsx` (`Aa` menu), `/u/[username]` edit | No unified `/settings` hub, no `reduceMotion` toggle, no user data export (JSON + notes bundle), no account deletion flow. |

## 4. Information Architecture Decision

Use **both** a unified **Settings Hub (`/settings` + `/settings/[section]`)** and **contextual sheets** at the point of use, sharing the exact same client state and API contracts:
1. **Unified Settings Hub (`/settings` + `/settings/[section]`):** Warm storybook paper two-pane studio (`hub.png`, `1040×660` on `#fbf7f0` / `#f3ece0`, navy `#08143d`, royal `#1f2a8f`, butter `#ffd477`) matching `src/client/config/routeThemeConfig.ts` (`'light'` default). Features Maya's personal identity card (`o-balloon.webp`), colour-coded nav dots with live summary subtitles, and a visual Hero Preview Banner per section; phone stacked warm-paper sheet (`phone.png`). Reached from the sidebar avatar/settings button.
2. **Contextual sheets (in-place):**
   - `/play` & `/home` ChannelHub → **Cinema-Dark Feed & Channels Manager (`feed.png`)** (Session Rhythm bar, large `#1` hero still + editorial whisper, dark-parchment reading card, audio waveform card) + **Floating Queue Manager (`queue.png`, `384px`)** with full readable titles and mini thumbnails.
   - `/home` "Customise" button → **Make Home Yours (`home.png`)** on **warm paper (`#fbf7f0`)** with a genuine miniature `ProgressHero` (drifting clouds, cobalt hill curve, real `o-balloon.webp`/`o-fox.webp`/`l-lighthouse.webp`/`l-rocket.webp` companions) + Scene companion picker.
   - `/social` & `/u/[username]` → **Social & Privacy (`social.png`)** on **warm paper (`#fbf7f0`)** with Maya's real profile card (real circular badges, 28-day dot strip, bio whisper, taped Polaroid that frosts/blooms live).
   - `/settings/notifications` → **When Undone reaches you (`notifications.png`)** on **warm paper (`#fbf7f0`)** with a 24h Day/Night Horizon (`should-be-asleep.webp` owl in quiet hours) + live notification preview cards.
   - `/notes` & `/play` → **CaptureSettingsDialog** ("How notes are sorted").
   - **Surface rule (`routeThemeConfig.ts`):** `/settings`, `/home`, `/social`, `/u`, and `/settings/notifications` use **warm storybook paper (`#fbf7f0` / `#f3ece0` / `#ffffff`, navy `#08143d`, royal `#1f2a8f`, butter `#ffd477`)**. `/play` (Feed Manager & Queue Panel), `/notes`, and inside `/studyroom/[slug]` use **cinema dark (`#08090c` / `#141418`, cream `#f5f1ea`, amber `#ffd477`, dark parchment `#221d17`)**.

## 5. Feature & Preference Specification

### 5.1 Feed & Channels (`P0`–`P2`)

| Setting | Cruciality | Effort | Controls | Default | Storage & API | Entry points |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- |
| **Flow presets + live queue preview** | **P0** | M | 4 radios (`Steady`, `Deep dive`, `Quick sampler`, `My own way`) + live 3-card sliding queue | `Steady` | `UserPreference.feed` JSON + `localStorage` mirror; `GET/PATCH /api/preferences` | `/play` rail/queue "Tune feed", `/home` ChannelHub, `/settings/feed` |
| **Active channel & 3-slider tuning** | **P0** | S | Channel `<select>` (`Spark`, `Explore`, `Build`, `Listen`, `Deep Dive`, `Quick`, `Default`) + sliders under *My own way* | `Default` / `0.74, 0.50, 0.35` | `UserPreference.feed.channels` + `sidequest_channel_config_v2` | `/play` `ChannelSelector`, `/settings/feed` |
| **Daily goal & session length** | **P0** | S | `<select>`: `10 / 25 / 45 / 60 min/day` | `25 min / day` | `UserPreference.feed.dailyGoalMinutes` | `/settings/feed`, Feed Manager |
| **Format mix (Video / Reading / Audio)** | **P1** | S | Switch (`Mix in readings & audio`) + `<select>` (`Video + Reading`, `Video only`, `Audio / Listen`) | `Video + Reading` | `UserPreference.feed.formats` → passed into `feedEngine.ts` | Feed Manager, `/settings/feed` |
| **Topic weights & mutes** | **P1** | M | Topic chips (`AI & ML`, `Physics`, `Design`, `History`…) + mute toggle | All active, equal weight | `UserPreference.feed.topicWeights` / `mutedTopics` | Feed Manager (*My own way*) |
| **Show "Why this?" explanation** | **P1** | S | Switch (`Show “Why this?” tags`) | `true` | `UserPreference.feed.showWhy` | Feed Manager, Queue Manager |
| **Source include/exclude & difficulty** | **P2** | M | Difficulty `<select>` (`Gentle`, `Balanced`, `Rigorous`), source domain mute list | `Balanced` | `UserPreference.feed.difficulty` / `mutedSources` | Feed Manager (*My own way*) |
| **Reset feed history** | **P2** | S | Soft pill `Reset` + confirm dialog | — | `POST /api/preferences/feed/reset` | `/settings/feed` |

### 5.2 Queue Management (`P0`–`P1`)

| Setting | Cruciality | Effort | Controls | Default | Storage & API | Entry points |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- |
| **Desktop & mobile Queue Manager** | **P0** | M | Floating `368px` panel beside `/play` rail (`queue.png`) + phone bottom sheet (`phone.png`) | Closed | `usePlayback.ts` + `UserPreference.queueOverrides` (`pinned`, `snoozedUntil`, `skippedIds`) | `/play` rail (`List` button), phone `ToolsSheet` |
| **Pin / Snooze / Skip / Reorder** | **P0** | M | Drag grip, Pin (`★`), Snooze (`1d`/`1w`), Skip (`×`), "Why this?" summary card, "Tune feed" pill | Empty overrides | `PATCH /api/feed/queue` | Queue Manager |

### 5.3 Home Customisation (`P0`–`P2`)

| Setting | Cruciality | Effort | Controls | Default | Storage & API | Entry points |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- |
| **Section visibility & order** | **P0** | M | Switches (`Progress hill & scene`, `Cohort journeys`, `Your cohorts`, `Study rooms rail`) with live miniature `/home` preview | All `true` | `UserPreference.home.sections` (`Home.tsx` reads on load) | `/home` "Customise" button, `/settings/home` |
| **Default cohorts tab** | **P0** | S | Segmented control: `Active` / `Paused` / `Finished` | `Active` | `UserPreference.home.defaultTab` | Make Home Yours, `/settings/home` |
| **Scene style & daily goal** | **P1** | S | Segmented: `Seasonal` / `Pinned` / `Minimal`; Goal: `1 / 3 / 5 pieces` | `Seasonal`, `3 pieces` | `UserPreference.home.sceneStyle` (`pickLook`), `SocialProfile.goal` | Make Home Yours, `/settings/home` |
| **Card density** | **P2** | S | Switch: `Compact card density` | `false` | `UserPreference.home.compact` | Make Home Yours, `/settings/home` |

### 5.4 Social, Privacy & Body Doubling (`P0`–`P2`)

| Setting | Cruciality | Effort | Controls | Default | Storage & API | Entry points |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- |
| **Profile visibility + "See it as" preview** | **P0** | M | Switches (`Anyone can follow me`, `Findable by name`), 6 part `<select>`s, live `Stranger` / `Follower` / `Friend` preview card | `DEFAULT_PRIVACY` | `SocialProfile.privacy` + `/api/people/me` | `/u/[username]` Privacy, `/settings/social` |
| **Who can message & nudge frequency** | **P0** | S | `<select>`s: Message (`Everyone`/`Followers`/`Friends`/`Nobody`), Nudges (`Normal`/`Gentle 1/day`/`Off`) | `Followers`, `Gentle` | `SocialProfile.privacy.message` & `.nudges` | Privacy sheet, `/settings/social` |
| **Blocked & muted people manager** | **P0** | S | Row opening searchable list with `Unblock` / `Unmute` pills | — | `UserBlock` + `/api/people/act` | `/settings/social`, Privacy sheet |
| **Together / Body-doubling defaults** | **P1** | S | Switch (`Join friends’ daily photo automatically`), default goal visibility | `true` | `UserPreference.social.autoPhoto` | `/social`, `/settings/social` |
| **Pinned badges & Ask me about** | **P2** | S | Up to 3 pinned badges + 3 topics | — | Existing `SocialProfile` fields | `/u/[username]` |

### 5.5 Notifications & Quiet Hours (`P0`–`P1`)

| Setting | Cruciality | Effort | Controls | Default | Storage & API | Entry points |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- |
| **Per-event channel matrix** | **P0** | M | 5 event rows × 3 pills (`In-app`, `Push`, `Email`) | In-app+Push on; Email on for Streak & Digest | `NotificationPreference.channels` JSON + `/api/notifications/preferences` | `/settings/notifications`, `/social` |
| **Quiet hours & Email digest** | **P0** | S | Quiet hours `<select>` (`22:00–07:00`, `23:00–08:00`, `Off`), Digest (`Off`, `Daily`, `Weekly`) | `22:00–07:00`, `Weekly` | `NotificationPreference.quietHours` & `digest` | `/settings/notifications` |

### 5.6 Others (`P0`–`P2`)

| Setting | Cruciality | Effort | Controls | Default | Storage & API | Entry points |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- |
| **Account data export & delete** | **P0** | M | `Export my data` (soft pill → JSON + notes zip) & `Delete account` (danger pill + type-to-confirm) | — | `GET /api/user/export`, `DELETE /api/user/delete` | `/settings/account` |
| **Appearance & Accessibility** | **P1** | S | Reading theme (`Dark`/`Paper`/`Light`), `Reduce motion` switch | `Dark`, system | `undone_reading_prefs_v2` + `UserPreference.a11y` | `/settings/account`, `ReadingMode` |
| **Study room defaults** | **P1** | S | Default rhythm (`25/5`, `50/10`, `90/15`), `Auto-start next`, `Chime` | `25/5`, `true`, `true` | `UserPreference.studyroom` | `/settings/account`, `TimerSettingsPanel` |
| **Notes sorting link** | **P1** | S | Summary row showing `lookOf(settings)` → opens `CaptureSettingsDialog` | `A note for each lesson` | Existing `capture/store.ts` | `/settings/notes` |

## 6. Why These Designs Won (Ideation & Final Scores)

### Round 1 — Figma `generate_image` Ideation (A / B / C)

| Domain | Option A | Option B | Option C | Winner & Why |
| :--- | :---: | :---: | :---: | :--- |
| **Feed (`rejected/feed-a-b-c.png`)** | 6.0 (dense grid + sliders) | 5.5 (sentence form) | **8.5** | **Option C:** Live queue on left + named presets on right mirrors `CaptureSettingsDialog` and shows the effect before saving. |
| **Home (`rejected/home-a-b-c.png`)** | 6.0 (inline drag handles) | **8.5** | 5.5 (bare popover) | **Option B:** Warm-paper split sheet keeps `/home` calm while giving a live miniature preview of hidden/shown sections. |
| **Social & Notifs (`rejected/social-notifs-a-b-c.png`)** | 5.0 (10-col checkbox wall) | **8.5** | 6.0 (accordions) | **Option B:** Two-pane Settings Hub with quiet sidebar summaries + clean rows avoids matrix overload. |
| **Queue & Phone (`rejected/queue-phone-a-b-c.png`)** | 5.5 (bottom strip) | **8.5** | 5.0 (data table) | **Option B:** Floating `368px` panel beside `/play` rail + matching `390px` bottom sheets never collide with the video dock. |

### Final HTML/CSS Design Scores (Round 3 — Soul Pass)

Round 3 addressed the v1 critique ("clean but soulless"): moved `/settings` and Notifications onto Undone's true warm storybook paper (`#fbf7f0`), replaced sterile wireframes with real `ProgressHero` art (`o-balloon.webp`, `o-fox.webp`, `l-lighthouse.webp`, `l-rocket.webp`), real profile badges & taped Polaroid, a 24h Day/Night quiet-hours horizon (`should-be-asleep.webp`), and a Cinema Session Deck (`feed.png`) + full-title Queue (`queue.png`).

| Screen | Clear | True | Whole | Calm | Moves well | Holds up | Soul | Lowest |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1. Settings Hub (`designs/hub.png`) | 9.5 | 9.5 | 9.5 | 9.5 | 9.0 | 9.0 | 9.0 | **9.0** |
| 2. Feed Manager (`designs/feed.png`, `feed-more.png`) | 9.5 | 9.5 | 9.5 | 9.0 | 9.0 | 9.0 | 9.5 | **9.0** |
| 3. Queue Manager (`designs/queue.png`) | 9.5 | 9.5 | 9.5 | 9.0 | 9.0 | 9.0 | 9.0 | **9.0** |
| 4. Home Customise (`designs/home.png`) | 9.5 | 9.5 | 9.5 | 9.5 | 9.0 | 9.0 | 9.5 | **9.0** |
| 5. Social & Privacy (`designs/social.png`) | 9.5 | 9.5 | 9.5 | 9.0 | 9.0 | 9.0 | 9.5 | **9.0** |
| 6. Notifications (`designs/notifications.png`) | 9.5 | 9.5 | 9.5 | 9.0 | 9.0 | 9.0 | 9.5 | **9.0** |
| 7. Phone Sheets (`designs/phone.png`) | 9.0 | 9.5 | 9.5 | 9.0 | 9.0 | 8.5 | 9.0 | **8.5** |

## 7. What to Build (Ordered by Cruciality)

1. **P0 — Shared Preferences Contract & Persistence:**
   - Add `UserPreference` model (or `preferences Json?` on `User`) + `channels Json?` / `quietHours Json?` on `NotificationPreference` in `prisma/schema.prisma`, then run `npx prisma generate`.
   - Create `src/shared/preferences/contracts.ts` (Zod schemas + `FEED_PRESETS` + `presetOf()` helper mirroring `capture/looks.ts`), `src/app/api/preferences/route.ts` (`GET`/`PATCH`), and `src/app/api/feed/queue/route.ts`.
2. **P0 — Feed & Queue UI (`src/modules/feed-home/` & `src/modules/cohort/client/play/`):**
   - `src/modules/feed-home/shared/feed/FeedSettingsDialog.tsx` + `.module.css` (live sliding queue preview + 4 presets + *My own way* knobs).
   - `src/modules/cohort/client/play/components/QueuePanel/QueuePanel.tsx` + `.module.css` (floating `368px` panel on desktop `/play` + bottom sheet in `ToolsSheet.tsx`).
   - Wire `feedEngine.ts` to honor `formatMix`, `topicWeights`, `mutedTopics`, and `queueOverrides` (pin/snooze/skip).
3. **P0 — Settings Hub (`/settings`) & Notifications:**
   - `src/app/(dashboard)/settings/[[...section]]/page.tsx` + `src/client/screens/settings/SettingsScreen.tsx` (two-pane desktop, stacked list on mobile).
   - Upgrade `/api/notifications/preferences` + `notification.service.ts` to persist per-event channels & quiet hours.
4. **P0 — Home Customise & Social Privacy Enhancements:**
   - `src/modules/feed-home/client/home/components/HomeCustomiseSheet.tsx` (warm paper split sheet + miniature preview).
   - Upgrade `src/modules/social/client/people/PrivacySheet.tsx` to embed the live `"See it as"` preview + message/nudge controls + blocked/muted list link.
5. **P0/P1 — Account Export & Delete:**
   - `src/app/api/user/export/route.ts` & `src/app/api/user/delete/route.ts` wired to Settings Hub → Account.

## 8. Rules & Verification

- **Module boundaries:** Cross-module imports go only through `src/modules/<m>/shared/` or `src/shared/`.
- **Taste & tokens:** `#08143d` / `#1f2a8f` / `#ffd477` on warm storybook paper (`#fbf7f0` / `#f3ece0`) for `/settings`, `/home`, `/social`, and Notifications (`routeThemeConfig.ts` `'light'`). Cream `#f5f1ea` / amber `#ffd477` / dark parchment `#221d17` on `#08090c` / `#141418` for `/play` Feed & Queue. `Playfair Display` (`600`, italic `<em>` whispers) for titles and editorial quotes; `Manrope` for everything else; ≥13px body; ≥44px touch targets and ≥16px inputs on phones. Reuse real art from `public/images/explore/world/*`, `public/images/people/badges/*`, `public/images/cohorts/*`, and `public/images/studyrooms/scenes/*`.
- **No new npm packages.**
- **Before done:**
  - `npx prisma generate` (after any schema edit)
  - `npx vitest run src/modules/feed-home src/modules/cohort/client/play src/modules/social src/modules/messaging src/client/mobile`
  - `npx tsc --noEmit --incremental false`
  - `npx eslint` on all changed files
  - Update `MEMORY/02_ARCHITECTURE.md`, owning module `MEMORY.md` files, and 1 line in `MEMORY/06_STATUS_AND_CHANGELOG.md`.
