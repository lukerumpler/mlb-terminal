import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createAuthorizedFeedReceiver } from "./authorized-feed-receiver";

function responseRecorder() {
  const result = { statusCode: 200, body: undefined as unknown };
  const res = {
    status(code: number) {
      result.statusCode = code;
      return this;
    },
    json(body: unknown) {
      result.body = body;
      return this;
    },
  };
  return { result, res };
}

const integration = {
  id: 4,
  providerKey: "trackman",
  displayName: "TrackMan",
  transport: "webhook" as const,
  authorizationState: "authorized" as const,
  enabled: true,
  contractVersion: "test-contract",
  signatureAlgorithm: "hmac-sha256",
  signatureHeader: "x-vendor-signature",
  eventIdHeader: "x-vendor-event-id",
  secretEnvVar: "TEST_TRACKMAN_RECEIVER_SECRET",
  maxPayloadBytes: 2048,
  activatedAt: null,
  lastReceivedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("authorized feed receiver", () => {
  it("returns a safe unavailable status without storage when no integration is authorized", async () => {
    const receive = createAuthorizedFeedReceiver({
      findIntegration: async () => undefined,
      findReceipt: async () => undefined,
      persistReceipt: async () => {
        throw new Error("should not persist");
      },
      storePayload: async () => {
        throw new Error("should not store");
      },
    });
    const { result, res } = responseRecorder();
    await receive({ params: { providerKey: "trackman" }, headers: {}, body: Buffer.from("{}"), get: () => "application/json" } as never, res as never);
    expect(result).toEqual({ statusCode: 503, body: { ok: false, code: "PROVIDER_NOT_AUTHORIZED" } });
  });

  it("acknowledges a known duplicate without storing raw payload a second time", async () => {
    const body = Buffer.from('{"test":"receipt"}');
    const priorSecret = process.env.TEST_TRACKMAN_RECEIVER_SECRET;
    process.env.TEST_TRACKMAN_RECEIVER_SECRET = "receiver-secret";
    const signature = createHmac("sha256", "receiver-secret").update(body).digest("hex");
    const receive = createAuthorizedFeedReceiver({
      findIntegration: async () => integration,
      findReceipt: async () => ({ id: 91 } as never),
      persistReceipt: async () => {
        throw new Error("should not persist duplicate");
      },
      storePayload: async () => {
        throw new Error("should not store duplicate");
      },
    });
    const { result, res } = responseRecorder();
    await receive({
      params: { providerKey: "trackman" },
      headers: { "x-vendor-signature": signature, "x-vendor-event-id": "evt-42" },
      body,
      get: () => "application/json",
    } as never, res as never);
    if (priorSecret === undefined) delete process.env.TEST_TRACKMAN_RECEIVER_SECRET;
    else process.env.TEST_TRACKMAN_RECEIVER_SECRET = priorSecret;
    expect(result).toEqual({ statusCode: 202, body: { ok: true, queued: false, duplicate: true, receiptId: 91 } });
  });
});
