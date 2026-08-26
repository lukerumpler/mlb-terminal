import { describe, expect, it, vi } from "vitest";
import { providerLeaseKey, runWithProviderLease } from "./provider-coordination";

describe("durable provider coordination", () => {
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
});
