import { describe, expect, it } from 'vitest';
import { buildCrossTeamComparisonRows } from '../client/src/pages/OtherPages.jsx';

describe('all-team comparison data', () => {
  const teams = {
    alpha: { id: 1, abbr: 'ALP', name: 'Alpha Club' },
    bravo: { id: 2, abbr: 'BRV', name: 'Bravo Club' },
    charlie: { id: 3, abbr: 'CHR', name: 'Charlie Club' },
  };

  it('joins numeric team definitions to string provider keys', () => {
    const rows = buildCrossTeamComparisonRows({
      teams,
      teamStats: { hitting: { '1': { ops: '.800' }, '2': { ops: '.700' } }, pitching: {} },
    });
    expect(rows.map(row => row.abbr)).toEqual(['ALP', 'BRV']);
    expect(rows.map(row => row.value)).toEqual([0.8, 0.7]);
  });

  it('excludes teams without the selected metric instead of emitting NaN rows', () => {
    const rows = buildCrossTeamComparisonRows({
      teams,
      teamStats: { hitting: { 1: { ops: '.800' }, 3: { ops: null } }, pitching: {} },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].abbr).toBe('ALP');
    expect(rows.every(row => Number.isFinite(row.value))).toBe(true);
  });

  it('uses team name as a deterministic tie-breaker', () => {
    const rows = buildCrossTeamComparisonRows({
      teams,
      teamStats: { hitting: { 1: { ops: '.750' }, 2: { ops: '.750' } }, pitching: {} },
    });
    expect(rows.map(row => row.name)).toEqual(['Alpha Club', 'Bravo Club']);
  });

  it('looks up Team WAR by team.name and excludes teams missing from the map', () => {
    const warByTeam = new Map([
      ['Alpha Club', 38.4],
      ['Bravo Club', 42.1],
      // Charlie Club deliberately absent, e.g. not yet returned by the
      // provider — must be excluded, not shown as 0 or NaN.
    ]);
    const rows = buildCrossTeamComparisonRows({ teams, warByTeam, metric: 'war' });
    expect(rows.map(row => row.abbr)).toEqual(['BRV', 'ALP']);
    expect(rows.map(row => row.value)).toEqual([42.1, 38.4]);
    expect(rows.every(row => Number.isFinite(row.value))).toBe(true);
  });

  it('excludes every team from the Team WAR column when no WAR data has loaded yet', () => {
    const rows = buildCrossTeamComparisonRows({ teams, metric: 'war' });
    expect(rows).toHaveLength(0);
  });

  it('matches WAR team names without case or surrounding-whitespace sensitivity and keeps filters', () => {
    const rows = buildCrossTeamComparisonRows({
      teams,
      standings: {
        'American League': [{ id: 1 }, { id: 2 }],
        'National League': [{ id: 3 }],
      },
      warByTeam: new Map([
        [' alpha club ', 12.5],
        ['BRAVO CLUB', 8.25],
        ['Charlie Club', 4],
      ]),
      metric: 'war',
      search: 'alp',
      division: 'American League',
    });
    expect(rows.map(row => [row.name, row.value])).toEqual([['Alpha Club', 12.5]]);
  });

  it('excludes missing, null, and non-finite WAR values instead of treating them as zero', () => {
    const rows = buildCrossTeamComparisonRows({
      teams,
      warByTeam: new Map([
        ['Alpha Club', 0],
        ['Bravo Club', null],
        ['Charlie Club', Number.NaN],
      ]),
      metric: 'war',
    });
    expect(rows.map(row => [row.abbr, row.value])).toEqual([['ALP', 0]]);
  });
});
