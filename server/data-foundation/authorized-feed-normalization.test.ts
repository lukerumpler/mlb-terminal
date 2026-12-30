import { describe, expect, it } from "vitest";
import {
  FeedNormalizationError,
  normalizeApprovedFeedEnvelope,
  type NormalizationStore,
} from "./authorized-feed-normalization";

function createStore({ existingMlbIds = [] as string[] } = {}) {
  const calls = { sessions: 0, participants: [] as unknown[], events: 0, measurements: [] as unknown[], normalized: [] as number[] };
  const seenMeasurements = new Set<string>();
  const store: NormalizationStore = {
    upsertSession: async () => {
      calls.sessions += 1;
      return { id: 10 };
    },
    findPlayerMasterByMlbId: async id => existingMlbIds.includes(id) ? { id: 88 } : undefined,
    upsertParticipant: async input => { calls.participants.push(input); },
    upsertEvent: async () => {
      calls.events += 1;
      return { id: 44 };
    },
    insertMeasurementIfAbsent: async input => {
      calls.measurements.push(input);
      const key = `${input.trackingEventId}:${input.sourceField}`;
      if (seenMeasurements.has(key)) return false;
      seenMeasurements.add(key);
      return true;
    },
    markReceiptNormalized: async id => { calls.normalized.push(id); },
  };
  return { calls, store };
}

const definitions = [{ metricFamily: "pitch", metricKey: "release_speed", unit: "mph", sourceField: "Pitch.Release.Speed" }];
const envelope = {
  providerIntegrationId: 1,
  sourceReceiptId: 2,
  contractVersion: "team-approved-v1",
  session: { providerSessionId: "session-test-1", sessionType: "Pitching" },
  participants: [
    { providerParticipantId: "approved-exact-id", role: "pitcher", exactMlbId: "123" },
    { providerParticipantId: "unmatched-provider-id", role: "batter", exactMlbId: "999" },
  ],
  events: [{
    providerEventId: "event-test-1",
    eventCategory: "pitch",
    measurements: [{ metricFamily: "pitch", metricKey: "release_speed", value: 90.5, unit: "mph", sourceField: "Pitch.Release.Speed" }],
  }],
};

describe("authorized feed normalization", () => {
  it("normalizes an adapter-approved envelope, preserves unmatched identities, and records receipt completion", async () => {
    const { calls, store } = createStore({ existingMlbIds: ["123"] });
    const result = await normalizeApprovedFeedEnvelope({ envelope, approvedMetricDefinitions: definitions, store });
    expect(result).toEqual({ trackingSessionId: 10, eventCount: 1, exactParticipantMatches: 1, insertedMeasurements: 1 });
    expect(calls.participants).toEqual(expect.arrayContaining([
      expect.objectContaining({ providerParticipantId: "approved-exact-id", playerMasterId: 88, matchStatus: "exact_identifier", matchMethod: "exact_mlbam" }),
      expect.objectContaining({ providerParticipantId: "unmatched-provider-id", playerMasterId: null, matchStatus: "unmatched", matchMethod: null }),
    ]));
    expect(calls.normalized).toEqual([2]);
  });

  it("is repeat-safe at the measurement storage boundary", async () => {
    const { store } = createStore();
    const first = await normalizeApprovedFeedEnvelope({ envelope, approvedMetricDefinitions: definitions, store });
    const second = await normalizeApprovedFeedEnvelope({ envelope, approvedMetricDefinitions: definitions, store });
    expect(first.insertedMeasurements).toBe(1);
    expect(second.insertedMeasurements).toBe(0);
  });

  it("rejects a measurement field that no approved adapter definition documents", async () => {
    const { store } = createStore();
    await expect(normalizeApprovedFeedEnvelope({
      envelope: { ...envelope, events: [{ ...envelope.events[0], measurements: [{ metricFamily: "pitch", metricKey: "spin", value: 2100, unit: "rpm", sourceField: "Unknown.Field" }] }] },
      approvedMetricDefinitions: definitions,
      store,
    })).rejects.toMatchObject<Partial<FeedNormalizationError>>({ code: "UNAPPROVED_MEASUREMENT_FIELD" });
  });

  it("rejects a unitless measurement before it can write a tracking record", async () => {
    const { calls, store } = createStore();
    await expect(normalizeApprovedFeedEnvelope({
      envelope: { ...envelope, events: [{ ...envelope.events[0], measurements: [{ ...envelope.events[0].measurements[0], unit: "" }] }] },
      approvedMetricDefinitions: definitions,
      store,
    })).rejects.toMatchObject<Partial<FeedNormalizationError>>({ code: "INVALID_CANONICAL_ENVELOPE" });
    expect(calls.sessions).toBe(0);
  });
});
