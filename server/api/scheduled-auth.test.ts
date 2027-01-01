import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authenticateRequest } = vi.hoisted(() => ({
  authenticateRequest: vi.fn(),
}));
vi.mock("../_core/sdk", () => ({ sdk: { authenticateRequest } }));

import { isAuthorizedScheduledRequest } from "./scheduled-auth";

const originalCronSecret = process.env.CRON_SECRET;

function request(authorization?: string) {
  return { headers: authorization ? { authorization } : {} } as never;
}

describe("scheduled request authorization", () => {
  beforeEach(() => {
    delete process.env.CRON_SECRET;
    authenticateRequest.mockReset();
  });

  afterEach(() => {
    if (originalCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalCronSecret;
  });

  it("accepts Vercel's Bearer CRON_SECRET without requiring a Manus task UID", async () => {
    process.env.CRON_SECRET = "test-cron-secret";
    authenticateRequest.mockRejectedValue(new Error("no Manus session"));

    await expect(
      isAuthorizedScheduledRequest(request("Bearer test-cron-secret"), {
        requireTaskUid: true,
      })
    ).resolves.toBe(true);
    expect(authenticateRequest).not.toHaveBeenCalled();
  });

  it("rejects a wrong Bearer secret when the request is not a Manus cron", async () => {
    process.env.CRON_SECRET = "test-cron-secret";
    authenticateRequest.mockResolvedValue({ isCron: false });

    await expect(
      isAuthorizedScheduledRequest(request("Bearer wrong-secret"))
    ).resolves.toBe(false);
    expect(authenticateRequest).toHaveBeenCalledTimes(1);
  });

  it("continues to accept a trusted Manus cron session when no Vercel secret is set", async () => {
    authenticateRequest.mockResolvedValue({
      isCron: true,
      taskUid: "heartbeat-1",
    });

    await expect(isAuthorizedScheduledRequest(request())).resolves.toBe(true);
  });

  it("keeps the legacy cleanup task-UID requirement for Manus Heartbeat", async () => {
    authenticateRequest.mockResolvedValue({ isCron: true });

    await expect(
      isAuthorizedScheduledRequest(request(), { requireTaskUid: true })
    ).resolves.toBe(false);
  });

  it("returns false for missing or invalid caller credentials instead of running work", async () => {
    authenticateRequest.mockRejectedValue(new Error("invalid session"));

    await expect(isAuthorizedScheduledRequest(request())).resolves.toBe(false);
  });
});
