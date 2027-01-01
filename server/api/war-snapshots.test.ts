import { afterEach, describe, expect, it, vi } from "vitest";
import handler from "./war-snapshots";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("WAR snapshot route", () => {
  it("does not accept exports when the connector is not explicitly enabled", async () => {
    vi.stubEnv("WAR_EXPORT_PROVIDER", "fangraphs");
    vi.stubEnv("WAR_EXPORT_AUTHORIZATION_STATE", "authorized");
    vi.stubEnv("WAR_EXPORT_ENABLED", "false");
    vi.stubEnv("WAR_EXPORT_SOURCE_URL", "https://approved.example/export.csv");
    vi.stubEnv("WAR_EXPORT_SOURCE_VERSION", "2026-10-23");
    vi.stubEnv("WAR_EXPORT_INGEST_TOKEN", "test-token");
    const response = {
      statusCode: 200,
      body: undefined as unknown,
      status(code: number) {
        response.statusCode = code;
        return response;
      },
      json(body: unknown) {
        response.body = body;
        return response;
      },
    };

    await handler(
      {
        method: "POST",
        headers: { "x-war-ingest-token": "test-token" },
        body: {},
      },
      response
    );

    expect(response.statusCode).toBe(503);
    expect(response.body).toMatchObject({
      error: "WAR export connector is not authorized and enabled",
    });
  });
});
