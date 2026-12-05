import { describe, expect, it } from 'vitest';
import { readServerSwar } from '../client/src/lib/serverSwar.js';

describe('client server-sWAR boundary', () => {
  it('displays a complete backend blend but rejects incomplete or mismatched payloads instead of calculating locally', () => {
    expect(readServerSwar({
      value: 2.9,
      mode: 'blended',
      sourceLabel: 'Blended WAR · FanGraphs + Baseball-Reference',
      sources: [
        { sourceId: 'fangraphs', source: 'FanGraphs', value: 3.2, season: 2026 },
        { sourceId: 'baseball-reference', source: 'Baseball-Reference', value: 2.6, season: 2026 },
      ],
      disagreement: { isMaterial: false, spread: 0.6, threshold: 1 },
    }, 2026)).toMatchObject({ value: 2.9, mode: 'blended' });

    expect(readServerSwar({ value: 2.9, mode: 'blended', sources: [{ sourceId: 'fangraphs', source: 'FanGraphs', value: 3.2, season: 2026 }] }, 2026)).toMatchObject({ value: null, mode: 'unavailable' });
    expect(readServerSwar({ value: 2.2, mode: 'single-source', sources: [{ sourceId: 'fangraphs', source: 'FanGraphs', value: 2.2, season: 2025 }] }, 2026)).toMatchObject({ value: null, mode: 'unavailable' });
    expect(readServerSwar({ value: 4.8, mode: 'consensus', sources: [{ sourceId: 'authorized-source', source: 'Authorized source', value: 4.8, season: 2026 }] }, 2026)).toMatchObject({ value: null, mode: 'unavailable' });
    expect(readServerSwar({ value: 3.1, mode: 'estimated', sources: [{ sourceId: 'mlb-standings', source: 'MLB Stats API · SKIP calculation', value: 3.1, season: 2026 }] }, 2026)).toMatchObject({ value: null, mode: 'unavailable' });
  });
});
