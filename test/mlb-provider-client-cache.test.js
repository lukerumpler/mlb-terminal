import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  __resetFanGraphsLocalSnapshotForTests,
  __resetMlbClientStateForTests,
  getTeamModelSources,
} from '../client/src/api/mlb.js';

afterEach(() => {
  vi.unstubAllGlobals();
  __resetMlbClientStateForTests();
  __resetFanGraphsLocalSnapshotForTests();
  localStorage.clear();
});

describe('retired browser FanGraphs source boundary', () => {
  it('returns an authorization-required Team WAR state without making a browser request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await getTeamModelSources('LAD', 2026);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      found: false,
      retired: true,
      source: 'Authorized Team WAR source not connected',
      access: 'authorization-required',
      teamWar: null,
      teamWarMissReason: 'authorization-required',
      freshness: 'unavailable',
      statuses: {
        teamWar: 'authorization-required',
        playoffOdds: 'authorization-required',
      },
      season: 2026,
      teamAbbr: 'LAD',
    });
  });

  it('clears legacy local FanGraphs snapshots and never serves their retired values', async () => {
    const legacyKey = 'skip-fangraphs-model-snapshot-v1:/api/fangraphs-models?team=LAD&season=2026';
    localStorage.setItem(legacyKey, JSON.stringify({
      savedAt: Date.now(),
      data: { found: true, teamWar: 42.4 },
    }));
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await getTeamModelSources('LAD', 2026);

    expect(localStorage.getItem(legacyKey)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      found: false,
      retired: true,
      access: 'authorization-required',
      teamWar: null,
      freshness: 'unavailable',
      statuses: { teamWar: 'authorization-required' },
    });
  });
});
