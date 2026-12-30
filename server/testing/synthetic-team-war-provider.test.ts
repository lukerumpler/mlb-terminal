import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SYNTHETIC_TEAM_WAR_SOURCE_ID,
  SYNTHETIC_TEAM_WAR_SOURCE_LABEL,
  SYNTHETIC_TEAM_WAR_METHODOLOGY,
  createSyntheticTeamWarRecord,
  resolveSyntheticTeamSwarFixture,
} from './synthetic-team-war-provider.js';

describe('synthetic Team WAR fixture provider', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('exercises the server-owned two-source Team sWAR blend with an explicit non-live label', () => {
    const result = resolveSyntheticTeamSwarFixture({ teamAbbr: 'SD', season: 2026, fanGraphsWar: 42.4, syntheticWar: 40.2 });

    expect(result).toMatchObject({ value: 41.3, mode: 'blended' });
    expect(result.sources).toEqual([
      expect.objectContaining({ sourceId: 'fangraphs', source: 'FanGraphs', value: 42.4, season: 2026 }),
      expect.objectContaining({ sourceId: SYNTHETIC_TEAM_WAR_SOURCE_ID, source: SYNTHETIC_TEAM_WAR_SOURCE_LABEL, value: 40.2, season: 2026 }),
    ]);
  });

  it('cannot create synthetic records outside the test environment', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => createSyntheticTeamWarRecord()).toThrow(/test-only/i);
  });

  it('uses the normalized provenance envelope while remaining explicitly synthetic', () => {
    expect(createSyntheticTeamWarRecord()).toMatchObject({
      metric: 'team_war',
      sourceId: SYNTHETIC_TEAM_WAR_SOURCE_ID,
      source: SYNTHETIC_TEAM_WAR_SOURCE_LABEL,
      sourceMetric: 'synthetic_team_war_fixture',
      observedAt: '2000-01-01T00:00:00.000Z',
      freshness: 'test-only',
      coverage: 'synthetic-test-only',
      status: 'synthetic-test-only',
      methodology: SYNTHETIC_TEAM_WAR_METHODOLOGY,
      synthetic: true,
    });
  });
});
