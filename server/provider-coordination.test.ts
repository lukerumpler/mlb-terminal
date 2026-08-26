import { afterEach, describe, expect, it, vi } from "vitest";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("./db.js", () => ({ getDb }));

import { acquireProviderLease, providerLeaseKey, runWithProviderLease } from "./provider-coordination";

describe("durable provider coordination", () => {
  afterEach(() => {
    getDb.mockReset();
  });

  it("creates stable provider-and-scope keys", () => {
    expect(providerLeaseKey(" Baseball Savant ", "Scheduled-Warm:2026")).toBe(
      "baseball savant:scheduled-warm:2026"
    );
  });

  it("skips work when another instance owns the active provider lease", async () => {
    const work = vi.fn();
    const result = await runWithProviderLease(
      { provider: "Baseball Savant", scope: "scheduled-warm:2026" },
      work,
      async () => ({ acquired: false, coordinated: true, reason: "lease-held", release: async () => undefined })
    );

    expect(result).toEqual({ executed: false, coordination: "lease-held" });
    expect(work).not.toHaveBeenCalled();
  });

  it("releases an acquired lease after successful work", async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const result = await runWithProviderLease(
      { provider: "Baseball Savant", scope: "scheduled-warm:2026" },
      async () => "warmed",
      async () => ({ acquired: true, coordinated: true, reason: "acquired", release })
    );

    expect(result).toEqual({ executed: true, coordination: "acquired", value: "warmed" });
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("falls back to in-process safeguards when a lease database operation fails", async () => {
    getDb.mockResolvedValue({ execute: vi.fn().mockRejectedValue(new Error("database temporarily unavailable")) });

    const lease = await acquireProviderLease({ provider: "Baseball Savant", scope: "cache-miss:test" });

    expect(lease.acquired).toBe(true);
    expect(lease.coordinated).toBe(false);
    expect(lease.reason).toBe("database-unavailable");
  });
});
