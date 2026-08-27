import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import OverviewPage from '../client/src/pages/OverviewPage.jsx';
import { __resetProviderJsonCacheForTests } from '../client/src/api/mlb.js';

const modelKey = 'skip-fangraphs-model-snapshot-v1:/api/fangraphs-models?team=SD&season=2026';
const aggregateKey = 'skip-fangraphs-aggregate-snapshot-v1:/api/fangraphs-models?mode=aggregate&season=2026';

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('rendered FanGraphs local fallback', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    __resetProviderJsonCacheForTests();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
    __resetProviderJsonCacheForTests();
  });

  it('shows verified stale model values and readable local-cache freshness after provider failure', async () => {
    const savedAt = Date.now() - 2 * 60 * 60 * 1000;
    localStorage.setItem(modelKey, JSON.stringify({
      savedAt,
      data: {
        found: true,
        retrievedAt: new Date(savedAt).toISOString(),
        source: 'FanGraphs',
        playoffOdds: 88.1,
        teamWar: 42.4,
        swar: { value: 42.4, mode: 'single-source', sourceLabel: 'FanGraphs', sources: [{ sourceId: 'fangraphs', source: 'FanGraphs', value: 42.4, season: 2026 }], disagreement: { isMaterial: false, spread: null, threshold: 1 } },
        providerUpdatedText: 'Monday, August 17, 2026 11:50 PM ET',
        statuses: { playoffOdds: 'live', teamWar: 'live' },
        advancedMetrics: { projectedWins: 95.4, projectedLosses: 66.6, offenseWar: 29.1, defenseWar: 8.4 },
      },
    }));
    localStorage.setItem(aggregateKey, JSON.stringify({
      savedAt,
      data: { teams: [], statuses: { batting: 'unavailable', pitching: 'unavailable' } },
    }));

    vi.stubGlobal('fetch', vi.fn(async url => {
      if (String(url).includes('/api/fangraphs-models')) return jsonResponse({ error: 'FanGraphs unavailable' }, 502);
      if (String(url).includes('/api/intelligence-calculations')) return jsonResponse({
        source:'MLB Stats API', provenance:'calculated-from-verified-standings', freshness:'calculated',
        metrics:{ projectedWins:95.9, projectedLosses:66.1, calculatedPlayoffOdds:90.6, calculatedWarProxy:51.2 },
      });
      return jsonResponse({});
    }));

    render(<OverviewPage />);

    expect((await screen.findAllByText('42.4')).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('button', { name: 'Performance' }));
    expect((await screen.findAllByText(/local cached/i)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('88.1%')).toBeInTheDocument();
    expect(screen.getAllByText('FanGraphs').length).toBeGreaterThan(0);
    expect(screen.getByTestId('playoff-odds-verification')).toHaveTextContent(/FanGraphs playoff odds · last verified/i);
    expect(screen.getByTestId('playoff-odds-verification')).toHaveTextContent(/provider updated Monday, August 17, 2026 11:50 PM ET/i);
    fireEvent.click(screen.getByTestId('open-team-swar-detail'));
    expect(screen.getByRole('dialog', { name: 'sWAR source detail' })).toBeInTheDocument();
    expect(screen.getByTestId('swar-calculation')).toHaveTextContent('42.4 · no average calculated');
    expect(screen.getByText(/does not manufacture an average from one source/i)).toBeInTheDocument();
  });

  it('keeps the visible sWAR trigger usable at mobile width and opens the full source detail drawer', async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    try {
      const savedAt = Date.now() - 2 * 60 * 60 * 1000;
      localStorage.setItem(modelKey, JSON.stringify({
        savedAt,
        data: {
          found: true,
          retrievedAt: new Date(savedAt).toISOString(),
          source: 'FanGraphs',
          playoffOdds: 88.1,
          teamWar: 42.4,
          swar: { value: 42.4, mode: 'single-source', sourceLabel: 'FanGraphs', sources: [{ sourceId: 'fangraphs', source: 'FanGraphs', value: 42.4, season: 2026 }], disagreement: { isMaterial: false, spread: null, threshold: 1 } },
          statuses: { playoffOdds: 'live', teamWar: 'live' },
        },
      }));
      localStorage.setItem(aggregateKey, JSON.stringify({ savedAt, data: { teams: [], statuses: {} } }));
      vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ error: 'FanGraphs unavailable' }, 502)));

      render(<OverviewPage />);
      expect((await screen.findAllByText('42.4')).length).toBeGreaterThan(0);
      const trigger = await screen.findByTestId('open-team-swar-detail');
      expect(window.innerWidth).toBe(375);
      expect(trigger).toHaveAccessibleName('Open sWAR source detail');

      fireEvent.click(trigger);
      expect(screen.getByRole('dialog', { name: 'sWAR source detail' })).toBeInTheDocument();
      expect(screen.getByTestId('swar-calculation')).toHaveTextContent('42.4 · no average calculated');
      expect(screen.getByText('42.4 WAR · 2026')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Close sWAR source detail' }));
      expect(screen.queryByRole('dialog', { name: 'sWAR source detail' })).toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    }
  });

  it('uses the independent published probability only when FanGraphs has no team-specific playoff value', async () => {
    vi.stubGlobal('fetch', vi.fn(async url => {
      if (String(url).includes('/api/fangraphs-models')) return jsonResponse({ found:false, playoffOdds:null, teamWar:null, statuses:{ playoffOdds:'unavailable', teamWar:'unavailable' } });
      if (String(url).includes('/api/playoffstatus-odds')) return jsonResponse({
        found:true, source:'PlayoffStatus', playoffOddsDisplay:'>99%',
        retrievedAt:'2026-08-18T08:14:49.217Z', lastVerifiedAt:'2026-08-18T08:14:49.217Z', freshness:'live',
      });
      if (String(url).includes('/api/intelligence-calculations')) return jsonResponse({
        source:'MLB Stats API', provenance:'calculated-from-verified-standings', freshness:'calculated',
        metrics:{ projectedWins:95.9, projectedLosses:66.1, calculatedWarProxy:51.2 },
      });
      return jsonResponse({});
    }));

    render(<OverviewPage />);

    expect(await screen.findByText('>99%')).toBeInTheDocument();
    expect(screen.getByTestId('playoff-odds-verification')).toHaveTextContent(/PlayoffStatus secondary odds · last verified/i);
    expect(fetch.mock.calls.some(([url]) => String(url).includes('/api/fangraphs-models'))).toBe(true);
  });

  it('keeps Team WAR explicitly unavailable when the initial FanGraphs headline request fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async url => {
      if (String(url).includes('/api/playoffstatus-odds')) return jsonResponse({ found:true, source:'PlayoffStatus', playoffOddsDisplay:'>99%', freshness:'cached', retrievedAt:'2026-08-21T03:09:43.508Z', lastVerifiedAt:'2026-08-21T03:09:43.508Z' });
      if (String(url).includes('/api/intelligence-calculations')) return jsonResponse({
        source:'MLB Stats API', provenance:'calculated-from-verified-standings', freshness:'calculated',
        metrics:{ wins:77, losses:51, runsScored:640, runsAllowed:495, calculatedWarProxy:51.7 },
      });
      if (String(url).includes('/api/fangraphs-models')) return jsonResponse({ error:'FanGraphs unavailable' }, 502);
      return jsonResponse({});
    }));

    render(<OverviewPage />);

    expect(await screen.findByText('>99%')).toBeInTheDocument();
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.getByText('sWAR')).toBeInTheDocument();
    expect(screen.queryByText('51.7')).toBeNull();
    expect(screen.queryByText('WAR Proxy')).toBeNull();
    expect(fetch.mock.calls.some(([url]) => String(url).includes('/api/fangraphs-models'))).toBe(true);
  });

  it('explains an upstream protection block without replacing Team WAR with a calculated proxy', async () => {
    vi.stubGlobal('fetch', vi.fn(async url => {
      if (String(url).includes('/api/fangraphs-models')) return jsonResponse({ error:'FanGraphs provider blocked the model request', providerBlocked:true, teamWarMissReason:'provider-blocked' }, 502);
      if (String(url).includes('/api/intelligence-calculations')) return jsonResponse({
        source:'MLB Stats API', provenance:'calculated-from-verified-standings', freshness:'calculated',
        metrics:{ wins:77, losses:51, runsScored:640, runsAllowed:495, calculatedWarProxy:51.7 },
      });
      return jsonResponse({});
    }));

    render(<OverviewPage />);

    expect((await screen.findAllByText('Unavailable')).length).toBeGreaterThan(0);
    expect(screen.getByTestId('team-war-source-scope')).toHaveTextContent(/blocked the server request/i);
    expect(screen.queryByText('51.7')).toBeNull();
    expect(screen.queryByText('WAR Proxy')).toBeNull();
  });

  it('does not fabricate playoff odds or Team WAR when FanGraphs is unavailable while retaining calculated pace context', async () => {
    vi.stubGlobal('fetch', vi.fn(async url => {
      if (String(url).includes('/api/fangraphs-models')) return jsonResponse({ found:false, playoffOdds:null, teamWar:null, statuses:{ playoffOdds:'unavailable', teamWar:'unavailable' } });
      if (String(url).includes('/api/intelligence-calculations')) return jsonResponse({
        source:'MLB Stats API', provenance:'calculated-from-verified-standings', freshness:'calculated',
        metrics:{ projectedWins:95.9, projectedLosses:66.1, pythagoreanProjectedWins:91.2, pythagoreanProjectedLosses:70.8, calculatedWarProxy:51.2 },
      });
      return jsonResponse({});
    }));

    render(<OverviewPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Performance' }));

    expect((await screen.findAllByText('Unavailable')).length).toBeGreaterThan(0);
    expect(screen.queryByText('51.2')).toBeNull();
    expect(screen.getAllByText('sWAR').length).toBeGreaterThan(0);
    expect(screen.queryByText('WAR Proxy')).toBeNull();
    expect(screen.getByText('Pythag W')).toBeInTheDocument();
    expect(screen.getByText('Pythag L')).toBeInTheDocument();
    expect(screen.getAllByText('91.2').length).toBeGreaterThan(0);
    expect(screen.getAllByText('70.8').length).toBeGreaterThan(0);
    expect(screen.getByText(/Playoff odds: Provider unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/MLB calculated · pace: record · pythag: RS\/RA · Team WAR: FanGraphs only · playoff odds: FanGraphs only/i)).toBeInTheDocument();
  });

  it('fills blank headline standings values from the verified backend official-standings response', async () => {
    vi.stubGlobal('fetch', vi.fn(async url => {
      if (String(url).includes('/api/fangraphs-models')) return jsonResponse({ found:false, playoffOdds:null, teamWar:null, statuses:{ playoffOdds:'unavailable', teamWar:'unavailable' } });
      if (String(url).includes('/api/intelligence-calculations')) return jsonResponse({
        source:'MLB Stats API', provenance:'calculated-from-verified-standings', freshness:'calculated',
        metrics:{ wins:81, losses:45, winPct:0.643, runsScored:700, runsAllowed:600, runDifferential:100, projectedWins:104.1, projectedLosses:57.9, pythagoreanProjectedWins:92.4, pythagoreanProjectedLosses:69.6, calculatedPlayoffOdds:99, calculatedWarProxy:44.4 },
      });
      return jsonResponse({});
    }));

    render(<OverviewPage />);

    expect(await screen.findByText('81–45')).toBeInTheDocument();
    expect(screen.getByText('700')).toBeInTheDocument();
    expect(screen.getByTestId('calculated-standings-headline-note')).toHaveTextContent(/verified, not projected/i);
  });
});
