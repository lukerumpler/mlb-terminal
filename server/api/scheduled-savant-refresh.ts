import type { Request, Response } from 'express';
import { sdk } from '../_core/sdk';
import { runWithProviderLease } from '../provider-coordination';
// @ts-expect-error The legacy Savant handler is intentionally JavaScript.
import { warmSavantCache } from './savant.js';

export async function scheduledSavantRefresh(req: Request, res: Response) {
  try {
    const user = await sdk.authenticateRequest(req);
    if (!user.isCron) return res.status(403).json({ error: 'cron-only' });
    const result = await runWithProviderLease(
      { provider: 'Baseball Savant', scope: 'scheduled-warm:2026' },
      () => warmSavantCache('2026')
    );
    if (!result.executed) {
      return res.status(202).json({ ok: true, refreshed: false, reason: result.coordination, policy: 'nightly-utc' });
    }
    return res.json({ ok: true, refreshed: 'savant', policy: 'nightly-utc', coordination: result.coordination });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Savant nightly refresh failed';
    console.error('[scheduled-savant-refresh]', error);
    return res.status(500).json({ error: message, timestamp: new Date().toISOString() });
  }
}
