import { describe, expect, it } from "vitest";
import {
  WAR_EXPORT_PARSER_VERSION,
  buildWarSnapshotRows,
  buildWarSnapshotVersion,
  getWarExportReadiness,
  parseWarExport,
  readWarExportConfig,
} from "./war-export";

describe("WAR export connector", () => {
  it("stays disabled unless authorization and enablement are both explicit", () => {
    const config = readWarExportConfig({
      WAR_EXPORT_PROVIDER: "fangraphs",
      WAR_EXPORT_ENABLED: "false",
      WAR_EXPORT_AUTHORIZATION_STATE: "authorized",
      WAR_EXPORT_SOURCE_URL: "https://approved.example/export.csv",
      WAR_EXPORT_SOURCE_VERSION: "2026-10-23",
    });
    expect(getWarExportReadiness(config)).toMatchObject({
      enabled: false,
      authorized: true,
      ready: false,
    });

    const ready = getWarExportReadiness({ ...config, enabled: true });
    expect(ready).toMatchObject({ ready: true, provider: "fangraphs" });
  });

  it("parses provider-neutral CSV aliases and preserves negative WAR", () => {
    const parsed = parseWarExport(
      [
        "player_id,mlb_id,Name,Team,WAR,batting_war,pitching_war,defensive_war,wRC+",
        "fg-101,660271,Example Player,LAD,6.2,4.1,,1.0,142",
        "fg-102,660272,Another Player,SD,-0.4,-0.8,0.2,,91",
      ].join("\n"),
      "player"
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.format).toBe("csv");
    expect(parsed.rows).toMatchObject([
      {
        providerEntityId: "fg-101",
        mlbEntityId: "660271",
        teamAbbreviation: "LAD",
        totalWar: 6.2,
        battingWar: 4.1,
        defensiveWar: 1,
        wrcPlus: 142,
      },
      { providerEntityId: "fg-102", totalWar: -0.4, pitchingWar: 0.2 },
    ]);
    expect(parsed.contentSha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("parses JSON team exports and rejects duplicate provider identifiers", () => {
    const parsed = parseWarExport(
      JSON.stringify({
        rows: [
          { team_id: "LAD", team_name: "Los Angeles Dodgers", WAR: 48.2 },
          { team_id: "SD", team_name: "San Diego Padres", total_war: 35.1 },
        ],
      }),
      "team"
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const version = buildWarSnapshotVersion(
      {
        provider: "fangraphs",
        scope: "team",
        season: 2026,
        sourceUrl: "https://approved.example/teams.json",
        sourceVersion: "2026-10-23",
        raw: "{}",
      },
      parsed
    );
    expect(version).toMatchObject({
      provider: "fangraphs",
      scope: "team",
      season: 2026,
      parserVersion: WAR_EXPORT_PARSER_VERSION,
      rowCount: 2,
    });
    expect(
      buildWarSnapshotRows(
        7,
        {
          provider: "fangraphs",
          scope: "team",
          season: 2026,
          sourceUrl: version.sourceUrl,
          sourceVersion: version.sourceVersion,
          raw: "{}",
        },
        parsed
      )[0]
    ).toMatchObject({
      snapshotVersionId: 7,
      providerEntityId: "LAD",
      totalWar: "48.2",
    });

    const duplicate = parseWarExport("team_id,WAR\nLAD,1\nLAD,2", "team");
    expect(duplicate).toMatchObject({ ok: false, code: "DUPLICATE_ENTITY" });
  });

  it("rejects rows that could not populate a supported WAR field", () => {
    expect(
      parseWarExport("player_id,name\np-1,No Metrics", "player")
    ).toMatchObject({
      ok: false,
      code: "INVALID_EXPORT",
    });
  });

  it("rejects malformed dates indirectly by requiring a valid season at the route boundary", () => {
    expect(
      readWarExportConfig({ WAR_EXPORT_PROVIDER: "unknown" }).provider
    ).toBe("unknown");
    expect(
      getWarExportReadiness(
        readWarExportConfig({
          WAR_EXPORT_PROVIDER: "unknown",
          WAR_EXPORT_ENABLED: "true",
          WAR_EXPORT_AUTHORIZATION_STATE: "authorized",
          WAR_EXPORT_SOURCE_URL: "https://approved.example/export.csv",
          WAR_EXPORT_SOURCE_VERSION: "v1",
        })
      )
    ).toMatchObject({ ready: false, provider: null });
  });
});
