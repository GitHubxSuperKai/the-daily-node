export const meta = {
  name: 'full-repo-review',
  description: 'Full codebase review: correctness bugs, security issues, simplification — adversarial verification on high-severity findings',
  phases: [
    { title: 'Review', detail: 'Fan out review agents per module group' },
    { title: 'Verify', detail: '3-vote adversarial panel on critical/high findings' },
    { title: 'Synthesize', detail: 'Group findings by severity and return structured report' },
  ],
};

// Repo-relative: agents run from the repo root, so no absolute path is needed
// (and this file is public — see CLAUDE.md on not committing local paths).
const PROJECT_ROOT = '.';

const GROUPS = [
  {
    key: 'app-root',
    label: 'App Root (index.html shell / App.jsx / config.js / theme.js)',
    files: [
      'src/index.html',
      'src/App.jsx',
      'src/config.js',
      'src/theme.js',
    ],
  },
  {
    key: 'hooks-data',
    label: 'Data-Fetching Hooks (BTC / chain / miners / RSS / weather / alerts / history)',
    files: [
      'src/hooks/useBTC.js',
      'src/hooks/useChain.js',
      'src/hooks/useBitaxe.js',
      'src/hooks/useRSS.js',
      'src/utils/feedXml.js',
      'src/utils/newsSelect.js',
      'src/hooks/useWeather.js',
      'src/hooks/useAlerts.js',
      'src/hooks/useHistory.js',
      'src/hooks/useChartRange.js',
    ],
  },
  {
    key: 'hooks-support',
    label: 'Support Hooks (clock / feedHealth / pageRefresh / interval / viewport)',
    files: [
      'src/hooks/useClock.js',
      'src/hooks/useFeedHealth.js',
      'src/hooks/usePageRefresh.js',
      'src/hooks/useResettableInterval.js',
      'src/hooks/useViewportMode.js',
    ],
  },
  {
    key: 'utils',
    label: 'Utilities (api / formatting / firmware / alertThresholds / autoTheme / chartSeries / chartRange / freshness / ipValidation / v2prefs)',
    files: [
      'src/utils/api.js',
      'src/utils/formatting.js',
      'src/utils/firmware.js',
      'src/utils/alertThresholds.js',
      'src/utils/autoTheme.js',
      'src/utils/chartSeries.js',
      'src/utils/chartRange.js',
      'src/utils/freshness.js',
      'src/utils/ipValidation.js',
      'src/utils/log.js',
      'src/utils/fitRows.js',
      'src/utils/scale.js',
      'src/utils/svg.js',
      'src/utils/v2prefs.js',
    ],
  },
  {
    key: 'components-desktop',
    label: 'Desktop Components (CommandCenter / columns / price / charts / miners / sidebar / weather)',
    files: [
      'src/components/CommandCenter.jsx',
      'src/components/Masthead.jsx',
      'src/components/DesktopTicker.jsx',
      'src/components/Sidebar.jsx',
      'src/components/AlertsPanel.jsx',
      'src/components/MarketsColumn.jsx',
      'src/components/NewsColumn.jsx',
      'src/components/LineChart.jsx',
      'src/components/RangeButtons.jsx',
      'src/components/ChainColumn.jsx',
      'src/components/Miners.jsx',
      'src/components/MinerRow.jsx',
      'src/components/FleetSummary.jsx',
      'src/components/StaleMark.jsx',
      'src/components/Weather.jsx',
      'src/components/WxGlyph.jsx',
      'src/components/OnThisDay.jsx',
      'src/components/NetworkStatusWidget.jsx',
      'src/components/ScrollHint.jsx',
      'src/components/Kicker.jsx',
      'src/components/LeadImage.jsx',
      'src/components/Num.jsx',
      'src/components/StatusDot.jsx',
      'src/components/Rule.jsx',
      'src/components/ProofOfRead.jsx',
    ],
  },
  {
    key: 'components-mobile',
    label: 'Mobile Components (MobileApp / panels / header / tabbar / StatusTile)',
    files: [
      'src/components/mobile/MobileApp.jsx',
      'src/components/mobile/MobileHeader.jsx',
      'src/components/mobile/MobileTabBar.jsx',
      'src/components/mobile/BitcoinPanel.jsx',
      'src/components/mobile/HomePanel.jsx',
      'src/components/mobile/MinersPanel.jsx',
      'src/components/mobile/NewsPanel.jsx',
      'src/components/mobile/StatusTile.jsx',
    ],
  },
  {
    key: 'components-settings',
    label: 'Settings & Error Boundary (SettingsPanel / sections / ErrorBoundary)',
    files: [
      'src/components/SettingsPanel.jsx',
      'src/components/ErrorBoundary.jsx',
      'src/components/settings/AlertsSection.jsx',
      'src/components/settings/FeedsThemeSection.jsx',
      'src/components/settings/IntervalsDataSection.jsx',
      'src/components/settings/MinersSection.jsx',
      'src/components/settings/PreferencesSection.jsx',
      'src/components/settings/helpers.jsx',
    ],
  },
  {
    key: 'build-backend',
    label: 'Build & Backend (build.js / server.js / bitaxe_api.py / history_daemon.py)',
    files: [
      'build.js',
      'server.js',
      'bitaxe_api.py',
      'history_daemon.py',
    ],
  },
  {
    key: 'repo-tooling-scripts',
    label: 'Repo Tooling Scripts (CI gates / smoke build / vendor check / capture utilities)',
    files: [
      'scripts/check-action-pins.cjs',
      'scripts/check-codeql-config.cjs',
      'scripts/check-dependabot-liveness.cjs',
      'scripts/check-docker-smoke.cjs',
      'scripts/check-review-paths.cjs',
      'scripts/check-secrets.cjs',
      'scripts/smoke-build.cjs',
      'scripts/verify-vendor.cjs',
      'scripts/verify.cjs',
      'scripts/verify-map.cjs',
      'scripts/verify-refresh-fixtures.cjs',
      'scripts/capture-mobile.cjs',
      'scripts/repro-vpn.cjs',
    ],
    context: `These are Node CommonJS scripts, not React. Ignore the React, hook,
styling and localStorage guidance above. Most of them are CI gates on a PUBLIC
repo: check-secrets (pre-commit and CI secrets scan), check-codeql-config,
check-docker-smoke, check-action-pins, check-review-paths (the guard on this
very list),
smoke-build and verify-vendor. Review each gate adversarially: an input it
silently skips, a parse it can get partially right and still exit 0, a path
read without -z, a catch that swallows a failure into a success line, a
success message that claims more coverage than was checked. verify.cjs is the
\`npm run verify\` wrapper: its one summary line must never read \`verify: pass\`
unless Playwright exited 0 AND this run's summary.json says passed.
verify-map.cjs is the non-required verify-map CI job: it names rubric files a PR
modifies or deletes and runs the base's rubric against the PR's code. Look for a
rubric path it never compares, a git or parse failure that still prints
\`verify-map: clean\`, a PR-controlled file name that reaches a workflow command
unescaped, and a checkout that drops files the PR added.
verify-refresh-fixtures.cjs is hand-run, never in CI, and writes recorded API data
into this public repo: look for a path that records a real location (weather must be
0,0), keeps an article body or an image URL, or writes an error response as a fixture.
capture-mobile and
repro-vpn are manual developer utilities (Playwright), not gates; review them
for correctness only.`,
  },
  {
    key: 'tests-utils-hooks',
    label: 'Test Suite — Utilities & Hooks',
    files: [
      'tests/unit/alertThresholds.test.js',
      'tests/unit/autoTheme.test.js',
      'tests/unit/chartSeries.test.js',
      'tests/unit/chartRange.test.js',
      'tests/unit/formatting.test.js',
      'tests/unit/firmware.test.js',
      'tests/unit/freshness.test.js',
      'tests/unit/ipValidation.test.js',
      'tests/unit/log.test.js',
      'tests/unit/scale.test.js',
      'tests/unit/svg.test.js',
      'tests/unit/v2prefs.test.js',
      'tests/unit/useBitaxe.test.js',
      'tests/unit/useBTC.test.js',
      'tests/unit/useChain.test.js',
      'tests/unit/useFeedHealth.test.js',
      'tests/unit/useChartRange.test.js',
      'tests/unit/useHistory.test.js',
      'tests/unit/useResettableInterval.test.js',
      'tests/unit/useRSS.test.js',
      'tests/unit/feedXml.test.js',
      'tests/unit/newsSelect.test.js',
      'tests/unit/useViewportMode.test.js',
      'tests/unit/useWeather.test.js',
    ],
  },
  {
    key: 'tests-components',
    label: 'Test Suite — Desktop & Mobile Components',
    files: [
      'tests/unit/App.test.jsx',
      'tests/unit/CommandCenter.test.jsx',
      'tests/unit/scrollHint.test.jsx',
      'tests/unit/miningPools.test.jsx',
      'tests/unit/fitRows.test.jsx',
      'tests/unit/LineChart.test.jsx',
      'tests/unit/RangeButtons.test.jsx',
      'tests/unit/MarketsColumn.test.jsx',
      'tests/unit/NewsColumn.test.jsx',
      'tests/unit/ErrorBoundary.test.jsx',
      'tests/unit/FleetSummary.test.jsx',
      'tests/unit/MinerRow.test.jsx',
      'tests/unit/Miners.test.jsx',
      'tests/unit/DesktopTicker.test.jsx',
      'tests/unit/StatusDot.test.jsx',
      'tests/unit/OnThisDay.test.jsx',
      'tests/unit/AlertsPanel.test.jsx',
      'tests/unit/SettingsPanel.test.jsx',
      'tests/unit/Weather.test.jsx',
      'tests/unit/mobile/BitcoinPanel.test.jsx',
      'tests/unit/mobile/HomePanel.test.jsx',
      'tests/unit/mobile/MinersPanel.test.jsx',
      'tests/unit/mobile/MobileApp.test.jsx',
      'tests/unit/mobile/MobileTabBar.test.jsx',
      'tests/unit/mobile/NewsPanel.test.jsx',
    ],
  },
  {
    key: 'tests-harness',
    label: 'Test Harness (vitest setup / shared fixture / fixture contract)',
    files: [
      'tests/setup.js',
      'tests/fixtures/dashboardProps.js',
      'tests/unit/fixtureContract.test.js',
    ],
  },
  {
    key: 'tests-repo-tooling',
    label: 'Test Suite — Repo Tooling (secrets scanner, CodeQL config guard, docker smoke guard, action pin check, Dockerfile healthcheck, Python runtime version, review-path guard, Dependabot liveness, verify tooling, full-repo review workflow)',
    files: [
      'tests/unit/checkSecrets.test.js',
      'tests/unit/checkActionPins.test.js',
      'tests/unit/checkCodeqlConfig.test.js',
      'tests/unit/checkDockerSmoke.test.js',
      'tests/unit/dockerfileHealthcheck.test.js',
      'tests/unit/pythonRuntimeVersion.test.js',
      'tests/unit/checkReviewPaths.test.js',
      'tests/unit/checkDependabotLiveness.test.js',
      'tests/unit/verifyPort.test.js',
      'tests/unit/verifyFixtures.test.js',
      'tests/unit/verifySummaryReporter.test.js',
      'tests/unit/verifyMap.test.js',
      'tests/unit/fullRepoReview.test.js',
    ],
    // Its own group rather than a line in tests-harness: this reviews repo tooling,
    // not the dashboard, so the shared React brief would frame it wrongly — and a
    // group reviewed under the wrong frame still counts as covered.
    context: `This file tests scripts/check-secrets.cjs, the pre-commit and CI secrets
gate. It is not React and touches no dashboard code — ignore the React,
hook, styling and localStorage guidance above. Each case builds a throwaway
git repo, stages fixture files into it, runs the scanner as a subprocess and
asserts on exit code and stderr. Review it as an adversarial test of a
security gate: cases that would pass against a scanner that accepts
everything, missing controls proving the scanner does not simply reject
everything, banned literals spelled out in the file itself (they must be
assembled at runtime so the file stays clean under its own scanner), and
assertions pinned to a hardcoded file count that will rot on the next
commit rather than derived from the tree.

checkActionPins.test.js tests scripts/check-action-pins.cjs, which requires every
action in every workflow to be pinned to a commit. Same frame.

checkCodeqlConfig.test.js tests scripts/check-codeql-config.cjs, the guard on
CodeQL's scope. Same frame. Its allowlists are compared with deepStrictEqual on
purpose, so judge them as gates rather than as style: a case that would pass
against a checker returning [] for everything, a negative control missing so the
suite would also accept one returning a problem for everything, a mutation whose
replace() no longer matches and therefore asserts against a pristine fixture, and
branches of the hand-written YAML parser that no case reaches.

checkDockerSmoke.test.js tests scripts/check-docker-smoke.cjs, the guard on the
smoke job in .github/workflows/docker.yml — the only thing that asserts the
shipped image works. Same frame again. That guard has two layers: PINNED_RUN_LINES
is a verbatim allowlist of every executing line, and a set of semantic checks
(bare capture assignments, both-directions page assertions, the blank-probe guard
and its ordering, marker discrimination against the real HTML). Judge whether the
semantic layer is genuinely independent of the pin — a case that would still pass
if the semantic half were deleted proves nothing, because the pin catches
everything on its own. Also look for: mutation cases whose replace() silently
matches nothing (each one must assert it changed the text), marker assertions with
no negative control, and cases that assert only "not empty" where the specific
problem message is what distinguishes one guard from another.

checkReviewPaths.test.js tests scripts/check-review-paths.cjs, the guard on this
workflow's own GROUPS list. Same frame. Each case copies the real guard into a
throwaway repo beside a fixture workflow file. Look for: a failing branch of the
guard that no case reaches, must-PASS controls that would also pass against a guard
rejecting nothing, source mutations whose replace() no longer matches, and fixture
counts that do not follow from the files the case created.

checkDependabotLiveness.test.js tests scripts/check-dependabot-liveness.cjs, the
report-only check that a Dependabot ecosystem's update job is still succeeding. Same
frame. Its core property is fail-closed: a config entry with no matching runs must
fail. Look for: a fail case with no paired must-pass control, a run-name format the
matcher accepts that counts a targeted (PR refresh / security) job as liveness, a
config shape the hand-written YAML reader silently mis-reads instead of throwing, and
threshold maths that only hold on the fixture's chosen timestamps.

verifyPort.test.js tests tests/e2e/port.cjs, the free-port helper behind npm run
verify. Same frame. Look for a case that would pass against a helper returning a
fixed or already-bound port.

verifyFixtures.test.js tests the verify fixtures and tests/e2e/fixtures/load.js. Same
frame. Look for a coverage check that passes with a fixture deleted, a privacy scan
(addresses, coordinates) with no case proving it can fail, and a catch-all case list
with no must-pass controls.

verifySummaryReporter.test.js tests tests/e2e/summary-reporter.cjs, which writes the
summary.json behind the verify summary line, and verdict() in scripts/verify.cjs,
which turns that summary into the line. Same frame. Look for a case that would
pass with the externalRequests sum or the externalOrigins union dropped, or with
the --live zero-request failure removed from verdict().

verifyMap.test.js tests listRubricChanges in scripts/verify-map.cjs against throwaway
git repos. Same frame. Look for a rubric path or script key with no must-report case,
a must-report case with no paired must-not-report control, and a merge-base case that
would still pass if the diff were two-dot instead of three-dot.

fullRepoReview.test.js runs this workflow's own script with a stubbed agent(). Same
frame. Look for a failure path (a review agent or a verifier vote that is null or
throws) with no case, a finding that could vanish from every list in the report without
a case failing, and a stub that is more forgiving than the Workflow tool it stands in for.`,
  },
  {
    key: 'e2e-verify',
    label: 'E2E Verify Harness & Flows (Playwright config / harness / reporter / specs)',
    files: [
      'playwright.config.js',
      'tests/e2e/harness.js',
      'tests/e2e/port.cjs',
      'tests/e2e/summary-reporter.cjs',
      'tests/e2e/harness/harness.spec.js',
      'tests/e2e/fixtures/load.js',
      'tests/e2e/flows/chart-range.spec.js',
      'tests/e2e/flows/settings-toggle.spec.js',
      'tests/e2e/flows/theme.spec.js',
      'tests/e2e/flows/rss-feed-off.spec.js',
      'tests/e2e/flows/miners.spec.js',
      'tests/e2e/flows/alerts.spec.js',
      'tests/e2e/flows/alert-row-room.spec.js',
      'tests/e2e/flows/mobile.spec.js',
      'tests/e2e/flows/pages-mode.spec.js',
      'tests/e2e/flows/setup-guide-link.spec.js',
    ],
    context: `These are Playwright Test files for npm run verify, not React
components. Ignore the React, hook, styling and localStorage guidance above.
harness.js routes every request through an ordered rule list, fixes the clock,
and fails a test on an unstubbed URL, an ambiguous fixture (two or more fixture
globs matching one request, so none of them answers it), an unlisted console error or a
rendered ErrorBoundary fallback; harness.spec.js tests those guards against themselves.
Review adversarially: a request class that reaches the network without landing
in the unstubbed list, a rule-order slip that lets a fixture or the live allow-list
shadow a guard, a guard whose test.fail() self-test would still pass with the
guard deleted, a summary.json the reporter can leave stale or write as passed
when a flow failed, and anything time- or timezone-dependent left unpinned.
fixtures/load.js collects the fixture modules (the modules themselves are data,
excluded from review): look for a pattern its catch-all check lets through that
would answer every request, and an order that differs between machines.`,
  },
  {
    key: 'tests-python',
    label: 'Python Test Suite (bitaxe API / setup / CORS / mempool proxy / history daemon)',
    // The shared prompt below briefs the agent on React, hooks and inline styling.
    // None of that applies here, and a group reviewed under the wrong frame is
    // counted as covered while getting no useful review. `context` overrides the
    // frame per group; set it on any group the React brief does not describe.
    context: `These are Python files, not React. Ignore the React, hook, styling and
localStorage guidance above — none of it applies. Review them as a stdlib
unittest suite exercising the local BitAxe HTTP API (bitaxe_api.py) and the
history daemon (history_daemon.py): the miner polling endpoints, the CORS
origin allowlist, and the mempool proxy's outbound host allowlist (which
exists to close an SSRF hole — CodeQL alert 190). Look for tests that
assert on mocks rather than behaviour, tests that pass when the code under
test is broken, unclosed sockets or servers leaking between cases, ordering
dependencies between tests, and allowlist/validation cases the suite claims
to cover but does not actually exercise.`,
    files: [
      'tests/test_bitaxe_api.py',
      'tests/test_bitaxe_setup.py',
      'tests/test_cors_errors.py',
      'tests/test_firmware_api.py',
      'tests/test_history_daemon.py',
      'tests/test_history_daemon_concurrency.py',
      'tests/test_history_daemon_request_checks.py',
      'tests/test_mempool_proxy.py',
      'tests/test_rss_proxy.py',
      'tests/test_server_concurrency.py',
      'tests/test_origin_allowlist.py',
      'tests/test_request_checks.py',
    ],
  },
];

const FINDINGS_SCHEMA = {
  type: 'object',
  required: ['findings'],
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['file', 'severity', 'category', 'description'],
        properties: {
          file:        { type: 'string' },
          line:        { type: 'string' },
          severity:    { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
          category:    { type: 'string', enum: ['correctness', 'security', 'simplification'] },
          description: { type: 'string' },
          suggestion:  { type: 'string' },
        },
      },
    },
  },
};

const VERDICT_SCHEMA = {
  type: 'object',
  required: ['refuted', 'reasoning'],
  properties: {
    refuted:   { type: 'boolean' },
    reasoning: { type: 'string' },
  },
};

// ── Phase 1: Review ────────────────────────────────────────────────────────────

phase('Review');
log(`Reviewing ${GROUPS.length} module groups — The Daily Node codebase`);

const reviewResults = await pipeline(
  GROUPS,
  async (group) => {
    const fileList = group.files
      .map(f => `  - ${PROJECT_ROOT}/${f}`)
      .join('\n');

    // Optional per-group override for groups the shared React brief does not fit.
    const groupContext = group.context ? `${group.context}\n\n` : '';

    const result = await agent(
      `You are reviewing source files from The Daily Node — a single-page React dashboard for Bitcoin and mining monitoring.
The project is a static HTML file (built by esbuild from JSX source) that aggregates:
- Live Bitcoin price and chart from Kraken and CoinGecko
- Blockchain stats from mempool.space (fee rates, difficulty, blocks, CLR)
- BitAxe ASIC miner fleet status via a local Python API (useBitaxe hook → bitaxe_api.py)
- Weather from Open-Meteo (also drives automatic dark mode on sunset)
- RSS news feeds via the same-origin /api/rss proxy (bitaxe_api.py), RSS2JSON as fallback

Key implementation details:
- React + ReactDOM are vendored UMD builds (no CDN). JSX is compiled by esbuild at build time.
- Styling is 100% inline style props — no CSS files. All colors come from ThemeCtx via useT().
- The desktop canvas is authored at 1920×1080 and sized (not CSS-transformed) to the viewport: updateScale() in src/index.html sets --u, #canvas is calc(var(--u) * 1920) by calc(var(--u) * 1080), and u(n) returns calc(var(--u) * n).
- User prefs persist in localStorage under 'dailynode-prefs' (v1) and per-key v2 keys via v2prefs.js.
- Hooks expose a health metadata shape alongside data (lastOk, err, loading, interval).
- There is a separate mobile component tree (src/components/mobile/) gated by a 900px breakpoint.

Review these files for:
1. **Correctness bugs** — wrong calculations, incorrect data flow, race conditions in hooks, stale closure bugs, incorrect null/undefined handling, mismatched API response shapes
2. **Security issues** — unvalidated external API data rendered as HTML (XSS), unsafe URL construction, IP/hostname injection via user prefs, localStorage data read without validation
3. **Simplification opportunities** — dead code, redundant logic, overly complex constructs that meaningfully obscure intent or introduce maintenance risk

${groupContext}Files to review (read each file completely before forming findings):
${fileList}

Instructions:
- Read every file listed before submitting findings.
- Return ONLY findings with severity critical, high, or medium — skip low-severity style issues.
- For each finding include the exact file path (relative to project root, e.g. src/hooks/useBTC.js), approximate line number or range, severity (critical/high/medium), category (correctness/security/simplification), a clear description of the problem, and a concrete fix suggestion.
- If a group of files has no meaningful findings above low severity, return an empty findings array.`,
      {
        label: `review:${group.key}`,
        phase: 'Review',
        schema: FINDINGS_SCHEMA,
        model: 'fable',
      }
    );

    // null means the agent failed. Keep it null: an empty list would read as a clean review.
    if (!result) return null;
    log(`  ${group.label}: ${result.findings.length} finding(s)`);
    return result.findings;
  }
);

// Matched by index, so a group whose stage threw (pipeline gives null) counts as failed too.
const failedGroups = GROUPS.filter((_, i) => !reviewResults[i]).map(g => g.key);
const groupsReviewed = GROUPS.length - failedGroups.length;
const allFindings = reviewResults.filter(Boolean).flat();
log(`Review complete — ${allFindings.length} raw findings across ${groupsReviewed} of ${GROUPS.length} groups`);
if (failedGroups.length > 0) {
  log(`FAILED — ${failedGroups.length} group(s) returned no result and were NOT reviewed: ${failedGroups.join(', ')}`);
}

// ── Phase 2: Adversarial Verification (critical + high only) ───────────────────

const highSeverityFindings = allFindings.filter(
  f => f.severity === 'critical' || f.severity === 'high'
);
const otherFindings = allFindings.filter(
  f => f.severity !== 'critical' && f.severity !== 'high'
);

log(`Adversarially verifying ${highSeverityFindings.length} critical/high finding(s) with 3-vote panels...`);
phase('Verify');

const verifiedFindings = await pipeline(
  highSeverityFindings,
  async (finding) => {
    const votes = await parallel(
      [0, 1, 2].map(voteIndex => async () =>
        agent(
          `You are an adversarial code reviewer. Your job is to REFUTE the finding below if you legitimately can.

Read the source file and look for evidence that the finding is:
- A false positive (the code actually handles this correctly)
- Already mitigated elsewhere in the codebase
- Based on a misreading of the code

Default to refuted=true only if you find concrete evidence the finding is wrong.
If you cannot find the file or cannot determine either way, set refuted=false (give the finding the benefit of the doubt).

Finding to evaluate:
  File:        ${finding.file}
  Line:        ${finding.line || 'unspecified'}
  Severity:    ${finding.severity}
  Category:    ${finding.category}
  Description: ${finding.description}
  Suggestion:  ${finding.suggestion || 'N/A'}

Read the file at: ${PROJECT_ROOT}/${finding.file}
Then return your verdict with clear reasoning.`,
          {
            label: `verify:${finding.file}:v${voteIndex}`,
            phase: 'Verify',
            schema: VERDICT_SCHEMA,
            model: 'fable',
          }
        )
      )
    );

    const validVotes = votes.filter(Boolean);
    const refuteCount = validVotes.filter(v => v.refuted).length;
    // Fewer than 2 valid votes cannot settle a finding either way
    const unverified = validVotes.length < 2;
    // Refuted only when at least 2 skeptics refute it, so a 1-1 split (one vote missing) is confirmed
    const confirmed = !unverified && refuteCount < 2;

    return {
      ...finding,
      confirmed,
      unverified,
      adversarial: {
        refuteCount,
        totalVotes: validVotes.length,
        reasoning: validVotes.map(v => v.reasoning),
      },
    };
  }
);

const confirmedHighSeverity = verifiedFindings.filter(f => f.confirmed);
const unverifiedFindings    = verifiedFindings.filter(f => f.unverified);
const refutedFindings       = verifiedFindings.filter(f => !f.confirmed && !f.unverified);

log(`Verification complete — ${confirmedHighSeverity.length}/${highSeverityFindings.length} confirmed, ${refutedFindings.length} refuted, ${unverifiedFindings.length} unverified`);

// ── Phase 3: Synthesize ────────────────────────────────────────────────────────

phase('Synthesize');

const criticalFindings = confirmedHighSeverity.filter(f => f.severity === 'critical');
const highFindings     = confirmedHighSeverity.filter(f => f.severity === 'high');
const mediumFindings   = otherFindings.filter(f => f.severity === 'medium');
// Reviewers are told to skip low, but the schema allows it: report any that arrive
const lowFindings      = otherFindings.filter(f => f.severity === 'low');

log(`Report: ${criticalFindings.length} critical | ${highFindings.length} high | ${mediumFindings.length} medium | ${lowFindings.length} low | ${refutedFindings.length} refuted | ${unverifiedFindings.length} unverified | ${failedGroups.length} group(s) failed`);

return {
  summary: {
    groupsReviewed,
    groupsFailed:           failedGroups.length,
    failedGroups,
    totalRawFindings:       allFindings.length,
    highSeveritySubmitted:  highSeverityFindings.length,
    highSeverityConfirmed:  confirmedHighSeverity.length,
    highSeverityRefuted:    refutedFindings.length,
    highSeverityUnverified: unverifiedFindings.length,
  },
  findings: {
    critical:   criticalFindings,
    high:       highFindings,
    medium:     mediumFindings,
    low:        lowFindings,
    refuted:    refutedFindings,
    unverified: unverifiedFindings,
  },
};
