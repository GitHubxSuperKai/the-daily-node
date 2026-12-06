import React from 'react';

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeCtx, LIGHT } from '../../../src/theme.js';
import { HomePanel } from '../../../src/components/mobile/HomePanel.jsx';

const baseProps = {
  prefs: { tempUnit: 'fahrenheit' },
  clock: { timeHM: '10:00', amPm: 'AM', dayStr: 'Monday, May 11' },
  btc:   { data: { price: 100000, chgPct: 1.5 }, err: null },
  chain: { data: { mempoolBytes: 50_000_000, feeFast: 30, blockTimeMs: 600000, height: 900000 }, err: null },
  bitaxe: {
    err: null,
    miners: [
      { ip: '1.1.1.1', online: true,  data: { hostname: 'a', hashRate: 500, temp: 60 } },
      { ip: '2.2.2.2', online: false, data: null },
    ],
  },
  weather: { data: {
    temp: 72, wxCond: 'Clear', wxCode: 0, wxWindSpeed: 5,
    wxSunriseHr: 6, wxSunsetHr: 19,
    wxHi: 80, wxLo: 65,
    wxSunrise: '06:15', wxSunset: '20:42',
    wxUVIndex: 7,
    wxWind: 'W 12 mph',
    wxHum: '45%',
    hourly: [
      { hr: 10, t: 72, code: 0, pop: 0 },
      { hr: 11, t: 74, code: 1, pop: 20 },
    ],
  }, err: null },
  rss: { leadStory: { hed: 'Top story', link: 'https://x', topic: '', src: 'src', t: 'just now' }, items: [], err: null },
  feedHealth: 'live',
};

function wrap(ui) {
  return render(<ThemeCtx.Provider value={LIGHT}>{ui}</ThemeCtx.Provider>);
}

describe('HomePanel', () => {
  it('every news feed switched off reads as fine in the Feeds tile, not down', () => {
    const rss = { leadStory: null, items: [], err: false, lastOk: Date.now(), interval: 300000, feedsOff: true };
    wrap(<HomePanel {...baseProps} rss={rss} onNavigate={() => {}} />);
    const dot = screen.getByText('RSS').previousSibling;
    const hex = LIGHT.green.match(/^#(..)(..)(..)$/).slice(1).map(h => parseInt(h, 16));
    expect(dot.style.background).toBe(`rgb(${hex.join(', ')})`);
  });

  it('a cold load with every news feed off reads as pending until the first round lands', () => {
    const rss = { leadStory: null, items: [], err: false, lastOk: null, interval: 300000, feedsOff: true };
    wrap(<HomePanel {...baseProps} rss={rss} onNavigate={() => {}} />);
    const dot = screen.getByText('RSS').previousSibling;
    const hex = LIGHT.ink4.match(/^#(..)(..)(..)$/).slice(1).map(h => parseInt(h, 16));
    expect(dot.style.background).toBe(`rgb(${hex.join(', ')})`);
  });

  it('no miners configured reads as fine in the Feeds tile once /api/miners answered', () => {
    const bitaxe = { miners: [], err: false, fetchFailed: false, loading: false, lastOk: Date.now(), interval: 30000 };
    wrap(<HomePanel {...baseProps} bitaxe={bitaxe} onNavigate={() => {}} />);
    const dot = screen.getByText('Miners').previousSibling;
    const hex = LIGHT.green.match(/^#(..)(..)(..)$/).slice(1).map(h => parseInt(h, 16));
    expect(dot.style.background).toBe(`rgb(${hex.join(', ')})`);
  });

  it('no miners configured reads as pending in the Feeds tile before /api/miners has answered', () => {
    const bitaxe = { miners: [], err: false, fetchFailed: false, loading: true, lastOk: null, interval: 30000 };
    wrap(<HomePanel {...baseProps} bitaxe={bitaxe} onNavigate={() => {}} />);
    const dot = screen.getByText('Miners').previousSibling;
    const hex = LIGHT.ink4.match(/^#(..)(..)(..)$/).slice(1).map(h => parseInt(h, 16));
    expect(dot.style.background).toBe(`rgb(${hex.join(', ')})`);
  });

  it('no miners configured, then a failed fetch, reads stale in the Feeds tile, not down', () => {
    const bitaxe = { miners: [], err: true, fetchFailed: true, loading: false, lastOk: Date.now(), interval: 30000 };
    wrap(<HomePanel {...baseProps} bitaxe={bitaxe} onNavigate={() => {}} />);
    const dot = screen.getByText('Miners').previousSibling;
    const hex = LIGHT.orange.match(/^#(..)(..)(..)$/).slice(1).map(h => parseInt(h, 16));
    expect(dot.style.background).toBe(`rgb(${hex.join(', ')})`);
  });

  // The Fleet tile follows the desktop ticker's FLEET cell for an empty fleet.
  it('no miners configured reads "none configured" in the Fleet tile once /api/miners answered', () => {
    const bitaxe = { miners: [], err: false, fetchFailed: false, loading: false, lastOk: Date.now(), interval: 30000 };
    wrap(<HomePanel {...baseProps} bitaxe={bitaxe} onNavigate={() => {}} />);
    expect(screen.getByTestId('fleet-tile').textContent).toBe('none configured');
  });

  it('an empty fleet keeps the ellipsis in the Fleet tile before /api/miners has answered', () => {
    const bitaxe = { miners: [], err: false, fetchFailed: false, loading: true, lastOk: null, interval: 30000 };
    wrap(<HomePanel {...baseProps} bitaxe={bitaxe} onNavigate={() => {}} />);
    expect(screen.getByTestId('fleet-tile').textContent).toBe('…');
  });

  it('an empty fleet reads "offline" in the Fleet tile when the fetch fails', () => {
    const bitaxe = { miners: [], err: true, fetchFailed: true, loading: false, lastOk: Date.now(), interval: 30000 };
    wrap(<HomePanel {...baseProps} bitaxe={bitaxe} onNavigate={() => {}} />);
    expect(screen.getByTestId('fleet-tile').textContent).toBe('offline');
  });

  it('renders BTC, Fleet summary, and Lead headline tiles', () => {
    wrap(<HomePanel {...baseProps} onNavigate={() => {}} />);
    expect(screen.getByText(/BTC \/ USD/i)).toBeDefined();
    expect(screen.getByText(/Fleet/i)).toBeDefined();
    expect(screen.getByText('Top story')).toBeDefined();
  });

  it('fleet tile click navigates to miners tab', () => {
    const onNavigate = vi.fn();
    wrap(<HomePanel {...baseProps} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByTestId('fleet-tile'));
    expect(onNavigate).toHaveBeenCalledWith('miners');
  });

  it('BTC tile click navigates to bitcoin tab', () => {
    const onNavigate = vi.fn();
    wrap(<HomePanel {...baseProps} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByTestId('btc-tile'));
    expect(onNavigate).toHaveBeenCalledWith('bitcoin');
  });

  it('Lead headline tile click navigates to news tab', () => {
    const onNavigate = vi.fn();
    // A headline that shares no words with the "Top Story" label, so the name check
    // cannot be satisfied by the label alone (the fixture's 'Top story' differs only in case).
    const rss = { ...baseProps.rss, leadStory: { ...baseProps.rss.leadStory, hed: 'Fed holds rates' } };
    wrap(<HomePanel {...baseProps} rss={rss} onNavigate={onNavigate} />);
    const tile = screen.getByTestId('lead-tile');
    // No aria-label: the headline itself names the button for screen readers.
    expect(screen.getByRole('button', { name: /Fed holds rates/ })).toBe(tile.closest('button'));
    fireEvent.click(tile);
    expect(onNavigate).toHaveBeenCalledWith('news');
  });

  it('shows no Latest tile when there are no further headlines', () => {
    wrap(<HomePanel {...baseProps} onNavigate={() => {}} />);
    expect(screen.queryByTestId('headlines-tile')).toBeNull();
    expect(screen.queryByText('Latest')).toBeNull();
  });

  it('Latest tile lists the next three headlines and opens the News tab', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({
      hed: `Story ${i + 1}`, link: `https://x/${i}`, src: 'Feed', t: `${i + 1}m ago`,
    }));
    const onNavigate = vi.fn();
    wrap(<HomePanel {...baseProps} rss={{ ...baseProps.rss, items }} onNavigate={onNavigate} />);
    const tile = screen.getByTestId('headlines-tile');
    expect(tile.textContent).toContain('Story 1');
    expect(tile.textContent).toContain('Story 3');
    expect(tile.textContent).not.toContain('Story 4');
    expect(screen.getByText('Feed · 2m ago')).toBeDefined();
    expect(tile.querySelectorAll('a')).toHaveLength(0);
    // No aria-label: the headlines themselves name the button for screen readers.
    expect(screen.getByRole('button', { name: /Story 1/ })).toBe(tile.closest('button'));
    fireEvent.click(tile);
    expect(onNavigate).toHaveBeenCalledWith('news');
  });

  it('weather tile has no expanded detail by default', () => {
    wrap(<HomePanel {...baseProps} onNavigate={() => {}} />);
    expect(screen.queryByText(/W 12 mph/i)).toBeNull();
    expect(screen.queryByText(/UV 7/i)).toBeNull();
  });

  it('clicking weather tile reveals expanded forecast detail', () => {
    wrap(<HomePanel {...baseProps} onNavigate={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /expand weather/i }));
    expect(screen.getByText('W 12 mph')).toBeDefined();
    expect(screen.getByText('UV 7')).toBeDefined();
    expect(screen.getByText(/06:15/)).toBeDefined();
    expect(screen.queryByText('0%')).toBeNull();
  });

  it('clicking expanded weather tile collapses detail', () => {
    wrap(<HomePanel {...baseProps} onNavigate={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /expand weather/i }));
    fireEvent.click(screen.getByRole('button', { name: /collapse weather/i }));
    expect(screen.queryByText('W 12 mph')).toBeNull();
  });

  // Desktop (getMinerStatus, CommandCenter, ticker) counts a miner as online only
  // when it is online AND carries data; mobile must agree or the same rig reads
  // green on one surface and red on the other.
  describe.each([
    ['no data key', { ip: '3.3.3.3', online: true }],
    ['data: null',  { ip: '3.3.3.3', online: true, data: null }],
  ])('an online miner with %s', (_label, miner) => {
    it('is not counted online in the Fleet tile', () => {
      const bitaxe = { err: false, lastOk: Date.now(), interval: 30000, miners: [miner] };
      wrap(<HomePanel {...baseProps} bitaxe={bitaxe} onNavigate={() => {}} />);
      expect(screen.getByText(/0\/1 online/)).toBeDefined();
    });

    it('reads the same as an offline miner in the Feeds tile', () => {
      const base = { err: false, lastOk: Date.now(), interval: 30000 };
      const { unmount } = wrap(<HomePanel {...baseProps} bitaxe={{ ...base, miners: [{ ip: '3.3.3.3', online: false }] }} onNavigate={() => {}} />);
      const offlineBg = screen.getByText('Miners').previousSibling.style.background;
      unmount();
      wrap(<HomePanel {...baseProps} bitaxe={{ ...base, miners: [miner] }} onNavigate={() => {}} />);
      expect(screen.getByText('Miners').previousSibling.style.background).toBe(offlineBg);
    });
  });
});
