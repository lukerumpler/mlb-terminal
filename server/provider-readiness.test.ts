import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  evaluateAuthorizedProviderReceipt,
  getFutureProviderReadiness,
} from "./provider-readiness";

const authorizedIntegration = {
  id: 7,
  providerKey: "trackman",
  enabled: true,
  authorizationState: "authorized" as const,
  contractVersion: "vendor-contract-v1",
  signatureAlgorithm: "hmac-sha256",
  signatureHeader: "x-vendor-signature",
  eventIdHeader: "x-vendor-event-id",
  secretEnvVar: "TEST_TRACKMAN_SECRET",
  maxPayloadBytes: 2048,
};

describe("provider readiness contract", () => {
  it("lists every future provider as not authorized and never claims live data by default", () => {
    const rows = getFutureProviderReadiness();
    expect(rows.map(row => row.providerKey)).toEqual([
      "bats",
      "trackman",
      "rapsodo",
      "hawkeye",
      "club-mlb",
    ]);
    expect(rows.every(row => row.status === "not-authorized" && row.liveData === false)).toBe(true);
  });

  it("fails closed before a provider has authorized and enabled ingestion", () => {
    const result = evaluateAuthorizedProviderReceipt({
      integration: { ...authorizedIntegration, enabled: false },
      headers: {},
      rawBody: Buffer.from("{}"),
    });
    expect(result).toMatchObject({
      accepted: false,
      statusCode: 503,
      code: "PROVIDER_NOT_AUTHORIZED",
    });
  });

  it("requires a valid HMAC signature and uses the vendor event id for idempotency", () => {
    const body = Buffer.from('{"contract":"test-only"}');
    const signature = createHmac("sha256", "test-secret").update(body).digest("hex");
    const result = evaluateAuthorizedProviderReceipt({
      integration: authorizedIntegration,
      headers: {
        "x-vendor-signature": `sha256=${signature}`,
        "x-vendor-event-id": "event-001",
        "x-skip-event-type": "provider-defined-event",
      },
      rawBody: body,
      contentType: "application/json",
      getSecret: () => "test-secret",
    });
    expect(result).toMatchObject({
      accepted: true,
      candidate: {
        providerIntegrationId: 7,
        idempotencyKey: "event:event-001",
        providerEventId: "event-001",
        eventType: "provider-defined-event",
        contractVersion: "vendor-contract-v1",
        contentType: "application/json",
      },
    });
  });

  it("rejects a signature mismatch without exposing the supplied event data", () => {
    const result = evaluateAuthorizedProviderReceipt({
      integration: authorizedIntegration,
      headers: { "x-vendor-signature": "sha256=not-a-valid-signature" },
      rawBody: Buffer.from("{}"),
      getSecret: () => "test-secret",
    });
    expect(result).toMatchObject({ accepted: false, statusCode: 401, code: "INVALID_PROVIDER_SIGNATURE" });
  });
});
