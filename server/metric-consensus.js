export const DEFAULT_CONSENSUS_AGREEMENT_THRESHOLD = 0.65;

function finiteNumber(value) {
  if (value == null || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function text(value) {
  return String(value ?? '').trim();
}

function normalizedSeason(value) {
  const season = Number(value);
  return Number.isInteger(season) ? season : null;
}

function validThreshold(value) {
  const threshold = finiteNumber(value);
  return threshold != null && threshold > 0 && threshold <= 1
    ? threshold
    : DEFAULT_CONSENSUS_AGREEMENT_THRESHOLD;
}

function validTolerance(value) {
  const tolerance = finiteNumber(value);
  return tolerance != null && tolerance >= 0 ? tolerance : null;
}

function round(value, precision) {
  if (!Number.isInteger(precision) || precision < 0 || precision > 12) return value;
  const scale = 10 ** precision;
  return Math.round((value + Number.EPSILON) * scale) / scale;
}

function candidateSnapshot(candidate, index, value) {
  return {
    index,
    sourceId: text(candidate?.sourceId),
    source: text(candidate?.source || candidate?.sourceId),
    value,
    observedAt: candidate?.observedAt ?? null,
    freshness: candidate?.freshness ?? null,
    status: candidate?.status ?? null,
    authorization: candidate?.authorization ?? null,
    methodology: candidate?.methodology ?? null,
  };
}

function unavailableResult({ metric, metricFamily, entityId, season, agreementThreshold, methodology, eligibleSources, rejectedCandidates }) {
  return {
    metric,
    metricFamily,
    entityId,
    season,
    value: null,
    mode: 'unavailable',
    status: 'unavailable',
    agreementRate: 0,
    agreementThreshold,
    certainty: null,
    sourceLabel: 'Unavailable',
    methodology,
    sources: [],
    disagreeingSources: eligibleSources,
    eligibleSources,
    rejectedCandidates,
  };
}

function selectLargestAgreementWindow(sources, tolerance) {
  const sorted = [...sources].sort((left, right) => left.value - right.value || left.index - right.index);
  let winner = [];

  for (let start = 0; start < sorted.length; start += 1) {
    for (let end = start; end < sorted.length; end += 1) {
      if (sorted[end].value - sorted[start].value > tolerance) break;
      const candidate = sorted.slice(start, end + 1);
      const candidateSpread = candidate[candidate.length - 1].value - candidate[0].value;
      const winnerSpread = winner.length ? winner[winner.length - 1].value - winner[0].value : Infinity;
      if (
        candidate.length > winner.length ||
        (candidate.length === winner.length && candidateSpread < winnerSpread) ||
        (candidate.length === winner.length && candidateSpread === winnerSpread && candidate[0].index < (winner[0]?.index ?? Infinity))
      ) {
        winner = candidate;
      }
    }
  }

  return winner;
}

/**
 * Resolves a quality-gated, source-transparent consensus for a single metric.
 * It is deliberately separate from resolveSwar(): consensus is not a claim of
 * calibrated statistical certainty and must never turn a derived metric into
 * provider WAR.
 */
export function resolveMetricConsensus({
  metric,
  metricFamily,
  entityId,
  season,
  tolerance,
  agreementThreshold = DEFAULT_CONSENSUS_AGREEMENT_THRESHOLD,
  precision,
  methodology = 'SKIP source consensus gate v1; equal-weight mean of agreeing authorized sources',
  candidates = [],
} = {}) {
  const contract = {
    metric: text(metric),
    metricFamily: text(metricFamily),
    entityId: text(entityId),
    season: normalizedSeason(season),
  };
  const resolvedThreshold = validThreshold(agreementThreshold);
  const resolvedTolerance = validTolerance(tolerance);
  const rejectedCandidates = [];
  const eligibleSources = [];
  const seenSourceIds = new Set();

  if (!contract.metric || !contract.metricFamily || !contract.entityId || contract.season == null || resolvedTolerance == null) {
    return unavailableResult({
      ...contract,
      agreementThreshold: resolvedThreshold,
      methodology,
      eligibleSources,
      rejectedCandidates: [{ sourceId: null, source: null, reason: 'invalid-consensus-contract' }],
    });
  }

  for (const [index, candidate] of (Array.isArray(candidates) ? candidates : []).entries()) {
    const value = finiteNumber(candidate?.value);
    const snapshot = candidateSnapshot(candidate, index, value);
    let reason = null;

    if (text(candidate?.metric) !== contract.metric) reason = 'metric-mismatch';
    else if (text(candidate?.metricFamily) !== contract.metricFamily) reason = 'metric-family-mismatch';
    else if (text(candidate?.entityId) !== contract.entityId) reason = 'entity-mismatch';
    else if (normalizedSeason(candidate?.season) !== contract.season) reason = 'season-mismatch';
    else if (value == null) reason = 'non-finite-value';
    else if (!snapshot.sourceId || !snapshot.source) reason = 'missing-source-identity';
    else if (candidate?.authorization !== 'authorized') reason = 'unauthorized-source';
    else if (candidate?.status !== 'verified') reason = 'unverified-status';
    else if (!snapshot.observedAt || !snapshot.freshness || !snapshot.methodology) reason = 'incomplete-provenance';
    else if (seenSourceIds.has(snapshot.sourceId)) reason = 'duplicate-source';

    if (reason) {
      rejectedCandidates.push({ ...snapshot, reason });
      continue;
    }

    seenSourceIds.add(snapshot.sourceId);
    eligibleSources.push(snapshot);
  }

  const sources = selectLargestAgreementWindow(eligibleSources, resolvedTolerance);
  const agreementRate = eligibleSources.length ? sources.length / eligibleSources.length : 0;
  const sourceIds = new Set(sources.map(source => source.sourceId));
  const disagreeingSources = eligibleSources.filter(source => !sourceIds.has(source.sourceId));
  const isConsensus = sources.length >= 2 && agreementRate >= resolvedThreshold;

  if (!isConsensus) {
    return {
      ...unavailableResult({
        ...contract,
        agreementThreshold: resolvedThreshold,
        methodology,
        eligibleSources,
        rejectedCandidates,
      }),
      agreementRate,
      sources,
      disagreeingSources,
    };
  }

  const value = round(sources.reduce((sum, source) => sum + source.value, 0) / sources.length, precision);
  return {
    ...contract,
    value,
    mode: 'consensus',
    status: 'verified-consensus',
    agreementRate,
    agreementThreshold: resolvedThreshold,
    certainty: null,
    sourceLabel: `Consensus · ${sources.length} of ${eligibleSources.length} authorized sources`,
    methodology,
    sources,
    disagreeingSources,
    eligibleSources,
    rejectedCandidates,
  };
}
