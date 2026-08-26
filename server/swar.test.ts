import { describe, expect, it } from 'vitest';
import { MATERIAL_SWAR_DISAGREEMENT_WAR, resolveSwar } from './swar.js';

describe('backend sWAR contract', () => {
  it('averages only verified, distinct, exact-season provider records', () => {
    const result = resolveSwar({
      season: 2026,
      candidates: [
        { sourceId: 'fangraphs', source: 'FanGraphs', value: 3.2, season: 2026, verified: true },
        { sourceId: 'baseball-reference', source: 'Baseball-Reference', value: 2.6, season: 2026, verified: true },
        { sourceId: 'fangraphs', source: 'FanGraphs mirror', value: 8, season: 2026, verified: true },
        { sourceId: 'unverified', source: 'Unverified', value: 9, season: 2026, verified: false },
      ],
    });

    expect(result).toMatchObject({ value: 2.9, mode: 'blended', sourceLabel: 'Blended WAR · FanGraphs + Baseball-Reference' });
    expect(result.sources).toHaveLength(2);
    expect(result.disagreement).toMatchObject({ isMaterial: false, spread: 0.6, threshold: MATERIAL_SWAR_DISAGREEMENT_WAR });
  });

  it('preserves zero, rejects mismatched seasons, and keeps a sole verified source unblended', () => {
    expect(resolveSwar({ season: 2026, candidates: [{ sourceId: 'fangraphs', source: 'FanGraphs', value: 0, season: 2026, verified: true }] })).toMatchObject({ value: 0, mode: 'single-source' });
    expect(resolveSwar({ season: 2026, candidates: [{ sourceId: 'fangraphs', source: 'FanGraphs', value: null, season: 2026, verified: true }] })).toMatchObject({ value: null, mode: 'unavailable' });
    expect(resolveSwar({ season: 2026, candidates: [{ sourceId: 'fangraphs', source: 'FanGraphs', value: 2, season: 2025, verified: true }] })).toMatchObject({ value: null, mode: 'unavailable' });
  });

  it('returns a review-only material disagreement without changing the equal-weight average', () => {
    const result = resolveSwar({ season: 2026, candidates: [
      { sourceId: 'fangraphs', source: 'FanGraphs', value: 3.7, season: 2026, verified: true },
      { sourceId: 'baseball-reference', source: 'Baseball-Reference', value: 2.4, season: 2026, verified: true },
    ] });

    expect(result).toMatchObject({ value: 3.1, mode: 'blended' });
    expect(result.disagreement).toMatchObject({ isMaterial: true, spread: 1.3, threshold: 1 });
  });
});
