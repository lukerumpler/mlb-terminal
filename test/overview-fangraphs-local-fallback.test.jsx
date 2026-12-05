import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import OverviewPage from '../client/src/pages/OverviewPage.jsx';
import { __resetProviderJsonCacheForTests } from '../client/src/api/mlb.js';

const modelKey = 'skip-fangraphs-model-snapshot-v1:/api/fangraphs-models?team=SD&season=2026';
const aggregateKey = 'skip-fangraphs-aggregate-snapshot-v1:/api/fangraphs-models?mode=aggregate&season=2026';

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function isFanGraphsRequest(url) {
  return String(url).includes("/api/fangraphs-models");
}

describe("rendered retired FanGraphs source boundary", () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    __resetProviderJsonCacheForTests();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
    __resetProviderJsonCacheForTests();
  });

  it("clears legacy local Team WAR snapshots and keeps sWAR explicitly unavailable without a FanGraphs request", async () => {
    const legacyKey =
      "skip-fangraphs-model-snapshot-v1:/api/fangraphs-models?team=SD&season=2026";
    localStorage.setItem(
      legacyKey,
      JSON.stringify({
        savedAt: Date.now(),
        data: { found: true, teamWar: 42.4 },
      })
    );
    const fetchMock = vi.fn(async url => {
      if (String(url).includes("/api/intelligence-calculations"))
        return jsonResponse({
          source: "MLB Stats API",
          provenance: "calculated-from-verified-standings",
          freshness: "calculated",
          metrics: {
            projectedWins: 95.9,
            projectedLosses: 66.1,
            calculatedWarProxy: 51.2,
          },
        });
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<OverviewPage defaultTeamKey="sd" />);

    expect((await screen.findAllByText('42.4', {}, { timeout: 8000 })).length).toBeGreaterThanOrEqual(1);
    expect((await screen.findAllByText(/local cached/i, {}, { timeout: 8000 })).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('88.1%')).toBeInTheDocument();
    expect(screen.getAllByText('FanGraphs').length).toBeGreaterThan(0);
    expect(screen.getByTestId('playoff-odds-verification')).toHaveTextContent(/FanGraphs playoff odds · last verified/i);
    expect(screen.getByTestId('playoff-odds-verification')).toHaveTextContent(/provider updated Monday, August 17, 2026 11:50 PM ET/i);
  });

  it("keeps the visible sWAR trigger usable at mobile width and opens an unavailable source-detail drawer", async () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 375,
    });
    const fetchMock = vi.fn(async () => jsonResponse({}));
    vi.stubGlobal("fetch", fetchMock);
    try {
      render(<OverviewPage />);
      const trigger = await screen.findByTestId("open-team-swar-detail");
      expect(window.innerWidth).toBe(375);
      expect(trigger).toHaveAccessibleName("Open sWAR source detail");

    render(<OverviewPage defaultTeamKey="sd" />);

      fireEvent.click(
        screen.getByRole("button", { name: "Close sWAR source detail" })
      );
      expect(
        screen.queryByRole("dialog", { name: "sWAR source detail" })
      ).toBeNull();
    } finally {
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        value: originalWidth,
      });
    }
  });

  it("uses the independent published probability without requesting the retired model source", async () => {
    const fetchMock = vi.fn(async url => {
      if (String(url).includes("/api/playoffstatus-odds"))
        return jsonResponse({
          found: true,
          source: "PlayoffStatus",
          playoffOddsDisplay: ">99%",
          retrievedAt: "2026-08-18T08:14:49.217Z",
          lastVerifiedAt: "2026-08-18T08:14:49.217Z",
          freshness: "live",
        });
      if (String(url).includes("/api/intelligence-calculations"))
        return jsonResponse({
          source: "MLB Stats API",
          provenance: "calculated-from-verified-standings",
          freshness: "calculated",
          metrics: { projectedWins: 95.9, projectedLosses: 66.1 },
        });
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<OverviewPage defaultTeamKey="sd" />);

    expect(await screen.findByText('>99%')).toBeInTheDocument();
    const teamWarCell = screen.getAllByText('Team WAR')
      .map(el => el.closest('.skip-stat-strip-item'))
      .find(Boolean);
    expect(teamWarCell).toBeInTheDocument();
    expect(within(teamWarCell).getAllByText('Unavailable').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('51.7')).toBeNull();
    expect(screen.queryByText('WAR Proxy')).toBeNull();
    expect(fetch.mock.calls.some(([url]) => String(url).includes('/api/fangraphs-models'))).toBe(false);
  });

  it("retains verified MLB pace context without turning it into Team WAR or sWAR", async () => {
    const fetchMock = vi.fn(async url => {
      if (String(url).includes("/api/intelligence-calculations"))
        return jsonResponse({
          source: "MLB Stats API",
          provenance: "calculated-from-verified-standings",
          freshness: "calculated",
          metrics: {
            projectedWins: 95.9,
            projectedLosses: 66.1,
            pythagoreanProjectedWins: 91.2,
            pythagoreanProjectedLosses: 70.8,
            calculatedWarProxy: 51.2,
          },
        });
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<OverviewPage defaultTeamKey="sd" />);

    expect((await screen.findAllByText("Unavailable")).length).toBeGreaterThan(
      0
    );
    expect(screen.queryByText("51.2")).toBeNull();
    expect(screen.queryByText("WAR Proxy")).toBeNull();
    expect(screen.getByText("Pythag W")).toBeInTheDocument();
    expect(screen.getByText("Pythag L")).toBeInTheDocument();
    expect(screen.getAllByText("91.2").length).toBeGreaterThan(0);
    expect(screen.getAllByText("70.8").length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Playoff odds: Provider unavailable/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Team WAR: record estimate/i)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => isFanGraphsRequest(url))).toBe(
      false
    );
  });

  it("fills blank headline standings values from the verified backend official-standings response without requesting FanGraphs", async () => {
    const fetchMock = vi.fn(async url => {
      if (String(url).includes("/api/intelligence-calculations"))
        return jsonResponse({
          source: "MLB Stats API",
          provenance: "calculated-from-verified-standings",
          freshness: "calculated",
          metrics: {
            wins: 81,
            losses: 45,
            winPct: 0.643,
            runsScored: 700,
            runsAllowed: 600,
            runDifferential: 100,
            projectedWins: 104.1,
            projectedLosses: 57.9,
            pythagoreanProjectedWins: 92.4,
            pythagoreanProjectedLosses: 69.6,
            calculatedWarProxy: 44.4,
          },
        });
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<OverviewPage defaultTeamKey="sd" />);

    expect(await screen.findByText("81–45")).toBeInTheDocument();
    expect(screen.getByText("700")).toBeInTheDocument();
    expect(
      screen.getByTestId("calculated-standings-headline-note")
    ).toHaveTextContent(/verified, not projected/i);
    expect(fetchMock.mock.calls.some(([url]) => isFanGraphsRequest(url))).toBe(
      false
    );
  });
});
