import type { Request, Response } from "express";
import {
  createAuthorizedFeedReceipt,
  getAuthorizedProviderIntegrationByKey,
  getAuthorizedFeedReceiptByIdempotency,
} from "../db";
import { storagePut } from "../storage";
import { evaluateAuthorizedProviderReceipt, type ProviderReceiverConfig } from "../provider-readiness";

function toReceiverConfig(record: Awaited<ReturnType<typeof getAuthorizedProviderIntegrationByKey>>): ProviderReceiverConfig | null {
  if (!record) return null;
  return {
    id: record.id,
    providerKey: record.providerKey,
    enabled: record.enabled,
    authorizationState: record.authorizationState,
    contractVersion: record.contractVersion,
    signatureAlgorithm: record.signatureAlgorithm,
    signatureHeader: record.signatureHeader,
    eventIdHeader: record.eventIdHeader,
    secretEnvVar: record.secretEnvVar,
    maxPayloadBytes: record.maxPayloadBytes,
  };
}

function requestBodyAsBuffer(body: unknown) {
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  return Buffer.alloc(0);
}

export function createAuthorizedFeedReceiver(dependencies: {
  findIntegration?: typeof getAuthorizedProviderIntegrationByKey;
  findReceipt?: typeof getAuthorizedFeedReceiptByIdempotency;
  persistReceipt?: typeof createAuthorizedFeedReceipt;
  storePayload?: typeof storagePut;
} = {}) {
  const findIntegration = dependencies.findIntegration || getAuthorizedProviderIntegrationByKey;
  const findReceipt = dependencies.findReceipt || getAuthorizedFeedReceiptByIdempotency;
  const persistReceipt = dependencies.persistReceipt || createAuthorizedFeedReceipt;
  const storePayload = dependencies.storePayload || storagePut;

  return async function authorizedFeedReceiver(req: Request, res: Response) {
    const providerKey = String(req.params.providerKey || "").trim().toLowerCase();
    let integration: ProviderReceiverConfig | null;
    try {
      integration = toReceiverConfig(await findIntegration(providerKey));
    } catch (error) {
      console.error("[authorized-feed-receiver] provider configuration lookup failed", error);
      return res.status(503).json({ ok: false, code: "PROVIDER_CONFIGURATION_UNAVAILABLE" });
    }
    const rawBody = requestBodyAsBuffer(req.body);
    const evaluation = evaluateAuthorizedProviderReceipt({
      integration,
      headers: req.headers,
      rawBody,
      contentType: req.get("content-type") || undefined,
    });
    if (!evaluation.accepted) {
      return res.status(evaluation.statusCode).json({ ok: false, code: evaluation.code });
    }

    const existing = await findReceipt(evaluation.candidate.providerIntegrationId, evaluation.candidate.idempotencyKey);
    if (existing) {
      return res.status(202).json({ ok: true, queued: false, duplicate: true, receiptId: existing.id });
    }

    try {
      const payload = await storePayload(
        `authorized-feed-receipts/${evaluation.candidate.providerKey}/${evaluation.candidate.payloadSha256}.json`,
        rawBody,
        evaluation.candidate.contentType || "application/octet-stream"
      );
      const result = await persistReceipt({
        ...evaluation.candidate,
        payloadStorageKey: payload.key,
        processingStatus: "pending_normalization",
      });
      return res.status(202).json({ ok: true, queued: !result.duplicate, duplicate: result.duplicate, receiptId: result.receipt.id });
    } catch (error) {
      console.error("[authorized-feed-receiver] failed to record approved provider event", error);
      return res.status(503).json({ ok: false, code: "RECEIPT_TEMPORARILY_UNAVAILABLE" });
    }
  };
}

export const authorizedFeedReceiver = createAuthorizedFeedReceiver();
