// FLOW: On desktop, with only the miner-offline alert switched on, open the dashboard
//       while the synthetic fleet has one miner offline, on a date whose On This Day
//       entry runs to three lines.
// EXPECT: The Alerts panel's row ("Miner offline", 192.0.2.12) is visible, not only
//         counted in the panel's header.
// WHY: AlertsPanel keeps its first row laid out but hidden (visibility: hidden) when none
//      fits, so alerts.spec.js, which checks presence, passes either way. The harness
//      stubs the web fonts, and with these fixtures and the fallback fonts the
//      three-line entry leaves no room for a row. The row shows only because the sidebar
//      cuts the entry to fewer lines while an alert is listed (useFitLines).
import { test, expect } from '../harness.js';

// As in alerts.spec.js: the other default-on alerts depend on recorded data.
const ONLY_MINER_OFFLINE = {
  version: 2,
  alerts: { fee: { enabled: false }, blockTime: { enabled: false } },
};

test('a long On This Day entry leaves room for an alert row @fixtures-only', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.addInitScript(prefs => {
    localStorage.setItem('dn.prefs.v2', JSON.stringify(prefs));
  }, ONLY_MINER_OFFLINE);
  await page.goto('/');
  const alerts = page.getByRole('region', { name: 'Alerts' });
  // Wait until the entry is cut: before the weather loads there is room for all of it, and
  // the row checks would prove nothing. The date follows the recorded fixtures, so a
  // refresh onto a date with a short entry (or none) fails here.
  await expect.poll(() => page.locator('[data-fit-lines]').evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(alerts.getByText('Miner offline', { exact: true })).toBeVisible();
  await expect(alerts.getByText('192.0.2.12', { exact: true })).toBeVisible();
});
