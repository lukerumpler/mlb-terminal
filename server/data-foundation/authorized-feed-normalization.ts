export type CanonicalMeasurement = {
  metricFamily: string;
  metricKey: string;
  value: number;
  unit: string;
  sourceField: string;
  qualityState?: string | null;
  observedAt?: string | Date | null;
};

export type CanonicalTrackingEnvelope = {
  providerIntegrationId: number;
  sourceReceiptId: number;
  contractVersion?: string | null;
  session: {
    providerSessionId: string;
    sessionType?: string | null;
    locationLabel?: string | null;
    deviceIdentifier?: string | null;
    startedAt?: string | Date | null;
    endedAt?: string | Date | null;
  };
  participants?: Array<{
    providerParticipantId: string;
    role?: string | null;
    exactMlbId?: string | null;
  }>;
  events: Array<{
    providerEventId: string;
    eventCategory: string;
    observedAt?: string | Date | null;
    measurements: CanonicalMeasurement[];
  }>;
};

export type ApprovedMetricDefinition = Pick<
  CanonicalMeasurement,
  "metricFamily" | "metricKey" | "unit" | "sourceField"
>;

export type NormalizationStore = {
  upsertSession: (input: CanonicalTrackingEnvelope["session"] & { providerIntegrationId: number; sourceReceiptId: number; contractVersion: string | null }) => Promise<{ id: number }>;
  findPlayerMasterByMlbId: (mlbId: string) => Promise<{ id: number } | undefined>;
  upsertParticipant: (input: { trackingSessionId: number; providerParticipantId: string; role: string | null; playerMasterId: number | null; matchMethod: string | null; matchStatus: "unmatched" | "exact_identifier"; sourceReceiptId: number }) => Promise<void>;
  upsertEvent: (input: { providerIntegrationId: number; trackingSessionId: number; sourceReceiptId: number; providerEventId: string; eventCategory: string; observedAt: Date | null }) => Promise<{ id: number }>;
  insertMeasurementIfAbsent: (input: CanonicalMeasurement & { trackingEventId: number; observedAt: Date | null }) => Promise<boolean>;
  markReceiptNormalized: (receiptId: number) => Promise<void>;
};

export class FeedNormalizationError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "FeedNormalizationError";
  }
}

function safeText(value: unknown, maxLength: number, label: string) {
  const result = String(value || "").trim();
  if (!result || result.length > maxLength) {
    throw new FeedNormalizationError("INVALID_CANONICAL_ENVELOPE", `${label} is required and must be within ${maxLength} characters.`);
  }
  return result;
}

function safeDate(value: string | Date | null | undefined, label: string) {
  if (value == null || value === "") return null;
  const parsed = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new FeedNormalizationError("INVALID_CANONICAL_ENVELOPE", `${label} must be a valid timestamp.`);
  }
  return parsed;
}

function validateEnvelope(
  envelope: CanonicalTrackingEnvelope,
  definitions: ApprovedMetricDefinition[]
) {
  if (!Number.isInteger(envelope.providerIntegrationId) || envelope.providerIntegrationId <= 0) {
    throw new FeedNormalizationError("INVALID_CANONICAL_ENVELOPE", "A positive provider integration identifier is required.");
  }
  if (!Number.isInteger(envelope.sourceReceiptId) || envelope.sourceReceiptId <= 0) {
    throw new FeedNormalizationError("INVALID_CANONICAL_ENVELOPE", "A positive source receipt identifier is required.");
  }
  safeText(envelope.session?.providerSessionId, 255, "Provider session identifier");
  if (!Array.isArray(envelope.events) || envelope.events.length === 0) {
    throw new FeedNormalizationError("INVALID_CANONICAL_ENVELOPE", "At least one canonical tracking event is required.");
  }
  const definitionsByField = new Map(
    definitions.map(definition => [
      safeText(definition.sourceField, 255, "Approved source field"),
      definition,
    ])
  );
  for (const event of envelope.events) {
    safeText(event.providerEventId, 255, "Provider event identifier");
    safeText(event.eventCategory, 128, "Event category");
    safeDate(event.observedAt, "Event observed time");
    if (!Array.isArray(event.measurements)) {
      throw new FeedNormalizationError("INVALID_CANONICAL_ENVELOPE", "Each event must contain a measurement array.");
    }
    const seenSourceFields = new Set<string>();
    for (const measurement of event.measurements) {
      const sourceField = safeText(measurement.sourceField, 255, "Measurement source field");
      const definition = definitionsByField.get(sourceField);
      if (!definition) {
        throw new FeedNormalizationError("UNAPPROVED_MEASUREMENT_FIELD", `No approved metric definition exists for ${sourceField}.`);
      }
      if (seenSourceFields.has(sourceField)) {
        throw new FeedNormalizationError("DUPLICATE_MEASUREMENT_FIELD", `A source field may appear once per provider event: ${sourceField}.`);
      }
      seenSourceFields.add(sourceField);
      if (!Number.isFinite(measurement.value)) {
        throw new FeedNormalizationError("INVALID_MEASUREMENT_VALUE", `${sourceField} must be a finite number.`);
      }
      const metricFamily = safeText(measurement.metricFamily, 96, "Metric family");
      const metricKey = safeText(measurement.metricKey, 128, "Metric key");
      const unit = safeText(measurement.unit, 64, "Measurement unit");
      if (metricFamily !== definition.metricFamily || metricKey !== definition.metricKey || unit !== definition.unit) {
        throw new FeedNormalizationError("MEASUREMENT_DEFINITION_MISMATCH", `${sourceField} does not match its approved metric definition.`);
      }
      safeDate(measurement.observedAt, "Measurement observed time");
    }
  }
}

/**
 * Normalizes only adapter-approved canonical records. This intentionally does
 * not parse a vendor payload: the vendor-specific adapter must first supply the
 * team-approved field map and metric definitions. The worker never links a
 * participant by display name; an unknown exact MLB identifier remains unmatched.
 */
export async function normalizeApprovedFeedEnvelope(input: {
  envelope: CanonicalTrackingEnvelope;
  approvedMetricDefinitions: ApprovedMetricDefinition[];
  store: NormalizationStore;
}) {
  validateEnvelope(input.envelope, input.approvedMetricDefinitions);
  const { envelope, store } = input;
  const session = await store.upsertSession({
    ...envelope.session,
    providerSessionId: safeText(envelope.session.providerSessionId, 255, "Provider session identifier"),
    providerIntegrationId: envelope.providerIntegrationId,
    sourceReceiptId: envelope.sourceReceiptId,
    contractVersion: envelope.contractVersion || null,
  });

  let exactMatches = 0;
  for (const participant of envelope.participants || []) {
    const providerParticipantId = safeText(participant.providerParticipantId, 255, "Provider participant identifier");
    const exactMlbId = String(participant.exactMlbId || "").trim();
    const player = exactMlbId ? await store.findPlayerMasterByMlbId(exactMlbId) : undefined;
    const matchStatus = player ? "exact_identifier" : "unmatched";
    if (player) exactMatches += 1;
    await store.upsertParticipant({
      trackingSessionId: session.id,
      providerParticipantId,
      role: participant.role ? String(participant.role).trim().slice(0, 64) || null : null,
      playerMasterId: player?.id || null,
      matchMethod: player ? "exact_mlbam" : null,
      matchStatus,
      sourceReceiptId: envelope.sourceReceiptId,
    });
  }

  let insertedMeasurements = 0;
  for (const canonicalEvent of envelope.events) {
    const event = await store.upsertEvent({
      providerIntegrationId: envelope.providerIntegrationId,
      trackingSessionId: session.id,
      sourceReceiptId: envelope.sourceReceiptId,
      providerEventId: safeText(canonicalEvent.providerEventId, 255, "Provider event identifier"),
      eventCategory: safeText(canonicalEvent.eventCategory, 128, "Event category"),
      observedAt: safeDate(canonicalEvent.observedAt, "Event observed time"),
    });
    for (const measurement of canonicalEvent.measurements) {
      const inserted = await store.insertMeasurementIfAbsent({
        ...measurement,
        trackingEventId: event.id,
        observedAt: safeDate(measurement.observedAt, "Measurement observed time"),
      });
      if (inserted) insertedMeasurements += 1;
    }
  }
  await store.markReceiptNormalized(envelope.sourceReceiptId);
  return {
    trackingSessionId: session.id,
    eventCount: envelope.events.length,
    exactParticipantMatches: exactMatches,
    insertedMeasurements,
  };
}
