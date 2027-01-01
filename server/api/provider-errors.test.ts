import { describe, expect, it } from "vitest";
import {
  PROVIDER_REASON,
  providerError,
  upstreamMetadata,
  upstreamMetadataFromError,
  upstreamMetadataFromSettled,
} from "./provider-errors.js";

describe("provider error diagnostics", () => {
  it("exposes stable reason constants", () => {
    expect(PROVIDER_REASON).toEqual({
      RETRY_GATED: "retry-gated",
      COOLDOWN: "cooldown",
      PROVIDER_BLOCKED: "provider-blocked",
      PROVIDER_ERROR: "provider-error",
      RATE_LIMITED: "rate-limited",
    });
  });

  it("normalizes an HTTP upstream result", () => {
    expect(
      upstreamMetadata({
        source: "fanGraphs-playoff-odds",
        url: "https://example.test/odds",
        status: 403,
        blocked: true,
      })
    ).toEqual({
      source: "fanGraphs-playoff-odds",
      url: "https://example.test/odds",
      status: 403,
      blocked: true,
      errorType: "http",
    });
  });

  it("normalizes timeout and network errors without inventing an HTTP status", () => {
    const timeout = Object.assign(new Error("request timed out"), {
      name: "AbortError",
    });
    expect(
      upstreamMetadataFromError(timeout, { source: "fanGraphs-depth-charts" })
    ).toMatchObject({
      source: "fanGraphs-depth-charts",
      status: null,
      blocked: false,
      errorType: "timeout",
    });

    expect(
      upstreamMetadataFromError(new Error("DNS failure"), {
        source: "baseballReference-team-war",
      })
    ).toMatchObject({
      source: "baseballReference-team-war",
      status: null,
      blocked: false,
      errorType: "network",
    });
  });

  it("normalizes fulfilled and rejected settled results", () => {
    expect(
      upstreamMetadataFromSettled(
        { status: "fulfilled", value: "<html>" },
        { source: "fanGraphs-batting", url: "https://example.test/bat" }
      )
    ).toMatchObject({ status: 200, errorType: "http", blocked: false });

    const error = Object.assign(new Error("upstream 500"), { status: 500 });
    expect(
      upstreamMetadataFromSettled(
        { status: "rejected", reason: error },
        { source: "fanGraphs-pitching", url: "https://example.test/pit" }
      )
    ).toMatchObject({ status: 500, errorType: "http", blocked: false });
  });

  it("creates an additive provider error with retry metadata", () => {
    const error = providerError(
      PROVIDER_REASON.RETRY_GATED,
      "refresh already attempted",
      {
        status: 429,
        retryAfterSeconds: 123,
        upstream: [
          upstreamMetadata({ source: "fanGraphs-batting", status: 503 }),
        ],
      }
    );

    expect(error.message).toBe("refresh already attempted");
    expect(error.reason).toBe("retry-gated");
    expect(error.status).toBe(429);
    expect(error.retryAfterSeconds).toBe(123);
    expect(error.upstream).toEqual([
      expect.objectContaining({ source: "fanGraphs-batting", status: 503 }),
    ]);
  });
});
