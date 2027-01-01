import { resolveSwar } from '../swar.js';

export const SYNTHETIC_TEAM_WAR_SOURCE_ID = 'synthetic-test-team-war';
export const SYNTHETIC_TEAM_WAR_SOURCE_LABEL = 'Synthetic test fixture — not live data';
export const SYNTHETIC_TEAM_WAR_METHODOLOGY = 'Synthetic fixture for backend sWAR contract testing only; not a baseball provider value or calculation.';

function requireTestEnvironment() {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Synthetic Team WAR fixtures are test-only and cannot run outside NODE_ENV=test.');
  }
}

/**
 * Test-only provider fixture. It is deliberately isolated from API routes and
 * carries a source label that makes it impossible to confuse with live data.
 */
export function createSyntheticTeamWarRecord({ teamAbbr = 'SD', season = 2026, value = 40.2 } = {}) {
  requireTestEnvironment();
  return {
    metric: 'team_war',
    sourceId: SYNTHETIC_TEAM_WAR_SOURCE_ID,
    source: SYNTHETIC_TEAM_WAR_SOURCE_LABEL,
    sourceMetric: 'synthetic_team_war_fixture',
    teamAbbr: String(teamAbbr).toUpperCase(),
    season: Number(season),
    value: Number(value),
    observedAt: '2000-01-01T00:00:00.000Z',
    freshness: 'test-only',
    coverage: 'synthetic-test-only',
    status: 'synthetic-test-only',
    methodology: SYNTHETIC_TEAM_WAR_METHODOLOGY,
    synthetic: true,
  };
}

/**
 * Executes the same server-owned sWAR resolver used by live provider adapters.
 * This helper is test-only and is never imported by a production API route.
 */
export function resolveSyntheticTeamSwarFixture({ teamAbbr = 'SD', season = 2026, fanGraphsWar = 42.4, syntheticWar = 40.2 } = {}) {
  requireTestEnvironment();
  const requestedSeason = Number(season);
  return resolveSwar({
    season: requestedSeason,
    candidates: [
      { sourceId: 'fangraphs', source: 'FanGraphs', teamAbbr: String(teamAbbr).toUpperCase(), season: requestedSeason, value: fanGraphsWar, verified: true },
      { ...createSyntheticTeamWarRecord({ teamAbbr, season: requestedSeason, value: syntheticWar }), verified: true },
    ],
  });
}
