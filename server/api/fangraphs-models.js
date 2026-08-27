import { applyCors } from './_shared.js';
import { resolveSwar } from '../swar.js';

const DEFAULT_SEASON = 2026;
const TEAM_CODE = /^[A-Z]{2,3}$/;
const TEAM_NAME_ALIASES = {
  ARI: ['Diamondbacks'], ATH: ['Athletics'], ATL: ['Braves'],
  BAL: ['Orioles'], BOS: ['Red Sox'], CHC: ['Cubs'], CIN: ['Reds'],
  CLE: ['Guardians'], COL: ['Rockies'], CWS: ['White Sox'], DET: ['Tigers'],
  HOU: ['Astros'], KC: ['Royals'], KCR: ['Royals'], LAA: ['Angels'],
  LAD: ['Dodgers'], MIA: ['Marlins'], MIL: ['Brewers'], MIN: ['Twins'],
  NYM: ['Mets'], NYY: ['Yankees'], OAK: ['Athletics'], PHI: ['Phillies'],
  PIT: ['Pirates'], SD: ['Padres'], SEA: ['Mariners'], SF: ['Giants'],
  STL: ['Cardinals'], TB: ['Rays'], TEX: ['Rangers'], TOR: ['Blue Jays'],
  WSH: ['Nationals'],
};

/**
 * Retained only as a migration-safe test helper. No FanGraphs record can be
 * hydrated, cached, or served through production SKIP routes without a later
 * authorized production access path.
 */
export function ensureBackendTeamSwar(data) {
  if (!data || typeof data !== 'object') return data;
  const season = Number.isInteger(Number(data.season)) ? Number(data.season) : DEFAULT_SEASON;
  return {
    ...data,
    source: 'Authorized Team WAR source not connected',
    teamWar: null,
    swar: resolveSwar({ season, candidates: [] }),
    statuses: { ...(data.statuses || {}), teamWar: 'authorization-required' },
  };
}

export function __seedFanGraphsModelCacheForTests() {
  // Retired intentionally: stale FanGraphs snapshots must not reach production.
}

export function __resetFanGraphsProviderStateForTests() {
  // Retired intentionally: there is no FanGraphs provider state in production.
}

export function isFanGraphsProviderBlockedResponse(status, body) {
  return Number(status) === 403 && /cloudflare|just a moment|challenge/i.test(String(body || ''));
}

function stripTags(value) {
  return String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function cellsFromRow(row) {
  return [...String(row || '').matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(match => stripTags(match[1]));
}

function tablesFromHtml(html) {
  return [...String(html || '').matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)].map(match => match[1]);
}

function numeric(value) {
  const match = String(value || '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function normalizeMetricKey(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function matchesTeamName(cell, teamAbbr) {
  const upper = String(teamAbbr).toUpperCase();
  const aliases = [upper, ...(TEAM_NAME_ALIASES[upper] || [])];
  return aliases.some(alias => new RegExp(`(?:^|\\s)${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`, 'i').test(cell));
}

function findTeamRow(html, teamAbbr) {
  for (const table of tablesFromHtml(html)) {
    for (const row of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = cellsFromRow(row[1]);
      if (cells.some(cell => matchesTeamName(cell, teamAbbr))) return cells;
    }
  }
  return null;
}

function findTeamRowDetails(html, teamAbbr) {
  for (const table of tablesFromHtml(html)) {
    const headerMatch = table.match(/<tr[^>]*>([\s\S]*?)<\/tr>/i);
    const headers = headerMatch ? cellsFromRow(headerMatch[1]) : [];
    for (const row of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = cellsFromRow(row[1]);
      if (!cells.some(cell => matchesTeamName(cell, teamAbbr))) continue;
      const metrics = {};
      cells.forEach((cell, index) => {
        const key = normalizeMetricKey(headers[index]);
        const value = numeric(cell);
        if (key && value != null) metrics[key] = value;
      });
      return { cells, metrics };
    }
  }
  return null;
}

export function diagnoseFanGraphsTeamWarMiss(html, teamAbbr) {
  const tables = tablesFromHtml(html);
  if (!tables.length) return 'no-tables';
  if (!findTeamRow(html, teamAbbr)) return 'no-team-row';
  return 'no-war-value';
}

export function parseFanGraphsProviderUpdatedText(html) {
  const match = stripTags(html).match(/\bUpdated:\s*([^\n]+?\b(?:ET|EST|EDT))\b/i);
  return match ? match[1].trim() : null;
}

/**
 * Fixture-only parser retained to regression-test historical markup diagnosis.
 * It is not connected to an upstream request, cache, or production response.
 */
export function parseFanGraphsModelHtml({ oddsHtml, warHtml }, teamAbbr, season = DEFAULT_SEASON) {
  const oddsDetails = findTeamRowDetails(oddsHtml, teamAbbr);
  const warDetails = findTeamRowDetails(warHtml, teamAbbr);
  const oddsRow = oddsDetails?.cells || findTeamRow(oddsHtml, teamAbbr);
  const warRow = warDetails?.cells || findTeamRow(warHtml, teamAbbr);
  const metrics = { ...(oddsDetails?.metrics || {}), ...(warDetails?.metrics || {}) };
  const pick = (...keys) => keys.map(key => metrics[key]).find(value => value != null) ?? null;
  const playoffOdds = pick('make_playoffs', 'playoff_odds', 'make_postseason', 'postseason_odds')
    ?? (oddsRow ? oddsRow.map(value => {
      const match = String(value || '').match(/(\d+(?:\.\d+)?)\s*%/);
      return match ? Number(match[1]) : null;
    }).find(value => value != null) ?? null : null);
  const teamWar = pick('war', 'team_war', 'total_war') ?? (warRow ? warRow.map(numeric).find(value => value != null) ?? null : null);
  return {
    playoffOdds,
    teamWar,
    teamWarMissReason: teamWar == null ? diagnoseFanGraphsTeamWarMiss(warHtml, teamAbbr) : null,
    swar: resolveSwar({ season, candidates: [{ sourceId: 'fangraphs-fixture', source: 'FanGraphs fixture only', value: teamWar, season, verified: true }] }),
    season,
    teamAbbr,
    source: 'FanGraphs fixture parser only',
    providerUpdatedText: parseFanGraphsProviderUpdatedText(oddsHtml),
    advancedMetrics: {
      projectedWins: pick('projected_wins', 'proj_w', 'wins', 'w'),
      projectedLosses: pick('projected_losses', 'proj_l', 'losses', 'l'),
      projectedRuns: pick('projected_runs', 'runs', 'r'),
      projectedRunsAllowed: pick('projected_runs_allowed', 'runs_allowed', 'ra'),
      offenseWar: pick('offense_war', 'off_war', 'batting_war'),
      defenseWar: pick('defense_war', 'def_war', 'fielding_war'),
      bullpenWar: pick('bullpen_war', 'relief_war'),
      projectedWrcPlus: pick('projected_wrc_plus', 'wrc_plus'),
      projectedFip: pick('projected_fip', 'fip'),
    },
  };
}

export function parseFanGraphsAggregateWarHtml({ battingHtml, pitchingHtml }, season = DEFAULT_SEASON) {
  const parseRows = html => {
    const rows = new Map();
    for (const table of tablesFromHtml(html)) {
      const matches = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
      if (!matches.length) continue;
      const headers = cellsFromRow(matches[0][1]);
      const teamIndex = headers.findIndex(header => normalizeMetricKey(header) === 'team' || normalizeMetricKey(header).includes('team'));
      const warIndex = headers.findIndex(header => normalizeMetricKey(header) === 'war' || normalizeMetricKey(header).endsWith('_war'));
      if (teamIndex < 0 || warIndex < 0) continue;
      for (const match of matches.slice(1)) {
        const cells = cellsFromRow(match[1]);
        const team = cells[teamIndex];
        const war = numeric(cells[warIndex]);
        if (team && war != null) rows.set(team, war);
      }
      if (rows.size) break;
    }
    return rows;
  };
  const batting = parseRows(battingHtml);
  const pitching = parseRows(pitchingHtml);
  const names = new Set([...batting.keys(), ...pitching.keys()]);
  return {
    season,
    teams: [...names].map(team => ({
      team,
      battingWAR: batting.get(team) ?? null,
      pitchingWAR: pitching.get(team) ?? null,
      totalWAR: batting.has(team) && pitching.has(team) ? Number((batting.get(team) + pitching.get(team)).toFixed(1)) : null,
    })),
  };
}

function retiredFanGraphsResponse({ season, teamAbbr, aggregate = false }) {
  if (aggregate) {
    return {
      found: false,
      retired: true,
      season,
      teams: [],
      source: 'FanGraphs retrieval disabled pending authorization',
      access: 'authorization-required',
      freshness: 'unavailable',
      statuses: { batting: 'authorization-required', pitching: 'authorization-required' },
      reason: 'SKIP does not retrieve or serve FanGraphs data without an authorized production access path.',
    };
  }
  return {
    found: false,
    retired: true,
    season,
    teamAbbr,
    source: 'Authorized Team WAR source not connected',
    access: 'authorization-required',
    freshness: 'unavailable',
    playoffOdds: null,
    teamWar: null,
    teamWarMissReason: 'authorization-required',
    advancedMetrics: {},
    statuses: { playoffOdds: 'authorization-required', teamWar: 'authorization-required' },
    swar: resolveSwar({ season, candidates: [] }),
    reason: 'SKIP does not retrieve or serve FanGraphs data without an authorized production access path.',
  };
}

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const url = new URL(req.url, 'https://placeholder.invalid');
  const seasonValue = Number(url.searchParams.get('season') || DEFAULT_SEASON);
  const season = Number.isInteger(seasonValue) ? seasonValue : DEFAULT_SEASON;
  if (url.searchParams.get('mode') === 'aggregate') {
    return res.status(410).json({ ...retiredFanGraphsResponse({ season, aggregate: true }), servedAt: new Date().toISOString() });
  }
  const teamAbbr = String(url.searchParams.get('team') || '').trim().toUpperCase();
  if (!TEAM_CODE.test(teamAbbr)) return res.status(400).json({ error: 'Missing or invalid team abbreviation' });
  return res.status(410).json({ ...retiredFanGraphsResponse({ season, teamAbbr }), servedAt: new Date().toISOString() });
}
