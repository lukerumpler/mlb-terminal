import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const scheduledEndpoints = [
  [
    "/api/scheduled/refresh-savant",
    "api/scheduled/refresh-savant.ts",
    "scheduledSavantRefresh",
    "scheduled-savant-refresh",
  ],
  [
    "/api/scheduled/cleanup-cache-telemetry",
    "api/scheduled/cleanup-cache-telemetry.ts",
    "scheduledCacheTelemetryCleanup",
    "scheduled-cache-telemetry-cleanup",
  ],
  [
    "/api/scheduled/ingest-mlb",
    "api/scheduled/ingest-mlb.ts",
    "scheduledIngestMlb",
    "scheduled-ingest-mlb",
  ],
  [
    "/api/scheduled/snapshot-stats",
    "api/scheduled/snapshot-stats.ts",
    "scheduledSnapshotStats",
    "scheduled-snapshot-stats",
  ],
] as const;

const catchAllSource = readFileSync(
  resolve(process.cwd(), "api/[...path].ts"),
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
    "%s has a dedicated POST-only Vercel function with server files included",
    (_path, functionFile, handlerReference, moduleName) => {
      const source = readFileSync(resolve(process.cwd(), functionFile), "utf8");
      expect(source).toContain(handlerReference);
      expect(source).toContain(`from "../../server/api/${moduleName}.js"`);
      expect(source).toContain('req.method !== "POST"');
      expect(source).toContain("res.status(405)");

      const config = vercelConfig.functions[functionFile];
      expect(config?.maxDuration).toBe(60);
      expect(config?.includeFiles).toContain("server/db.ts");
      expect(config?.includeFiles).toContain("server/mlb-warehouse/**");
      expect(config?.includeFiles).toContain("drizzle/**");
      expect(config?.includeFiles?.length).toBeLessThanOrEqual(256);
    }
  );

  it("keeps the existing catch-all function for other secondary routes", () => {
    expect(vercelConfig.functions["api/[...path].ts"]?.maxDuration).toBe(60);
    expect(catchAllSource).toContain("legacyHandlerLoaders");
  });
});
