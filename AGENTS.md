# AGENTS.md - Project Best Practices & Guidelines

Guidelines and coding standards for AI agents working in this **Pocket SC2 Stats** (`pocket-sc2-stats`) codebase (PocketBase + PocketPages + Vue 3 + Vite).

## Architecture & Code Structure

### 1. Server-Side Logic in `pb_hooks`
- **Keep Views Clean**: Delegate data processing, pagination, metadata generation, and view model assembly to helper functions in `pb_hooks/pages/utils/common.js`, `pb_hooks/pages/utils/pocket.js`, or `pb_hooks/pages/utils/routeHandlers.js`.
- **Database Queries**: Use PocketBase `$app` methods (such as `$app.findRecordsByFilter` and `$app.db()`) within `pocket.js`. Always enforce `isDeleted = false` filters where applicable.
- **Server Context**: Use `<script server>` in EJS pages to invoke backend helpers and set up structured `data.initialRouteData` before rendering HTML.

### 2. Frontend SPA (`src/`)
- **Replay Parsing & Workers**: Keep `.SC2Replay` parsing off the main UI thread via `src/services/replayWorkerClient.js` and `src/workers/replayParserWorker.js`, using `src/wasm/sc2WasmKernel.js` (`sc2-kernel.wasm`) for fast content hashing with automatic JS fallback.
- **Account Identification**: Identify accounts by Battle.net ID (`toonHandle`) in `accountAliasService.js`, `reportEngine.js`, and `useAnalyticsFilters.js`, while displaying human-readable player names in the UI. Persist confirmed/dismissed account preferences to PocketBase (`users.accountPreferences`) via `useAuthStore`.
- **URL Query-Param State**: Sync view-switching controls (tabs, calendar month/view, filters, chart metrics) with URL query parameters via `useQueryParamTab` / `useQueryParamString` in `src/composables/useQueryParamTab.js`.
- **Canonical Replay URLs**: Replay detail routes (`/replay/:id`) use filename-free canonical IDs (`<map-slug>-<build>-<hash>` for local replays or PocketBase `record.id` for saved replays).

### 3. Analytics & Privacy
- **Server-Side Tracking**: Track analytics events on the backend using `trackGAEvent` via GA4 Measurement Protocol (`$http.send`).
- **Privacy Compliance**:
  - Always enforce `anonymize_ip: true` and `allow_google_signals: false` to avoid privacy and Google Search Console tracking violations.
  - Sanitize all user search inputs using `sanitizeSearchTerm` before logging or sending analytics events (remove HTML tags, emails, credentials, and URL tokens).

### 4. Frontend & Styling
- **Tailwind & DaisyUI**: Use DaisyUI component classes (e.g. `btn`, `card`, `badge`, `join`, `dropdown`) and Tailwind utility classes.
- **Theme Compatibility**: Ensure layouts and charts support both `nord` and `dark` themes, and normalize player hex colors (`#RRGGBB`) before rendering SVG/CSS.

### 5. Code Quality & Verification
- **Backend Syntax Check**: Run `node -c` on modified backend JavaScript files (`common.js`, `pocket.js`, `main.pb.js`) or `npm run check`.
- **Tests & Build**: Run `npm test` (both `node --test` and `vitest run`) and `npm run build` after frontend/replay changes before declaring completion.
