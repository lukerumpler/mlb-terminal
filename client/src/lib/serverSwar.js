function finiteWar(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * Trust boundary for sWAR. The browser may display only a complete result
 * produced by a verified server provider adapter; it never blends candidates.
 */
export function readServerSwar(raw, season) {
  const requestedSeason = Number(season);
  const mode = raw?.mode;
  const sources = Array.isArray(raw?.sources) ? raw.sources : [];
  const value = finiteWar(raw?.value);
  const validSources = sources.filter(source => {
    const sourceSeason = Number(source?.season);
    return String(source?.sourceId || '').trim() && String(source?.source || '').trim() && finiteWar(source?.value) != null && (!Number.isInteger(requestedSeason) || sourceSeason === requestedSeason);
  });
  const validMode = mode === 'blended' ? validSources.length >= 2 : mode === 'single-source' ? validSources.length === 1 : mode === 'unavailable';
  if (!validMode || (mode !== 'unavailable' && value == null)) {
    return { value: null, mode: 'unavailable', sourceLabel: 'Unavailable', sources: [], disagreement: { isMaterial: false, spread: null, threshold: 1 } };
  }
  if (mode === 'unavailable') {
    return { value: null, mode: 'unavailable', sourceLabel: 'Unavailable', sources: [], disagreement: { isMaterial: false, spread: null, threshold: 1 } };
  }
  return {
    value,
    mode,
    sourceLabel: String(raw?.sourceLabel || (mode === 'blended' ? 'Blended WAR' : validSources[0].source)),
    sources: validSources,
    disagreement: raw?.disagreement || { isMaterial: false, spread: null, threshold: 1 },
  };
}
