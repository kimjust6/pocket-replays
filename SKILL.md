# SKILL.md - Project Capabilities, Architecture & Workflows

> [!NOTE]
> **How this file differs from `AGENTS.md` and `.agents/skills/*/SKILL.md`:**
> - **[AGENTS.md](AGENTS.md)** contains **always-on** project rules, coding standards, privacy requirements, and verification commands.
> - **This file (`SKILL.md`)** is an **on-demand project reference** for **Pocket SC2 Stats** (`pocket-sc2-stats`)—documenting architecture, modules, routes, schemas, and commands.

---

## 1. Tech Stack & Runtime

- **Backend / SSR**: [PocketBase](https://pocketbase.io/) (`^0.26.6`) + [PocketPages](https://pocketpages.dev/) (`>=0.22.3`, `pocketpages-plugin-js-sdk`)
- **Frontend SPA**: Vue 3 (`^3.5.47`), Pinia (`^2.3.1`), Vue Router (`^4.6.5`), bundled via Vite (`^8.4.4`)
- **Background Compute**: Module Web Worker (`src/workers/replayParserWorker.js`) + compiled WebAssembly kernel (`src/wasm/sc2-kernel.wasm`)
- **Styling**: Tailwind CSS (`^3.4.17`), `@tailwindcss/typography` (`^0.5.16`), DaisyUI (`^4.12.23`) supporting `dark` and `nord` themes
- **Testing & Formatting**: Node.js `node --test` (`tests/*.test.js`), Vitest (`tests/frontend/**/*.test.js`, `jsdom`), `@vue/test-utils`, Prettier (`^3.6.2`)

---

## 2. Project Structure

```text
.
├── AGENTS.md                       # Always-on agent coding standards & verification rules
├── README.md                       # Project overview, setup, and usage
├── package.json                    # Scripts, dependencies, build/test config
├── vite.config.mjs                 # Vite + Vitest configuration
├── tailwind.config.js              # Themes (nord, dark) & DaisyUI config
├── pb_hooks/
│   ├── main.pb.js                  # Global middleware, replay deduplication hook, crons
│   ├── pocketpages.pb.js           # PocketPages bootstrap & custom 404 handler
│   └── pages/
│       ├── +config.js              # PocketPages plugins & status-responder
│       ├── +middleware.js          # CSP, theme cookie, base metadata & nav context
│       ├── (navbarLayout)/         # SSR shell pages hydrated by Vue SPA
│       │   ├── +layout.ejs
│       │   ├── index.ejs           # Analytics / Landing route shell
│       │   ├── replay/[id].ejs     # Replay detail route shell
│       │   └── faq.ejs, privacy.ejs, terms.ejs, login.ejs, register.ejs, pagenotfound.ejs
│       ├── _private/               # Shared EJS partials (navbar, footer, sidebar)
│       └── utils/                  # Server-side helpers (analytics, seo, pocket, format, etc.)
├── pb_migrations/                  # PocketBase schema migrations (replays, users.accountPreferences)
├── pb_public/
│   ├── replays/                    # Sample .SC2Replay files for demo & landing showcase
│   ├── assets/                     # Built Vite output (manifest.json + hashed chunks)
│   └── sw.js                       # Service worker (static assets & /api/files/ only)
├── scripts/
│   ├── dev.mjs                     # Concurrent Vite + PocketBase dev launcher
│   ├── build-wasm.mjs              # Zero-dependency WebAssembly binary emitter
│   └── typegen.mjs                 # PocketBase typegen helper
├── src/
│   ├── main.js, App.vue, router/   # Vue SPA bootstrap, layout, and routes
│   ├── views/                      # Sc2AnalyticsView, ReplayDetailView, AccountSettingsView, AuthView, StaticPageView, NotFoundView
│   ├── components/analytics/       # LandingShowcase, TrendLineChart, ActiveReplayCard, ReplayListPanel, ActivityCalendarPanel, etc.
│   ├── composables/                # useReplayLibrary, useAnalyticsFilters, useDashboardLayout, useQueryParamTab
│   ├── services/                   # sc2Service, sc2Costs, reportEngine, statsPerformance, accountAliasService, replayStorageService, replayWorkerClient
│   ├── stores/                     # auth, replays, config, theme
│   ├── sc2reader/                  # JS SC2Replay MPQ, bit-packed decoder, plugins, and unit/ability CSVs
│   ├── workers/                    # replayParserWorker.js
│   └── wasm/                       # sc2-kernel.wasm & sc2WasmKernel.js
└── tests/                          # Backend (tests/*.test.js) & frontend (tests/frontend/**/*.test.js)
```

---

## 3. Key Frontend Routes & Query Params

- `/` — Logged-out landing showcase (`LandingShowcase.vue`) with recent games; `?demo=1` or authenticated session shows the full analytics dashboard (`Sc2AnalyticsView.vue`).
  - Query params: `?tab=` (`dashboard`, `replays`, `division`, `maps`, `game-length`, `calendar`, `opponents`, `time-of-day`, `sessions`), `?range=`, `?account=` (Battle.net ID), `?race=`, `?format=`, `?gameType=`, `?calView=`, `?month=`, `?perspective=`, `?oppMode=`.
- `/replay/:id` — Replay detail view (`ReplayDetailView.vue`) with filename-free canonical IDs (`<map-slug>-<build>-<hash>` or PocketBase `record.id`).
  - Query params: `?tab=` (`overview`, `economy`, `units`, `build`, `chat`), `?metric=`, `?buildFilter=`, `?heroTeam=`.
- `/account/settings/:id?` — Account & Battle.net alias management (`AccountSettingsView.vue`), synced with `?tab=account|bnet`.
- `/login`, `/register`, `/faq`, `/privacy`, `/terms`.

---

## 4. Database Collections (`pb_migrations/`)

- `users`: Built-in auth collection with self-scoped rules and `accountPreferences` JSON field (`confirmed` and `rejected` Battle.net IDs/aliases).
- `replays`: Stores user-uploaded `.SC2Replay` files (`replayFile`), deduplication `hash` (SHA-256) and `replayKey`, metadata (`mapName`, `expansion`, `releaseString`, `build`, `gameType`, `category`, `region`, `durationSeconds`, `replayDate`), and `parsedData` JSON.

---

## 5. Common Commands & Verification

| Command | Description |
| :--- | :--- |
| `npm run dev` | Run Vite dev server and PocketBase dev server concurrently |
| `npm run wsl` | Launch `npm run dev` inside WSL with `.env` loaded |
| `npm run build` | Build production Vite bundle into `pb_public/assets/` |
| `node scripts/build-wasm.mjs` | Rebuild `src/wasm/sc2-kernel.wasm` |
| `npm test` | Run backend `node --test` suites and Vitest frontend suites |
| `npm run check` | Run `node -c` syntax checks on `pb_hooks/` and `pb_public/sw.js` |
| `npm run format` / `npm run format:check` | Format or check formatting with Prettier |
