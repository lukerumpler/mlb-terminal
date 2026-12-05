import { describe, expect, it } from 'vitest';
import { ensureBackendTeamSwar } from './fangraphs-models.js';

describe('retired FanGraphs team model sWAR boundary', () => {
  it('discards any legacy FanGraphs Team WAR cache value and returns an explicit unavailable sWAR contract', () => {
    expect(ensureBackendTeamSwar({ season: 2026, teamWar: 42.4, statuses: { teamWar: 'live' } })).toMatchObject({
      source: 'Authorized Team WAR source not connected',
      teamWar: null,
      statuses: { teamWar: 'authorization-required' },
      swar: { value: null, mode: 'unavailable', sources: [] },
    });
  });
});
