import fs from 'node:fs';
import React from 'react';

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeCtx, LIGHT } from '../../src/theme.js';
import Miners from '../../src/components/Miners.jsx';
import { makeMiner, makeOfflineMiner } from '../fixtures/dashboardProps.js';

// chain.data stays null so there are no odds to fit: the hero's measuring effect,
// which calls document.fonts (absent in jsdom), never runs.
const CHAIN = { data: null };

function wrap(bitaxe) {
  return render(
    <ThemeCtx.Provider value={LIGHT}>
      <Miners bitaxe={{ loading: false, err: false, fetchFailed: false, ...bitaxe }} chain={CHAIN} />
    </ThemeCtx.Provider>,
  );
}

describe('Miners', () => {
  it('keeps showing the last good fleet, marked stale, when a fetch fails', () => {
    // useBitaxe keeps the last good list on a failed fetch; the sidebar, ticker
    // and mobile panel all show it, so the desktop section must not blank.
    wrap({ miners: [makeMiner()], err: true, fetchFailed: true });
    expect(screen.getByText(makeMiner().data.hostname)).toBeDefined();
    expect(screen.queryByText(/no miners configured|miners offline/i)).toBeNull();
    expect(screen.getByText(/stale/i)).toBeDefined();
  });

  it('reads offline, with the setup guide, when /api/miners has never answered (the Pages build)', () => {
    // A backend that never answered (GitHub Pages: /api/miners 404s) most likely
    // is not set up, so keep pointing at the setup guide.
    wrap({ miners: [], err: true, fetchFailed: true, lastOk: null });
    expect(screen.getByText('Miners offline')).toBeDefined();
    expect(screen.queryByText(/no miners configured/i)).toBeNull();
    expect(screen.getByText(/setup guide/i)).toBeDefined();
  });

  it('reads "No miners configured", with the setup guide, once /api/miners answered empty', () => {
    wrap({ miners: [], lastOk: 1 });
    expect(screen.getByText('No miners configured')).toBeDefined();
    expect(screen.getByText(/setup guide/i)).toBeDefined();
  });

  it('links the setup guide to a heading the README has', () => {
    wrap({ miners: [], lastOk: 1 });
    const { hash } = new URL(screen.getByRole('link', { name: /setup guide/i }).href);
    // GitHub's anchor for a plain heading: lower case, spaces to hyphens.
    const anchors = [...fs.readFileSync('README.md', 'utf8').matchAll(/^#+ (.+?)\r?$/gm)]
      .map(m => `#${m[1].toLowerCase().replace(/ /g, '-')}`);
    expect(anchors).toContain(hash);
  });

  it('reads pending, not "none configured", before /api/miners has answered', () => {
    wrap({ miners: [], lastOk: null });
    expect(screen.getByText('…')).toBeDefined();
    expect(screen.queryByText(/no miners configured|miners offline/i)).toBeNull();
  });

  it('a failed fetch after an answered empty fleet reads offline, without the setup guide', () => {
    // The backend answered before, so this is an outage, not a missing setup.
    wrap({ miners: [], err: true, fetchFailed: true, lastOk: 1 });
    expect(screen.getByText('Miners offline')).toBeDefined();
    expect(screen.queryByText(/setup guide/i)).toBeNull();
  });

  it('shows nothing while the first fetch is still loading', () => {
    wrap({ miners: [], loading: true });
    expect(screen.queryByText(/no miners configured|miners offline/i)).toBeNull();
  });

  it('lists an all-offline fleet as offline rigs, not as no miners', () => {
    // useBitaxe sets err when every miner is offline, but the fetch worked: the
    // rigs are known and down, so list them, and do not call the data stale.
    wrap({
      miners: [makeOfflineMiner({ ip: '10.0.0.3' }), makeOfflineMiner({ ip: '10.0.0.5' })],
      err: true,
      fetchFailed: false,
    });
    expect(screen.queryByText(/no miners configured|miners offline/i)).toBeNull();
    expect(screen.getByText('0/2 active')).toBeDefined();
    expect(screen.getByText(/no rigs online/)).toBeDefined();
    expect(screen.queryByText(/stale/i)).toBeNull();
  });

  it('does not mark a healthy fleet stale', () => {
    wrap({ miners: [makeMiner()] });
    expect(screen.getByText('1/1 active')).toBeDefined();
    expect(screen.queryByText(/stale/i)).toBeNull();
  });

  it('marks the fleet stale after a failed fetch and clears it after a successful one', () => {
    const view = (fetchFailed) => (
      <ThemeCtx.Provider value={LIGHT}>
        <Miners bitaxe={{ miners: [makeMiner()], loading: false, err: fetchFailed, fetchFailed }} chain={CHAIN} />
      </ThemeCtx.Provider>
    );
    const { rerender } = render(view(false));
    expect(screen.queryByText(/stale/i)).toBeNull();
    rerender(view(true));
    expect(screen.getByText(/stale/i).parentElement.textContent).toBe('stale · 1/1 active');
    rerender(view(false));
    expect(screen.queryByText(/stale/i)).toBeNull();
  });
});
