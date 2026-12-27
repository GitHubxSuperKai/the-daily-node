# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Ikigai context

Life-goal framing for this project lives in the Ikigai vault at `00-PARA/1-Projects/the-daily-node.md`. Read it for the "why" — goal, success criteria, current state.

## Repo Workflow

- **`main` is protected:** changes must land via a pull request and pass the required status checks. **Never direct-push to `main`** — branch, push, open a PR (this applies to docs too). The rules apply to admins too, so there is no bypass: `gh pr merge --admin` skips nothing.
- **This repo is PUBLIC — never commit environment details.** No real LAN/host IPs, hostnames, usernames, absolute local paths (`D:\...`, `/home/<user>/...`), SSH key paths, or deployment topology — in code, docs, plans, specs, or commit messages alike. Use placeholders instead: `<lan-host>`, `<repo>/…`, `<user>`. Note `npm run check:secrets` (a pre-commit hook, and the `secrets` job in CI) rejects any literal private IP in scanned files, so write examples as placeholders rather than real-looking addresses. The one exception is a short reserved list in `scripts/check-secrets.cjs`, honoured only under `tests/` — never in `docs/` or `src/`. Planning docs under `docs/superpowers/` are the historical leak vector — they narrate real debugging sessions — so that directory is gitignored and untracked: never `git add -f` anything there. If a plan must be published, scrub it and put it somewhere tracked, where it is scanned like everything else.
- **Deployment is out of scope for this repo.** Deploying the image to any local/self-hosted instance is handled in a separate private workspace, not from here. Do not run deploy commands, SSH, or reference specific hosts in this repo.

## Commands

```bash
node build.js              # build index.html from src/
python -m http.server 3000 --bind 127.0.0.1 # dev server (or port 3002 per launch.json)
npm run serve              # build + serve in one step
npm test                   # run smoke + unit tests
npm run test:smoke         # build smoke test only
npm run test:unit          # vitest unit tests only
npm run verify             # Playwright e2e on a free port; prints one `verify: ` summary line
npm run verify -- --live   # same flows against the real public APIs (by hand only, never gates)
npm run verify:refresh-fixtures  # re-record public API fixtures (by hand only; review the diff)
```

Preview tool server ID: `the-daily-node`

## Build System

`build.js` runs `esbuild.build({ entryPoints: ['src/App.jsx'], bundle: true, format: 'iife', minify: true })` to produce a single minified IIFE. React + ReactDOM are vendored UMD builds inlined into `src/index.html` as separate `<script>` tags (the `<!-- VENDOR -->` placeholder); a small `require()` shim before the IIFE maps the `react` and `react-dom/client` module specifiers to the global `React` / `ReactDOM`. No CDN, no in-browser Babel, no concat hack. Output goes to the `/* MODULES CONCATENATED BY build.js */` placeholder.

## Build/Test Gotchas

- **Smoke assertions run against the MINIFIED bundle** (`index.html`), so assert on tokens that survive minification — string literals and object-property keys, not mangled function/var names. Recurring traps: use `createElement` not `React.createElement` (esbuild jsxFactory output); match the version as `"v${version}"`; the Docker HTML check (`.github/workflows/docker.yml`) must match `<!doctype html>` case-insensitively. Read the comments in `scripts/smoke-build.cjs` before changing a marker.
- **`npm run verify` (Playwright e2e, see `.claude/skills/verify/SKILL.md`):** it serves on a free port the wrapper picks, never 3002, so run it directly and do not start a server for it. An unstubbed request fails the run and names the URL: a new external API needs a fixture module under `tests/e2e/fixtures/public/` (recorded) or `backend/` (synthetic). New e2e files must be registered: harness, spec and script files in `.claude/workflows/full-repo-review.mjs` `GROUPS`, fixture data files only in `EXCLUDED` in `scripts/check-review-paths.cjs`, or `npm test` fails.
- **Don't reintroduce stale build claims in docs.** `README.md` / `docs/ARCHITECTURE.md` must NOT describe in-browser Babel, `type="text/babel"`, CDN/unpkg React, or any runtime transpiler — JSX is transformed at build time by esbuild and React/ReactDOM are vendored locally from `src/vendor/`. Verify build/dependency statements against `build.js` and `src/index.html` before writing them; treat any such existing claim as stale and correct it.

## Architecture

Single-file React dashboard for Bitcoin & mining monitoring. React + ReactDOM are vendored locally (inlined from `src/vendor/` at build time) — no CDN, no runtime bundler, no Babel.

**Component tree:**
```
App (root — owns all hooks, theme, localStorage prefs)
└── ThemeCtx.Provider
    └── CommandCenter (4-column grid; App renders MobileApp instead at or below 900px)
        ├── Masthead + DesktopTicker (top chrome)
        ├── Col 0: Sidebar (logo, clock, Weather, OnThisDay, StatusDot, AlertsPanel)
        ├── Col 1: MarketsColumn (price rendered inline, RangeButtons, LineChart, LeadImage, ProofOfRead)
        ├── Col 2: NewsColumn
        ├── Col 3: ChainColumn (Miners → FleetSummary/MinerRow, NetworkStatusWidget incl. MiningPools)
        └── SettingsPanel (overlay)
```
Shared leaves (`Kicker`, `Num`, `Rule`) are omitted; `docs/ARCHITECTURE.md` has the fuller tree. Check names against `src/components/` when editing either.

**Data flow:** External APIs → custom hooks → App → CommandCenter as props. Each hook exposes its own data field plus health metadata; shapes vary (e.g. `useBitaxe` → `{ miners, err, loading, lastOk, interval, refresh }`). Check the hook's return for exact fields.

**API sources** (intervals in `src/config.js`):
- Kraken + CoinGecko → `useBTC` (price from Kraken, 30s; market cap from CoinGecko, 5m via `REFRESH_INTERVALS.chart`)
- Kraken OHLC → `useChartRange` (chart line, per selected range; the selected range persists in v2 prefs as `chart.range`)
- Mempool.space (5 endpoints via `Promise.allSettled`) → `useChain` — 60s
- Local BitAxe API → `useBitaxe` (miner fleet); `/api/firmware` → `useBitaxe.latestFirmware` (latest ESP-Miner release, fetched from GitHub and cached 6h by `bitaxe_api.py`) — 6h
- Open-Meteo → `useWeather` (auto dark mode on sunset) — 15m
- RSS feeds → `useRSS` — 5m. Each enabled feed (`RSS_FEED_MAP` in `src/config.js`, 3 on by default) is fetched by key from the same-origin `/api/rss` proxy in `bitaxe_api.py`, which holds the matching key → URL allowlist, and parsed in the browser by `src/utils/feedXml.js`. Without `/api/rss` (e.g. the dev server) a feed falls back to RSS2JSON

## Key Patterns

**Styling:** Inline `style` props only. No CSS files. All colors from `ThemeCtx` via `useT()`. Dark mode = swap theme object.

**Canvas scaling:** Dashboard is authored at 1920×1080 and *sized*, not CSS-`transform`ed, to the viewport. The inline `updateScale()` script in `src/index.html` (not a React component) sets `--u` to `min(vw/1920, vh/1080)` px (and unitless `--u-scale`), pinned to 1 at `vw <= 900`, on parse, `load` and `resize`; above 900px `#canvas` is `calc(var(--u) * 1920)` × `calc(var(--u) * 1080)`; at `vw <= 900` the `@media (max-width: 900px)` block makes it `100vw` × auto and `MobileApp` renders instead. `src/utils/scale.js` exports `u(n)` — returns `calc(var(--u) * n)` for design-px values. (`WxGlyph` is the one place that uses `transform: scale(var(--u-scale))`, for its fixed-px SVGs.) **`u()` is desktop-canvas-only** — `--u` defaults to `1px` in `:root` (`index.html`) and is only rescaled by the desktop canvas system, so in mobile context `calc(var(--u) * N)` is valid CSS but renders unscaled 1:1, not the intended design-px value. Never call `u()` in components that can render in the mobile layout. (Root cause of PR #84 `NetworkStatusWidget` badge regression.)

**localStorage:** User prefs (weather location, time format, temp unit) persist under `dailynode-prefs`; v2 prefs (alerts, feeds, intervals, theme) under their own key via `utils/v2prefs.js`. App reads localStorage on mount, falls back to `config.js` defaults. The legacy `dailynode-bitaxe` key is removed unconditionally on mount as a one-time migration.

**Performance:** Only `RangeButtons` and the mobile tree (`MobileApp` and its panels, header, tab bar, `StatusTile`) are `React.memo`. The desktop components are NOT memo'd, including `CommandCenter`, `MarketsColumn` and `LineChart`. `App` re-renders every second via `useClock`, so every mounted desktop component that is not memo'd re-renders every second. The `points` array handed to `LineChart` (and `historyPoints`, if a caller passes it) must keep its identity across renders (`useMemo`, with `Date.now()` inside the memo), because `LineChart` clears the hover whenever its merged series changes (or `dimmed` flips). `domain` is keyed on its values and `onHover` goes through a ref, so those may be fresh each render. Callbacks returned by hooks are wrapped in `useCallback()`.

## Module Reference

| File | Purpose |
|------|---------|
| `src/config.js` | API endpoints, refresh intervals, defaults — change data sources here |
| `src/theme.js` | LIGHT/DARK theme objects, `ThemeCtx`, `useT()` hook |
| `src/utils/formatting.js` | All formatters: `fmtPrice`, `fmtPct`, `fmtHashrate`, `wmoIcon`, `classifyTopic`, etc. |
| `src/utils/api.js` | Fetch wrappers with 5s timeouts |
| `src/utils/chartSeries.js` | Merge history + chart points by timestamp, nearest-point snap, readout maths |
| `src/utils/chartRange.js` | Range table (1H/24H/7D/30D/1Y), Kraken OHLC normaliser, axis labels, chip time |
| `src/utils/scale.js` | `u(n)` design-px helper (the scaling itself is `updateScale()` in `src/index.html`) |
| `src/utils/svg.js` | SVG icon helpers |
| `src/hooks/useChartRange.js` | Kraken OHLC series for the selected chart range, cached per interval |
| `src/hooks/useFeedHealth.js` | Monitors all data sources, drives sidebar status lights |
| `src/hooks/useViewportMode.js` | Responsive layout dimensions |
| `src/hooks/usePageRefresh.js` | Scheduled page reload |
| `src/hooks/useResettableInterval.js` | Interval that resets on demand |
