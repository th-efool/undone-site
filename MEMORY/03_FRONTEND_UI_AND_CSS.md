# Undone — Frontend UI & CSS

> Owns: `src/app/globals.css`, `src/app/styles/`, `src/client/components/ui/`, `src/client/config/routeThemeConfig.ts` · Related: [02_ARCHITECTURE.md](02_ARCHITECTURE.md)

## Hot Facts
- Layer order: `@layer theme, base, vendor, components, utilities, overrides;` (top of `globals.css`).
- All tokens are `--ud-*` in `src/app/styles/tokens.css`; legacy names are one-way aliases only.
- Radix portals must sit inside `.ud-dialog-portal` / `.ud-popover-portal` or dark routes render light.
- Banned Tailwind v3 phantom classes: `animate-in`, `fade-in`, `slide-in-from-*`.
- Dark routes come from `routeThemeConfig.ts`; keep the pre-hydration script in `src/app/layout.tsx` aligned.
- Tests: `npx vitest run src/app/styles/__tests__/ src/client/components/ui/__tests__/`.

## Authoritative Files & Layout
- Global Stylesheet Entry: [`src/app/globals.css`](src/app/globals.css)
- Canonical Design Tokens: [`src/app/styles/tokens.css`](src/app/styles/tokens.css)
- CSS Reset & Base Constraints: [`src/app/styles/reset.css`](src/app/styles/reset.css)
- Form Controls Baseline: [`src/app/styles/forms.css`](src/app/styles/forms.css)
- Typography Scale & Primitives: [`src/app/styles/typography.css`](src/app/styles/typography.css)
- Layout Grid & Containers: [`src/app/styles/layout.css`](src/app/styles/layout.css)
- Button Base Layer: [`src/app/styles/buttons.css`](src/app/styles/buttons.css)
- Adaptive Overlay Surfaces: [`src/app/styles/surfaces.css`](src/app/styles/surfaces.css) (`--ud-surface-*` light paper & dark graphite tokens + `.ud-menu-surface`, `.ud-dialog-surface`, `.ud-popover-surface`, `.ud-toast-surface`)
- Accessibility & Motion Overrides: [`src/app/styles/accessibility.css`](src/app/styles/accessibility.css)
- UI Primitives Library: [`src/client/components/ui/`](src/client/components/ui/)
- Route Theme Configuration: [`src/client/config/routeThemeConfig.ts`](src/client/config/routeThemeConfig.ts)

## Cascade Layer Hierarchy
Layer ordering is declared strictly at the top of `globals.css`:
```css
@layer theme, base, vendor, components, utilities, overrides;
```
1. `theme`: Token definitions (`tokens.css` layer(theme)) and Tailwind `@theme inline`.
2. `base`: Global element resets (`reset.css`), typography elements (`typography.css`), form controls (`forms.css`), and layout constraints (`layout.css`). All base rules are strictly enclosed in `@layer base` to allow Tailwind utilities (`p-6`, `bg-zinc-900`) to win over element resets without `!important`.
3. `vendor`: Third-party vendor styling (e.g. Radix, Lucide, CodeMirror, Excalidraw).
4. `components`: Shared composite components and primitive styles (`buttons.css`, UI primitives).
5. `utilities`: Tailwind v4 generated utility classes (`@import 'tailwindcss';`).
6. `overrides`: High-precedence accessibility, `prefers-reduced-motion`, high contrast, and print stylesheets.

## Canonical Design Tokens (`--ud-*`)
All design tokens reside in `src/app/styles/tokens.css` with canonical `--ud-*` namespaces:
- **Primitives:** `--ud-color-primitive-indigo-*`, `--ud-color-primitive-orange-*`, `--ud-color-primitive-cream-*`, `--ud-color-primitive-gray-*`, `--ud-color-primitive-green-*`, `--ud-color-primitive-red-*`, `--ud-color-primitive-blue-*`.
- **Semantic Colors:** `--ud-color-brand`, `--ud-color-brand-subtle`, `--ud-color-background`, `--ud-color-surface`, `--ud-color-surface-elevated`, `--ud-color-surface-hover`, `--ud-color-border-subtle`, `--ud-color-text-primary`, `--ud-color-text-secondary`, `--ud-color-text-muted`, `--ud-color-text-error`.
- **Spacing:** `--ud-space-1` (0.25rem) through `--ud-space-24` (6rem).
- **Radii:** `--ud-radius-none`, `--ud-radius-sm`, `--ud-radius-md`, `--ud-radius-lg`, `--ud-radius-xl`, `--ud-radius-2xl`, `--ud-radius-pill` (`999px`).
- **Typography Scale:** `--ud-font-size-xs` (0.875rem / 14px), `--ud-font-size-sm` (1rem / 16px preserved scale), `--ud-font-size-base` (1.125rem), `--ud-font-size-lg`, `--ud-font-size-xl`, `--ud-font-size-2xl`, `--ud-font-size-3xl`, `--ud-font-size-4xl`.
- **Shadows:** `--ud-shadow-xs`, `--ud-shadow-sm`, `--ud-shadow-md`, `--ud-shadow-lg`, `--ud-shadow-xl`, `--ud-shadow-2xl`.
- **Z-Index:** `--ud-z-base` (0), `--ud-z-dropdown` (1000), `--ud-z-sticky` (1100), `--ud-z-overlay` (1300), `--ud-z-modal` (1400), `--ud-z-popover` (1500), `--ud-z-toast` (1600), `--ud-z-tooltip` (1700).

### Legacy Alias Compatibility Contract
Legacy variable names (e.g. `--color-surface-elevated`, `--radius-full`, `--gray-500`, `--text-sm`) point to canonical tokens via one-way non-cyclic aliases:
`--radius-full: var(--ud-radius-pill);`
Never create reverse aliases or circular dependencies.

## Things that can be held (`src/client/feel/`)
- Springs, sparks and speeds come from `@undone/notes-board/feel`; `src/client/feel` adds what pages do with them. All of it stands still under reduced motion (`still()`).
- `carry.tsx`: lift something and put it on something else. A `Load` says what it can be put on (`goal`, with the words shown at the pointer) and which round `zones` come up. The page draws one `<CarryTray/>`; Esc puts it back; `here` lets it go in where it is dropped. It is always a second way: the same thing is in a menu or a button.
- Fingers: `useSideSwipe` (rows), `useDragAway` (a page pushed off like turning back), `usePullAway` (sheets and menus, already in `PaperSheet`, `PaperMenu` and the study room `Sheet`; `shade: false` when nothing lies behind). Mouse: `useMousePan`. Both: `usePickUp`, `useSpin`, `flickThrough`, `pullOff`.
- A finger's click comes after `pointerup` and lands on whatever is there by then: call `swallowClick()` when a hold or a double tap changed the page. A sideways drag has to `preventDefault` its `touchmove`, or the browser turns a page back too.
- Refs of what is inside a sheet or a dialog are not set when the effect runs: hooks for those return a callback ref.

## Shared UI Primitives (`src/client/components/ui/`)
- `Button`: Polymorphic (`as="button" | "a"`), supports `primary`, `secondary`, `ghost`, `destructive` (with legacy `danger` alias). Slots `leftIcon`, `rightIcon`, and `loading` spinner with `aria-busy`.
- `Heading`: Heading level 1-6 with `uiRole="ui-title"` for calm modal headers (`1.25rem` / `20px`), `uiRole="display"` for marketing titles, and standard section/card roles.
- `Text`: Variants `body`, `lead`, `error` (`role="alert"`), `hint`, and `caption`.
- `Dialog`: Composite Radix Dialog (`Dialog.Root`, `Content`, `Header`, `Title`, `Description`, `Body`, `Actions`, `Close`) wrapped in `.ud-dialog-portal` ensuring proper theme inheritance.
- `Popover`: Composite Radix Popover (`Popover.Root`, `Trigger`, `Content`, `Arrow`, `Close`) wrapped in `.ud-popover-portal` using `--ud-surface-*` adaptive tokens.
- `PaperMenu` & `PaperSheet`: Adaptive context menus (`shortcut`, `surface?: 'auto' | 'paper' | 'dark'`) and Radix Dialog sheets inheriting `:root[data-theme='dark']`, `[data-surface='dark']`, and `[data-surface='paper']` tokens before social-mist overrides.
- `Field`: Accessible form controls (`TextField`, `SelectField`, `CheckboxField`, `RadioField`) binding `label`, `hint`, and `error` via `id`, `htmlFor`, and `aria-describedby`.

## Mobile Layer (phones, <=768px or the Capacitor app)
- `useExperience()` picks the screen; server and hydration use `'desktop'`, and `DashboardShell.module.css` hides that desktop HTML on phones until hydration. A sideways phone on `/play` stays `'mobile'` so the video is not remounted.
- Screens live in `src/client/mobile/screens/<Page>/`; study rooms, cohort creation, landing and auth keep phone rules in their own module.
- Phone pieces to reuse, in `src/client/mobile/components/`: `Deck` (throw cards sideways under the pile; `PaperCard`), `PullSheet` (pulled down to close, `usePullDown`). Speed, swing, springs and sparks come from `@undone/notes-board/feel`, which stays still under reduced motion.
- Browser checks of `/play`: use pixel density 1 or Chrome's `--force-device-scale-factor`. A simulated density shrinks the YouTube frame into the corner, which no real phone does.
- `MobileNav`: icons only (names in `aria-label`), 44px raised Play; height `--ud-height-bottom-nav` (50px). No bar on `isImmersiveRoute` (`/play`, a live study room) or while `body[data-mobile-nav='hidden']` is set (open chat, note editor).
- Light pages: paper #fbf7f0, ink #08143d, royal #1f2a8f. Dark pages: #08090c, panels #15171d, cream #f5f1ea. Playfair headings, 14px minimum body, 44px targets. Dark-page accent is the cream itself (Play, send, own chat bubbles), never blue.
- `StatusPage` is the shared not-found and error screen (`src/app/not-found.tsx`, home and notes `error.tsx`).

## Loading Screen (art-heavy pages)
- `src/client/components/global/LoadingScreen/`: a sheet in the page's colour (`--curtain`, `--curtain-ink`) that draws the Undone mark, no spinner, bar or percentage. Put it first in a positioned page element and mark what the first view looks broken without with `data-essential` (an `img` or a CSS background). It lifts when those and the fonts are in, after 6 s at the latest; CSS alone clears it at 9 s. Used by `/waitlist`, `/explore`, `/home` (phones and computers) and `/auth`; `/` has its own curtain.

## Account Card and Settings
- The account has two shells over one hook: `Sidebar/ProfilePill` (card beside the rail) and `mobile/screens/Home/components/AccountButton` (sheet that follows the finger, `usePullDown`). Both use `src/client/components/global/Account/` (`useAccount`, `AccountFace`, `AccountScene`, `AccountToday`). Data: `GET /api/social/me`, asked for when somebody reaches for the button.
- Three ways on: Your profile, Settings, Log out. A guest gets "Sign up or log in" and Settings. While the session loads nobody is shown as a guest. Finding people belongs to Social and the command palette, email to Settings → Account.
- `/settings/<section>` is one page (`src/client/screens/settings`); ids and older `?tab=` links live in its `sections.ts`. Without a section it opens Account. Plan, Family and AI tools are drawn by `auth-user/client/settings/PlanSettings`.

## Theme Precedence & Portal Encapsulation
1. Route theme overrides are configured in `routeThemeConfig.ts`. Dark routes (e.g. `/notes`, `/cohort/play`) define dark mode surfaces; the landing page, Home, Explore and Body doubling are always light. Unmapped routes default to light; a saved `undone_theme` preference still overrides that default. Keep `src/app/layout.tsx`'s pre-hydration script and the resolver aligned.
2. Radix Dialog and Popover portals rendered into `document.body` MUST be wrapped in `.ud-dialog-portal` or `.ud-popover-portal` or inherit theme attributes so they do not fall back to light mode on dark routes.
3. Checkboxes have isolated dimensions (`width: 1.125rem; height: 1.125rem; padding: 0; shrink-0;`) to prevent text-input line-height and padding bleeding.

## Phantom Tailwind Utility Ban
Tailwind CSS v4 replaces old Tailwind v3 plugins. Phantom classes that emit 0 CSS rules in Tailwind v4 are strictly forbidden:
- Banned: `animate-in`, `fade-in`, `slide-in-from-bottom-*`, `slide-in-from-top-*`.
- Preferred: Native CSS transitions (`transition-opacity duration-200`) or `@keyframes` transitions defined in CSS modules.

## Pruned Dead Selectors (Lean Mean Refactor)
- `Hero.module.css`: Removed dead input card/prompt toolbar classes extracted to `LearningPromptBar`, unreferenced pencil flourishes, and dark mode overrides (-518 lines).
- `CohortBuilder.module.css`: Removed dead turn status controls, connection badges, legacy 2-pane switching, duplicate `.dot` override, unreferenced curriculum cards, and obsolete review elements (-696 lines).
- `Notes.module.css`: Removed dead legacy viewer, search bar duplicates, obsolete workspace tree, space header, and tasks panel (-566 lines), while strictly preserving `.titleInputTop:focus-visible` and `.canvasSwitchControl:focus-within` guarded by cascade regression tests.

## Testing & Verification Commands
- Style & Token Unit Suites: `npx vitest run src/app/styles/__tests__/` (7 files, 98 tests).
- UI Primitives & Components Suite: `npx vitest run src/client/components/ui/__tests__/` (16 tests).
- Route & Shell Integration Suites: `npx vitest run src/app/styles/ src/client/components/ui/ src/client/components/global/ src/modules/notes/client/personal-workspace/ui/ src/client/screens/dashboard/` (81 files, 625 tests passing).
- Production Build: `npm run build` (Prisma code generation, webpack compile, static page generation).

- `src/modules/landing/client/landing/Hero/Hero.module.css`: hero creates an isolated clipped stacking context; central wrapper must not create a higher stacking context around the carousel. Interactive content layers at 10, collages at 6 and featured strip at 2. This lets edge cards pass behind collage papers while the composer stays usable. Keep banner within the outer collage column to avoid suggestion-card overlap.
