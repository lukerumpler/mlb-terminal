import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  __resetFanGraphsLocalSnapshotForTests,
  __resetMlbClientStateForTests,
  getTeamAggregateWar,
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
      statuses: { teamWar: 'authorization-required', playoffOdds: 'authorization-required' },
    });
  });

  it('clears old local FanGraphs snapshots instead of serving them as a stale Team WAR value', async () => {
    const legacyKey = 'skip-fangraphs-model-snapshot-v1:/api/fangraphs-models?team=LAD&season=2026';
    localStorage.setItem(legacyKey, JSON.stringify({ savedAt: Date.now(), data: { found: true, teamWar: 42.4 } }));
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await getTeamModelSources('LAD', 2026);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem(legacyKey)).toBeNull();
    expect(result).toMatchObject({ teamWar: null, freshness: 'unavailable', retired: true });
  });

  it('returns no aggregate or divisional WAR values without making a browser request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await getTeamAggregateWar('Los Angeles Dodgers', ['Los Angeles Dodgers'], 2026);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      teamWar: null,
      offensiveWAR: null,
      defensiveWAR: null,
      divisionAverageWAR: null,
      divisionTeams: [],
      status: 'authorization-required',
    });
  });
});
