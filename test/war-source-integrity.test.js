import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveOverviewTeamWar } from "../client/src/pages/OverviewPage.jsx";

const overview = readFileSync(
  resolve(process.cwd(), "client/src/pages/OverviewPage.jsx"),
  "utf8"
);
const prospectCard = readFileSync(
  resolve(process.cwd(), "client/src/components/ProspectCard.jsx"),
  "utf8"
);
const prospects = readFileSync(
  resolve(process.cwd(), "client/src/pages/ProspectsPage.jsx"),
  "utf8"
);
const knowledge = readFileSync(
  resolve(process.cwd(), "client/src/pages/KnowledgePage.jsx"),
  "utf8"
);
const intelligence = readFileSync(
  resolve(process.cwd(), "client/src/pages/OtherPages.jsx"),
  "utf8"
);

describe("WAR source-integrity contracts", () => {
  it("uses approved Team WAR snapshots and labels missing values unavailable", () => {
    expect(overview).toContain('"Approved Team WAR snapshot"');
    expect(overview).toContain('"Team WAR unavailable"');
    expect(overview).toMatch(
      /export function resolveOverviewTeamWar\(teamModelData, season = CURRENT_SEASON\)/
    );
    expect(overview).toMatch(
      /const teamWarResolution\s*=\s*resolveOverviewTeamWar\(\s*teamModelData,\s*CURRENT_SEASON\s*\);/
    );
    expect(overview).toMatch(
      /import \{ readServerSwar \} from ["']\.\.\/lib\/serverSwar\.js["'];/
    );
    expect(overview).toMatch(
      /return readServerSwar\(teamModelData\?\.swar, season\);/
    );
    expect(overview).toContain('data-testid="open-team-swar-detail"');
    expect(overview).not.toContain("estimateTeamWarFromRecord(team)");
    expect(overview).not.toContain("resolveBlendedWar");
    expect(overview).not.toContain("WAR Proxy");
    expect(overview).not.toContain("team-war-proxy-verification");
    expect(overview).not.toContain("metricConsensus");
    expect(overview).not.toContain("calculatedWarProxy");
  });

  it("does not display an unexposed consensus or derived Team WAR record as sWAR", () => {
    expect(
      resolveOverviewTeamWar(
        {
          season: 2026,
          metricConsensus: {
            value: 41.3,
            mode: "consensus-verified",
            metricId: "team_war",
          },
          skipTeamWarEstimate: { value: 39.2, status: "model-derived" },
        },
        2026
      )
    ).toMatchObject({ value: null, mode: "unavailable", sources: [] });
  });

  it("leaves Team WAR unavailable when there is no approved stored export", () => {
    expect(resolveOverviewTeamWar({ swar: null }, 2026)).toMatchObject({
      value: null,
      mode: "unavailable",
      sources: [],
    });
  });

  it("labels prospect WAR as a SKIP five-year estimate rather than a live player value", () => {
    expect(prospectCard).toContain("SKIP Five-Year Estimate");
    expect(prospectCard).toContain("not a live player WAR value");
    expect(prospects).toContain("Sort: 5-yr WAR estimate");
    expect(prospects).toContain("5-yr WAR est. · ETA");
    expect(knowledge).toContain(
      "internal five-year scouting estimates, not live player WAR values"
    );
  });

  it("labels trade net WAR as a fixed historical dataset", () => {
    expect(intelligence).toContain('badge="fixed historical netWAR"');
    expect(intelligence).toContain('label="Historical netWAR"');
    expect(intelligence).toContain("Fixed dataset of real trades");
  });
});
