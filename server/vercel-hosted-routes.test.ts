import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const hostedEndpoints = [
  ["/api/war-snapshots", "server/api/war-snapshots"],
  ["/api/scheduled/refresh-savant", "scheduledSavantRefresh"],
  ["/api/scheduled/cleanup-cache-telemetry", "scheduledCacheTelemetryCleanup"],
  ["/api/scheduled/ingest-mlb", "scheduledIngestMlb"],
  ["/api/scheduled/snapshot-stats", "scheduledSnapshotStats"],
] as const;

const catchAllSource = readFileSync(
  resolve(process.cwd(), "api/[...path].ts"),
  "utf8"
);
const vercelConfig = JSON.parse(
  readFileSync(resolve(process.cwd(), "vercel.json"), "utf8")
) as { functions: Record<string, { maxDuration?: number }> };

describe("Vercel catch-all route registrations", () => {
  it.each(hostedEndpoints)(
    "maps %s to its server handler",
    (path, handlerReference) => {
      expect(catchAllSource).toContain(`"${path}"`);
      expect(catchAllSource).toContain(handlerReference);
    }
  );

  it("keeps scheduled refresh routes POST-only", () => {
    expect(catchAllSource).toContain('req.method !== "POST"');
    expect(catchAllSource).toContain("res.status(405)");
  });

  it("uses the existing catch-all function instead of adding deployment functions", () => {
    expect(vercelConfig.functions["api/[...path].ts"]?.maxDuration).toBe(60);
    for (const [path] of hostedEndpoints) {
      expect(vercelConfig.functions[`api${path.slice(4)}.ts`]).toBeUndefined();
    }
  });
});
