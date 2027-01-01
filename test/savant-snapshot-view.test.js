import { describe, expect, it, vi } from "vitest";
import { resolveTeamSavantSnapshot } from "../client/src/pages/OverviewPage.jsx";

describe("active Team Savant snapshot resolver", () => {
  it("returns a fresh cached snapshot without making provider requests", async () => {
    const now = 1_000_000;
    const snapshot = {
      exitVelocityRows: [{ launch_speed: 97.2 }],
      battedBallRows: [{ launch_speed: 97.2, xwoba: 0.351 }],
      pitchRows: [{ pitch_type: "FF", release_speed: 95.1 }],
    };
    const getTeamExitVelocityFn = vi.fn();
    const getTeamBattedBallsFn = vi.fn();

    const result = await resolveTeamSavantSnapshot({
      teamAbbr: "SD",
      season: 2026,
      cached: { updatedAt: now - 1_000, data: snapshot },
      now,
      getTeamExitVelocityFn,
      getTeamBattedBallsFn,
    });

    expect(result).toMatchObject({
      snapshot,
      source: "Baseball Savant Statcast Search · cached verified roster rollup",
      cacheHit: true,
    });
    expect(getTeamExitVelocityFn).not.toHaveBeenCalled();
    expect(getTeamBattedBallsFn).not.toHaveBeenCalled();
  });

  it("prefers verified direct team rows and saves the resolved snapshot", async () => {
    const exitVelocityRows = [{ launch_speed: 97.2 }];
    const battedBallRows = [{ launch_speed: 97.2, xwoba: 0.351 }];
    const pitchRows = [{ pitch_type: "FF", release_speed: 95.1 }];
    const saveCacheFn = vi.fn();
    const result = await resolveTeamSavantSnapshot({
      teamAbbr: "SD",
      season: 2026,
      now: 2_000_000,
      getTeamExitVelocityFn: vi.fn().mockResolvedValue(exitVelocityRows),
      getTeamBattedBallsFn: vi.fn().mockResolvedValue(battedBallRows),
      getPitcherPitchesFn: vi.fn().mockResolvedValue(pitchRows),
      pitchers: [{ id: 605483 }],
      saveCacheFn,
    });

    expect(result).toMatchObject({
      snapshot: { exitVelocityRows, battedBallRows, pitchRows },
      source:
        "Baseball Savant Statcast Search · verified team batted-ball query",
      cacheHit: false,
    });
    expect(saveCacheFn).toHaveBeenCalledWith("SD", 2026, result.snapshot);
  });

  it("falls back to the verified roster contact rows when direct team rows are unavailable", async () => {
    const contactRows = [{ launch_speed: 91.8, xwoba: 0.322 }];
    const pitchRows = [{ pitch_type: "SL", release_speed: 84.7 }];
    const result = await resolveTeamSavantSnapshot({
      teamAbbr: "SF",
      season: 2026,
      now: 3_000_000,
      hitters: [{ id: 518692 }],
      pitchers: [{ id: 605483 }],
      getTeamExitVelocityFn: vi.fn().mockResolvedValue(null),
      getTeamBattedBallsFn: vi.fn().mockResolvedValue([]),
      getPlayerContactPointsFn: vi.fn().mockResolvedValue(contactRows),
      getPitcherPitchesFn: vi.fn().mockResolvedValue(pitchRows),
    });

    expect(result).toMatchObject({
      snapshot: {
        exitVelocityRows: contactRows,
        battedBallRows: contactRows,
        pitchRows,
      },
      source: "Baseball Savant Statcast Search · verified roster rollup",
      cacheHit: false,
    });
  });
});
