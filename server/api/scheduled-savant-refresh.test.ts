import { beforeEach, describe, expect, it, vi } from "vitest";
import { currentMlbSeason } from "../mlb-warehouse/ingest";

const { authenticateRequest, warmSavantCache } = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
  warmSavantCache: vi.fn(),
}));
const { runWithProviderLease } = vi.hoisted(() => ({ runWithProviderLease: vi.fn() }));

vi.mock("../_core/sdk", () => ({ sdk: { authenticateRequest } }));
vi.mock("./savant.js", () => ({ warmSavantCache }));
vi.mock("../provider-coordination", () => ({ runWithProviderLease }));

import { scheduledSavantRefresh } from "./scheduled-savant-refresh";

function response() {
  const payload = { statusCode: 200, body: null as unknown };
  return {
    payload,
    status(code: number) {
      payload.statusCode = code;
      return this;
    },
    json(body: unknown) {
      payload.body = body;
      return this;
    },
  };
}

describe("scheduled Savant refresh", () => {
  beforeEach(() => {
    authenticateRequest.mockReset();
    warmSavantCache.mockReset();
    runWithProviderLease.mockReset();
  });

  it("rejects non-cron callers without warming a provider cache", async () => {
    authenticateRequest.mockResolvedValue({ isCron: false });
    const res = response();

    await scheduledSavantRefresh({} as never, res as never);

    expect(res.payload.statusCode).toBe(403);
    expect(warmSavantCache).not.toHaveBeenCalled();
    expect(runWithProviderLease).not.toHaveBeenCalled();
  });

  it("warms the current Savant cache once for a trusted scheduled caller", async () => {
    authenticateRequest.mockResolvedValue({ isCron: true, taskUid: "savant-daily" });
    warmSavantCache.mockResolvedValue(undefined);
    runWithProviderLease.mockImplementation(async (_options: unknown, work: () => Promise<void>) => ({
      executed: true,
      coordination: "acquired",
      value: await work(),
    }));
    const res = response();

    await scheduledSavantRefresh({} as never, res as never);

    expect(warmSavantCache).toHaveBeenCalledTimes(1);
    // The season follows the calendar (January is still last season) instead of a hardcoded year.
    expect(warmSavantCache).toHaveBeenCalledWith(String(currentMlbSeason()));
    expect(res.payload.statusCode).toBe(200);
    expect(res.payload.body).toEqual({ ok: true, refreshed: "savant", policy: "nightly-utc", coordination: "acquired" });
  });

  it("returns a retryable error when the scheduled provider warm-up fails", async () => {
    authenticateRequest.mockResolvedValue({ isCron: true, taskUid: "savant-daily" });
    warmSavantCache.mockRejectedValue(new Error("provider unavailable"));
    runWithProviderLease.mockImplementation(async (_options: unknown, work: () => Promise<void>) => ({
      executed: true,
      coordination: "acquired",
      value: await work(),
    }));
    const res = response();

    await scheduledSavantRefresh({} as never, res as never);

    expect(res.payload.statusCode).toBe(500);
    expect(res.payload.body).toEqual(expect.objectContaining({ error: "provider unavailable" }));
  });

  it("does not duplicate an in-flight provider warm-up owned by another instance", async () => {
    authenticateRequest.mockResolvedValue({ isCron: true, taskUid: "savant-daily" });
    runWithProviderLease.mockResolvedValue({ executed: false, coordination: "lease-held" });
    const res = response();

    await scheduledSavantRefresh({} as never, res as never);

    expect(res.payload.statusCode).toBe(202);
    expect(warmSavantCache).not.toHaveBeenCalled();
    expect(res.payload.body).toEqual({ ok: true, refreshed: false, reason: "lease-held", policy: "nightly-utc" });
  });
});
