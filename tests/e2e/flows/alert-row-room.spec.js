// FLOW: On desktop, with only the miner-offline alert switched on, open the dashboard
//       while the synthetic fleet has one miner offline. Then take away the Alerts
//       panel's spare room plus half a line of text.
// EXPECT: The panel's row ("Miner offline", 192.0.2.12) is visible, not only counted in
//         the panel's header. When the room goes, the On This Day entry gets shorter and
//         the row stays visible.
// WHY: AlertsPanel keeps its first row laid out but hidden (visibility: hidden) when none
//      fits, so alerts.spec.js, which checks presence, passes either way. The row stays
//      only because the sidebar cuts the entry while an alert is listed (useFitLines).
//      How many lines the entry takes depends on the machine's fallback fonts (the
//      harness stubs the web fonts): on Linux there is room for all of it. So the flow
//      measures the room and removes it, rather than count on a long entry.
import { test, expect } from '../harness.js';

// As in alerts.spec.js: the other default-on alerts depend on recorded data.
const ONLY_MINER_OFFLINE = {
  version: 2,
  alerts: { fee: { enabled: false }, blockTime: { enabled: false } },
};

// The entry must be at least two lines long to have one to give up. The default clock
// follows the recorded fixtures, so a refresh could land on a date with a shorter entry,
// or none.
test.use({ now: '2026-11-17T04:08:00Z' });

test('the On This Day entry gives up room for an alert row @fixtures-only', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.addInitScript(prefs => {
    localStorage.setItem('dn.prefs.v2', JSON.stringify(prefs));
  }, ONLY_MINER_OFFLINE);
  await page.goto('/');
  const alerts = page.getByRole('region', { name: 'Alerts' });
  const entry = page.locator('[data-fit-lines]');
  const expectRow = async () => {
    await expect(alerts.getByText('Miner offline', { exact: true })).toBeVisible();
    await expect(alerts.getByText('192.0.2.12', { exact: true })).toBeVisible();
  };
  // The weather takes room from the panel when it loads, so measure after that.
  await expect(page.getByText(/humidity/i).first()).toBeVisible();
  await expectRow();

  const before = await entry.evaluate(el => el.clientHeight);
  await page.locator('[data-alerts]').evaluate((region, text) => {
    const row = region.querySelector('[data-fit-row]');
    const spare = region.getBoundingClientRect().bottom - row.getBoundingClientRect().bottom;
    const halfLine = parseFloat(getComputedStyle(text).lineHeight) / 2;
    region.style.marginTop = `${spare + halfLine}px`;
  }, await entry.elementHandle());
  await expect.poll(() => entry.evaluate(el => el.clientHeight)).toBeLessThan(before);
  await expectRow();
});
