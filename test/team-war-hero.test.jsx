import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

vi.mock('../client/src/components/BallparkWeatherPanel.jsx', () => ({ default: () => null }));
vi.mock('../client/src/api/mlb.js', async () => {
  const actual = await vi.importActual('../client/src/api/mlb.js');
  return { ...actual, getTeamModelSources: vi.fn(), getTeamAggregateWar: vi.fn() };
});

import OverviewPage from '../client/src/pages/OverviewPage.jsx';
import * as mlbApi from '../client/src/api/mlb.js';
import { __resetFanGraphsLocalSnapshotForTests, __resetMlbClientStateForTests, __resetTeamScheduleSnapshotCacheForTests } from '../client/src/api/mlb.js';
import { __resetFeedClientStateForTests } from '../client/src/api/feed.js';

describe('Team WAR approved-snapshot availability', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    vi.clearAllMocks();
    __resetMlbClientStateForTests();
    __resetFanGraphsLocalSnapshotForTests();
    __resetTeamScheduleSnapshotCacheForTests();
    __resetFeedClientStateForTests();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => JSON.stringify({}) })));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    __resetFeedClientStateForTests();
    __resetTeamScheduleSnapshotCacheForTests();
  });

  it('does not display mocked live Team WAR without an approved snapshot', async () => {
    mlbApi.getTeamModelSources.mockResolvedValue({ found: true, retrievedAt: '2026-08-14T02:02:00.000Z', source: 'FanGraphs', playoffOdds: 72.4, teamWar: 31.4, statuses: { playoffOdds: 'live', teamWar: 'live' } });
    mlbApi.getTeamAggregateWar.mockResolvedValue({ teamWar: 31.4, divisionAverageWAR: 23.9, source: 'FanGraphs aggregate Team WAR', freshness: 'live', retrievedAt: '2026-08-14T02:02:00.000Z', status: 'live' });
    render(<OverviewPage />);
    const metrics = await screen.findByLabelText('Season team metrics');
    expect(within(metrics).getByText('Team WAR')).toBeInTheDocument();
    expect(within(metrics).getByText('Team WAR unavailable')).toBeInTheDocument();
    expect(within(metrics).queryByText('31.4')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Team WAR' })).not.toBeInTheDocument();
    expect(global.__consoleErrors.length).toBe(0);
  });

  it('shows accessible unavailable text instead of a fabricated Team WAR value', async () => {
    mlbApi.getTeamModelSources.mockResolvedValue({ found: false });
    mlbApi.getTeamAggregateWar.mockResolvedValue({ status: 'unavailable' });
    render(<OverviewPage />);
    const metrics = await screen.findByLabelText('Season team metrics');
    expect(within(metrics).getByText('Team WAR')).toBeInTheDocument();
    expect(within(metrics).getByText('Team WAR unavailable')).toBeInTheDocument();
    expect(within(metrics).getByText('Unavailable')).toBeInTheDocument();
    expect(global.__consoleErrors.length).toBe(0);
  });
});
