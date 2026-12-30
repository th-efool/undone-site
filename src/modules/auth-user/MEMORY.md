# auth-user — module memory

> Read on demand (not auto-loaded). Current truth only; update in the same turn as the code. Budget ≤ 300 lines.

## `/auth` (Sign in & Create account)

- **Two-device defaults (`authForm/authForm.tsx`):** Desktop and tablets (`> 768px`) open on `signup` (`Create account`), phones (`<= 768px`) open on `login` (`Log in`). Keep both in sync with `AGENTS.md` ("On `/auth` press 'Log in' first; the form then has the fields `username` and `password`").
- **Mode switcher:** Top `role="tablist"` (`Create account`, `Log in`) uses `role="tab"` so `AuthForm.test.tsx`'s button queries (`Log in`, `Create an account`) remain unambiguous. Switching modes carries non-empty email/identifier across; phone users can also swipe horizontally (`flickThrough`) across `.fieldsWrap`.
- **Keyboard & autofill:** `AuthInput` links `<label htmlFor>` + `id`, sets `autoCorrect="off"`, `enterKeyHint="next"` / `"done"` (Enter on identifier focuses password), and keeps a `44×44px` Show/Hide password toggle with `onMouseDown={(e) => e.preventDefault()}` so focus stays in the input.
- **Showcase (`AuthStory.tsx`, `StoryScene.tsx`):** `"Undone"` wordmark links to `/`. `StoryScene` (`> 1100px`) supports clicking playlist rows, phone feed peek cards, play/pause, speed pill (`1x`–`2x`), pills, books/podcasts, friends, and the streak flame/badge.
