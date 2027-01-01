import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const scheduledEndpoints = [
  ["refresh-savant", "scheduledSavantRefresh", "scheduled-savant-refresh"],
  [
    "cleanup-cache-telemetry",
    "scheduledCacheTelemetryCleanup",
    "scheduled-cache-telemetry-cleanup",
  ],
  ["ingest-mlb", "scheduledIngestMlb", "scheduled-ingest-mlb"],
  ["snapshot-stats", "scheduledSnapshotStats", "scheduled-snapshot-stats"],
  ["daily-uptime-monitor", "scheduledDailyUptimeMonitor", "uptime-monitor"],
] as const;

const catchAllSource = readFileSync(
  resolve(process.cwd(), "api/[...path].ts"),
  "utf8"
);
const scheduledRouteSource = readFileSync(
  resolve(process.cwd(), "api/scheduled/[task].ts"),
  "utf8"
);
const vercelConfig = JSON.parse(
  readFileSync(resolve(process.cwd(), "vercel.json"), "utf8")
) as {
  functions: Record<string, { maxDuration?: number; includeFiles?: string }>;
};

describe("Vercel hosted routes", () => {
  it("maps the WAR snapshot endpoint through the catch-all with its runtime files", () => {
    expect(catchAllSource).toContain('"/api/war-snapshots"');
    expect(catchAllSource).toContain(
      'import("../server/api/war-snapshots.js")'
    );
    const config = vercelConfig.functions["api/[...path].ts"];
    expect(config?.includeFiles).toContain("server/data-foundation/**");
  });

  it.each(scheduledEndpoints)(
    "/api/scheduled/%s dispatches to the intended handler",
    (taskName, handlerReference, moduleName) => {
      expect(scheduledRouteSource).toContain(`"${taskName}":`);
      expect(scheduledRouteSource).toContain(handlerReference);
      expect(scheduledRouteSource).toContain(
        `from "../../server/api/${moduleName}.js"`
      );
    }
  );

  it("rejects non-POST requests before dispatching any scheduled task", () => {
    expect(scheduledRouteSource).toContain('req.method !== "POST"');
    expect(scheduledRouteSource).toContain('res.setHeader("Allow", "POST")');
    expect(scheduledRouteSource).toContain("res.status(405)");
  });

  it("uses one configured scheduled function instead of one function per URL", () => {
    const functionFile = "api/scheduled/[task].ts";
    const config = vercelConfig.functions[functionFile];
    expect(config?.maxDuration).toBe(60);
    expect(config?.includeFiles).toContain("server/db.ts");
    expect(config?.includeFiles).toContain("server/_core/**");
    expect(config?.includeFiles).toContain("server/mlb-warehouse/**");
    expect(config?.includeFiles).toContain("server/data/lahman/**");
    expect(config?.includeFiles).toContain("drizzle/**");
    expect(config?.includeFiles?.length).toBeLessThanOrEqual(256);

    for (const [taskName] of scheduledEndpoints) {
      expect(
        vercelConfig.functions[`api/scheduled/${taskName}.ts`]
      ).toBeUndefined();
    }
  });

  it("keeps the existing catch-all function for other secondary routes", () => {
    expect(vercelConfig.functions["api/[...path].ts"]?.maxDuration).toBe(60);
    expect(catchAllSource).toContain("legacyHandlerLoaders");
  });
});
