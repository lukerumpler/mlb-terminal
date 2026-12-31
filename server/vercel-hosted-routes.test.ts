import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const hostedEndpoints = [
  ["api/war-snapshots.ts", "server/api/war-snapshots"],
  ["api/scheduled/refresh-savant.ts", "scheduledSavantRefresh"],
  [
    "api/scheduled/cleanup-cache-telemetry.ts",
    "scheduledCacheTelemetryCleanup",
  ],
  ["api/scheduled/ingest-mlb.ts", "scheduledIngestMlb"],
  ["api/scheduled/snapshot-stats.ts", "scheduledSnapshotStats"],
] as const;

describe("dedicated Vercel API entry points", () => {
  const vercelConfig = JSON.parse(
    readFileSync(resolve(process.cwd(), "vercel.json"), "utf8")
  ) as { functions: Record<string, { maxDuration?: number }> };

  it.each(hostedEndpoints)(
    "exposes %s as a Vercel function",
    (routeFile, handlerReference) => {
      const absolutePath = resolve(process.cwd(), routeFile);
      expect(existsSync(absolutePath)).toBe(true);
      expect(readFileSync(absolutePath, "utf8")).toContain(handlerReference);
      expect(vercelConfig.functions[routeFile]?.maxDuration).toBe(60);
    }
  );

  it("limits each scheduled function to POST", () => {
    for (const [routeFile] of hostedEndpoints.slice(1)) {
      const source = readFileSync(resolve(process.cwd(), routeFile), "utf8");
      expect(source).toContain('req.method !== "POST"');
      expect(source).toContain("res.status(405)");
    }
  });
});
