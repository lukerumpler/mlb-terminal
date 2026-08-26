function finiteWar(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * Resolves a transparent WAR display from independently sourced, season-matched
 * values. A blend is produced only after at least two distinct sources qualify;
 * a single verified source remains a single-source value, never a proxy.
 */
export function resolveBlendedWar({ season, candidates = [] } = {}) {
  const requestedSeason = Number(season);
  const distinct = new Map();

  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    const value = finiteWar(candidate?.value);
    const candidateSeason = Number(candidate?.season);
    const sourceId = String(candidate?.sourceId || "").trim();
    const source = String(candidate?.source || sourceId).trim();
    if (
      value == null ||
      !sourceId ||
      !source ||
      !Number.isInteger(candidateSeason) ||
      (Number.isInteger(requestedSeason) && candidateSeason !== requestedSeason) ||
      distinct.has(sourceId)
    ) {
      continue;
    }
    distinct.set(sourceId, { sourceId, source, value, season: candidateSeason });
  }

  const sources = [...distinct.values()];
  if (!sources.length) {
    return {
      value: null,
      mode: "unavailable",
      sourceLabel: "Unavailable",
      sources: [],
    };
  }
  if (sources.length === 1) {
    return {
      value: sources[0].value,
      mode: "single-source",
      sourceLabel: sources[0].source,
      sources,
    };
  }
  const value =
    Math.round(
      (sources.reduce((total, source) => total + source.value, 0) /
        sources.length) *
        10
    ) / 10;
  return {
    value,
    mode: "blended",
    sourceLabel: `Blended WAR · ${sources.map(source => source.source).join(" + ")}`,
    sources,
  };
}
