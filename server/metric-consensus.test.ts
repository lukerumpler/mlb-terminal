import { describe, expect, it } from 'vitest';
import { DEFAULT_CONSENSUS_AGREEMENT_THRESHOLD, resolveMetricConsensus } from './metric-consensus.js';
import { resolveSwar } from './swar.js';

const contract = {
  metric: 'team_win_pct',
  metricFamily: 'official-standings',
  entityId: 'team:135',
  season: 2026,
  tolerance: 0.003,
  precision: 3,
};

function candidate(sourceId: string, value: number, overrides: Record<string, unknown> = {}) {
  return {
    ...contract,
    sourceId,
    source: `Authorized ${sourceId}`,
    value,
    authorization: 'authorized',
    status: 'verified',
    observedAt: '2026-08-27T18:00:00.000Z',
    freshness: 'current',
    methodology: 'provider-published metric',
    ...overrides,
  };
}

describe('resolveMetricConsensus', () => {
  it('emits a transparent consensus when two of three equivalent authorized sources agree above 65%', () => {
    const result = resolveMetricConsensus({
      ...contract,
      candidates: [
        candidate('provider-a', 0.593),
        candidate('provider-b', 0.594),
        candidate('provider-c', 0.64),
      ],
    });

    expect(result).toMatchObject({
      metric: 'team_win_pct',
      metricFamily: 'official-standings',
      entityId: 'team:135',
      season: 2026,
      value: 0.594,
      mode: 'consensus',
      status: 'verified-consensus',
      agreementRate: 2 / 3,
      agreementThreshold: DEFAULT_CONSENSUS_AGREEMENT_THRESHOLD,
      certainty: null,
      sourceLabel: 'Consensus · 2 of 3 authorized sources',
    });
    expect(result.sources.map(source => source.sourceId)).toEqual(['provider-a', 'provider-b']);
    expect(result.disagreeingSources.map(source => source.sourceId)).toEqual(['provider-c']);
    expect(result.rejectedCandidates).toEqual([]);
  });

  it('accepts exactly 65% agreement across independent eligible sources', () => {
    const agreeing = Array.from({ length: 13 }, (_, index) => candidate(`agree-${index}`, 0.593));
    const disagreeing = Array.from({ length: 7 }, (_, index) => candidate(`disagree-${index}`, 0.63 + index / 100));

    const result = resolveMetricConsensus({ ...contract, candidates: [...agreeing, ...disagreeing] });

    expect(result).toMatchObject({
      value: 0.593,
      mode: 'consensus',
      agreementRate: 0.65,
      agreementThreshold: 0.65,
      certainty: null,
    });
    expect(result.sources).toHaveLength(13);
    expect(result.disagreeingSources).toHaveLength(7);
  });

  it('does not emit a consensus when the largest agreement set does not reach 65%', () => {
    const result = resolveMetricConsensus({
      ...contract,
      candidates: [
        candidate('provider-a', 0.593),
        candidate('provider-b', 0.594),
        candidate('provider-c', 0.63),
        candidate('provider-d', 0.64),
      ],
    });

    expect(result).toMatchObject({
      value: null,
      mode: 'unavailable',
      status: 'unavailable',
      agreementRate: 0.5,
      certainty: null,
    });
    expect(result.sources).toHaveLength(2);
    expect(result.disagreeingSources).toHaveLength(2);
  });

  it('requires both eligible sources to agree when only two source records exist', () => {
    const result = resolveMetricConsensus({
      ...contract,
      candidates: [candidate('provider-a', 0.593), candidate('provider-b', 0.62)],
    });

    expect(result).toMatchObject({ value: null, mode: 'unavailable', agreementRate: 0.5 });
    expect(result.sources).toHaveLength(1);
    expect(result.disagreeingSources).toHaveLength(1);
  });

  it('rejects unauthorized, stale-contract, duplicate, unverified, null, and incomplete-provenance candidates', () => {
    const result = resolveMetricConsensus({
      ...contract,
      candidates: [
        candidate('provider-a', 0.593),
        candidate('provider-a', 0.593),
        candidate('provider-b', 0.594, { authorization: 'not-authorized' }),
        candidate('provider-c', 0.594, { status: 'estimated' }),
        candidate('provider-d', null as unknown as number),
        candidate('provider-e', 0.594, { observedAt: null }),
        candidate('provider-f', 0.594, { metricFamily: 'provider-war' }),
        candidate('provider-g', 0.594, { season: 2025 }),
        candidate('provider-h', 0.594, { entityId: 'team:147' }),
        candidate('provider-i', 0.594, { metric: 'team_runs' }),
      ],
    });

    expect(result.value).toBeNull();
    expect(result.eligibleSources.map(source => source.sourceId)).toEqual(['provider-a']);
    expect(result.rejectedCandidates.map(candidate => candidate.reason)).toEqual([
      'duplicate-source',
      'unauthorized-source',
      'unverified-status',
      'non-finite-value',
      'incomplete-provenance',
      'metric-family-mismatch',
      'season-mismatch',
      'entity-mismatch',
      'metric-mismatch',
    ]);
  });

  it('retains a real zero as a valid source value when its independent counterpart agrees', () => {
    const result = resolveMetricConsensus({
      ...contract,
      tolerance: 0,
      precision: 1,
      candidates: [candidate('provider-a', 0), candidate('provider-b', 0)],
    });

    expect(result).toMatchObject({ value: 0, mode: 'consensus', agreementRate: 1 });
  });

  it('requires an explicit complete consensus contract rather than inventing an output', () => {
    const result = resolveMetricConsensus({
      metric: 'team_win_pct',
      metricFamily: 'official-standings',
      entityId: 'team:135',
      season: 2026,
      candidates: [candidate('provider-a', 0.593), candidate('provider-b', 0.594)],
    });

    expect(result).toMatchObject({ value: null, mode: 'unavailable', status: 'unavailable' });
    expect(result.rejectedCandidates[0]).toMatchObject({ reason: 'invalid-consensus-contract' });
  });

  it('does not change the independent server sWAR contract or turn a consensus metric into WAR', () => {
    const consensus = resolveMetricConsensus({
      ...contract,
      candidates: [candidate('provider-a', 0.593), candidate('provider-b', 0.594)],
    });
    const swar = resolveSwar({ season: 2026, candidates: [consensus] });

    expect(consensus.metric).toBe('team_win_pct');
    expect(consensus.metricFamily).toBe('official-standings');
    expect(consensus).not.toHaveProperty('certaintyRate');
    expect(swar).toMatchObject({ value: null, mode: 'unavailable', sourceLabel: 'Unavailable' });
  });
});
