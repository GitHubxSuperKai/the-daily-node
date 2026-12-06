import React from 'react';
import { useT } from '../../theme.js';
import { StatusTile } from './StatusTile.jsx';
import { WxGlyph } from '../WxGlyph.jsx';
import {
  fmtPrice, fmtPct, fmtMempoolMB, fmtBlockTime, wmoIcon,
} from '../../utils/formatting.js';
import CONFIG from '../../config.js';
import { sourceFreshness } from '../../utils/freshness.js';

// Headlines shown under Top Story; the full list is one tap away on the News tab.
const HOME_HEADLINES = 3;

function HomePanel({ clock, btc, chain, bitaxe, weather, rss, prefs, onNavigate }) {
  const T = useT();
  const [wxExpanded, setWxExpanded] = React.useState(false);

  const miners = bitaxe.miners || [];
  // Online means online AND reporting data — same rule as desktop's getMinerStatus.
  const onlineCount = miners.filter(m => m.online && m.data).length;
  const minerCount  = miners.length;
  const totalHashTHs = miners.reduce((s, m) => s + (m.online ? (m.data ? m.data.hashRate || 0 : 0) : 0), 0) / 1000;
  const hottest = miners.reduce((max, m) => {
    const t = m.online && m.data ? m.data.temp : null;
    return t != null && t > max ? t : max;
  }, 0);

  const wx = weather && weather.data;
  const tempUnit = prefs.tempUnit === 'celsius' ? '°C' : '°F';
  const lead = rss?.leadStory ?? null;
  const more = (rss?.items ?? []).slice(0, HOME_HEADLINES);

  const btcChange = btc.data ? btc.data.chgPct : null;
  const btcUp = btcChange != null && btcChange >= 0;

  const onlineCountForFeed = bitaxe.miners ? bitaxe.miners.filter(m => m.online && m.data).length : 0;
  const minerCountForFeed = bitaxe.miners ? bitaxe.miners.length : 0;

  const freshNow = Date.now();
  const lastBlockTs = chain.recentBlocks?.[0]?.timestamp ?? null;
  const feedSources = [
    { id: 'btc',     label: 'BTC',     state: sourceFreshness({ hasData: !!btc.data, err: btc.error, lastOk: btc.lastOk, interval: CONFIG.REFRESH_INTERVALS.price }, freshNow) },
    { id: 'chain',   label: 'Chain',   state: sourceFreshness({ hasData: !!chain.data, err: chain.error, lastOk: chain.lastOk, interval: CONFIG.REFRESH_INTERVALS.chain, contentAgeMs: lastBlockTs ? freshNow - lastBlockTs * 1000 : null, contentMaxMs: CONFIG.CONTENT_STALE.chain }, freshNow) },
    { id: 'miners',  label: 'Miners',  state: sourceFreshness({ hasData: onlineCountForFeed > 0 || (minerCountForFeed === 0 && !!bitaxe.lastOk), err: bitaxe.err, lastOk: bitaxe.lastOk, interval: bitaxe.interval }, freshNow) },
    { id: 'weather', label: 'Weather', state: sourceFreshness({ hasData: !!weather.data, err: weather.err, lastOk: weather.lastOk, interval: weather.interval }, freshNow) },
    { id: 'rss',     label: 'RSS',     state: sourceFreshness({ hasData: (rss.items && rss.items.length > 0) || (!!rss.feedsOff && !!rss.lastOk), err: rss.err, lastOk: rss.lastOk, interval: rss.interval }, freshNow) },
  ];
  const dotColor = (state) => (state === 'fresh' ? T.green : state === 'stale' ? T.orange : state === 'pending' ? T.ink4 : T.red);

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: '1fr 1fr',
      gap: 10,
      padding: '14px 14px 80px',
      background: T.paper,
    }}>
      {/* BTC — full width */}
      <StatusTile
        label="BTC / USD"
        fullWidth
        onClick={() => onNavigate('bitcoin')}
        ariaLabel="BTC price — open detail"
      >
        <div data-testid="btc-tile" style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
          <span style={{ fontFamily: T.mono, fontSize: 32, fontWeight: 700, color: T.ink, letterSpacing: -1, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
            {btc.data ? `$${fmtPrice(btc.data.price)}` : '—'}
          </span>
          {btcChange != null && (
            <span style={{ fontFamily: T.mono, fontSize: 14, color: btcUp ? T.green : T.red, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
              {btcUp ? '▲' : '▼'} {fmtPct(btcChange)}%
            </span>
          )}
        </div>
      </StatusTile>

      {/* Fleet — full width, taps to Miners tab */}
      <StatusTile
        label="Fleet"
        fullWidth
        onClick={() => onNavigate('miners')}
        ariaLabel="Open Miners tab"
      >
        <div data-testid="fleet-tile" style={{ fontFamily: T.mono, fontSize: 16, color: T.ink, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
          {minerCount === 0
            // Same order as the desktop ticker's FLEET cell: an empty list only
            // means "none configured" once /api/miners has answered.
            ? <span style={{ color: T.ink3 }}>{bitaxe.err ? 'offline' : bitaxe.lastOk ? 'none configured' : '…'}</span>
            : <>
                {onlineCount}/{minerCount} online · {totalHashTHs.toFixed(2)} TH/s
                {hottest > 0 && <span style={{ color: T.ink3 }}> · hottest {Math.round(hottest)}°C</span>}
              </>
          }
        </div>
      </StatusTile>

      {/* Status dots — full width */}
      <StatusTile label="Feeds" fullWidth>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          {feedSources.map(s => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{
                width: 8, height: 8, borderRadius: '50%',
                background: dotColor(s.state),
                display: 'inline-block',
              }} />
              <span style={{ fontFamily: T.sans, fontSize: 10, color: T.ink2, textTransform: 'uppercase', letterSpacing: 1 }}>
                {s.label}
              </span>
            </div>
          ))}
        </div>
      </StatusTile>

      {/* Mempool — half */}
      <StatusTile
        label="Mempool"
        onClick={() => onNavigate('bitcoin')}
        ariaLabel="Mempool — open detail"
      >
        <div style={{ fontFamily: T.mono, fontSize: 18, color: T.ink, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
          {chain.data ? fmtMempoolMB(chain.data.mempoolBytes) : '—'}
        </div>
        <div style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3, marginTop: 2, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
          {chain.data ? `${chain.data.feeFast} sat/vB` : '—'}
        </div>
      </StatusTile>

      {/* Block — half */}
      <StatusTile
        label="Block"
        onClick={() => onNavigate('bitcoin')}
        ariaLabel="Block time — open detail"
      >
        <div style={{ fontFamily: T.mono, fontSize: 18, color: T.ink, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
          {chain.data ? fmtBlockTime(chain.data.blockTimeMs) : '—'}
        </div>
        <div style={{ fontFamily: T.mono, fontSize: 10, color: T.ink3, marginTop: 2, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
          {chain.data && chain.data.height ? `#${chain.data.height.toLocaleString()}` : '—'}
        </div>
      </StatusTile>

      {/* Weather — half (or full when expanded) */}
      <StatusTile
        label="Weather"
        fullWidth={wxExpanded}
        onClick={() => setWxExpanded(v => !v)}
        ariaLabel={wxExpanded ? 'Collapse weather detail' : 'Expand weather detail'}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {wx && (
            <WxGlyph
              kind={wmoIcon(wx.wxCode, (() => { const h = parseInt(clock.timeHM.split(':')[0], 10); return clock.amPm === 'PM' && h !== 12 ? h + 12 : clock.amPm === 'AM' && h === 12 ? 0 : h; })(), wx.wxWindSpeed, wx.wxSunriseHr, wx.wxSunsetHr)}
              size={28}
              speed={1}
            />
          )}
          <div>
            <div style={{ fontFamily: T.mono, fontSize: 18, color: T.ink, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
              {wx ? `${wx.temp}${tempUnit}` : `—${tempUnit}`}
            </div>
            <div style={{ fontFamily: T.sans, fontSize: 10, color: T.ink3 }}>
              {wx ? wx.wxCond : '—'}
            </div>
          </div>
        </div>

        {wxExpanded && wx && (
          <div style={{ marginTop: 12 }}>
            {wx.hourly && wx.hourly.length > 0 && (
              <div className="no-scrollbar" style={{
                display: 'flex',
                justifyContent: 'flex-start',
                gap: 6,
                marginBottom: 10,
                overflowX: 'auto',
              }}>
                {wx.hourly.map(function(slot) {
                  const label = slot.hr === 0 ? '12a' : slot.hr < 12 ? `${slot.hr}a` : slot.hr === 12 ? '12p' : `${slot.hr - 12}p`;
                  return (
                    <div key={slot.hr} style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 2,
                      minWidth: 32,
                    }}>
                      <div style={{ fontFamily: T.sans, fontSize: 9, color: T.ink3 }}>{label}</div>
                      <WxGlyph
                        kind={wmoIcon(slot.code, slot.hr, 0, wx.wxSunriseHr, wx.wxSunsetHr)}
                        size={16}
                        speed={1}
                      />
                      <div style={{ fontFamily: T.mono, fontSize: 10, color: T.ink, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>{slot.t}°</div>
                      {slot.pop > 0 && (
                        <div style={{ fontFamily: T.sans, fontSize: 9, color: T.ink3 }}>{slot.pop}%</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink2, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
                H {wx.wxHi}{tempUnit} / L {wx.wxLo}{tempUnit}
              </span>
              <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink2, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
                {wx.wxSunrise} / {wx.wxSunset}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink2, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
                {wx.wxWind}
              </span>
              <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink2, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
                Hum {wx.wxHum}
              </span>
              {wx.wxUVIndex != null && (
                <span style={{ fontFamily: T.mono, fontSize: 11, color: T.ink2, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
                  UV {wx.wxUVIndex}
                </span>
              )}
            </div>
          </div>
        )}
      </StatusTile>

      {/* Clock — half */}
      <StatusTile label="Local">
        <div style={{ fontFamily: T.mono, fontSize: 18, color: T.ink, fontFeatureSettings: '"tnum" 1, "lnum" 1' }}>
          {clock.timeHM}{clock.amPm ? ` ${clock.amPm}` : ''}
        </div>
        <div style={{ fontFamily: T.sans, fontSize: 10, color: T.ink3, marginTop: 2 }}>
          {clock.dayStr || ''}
        </div>
      </StatusTile>

      {/* Lead headline — full width */}
      {lead && (
        <StatusTile
          label="Top Story"
          fullWidth
          onClick={() => onNavigate('news')}
        >
          <div data-testid="lead-tile" style={{
            fontFamily: T.serif, fontSize: 16, fontWeight: 700,
            lineHeight: 1.2, color: T.ink,
            overflow: 'hidden', textOverflow: 'ellipsis',
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
          }}>
            {lead.hed}
          </div>
        </StatusTile>
      )}

      {/* Next headlines — full width; items already excludes the lead story */}
      {more.length > 0 && (
        <StatusTile
          label="Latest"
          fullWidth
          onClick={() => onNavigate('news')}
        >
          <div data-testid="headlines-tile">
            {more.map((it, i) => (
              <div key={it.link || i} style={{
                padding: '8px 0',
                borderTop: i ? `1px solid ${T.rule3}` : 'none',
              }}>
                <div style={{
                  fontFamily: T.body, fontSize: 14, lineHeight: 1.3, color: T.ink,
                  overflow: 'hidden', textOverflow: 'ellipsis',
                  display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                }}>
                  {it.hed}
                </div>
                <div style={{ fontFamily: T.body, fontStyle: 'italic', fontSize: 11, color: T.ink3, marginTop: 3 }}>
                  {it.src}{it.t ? ` · ${it.t}` : ''}
                </div>
              </div>
            ))}
          </div>
        </StatusTile>
      )}
    </div>
  );
}

HomePanel = React.memo(HomePanel);

export { HomePanel };
