// FLOW: On desktop, open the dashboard the way GitHub Pages serves it, with no backend.
// EXPECT: The Field Report's "setup guide" link is visible and opens the README's
//         "Run it" section.
// WHY: the Pages build is where a visitor with no miners set up lands, and the link once
//      pointed at a README section that did not exist. tests/unit/Miners.test.jsx checks
//      that the README still has the heading.
import { test, expect } from '../harness.js';

test.use({
  backend: 'pages',
  // The two errors Chromium logs for the missing backend. pages-mode.spec.js, which uses
  // the same list, also pins which requests they stand for.
  allowConsoleErrors: [[
    /^Failed to load resource: the server responded with a status of 404 \(Not Found\)$/,
    /^Failed to load resource: net::ERR_FAILED$/,
  ], { option: true }],
});

test('the setup-guide link opens the README install section', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.goto('/');
  const link = page.getByRole('link', { name: 'setup guide →', exact: true });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', 'https://github.com/GitHubxSuperKai/the-daily-node#run-it');
});
