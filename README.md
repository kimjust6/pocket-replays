# Pocket SC2 Stats

A browser-based **StarCraft II** replay parser and match analytics platform built with **PocketBase**, **PocketPages**, **Vue 3**, **Pinia**, **Tailwind CSS**, and **DaisyUI**.

## Features

- **In-Browser Replay Parsing (Web Worker + WebAssembly)**: Parses `.SC2Replay` files (Wings of Liberty, Heart of the Swarm, and Legacy of the Void) off the main thread in a dedicated Web Worker (`src/workers/replayParserWorker.js`) using a custom `sc2reader` port and a compiled WebAssembly FNV-1a buffer hashing kernel (`src/wasm/sc2-kernel.wasm`).
- **Match & Economy Telemetry**: Inspect Army Value, Workers, Supply, Resources Lost/Killed, Collection Rate, Unspent Resources, Spending Quotient, Income Advantage, and **Money Queued** (queued units/upgrades not yet building).
- **Hero Units & Unit Spells**: Automatically identifies each player's highest-kill unit (**Player's hero units**), destroyed-unit breakdowns, chronological build orders, spawn positions, and unit-spell **Top Abilities**.
- **Multi-View Analytics Dashboard**:
  - **Custom Chart Builder** with click-to-enlarge modals and non-overlapping regular-interval date axes.
  - **Replays** list with infinite-scroll pagination, CSV export, and rule-based filtering.
  - **Division**, **Maps**, **Game Length**, **Opponents / Playmates**, **Time of Day**, **Sessions & Meta**, and **Month / Year Activity Calendar**.
- **Battle.net ID Account Management**: Groups player accounts by Battle.net ID (`toonHandle`) while displaying player names, with alias suggestions and DB-persisted confirmation (`users.accountPreferences`).
- **URL-Synced State**: Active tabs, calendar month/view, filters, and replay inspection controls sync to URL query parameters.
- **Landing Showcase**: Logged-out visitors see a product overview and recent games list with an option to explore the live demo dashboard (`/?demo=1`).

## Prerequisites

- [Node.js](https://nodejs.org/) (LTS)
- [PocketBase](https://pocketbase.io/)

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/kimjust6/pocket-replays.git
   cd pocket-sc2
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

## Usage

### Development

Run Vite dev server and PocketBase concurrently:

```bash
npm run dev
```

Or via WSL:

```bash
npm run wsl
```

### Build & Wasm Kernel

Build the production frontend bundle (`pb_public/assets/`):

```bash
npm run build
```

Rebuild the WebAssembly hashing kernel (`src/wasm/sc2-kernel.wasm`):

```bash
node scripts/build-wasm.mjs
```

### Testing & Checks

```bash
npm test          # Backend node:test suites + Vitest frontend suites
npm run check     # Node syntax check on pb_hooks and service worker
npm run format    # Format codebase with Prettier
```

## Project Structure

- `src/`: Vue 3 SPA source (`views/`, `components/analytics/`, `composables/`, `services/`, `stores/`, `sc2reader/`, `workers/`, `wasm/`).
- `pb_hooks/`: PocketPages SSR shell, SEO/meta helpers, API endpoints, and PocketBase hooks (`main.pb.js`).
- `pb_migrations/`: PocketBase collection and index migrations (`replays`, `users.accountPreferences`, etc.).
- `pb_public/`: Static assets, sample `.SC2Replay` files (`pb_public/replays/`), service worker (`sw.js`), and built Vite output (`pb_public/assets/`).
- `tests/`: Backend (`tests/*.test.js`) and frontend (`tests/frontend/**/*.test.js`) test suites.
- `scripts/`: Dev runner (`dev.mjs`), Wasm binary builder (`build-wasm.mjs`), and typegen (`typegen.mjs`).

## Author

**Justin Kim**
