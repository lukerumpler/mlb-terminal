import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ readCacheHealth: vi.fn() }));

vi.mock("../cache-health", () => ({ readCacheHealth: mocks.readCacheHealth }));

import cacheHealthHandler from "./cache-health.js";

function createResponse() {
  const headers = new Map();
  return {
    headers,
    setHeader(name, value) {
      headers.set(name, value);
    },
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
}

describe("cache-health endpoint CORS", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("returns the configured production origin and Origin variance on a successful health response", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ALLOWED_ORIGIN", "https://www.lukerumpler.com,https://lukerumpler.com");
    mocks.readCacheHealth.mockResolvedValue({ refreshedAt: "2026-08-26T20:00:00.000Z", providers: [] });
    const res = createResponse();

    await cacheHealthHandler(
      { method: "GET", headers: { origin: "https://www.lukerumpler.com" } },
      res,
    );

    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://www.lukerumpler.com");
    expect(res.headers.get("Vary")).toBe("Origin");
    expect(res.headers.get("Access-Control-Allow-Methods")).toBe("GET, OPTIONS");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      refreshedAt: "2026-08-26T20:00:00.000Z",
      providers: [],
      source: "SKIP cache telemetry",
    });
  });
});
