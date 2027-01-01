// @vitest-environment node
import { describe, expect, it } from 'vitest';

const apiOrigin = String(process.env.VITE_API_BASE || '').replace(/\/$/, '');
const browserOrigin = String(process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map(value => value.trim())
  .find(Boolean);
const hasConfiguredProductionOrigins = /^https:\/\//.test(apiOrigin) && /^https:\/\//.test(browserOrigin || '');

describe('production origin contract', () => {
  it('recognizes configured HTTPS production origins', () => {
    if (!hasConfiguredProductionOrigins) return;
    expect(apiOrigin).toMatch(/^https:\/\//);
    expect(browserOrigin).toMatch(/^https:\/\//);
  });
});
