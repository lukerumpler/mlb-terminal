export const MATERIAL_SWAR_DISAGREEMENT_WAR = 1;

function finiteWar(value) {
  if (value == null || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function buildDisagreement(sources) {
  if (sources.length < 2) {
    return { isMaterial: false, spread: null, threshold: MATERIAL_SWAR_DISAGREEMENT_WAR };
  }
  const values = sources.map(source => source.value);
  const spread = Math.round((Math.max(...values) - Math.min(...values)) * 10) / 10;
  return {
    isMaterial: spread >= MATERIAL_SWAR_DISAGREEMENT_WAR,
    spread,
    threshold: MATERIAL_SWAR_DISAGREEMENT_WAR,
  };
}

/**
 * Server-owned sWAR calculation. Only a server provider adapter may mark an
 * input verified. The UI consumes this record and never performs its own blend.
 */
export function resolveSwar({ season, candidates = [] } = {}) {
  const requestedSeason = Number(season);
  const distinct = new Map();

  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    const value = finiteWar(candidate?.value);
    const candidateSeason = Number(candidate?.season);
    const sourceId = String(candidate?.sourceId || '').trim();
    const source = String(candidate?.source || sourceId).trim();
    if (
      candidate?.verified !== true ||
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
  const disagreement = buildDisagreement(sources);
  if (!sources.length) {
    return { value: null, mode: 'unavailable', sourceLabel: 'Unavailable', sources, disagreement };
  }
  if (sources.length === 1) {
    return { value: sources[0].value, mode: 'single-source', sourceLabel: sources[0].source, sources, disagreement };
  }
  const value = Math.round((sources.reduce((total, source) => total + source.value, 0) / sources.length) * 10) / 10;
  return {
    value,
    mode: 'blended',
    sourceLabel: `Blended WAR · ${sources.map(source => source.source).join(' + ')}`,
    sources,
    disagreement,
  };
}
