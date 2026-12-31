import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getLeagueTeamsWar, __resetProviderJsonCacheForTests } from '../client/src/api/mlb.js';

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const approvedSnapshots = {
  available: true,
  snapshots: [
    { season: 2026, teamAbbreviation: 'SD', displayName: 'San Diego Padres', totalWar: '40.0' },
    { season: 2026, teamAbbreviation: 'LAD', displayName: 'Los Angeles Dodgers', totalWar: '45.0' },
    { season: 2026, teamAbbreviation: 'MIA', displayName: 'Miami Marlins', totalWar: null },
  ],
};

describe('getLeagueTeamsWar (League page Team WAR column)', () => {
  beforeEach(() => {
    localStorage.clear();
    __resetProviderJsonCacheForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    __resetProviderJsonCacheForTests();
  });

  it('normalizes only approved stored Team WAR snapshots from the protected endpoint', async () => {
    const fetchMock = vi.fn(async url => {
      expect(String(url)).toContain('/api/war-snapshots?scope=team&season=2026');
      return jsonResponse(approvedSnapshots);
    });
    vi.stubGlobal('fetch', fetchMock);
    const rows = await getLeagueTeamsWar(2026);
    expect(rows).toEqual([
      { team: 'san diego padres', totalWAR: 40 },
      { team: 'los angeles dodgers', totalWAR: 45 },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.every(([url]) => !String(url).includes('/api/fangraphs-models'))).toBe(true);
  });

  it('excludes rows without an approved total WAR instead of coercing them to 0', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({
      available: true,
      snapshots: [
        { season: 2026, teamAbbreviation: 'MIA', displayName: 'Miami Marlins', totalWar: null },
        { season: 2026, teamAbbreviation: 'BOS', displayName: 'Boston Red Sox', totalWar: '30.0' },
      ],
    })));
    await expect(getLeagueTeamsWar(2026)).resolves.toEqual([
      { team: 'boston red sox', totalWAR: 30 },
    ]);
  });

  it('resolves to an empty array rather than throwing when the approved snapshot endpoint is unreachable', async () => {
    const fetchMock = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    vi.stubGlobal('fetch', fetchMock);
    await expect(getLeagueTeamsWar(2026)).resolves.toEqual([]);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/war-snapshots?scope=team&season=2026');
  });

  it('resolves to an empty array on a malformed approved snapshot response body', async () => {
    const fetchMock = vi.fn(async () => new Response('<html>not json</html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(getLeagueTeamsWar(2026)).resolves.toEqual([]);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/war-snapshots?scope=team&season=2026');
  });
});
