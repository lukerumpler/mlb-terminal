import { describe, expect, it } from 'vitest';
import { ensureBackendTeamSwar } from './fangraphs-models.js';

describe('FanGraphs legacy team model sWAR hydration', () => {
  it('backfills a server-side unavailable contract for old cached records without a Team WAR value', () => {
    expect(ensureBackendTeamSwar({ season: 2026, teamWar: null, statuses: { teamWar: 'unparsed' } })).toMatchObject({
      swar: { value: null, mode: 'unavailable', sources: [] },
    });
  });

  it('backfills a server-side single-source contract for old cached verified Team WAR values', () => {
    expect(ensureBackendTeamSwar({ season: 2026, teamWar: 42.4 })).toMatchObject({
      swar: { value: 42.4, mode: 'single-source', sourceLabel: 'FanGraphs', sources: [{ sourceId: 'fangraphs', season: 2026 }] },
    });
  });
});
