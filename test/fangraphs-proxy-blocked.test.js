import { afterEach, describe, expect, it, vi } from 'vitest';
import handler, { ensureBackendTeamSwar } from '../server/api/fangraphs-models.js';

function makeResponse() {
  const headers = new Map();
  return {
    headers,
    statusCode: 200,
    body: null,
    setHeader(name, value) { headers.set(name, String(value)); },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    end() { return this; },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('retired FanGraphs proxy behavior', () => {
  it('makes no upstream request and returns an authorization-required Team WAR contract', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const response = makeResponse();

    await handler({ method: 'GET', url: '/api/fangraphs-models?team=LAD&season=2026', headers: {}, socket: { remoteAddress: 'test' } }, response);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.statusCode).toBe(410);
    expect(response.body).toMatchObject({
      found: false,
      retired: true,
      access: 'authorization-required',
      teamWar: null,
      teamWarMissReason: 'authorization-required',
      statuses: { teamWar: 'authorization-required' },
      swar: { value: null, mode: 'unavailable' },
    });
  });

  it('makes no upstream request for the aggregate endpoint and serves no stale rows', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const response = makeResponse();

    await handler({ method: 'GET', url: '/api/fangraphs-models?mode=aggregate&season=2026', headers: {}, socket: { remoteAddress: 'test' } }, response);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.statusCode).toBe(410);
    expect(response.body).toMatchObject({
      found: false,
      retired: true,
      access: 'authorization-required',
      teams: [],
      statuses: { batting: 'authorization-required', pitching: 'authorization-required' },
    });
  });

  it('does not hydrate a historical FanGraphs cache into Team WAR or sWAR', () => {
    const result = ensureBackendTeamSwar({ season: 2026, teamWar: 39.7, source: 'FanGraphs' });
    expect(result).toMatchObject({
      source: 'Authorized Team WAR source not connected',
      teamWar: null,
      swar: { value: null, mode: 'unavailable' },
    });
  });
});
