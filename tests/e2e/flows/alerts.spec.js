// FLOW: On desktop, with only the miner-offline alert switched on, open the dashboard
//       while the synthetic fleet has one miner offline.
// EXPECT: The sidebar's Alerts panel counts one new alert ("1 in 24h · 1 new") and
//         shows it as "Miner offline", naming the offline miner's address, 192.0.2.12.
// WHY: useAlerts fires the miner-offline alert once the offline count crosses its
//      threshold (checkMinerOfflineThreshold: more than 0), and AlertsPanel is where a
//      fired alert stays listed. The count comes from the synthetic
//      tests/e2e/fixtures/backend/miners.js, so the crossing is the same on every run.
//      The other default-on alerts are switched off first, because their inputs are
//      recorded: block time compares the recorded mempool tip with the fixed clock, and
//      fee spike compares the recorded fee with its threshold. Either can fire after a
//      fixture refresh, and a second alert would change the count and could take the
//      panel's only laid-out row.
//      The panel shows as many rows as the rail has room for (useFitRows), and keeps the
//      first one laid out but hidden (visibility: hidden) when none fits. The fixed
//      clock's date has a three-line On This Day entry, which leaves no room for a row
//      with these fixtures and the fallback fonts (the harness stubs the web fonts,
//      which take less room), so the row shows only because the sidebar cuts that
//      entry to fewer lines (useFitLines).
import { test, expect } from '../harness.js';

// v2 prefs (src/utils/v2prefs.js, key dn.prefs.v2), merged over the defaults on load:
// fee spike and block time off. Miner offline stays on and price stays off, as by default.
const ONLY_MINER_OFFLINE = {
  version: 2,
  alerts: { fee: { enabled: false }, blockTime: { enabled: false } },
};

test('a crossed miner-offline threshold lists its alert @fixtures-only', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.addInitScript(prefs => {
    localStorage.setItem('dn.prefs.v2', JSON.stringify(prefs));
  }, ONLY_MINER_OFFLINE);
  await page.goto('/');
  const alerts = page.getByRole('region', { name: 'Alerts' });
  await expect(alerts).toBeVisible();

  await expect(alerts.getByText('1 in 24h · 1 new', { exact: true })).toBeVisible();
  // The row's label, and its message with the "Miner offline: " prefix dropped
  // (AlertsPanel shortMessage). toBeVisible fails on the hidden measuring row (see WHY).
  await expect(alerts.getByText('Miner offline', { exact: true })).toBeVisible();
  await expect(alerts.getByText('192.0.2.12', { exact: true })).toBeVisible();
});
