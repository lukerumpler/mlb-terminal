import { describe, expect, it } from 'vitest';
import { RELEASE_LEDGER, RELEASE_LEDGER_SCOPE, summarizeReleaseLedger } from '../client/src/constants/releaseLedger.js';

describe('release integration ledger', () => {
  it('tracks only complete, unique mainline release records', () => {
    const summary = summarizeReleaseLedger();
    expect(summary.count).toBe(RELEASE_LEDGER.length);
    expect(summary.latest?.id).toBe(RELEASE_LEDGER_SCOPE.currentCommit);
    expect(new Set(RELEASE_LEDGER.map(entry => entry.id)).size).toBe(RELEASE_LEDGER.length);
    expect(RELEASE_LEDGER.every(entry => /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && entry.title && entry.summary)).toBe(true);
  });

  it('rejects incomplete records rather than treating them as published releases', () => {
    expect(summarizeReleaseLedger([{ id:'abc1234', date:'2026-08-26' }, { id:'def5678', date:'2026-08-26', title:'Verified release' }])).toEqual({
      count: 1,
      latest: { id:'def5678', date:'2026-08-26', title:'Verified release' },
    });
  });
});
