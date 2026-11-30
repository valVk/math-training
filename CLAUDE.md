# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Math practice app for a 3rd grade pupil at a Bulgarian school. Claude generates problems in Bulgarian with Russian translations; parents view statistics and set topic priority. Self-hosted on a Raspberry Pi (see README for deployment).

## Commands

```bash
npm run dev          # dev server, reads .env
npm run build        # production build to .output/ (build on the Pi: better-sqlite3 is native)
npm start            # run the build with .env
npm run lint         # ESLint (@nuxt/eslint, stylistic: no trailing commas, 1tbs)
npm run typecheck    # vue-tsc via nuxt typecheck
npm test             # vitest, tests/*.test.ts
npx vitest run tests/weights.test.ts   # single test file
docker compose up -d --build                  # production: app (target prod) behind Caddy on https://$SITE_ADDRESS:3000
docker compose --profile dev up --build dev   # dev container with hot reload on :3001 (target dev)
```

The Dockerfile is multi-stage on `node:24-alpine`: `deps` (npm ci, native better-sqlite3) feeds both `dev` and `build`; `prod` copies only `.output`. Secrets come from the environment at runtime and must never be copied into an image; keep `.dockerignore` excluding `.env*`/`.envrc`.

TypeScript is pinned to 5.9: TypeScript 7 breaks vue-tsc and typescript-eslint.

## Architecture

Nuxt 4 layout: `app/` (client), `server/` (Nitro API, the only place secrets exist), `shared/` (code and types imported by both; `shared/utils` and `shared/types` are auto-imported, otherwise import via `#shared/...`).

**Data lives on the server** in SQLite (`server/utils/db.ts`). Schema changes are appended to the `MIGRATIONS` array, tracked with `PRAGMA user_version`; never edit an existing migration. `type_settings` rows are seeded from `PROBLEM_TYPES` at startup, so adding a topic means adding an entry to `shared/utils/problemTypes.ts` only.

**Problem lifecycle:**
1. `GET /api/problems/next` (`server/utils/practice.ts`) resumes the child's open attempt if one exists, otherwise picks a topic with `pickWeightedType` (linear weights by admin order, `shared/utils/weights.ts`) and an unseen problem of that topic.
2. When the pool runs low, `refillPool` calls `generateProblems` (`server/utils/generator.ts`), deduplicated per topic with an in-memory promise map. If the pool is empty the request waits for generation.
3. Every generated answer carries an `expression`; `findProblemDefect` re-evaluates it with the safe parser in `shared/utils/expression.ts` and discards mismatching or non-whole-number problems. Keep this check when changing the generator: it is what stops wrong "correct" answers. Multiplication and division are limited by `OperationLevel` (`none`/`table`/`beyond`/`multiDigit`) computed from the parent's toggles by `operationLevelsFor` (`shared/utils/problemTypes.ts`): an operation a topic `teaches` stays at exactly that level; otherwise a topic gets the highest level among the enabled topics that teach it, but never less than it `needs`. Every generation prompt also gets `skillsContext` (enabled and disabled topics) so no problem requires a skill from a switched-off topic; arithmetic is enforced by the validator, the rest by the review. Stored problems are re-checked against the current toggles when served (`isServable`), so toggling a topic hides or restores matching problems without regeneration. After that, `reviewProblems` sends the surviving batch to Claude once more as a teacher-style review (coherent single story, consistent numbers, answerable, expression matches the story) and drops rejected problems; it catches what the arithmetic check cannot. A parent can also retire a problem from `/admin` (`POST /api/admin/problems/:id/retire`, `problems.retired`): it is never served again, not even as a returning skipped problem, and its attempts are left out of the stats, the recent list and the AI analysis. The recent list shows each problem once (latest attempt, `earlierStatuses` for the rest). The same check runs again when a stored problem is picked (`isServable` in `practice.ts`), so tightening it retires bad problems already in the pool without bumping `GENERATOR_VERSION`.
   Problems are stamped with `GENERATOR_VERSION` (`server/utils/generator.ts`) and only the current version is served: bump it whenever the prompt changes what a problem looks like, and the old pool is ignored and regenerated (kept in the DB for stats).
4. The browser never receives solutions (`PublicProblem`). Each answer is checked server-side via `POST /api/attempts/:id/check`; reveal, hint/translation events and skip have their own endpoints.

**Metrics:** active time is measured client-side by `useActiveTimer` (visible tab and recent input only) and sent as `activeMs` with every attempt call; the server keeps the max. Per-answer progress (tries, wrong values, solve time, revealed) is a JSON column on `attempts`. Aggregation is the pure function `computeTypeStats` in `server/utils/stats.ts`, shared by the stats and analysis endpoints. Besides per-problem rates it reports `questions` (every answer field separately: first try / after mistakes / revealed / unanswered, disjoint) and `byPosition` (same per question number); questions of skipped or unfinished problems count as unanswered, not wrong. The table is the shared `TypeStatsTable` component (legend: `QuestionLegend`), used by `/admin` (period totals), `/admin/days` (one row per day with the day's totals, click opens the day) and `/admin/days/[date]` (that day per topic); both read `GET /api/admin/days` (finished attempts grouped by the local day they were served, cut at the browser's IANA `tz`; `date` returns a single day; both pages fetch client-side because "today"/days depend on the parent's midnight, not the server's UTC).

**Claude calls** go through `askClaudeStructured` in `server/utils/claude.ts`: official SDK, `beta.messages.parse` with a Zod schema, model from `NUXT_ANTHROPIC_MODEL` (default `claude-sonnet-5-5`), server-side refusal fallback enabled. Effort is `medium` for generation and `high` for the parent analysis.

**Access:** the child never signs in; all attempts belong to one learner, the `LEARNER` constant in `server/utils/practice.ts` (the `attempts.user_email` column is kept so per-child tracking can be added without a migration). Parents sign in with email/password from `NUXT_PARENTS` (`server/utils/parents.ts`: parsing, constant-time compare, `requireParent`) via `POST /api/parent/login`, which creates a nuxt-auth-utils sealed-cookie session lasting a year (`runtimeConfig.session` in `nuxt.config.ts`; cookie `secure: false` on purpose for plain-http LAN). `requireParent` guards all `/api/admin/*` endpoints and skip; `app/middleware/parent.global.ts` guards `/admin` pages.

**Live view:** `GET /api/admin/current` returns the child's open attempt with solutions; `CurrentAttemptCard` and the stats on `/admin` refresh every 10 s while the tab is visible (`usePolling`). `activeMs` there is the last value the child's browser reported (it is sent with each answer, hint or translation call), not a live clock. Logged-in parents see only the parent menu items, and the logo links to `/admin`. The card can skip the child's problem (same `skip` endpoint, two-click confirm); the practice page polls `GET /api/attempts/:id/status` and moves on when the attempt was finished elsewhere, and also does so on a 409 "Attempt is already finished".

**Show button:** the practice page loads each problem hidden behind "Покажи задачата"; the active timer starts and `POST /api/attempts/:id/start` sets `attempts.started_at` only on that click (generation and loading time never count). After 1 h without input (`useActiveTimer().inputIdleMs()`, not reset by the tab becoming visible) the problem hides behind the button again. The parent card shows "ещё не открыта" until `started_at` is set. `closeStaleAttempts` (run before serving a problem and before `/api/admin/current`) closes as `abandoned` ("не решена", returns like a skipped problem) any attempt served over 12 h ago and any partly answered attempt with no activity (`attempts.last_activity_at`) for 1 h; an unanswered attempt just stays open behind the button.

**Skipped problems return:** an attempt has `is_return`; `nextProblemFor` first serves the oldest problem whose latest attempt is skipped/abandoned once 3 newer attempts exist (`pickReturningProblem`), so a problem keeps returning until solved.

**PWA:** `@vite-pwa/nuxt` (config `pwa` in `nuxt.config.ts`, `<NuxtPwaManifest />` in `app.vue`). The service worker precaches only built static assets; pages are SSR and `/api` is never cached, so do not add runtime caching for them (stale problems or stats would be served). Icons in `public/` are generated from `public/icon.svg` by `npm run pwa-assets` (`pwa-assets.config.ts`). Installation needs HTTPS: in Docker, Caddy (`Caddyfile`, service `caddy`) terminates TLS with `tls internal` for `SITE_ADDRESS` and serves its root certificate at `http://<SITE_ADDRESS>:3080/root.crt`; it listens only on `HTTPS_PORT`/`HTTP_PORT` (3000/3080, same numbers inside and outside the container) because other services on the Pi use 80/443; the app is only `expose`d and runs with `NUXT_SESSION_COOKIE_SECURE=true`.

## Conventions

- Problem content is always shown in Bulgarian; Russian is an opt-in translation per problem, and opening it is a tracked metric. UI language is fixed by audience, not user-selectable: child-facing UI uses `useLocale(CHILD_LOCALE)` (Bulgarian), everything parents see (stats, topics, login, the skip dialog, parent header items) uses `useLocale(PARENT_LOCALE)` (Russian). Strings live in both dictionaries in `app/composables/useLocale.ts`.
- Visual style is calm vintage/loft: warm paper background, squared-notebook `.notebook` surface, serif fonts (Lora, Playfair Display), custom palettes `clay`, `brass`, `moss`, `brick`, `ink` in `app/assets/css/main.css`, mapped to Nuxt UI color roles in `app/app.config.ts`. Use those tokens rather than default Tailwind colors. The child never sees a timer or score pressure.
- Problems follow the child's workbook ("Сборник по математика за 3. клас"). Each topic in `shared/utils/problemTypes.ts` has a `style`: `story` (2-5 sentence word problem that never names the operation; the default, because reading comprehension is a goal), `riddle` (number riddle in words) or `equation` ("Намери неизвестното число" with equations a ± b = c, unknown as Latin `x`). Bare computations like "Пресметни: 345 + 232" are wrong output in every style. `findProblemDefect(problem, style)` enforces a minimum word count per style and, for equations, substitutes the answer into each equation (`findEquationDefect`). Each topic's `examples` are workbook-style samples with changed numbers: keep them arithmetically correct. Each topic also has a hand-written `theory` (bg/ru) shown by the child's "Попитай учителя" button: a general method with its own small example, never the solution of the problem on screen; opening it is tracked as `teacher_used`.
- The practice screen is sized for a tablet: story text `text-2xl md:text-[2rem]`, controls `xl`. Keep new practice UI at that scale.
- Generation prompts are in English for precision but ask for Bulgarian output that follows Bulgarian textbook notation (`.` for multiplication, `:` for division) and uses euro for money.
