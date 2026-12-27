# @tibyan/web

The Tibyan Kids web app: a React single-page PWA built with Vite, in Arabic (RTL) and English (LTR).

Sources: ADR-0005 (stack); Architecture v1.0 section 5.2; UI Screens Spec v0.1; CRS FR-I18N-001 and NFR-I18N-001.

## Run

From the repository root (Node 22 and pnpm 9.15, see the [root README](../../README.md)):

```bash
pnpm install
pnpm --filter @tibyan/web dev    # http://localhost:3000, redirects to /ar or /en
pnpm check                     # format, lint, typecheck, test, build: what CI runs
```

The dev server forwards `/api` to the API at `http://127.0.0.1:5000`, so no CORS setup is needed
locally. To use the screens that call the API (see [Data](#data)):

```bash
pnpm --filter @tibyan/api services:up   # MongoDB and the AI service (mock mode) in Docker
pnpm --filter @tibyan/api dev           # API on http://localhost:5000, settings in apps/api/.env
pnpm --filter @tibyan/web dev
```

Parents sign up at `/en/sign-up` and log in at `/en/sign-in` (G03, G06). The session stays on
the device ("Remember me") or in the tab until signing out or until the API's token runs out; a
device that has signed in before opens the sign-in page. Without a session, private pages send the
visitor to log in.
`/en/dev/session` signs in a test parent; the first time, it asks for the code the API prints.

A new parent must verify their email before they can sign in (FR-AUTH-001). In development the API
prints the 4-digit code in its console; send it as `{ "code": "1234" }` to
`POST /api/v1/auth/verify-email-code` with the new account's token. A parent who typed the wrong email
can change it before verifying with `PATCH /api/v1/auth/email`.

Inside `apps/web`, the same scripts run for this app only:

| Command          | What it does                                     |
| ---------------- | ------------------------------------------------ |
| `pnpm dev`       | Development server with hot reload               |
| `pnpm build`     | Type check, then production build into `dist/`   |
| `pnpm preview`   | Serves the production build                      |
| `pnpm lint`      | ESLint with this app's rules                     |
| `pnpm typecheck` | `tsc --noEmit`                                   |
| `pnpm test`      | Unit tests (Vitest): routing, i18n, dictionaries |

Code style, naming and comment rules are in [CONVENTIONS.md](CONVENTIONS.md).

## Structure

```
index.html                Page shell: icons, manifest, and a skeleton shown until the app starts
src/
  app/                    Start-up (main.tsx), every page address (router.tsx), styles.css (Tailwind,
    pages/                design tokens, fonts), the page frame, and the maintenance and news pages
    dev/                  /dev/ui, /dev/rtl and /dev/session: development only
  features/               One folder for each area: sign-in, child, parent, teacher, content, review,
    <area>/               admin and landing
      pages/              One file per screen
      components/         The parts of those screens
      api/                Calls to the API
      hooks/, utils/      React hooks, and rules without React; a test sits next to what it tests
  shared/                 What more than one area uses, in the same folders, and also:
    api/client.ts         API client
    session/              Session (kept on the device), active child, entry page, area access rules
    i18n/                 Languages, dictionaries, localized paths, number/date/plural formatting
  assets/                 Pictures and sounds
public/
  manifest.webmanifest    PWA manifest
  sw.js                   Service worker: caches build files and the offline page only
  offline.html            Shown when a page is opened without a connection
  icons/                  PWA icons, made from the design system's app icon
  favicon.ico             Browser tab icon (16, 32 and 48 px), from the same icon
```

Screen IDs (G01, C01…) come from the UI Screens Spec. Each screen is added with its task; product
features live in `src/features/<area>/` folders.

Shared code lives in packages:

- `@tibyan/contracts`: the locale list, default locale and text direction. Import them from
  `@tibyan/contracts/locale`, which keeps the API's schema library out of the browser bundle.
- `@tibyan/ui`: design tokens, UI primitives and shared lint rules. Vite compiles its TypeScript source
  with the app.

## Data

Screens get data through `src/features/*/api` and `src/shared/api`, which call the API with `src/shared/api/client.ts`.
There is no mock: a screen that needs data is added once its API exists.

| Screen                     | API                                                     | Still to come                                                                                                             |
| -------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| G06, G03 log in, sign up   | `POST /api/v1/auth/login`, `POST /api/v1/auth/register` | Password recovery (G07): its API does not exist yet. The verification code (G04) is `POST /api/v1/auth/verify-email-code` |
| G08 profile picker and PIN | `GET /api/v1/children`                                  | Setting the PIN: the API has `PUT /api/v1/children/:id/pin` (BE-06). The parent card, with KAN-60                         |
| O01 add a child            | `POST /api/v1/children`                                 | The nickname and the profile picture permission. An account whose email is not verified cannot sign in                    |
| P01 dashboard home         | `GET /api/v1/children`, `GET .../missions`              | The weekly summary, insight, teacher messages, Quran progress and growth map                                              |
| P03 family tasks           | `GET .../missions`, `POST .../missions/:id/observe`     | The time of day and the parent tip of each task                                                                           |
| Child profile              | `GET /api/v1/children`, `PATCH /api/v1/children/:id`    | The sign-in QR code, child PIN, profile picture, nickname and deleting the profile                                        |
| C01 Today (skeleton)       | None yet                                                | Today's activities: KAN-31, with the mission APIs of KAN-30 and KAN-40                                                    |

The other onboarding steps, O02–O04 (questions, placement check, journey preview), wait for their
APIs. The placement check now has `GET`/`POST /api/v1/children/:id/placement` and
`POST .../placement/:assessmentId/answers` (BE-05, sample questions only); the answers and the
journey's missions (KAN-40) do not have APIs yet.

## How languages work

1. `main.tsx` sets `<html lang dir>` before the first render, so the whole page follows the URL's
   language from the start. Components use logical classes (`ms-*`, `ps-*`, `text-start`), so they
   need no RTL code.
2. A path without a language (`/`, `/today`) gets one: the saved choice, then the browser's languages,
   then the default from `@tibyan/contracts`.
3. The loader of the `/:locale` route downloads that language's dictionary before the page renders.
   Components read the language and its text with `useI18n()`.
4. The few strings that must work when a dictionary cannot download (error pages, offline notice) are
   in `i18n/shell-dictionaries/`, inside the main bundle.
5. The language switcher opens the same page in the other language and saves the choice in the
   browser's `localStorage`.

## Development pages

`/ar/dev/ui` shows every `@tibyan/ui` primitive. `/ar/dev/rtl` checks mixed text, numbers, dates,
plurals and mirroring. `/ar/dev/session` signs in a test parent on the local API, creating the
account the first time, until real sign-in exists. Open them with `/en/...` for the LTR version. They exist in
development only: production bundles do not contain them, and those paths show the 404 page.

## PWA

- The app can be installed from the browser (`public/manifest.webmanifest` and `public/icons`).
- `public/sw.js` registers in production builds only. It never caches pages or child data, because
  family devices are often shared (UI spec, privacy rules). Without a connection, opening a page shows
  `offline.html`, and an open page shows an offline banner.
- To test it: run `pnpm build`, then `pnpm preview`, then reload once so the service worker takes
  control.

## Hosting

`pnpm build` writes static files to `dist/` (ADR-0005). The host must:

- Answer every path that is not a file with `index.html`. Otherwise a direct link such as `/ar/today`
  gets the host's own 404. Unknown paths then reach the app, which shows the localized 404 page.
- Cache files under `/assets/` for a long time (their names contain a content hash), and not cache
  `index.html` or `sw.js`, so visitors get new versions.

## Rules

1. **Imports flow one way:** `router` → `pages` → `features` → `components`, `i18n`, `lib`.
   - A feature never imports from another feature; pages compose features.
   - Shared folders never import from `features` or `pages`.
2. **The API is the real gate.** Hiding a page in the browser is not security: the API enforces every
   permission (ADR-0006). Browser variables use the `VITE_` prefix and are public; never put a secret
   in one.
3. **No hard-coded UI text.** Every string comes from `src/shared/i18n/dictionaries`.
   - `ar.json` must match the shape of `en.json`. A missing key fails `pnpm typecheck` (VAL-009).
4. **Layout direction comes from `dir` on `<html>`.**
   - Use logical CSS only: `ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`.
   - Never use `ml-*`, `mr-*`, `left-*`, `right-*` or `text-left`.
   - Media controls, logos, number pads and Quran text are never mirrored.
5. **No child data in URLs.** Child routes take the active child from the session, not from the path (UI spec, privacy rules).
   - One exception, decided by Osama on 14/12: the parent dashboard names the chosen child by id in
     `?child=` (`src/shared/utils/child-address.ts`). Never a name, an age or any other detail.
6. **No third-party scripts, trackers or session replay** in the child area (SEC-009, SEC-011).
7. **No child data cached offline.** The service worker caches public static assets only.
8. **Synthetic data only** in mocks, fixtures and screenshots.
