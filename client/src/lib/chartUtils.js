/**
 * client/src/lib/chartUtils.js
 * 
 * Shared utility functions for recharts-based visualizations.
 * Extracted from OverviewCharts.jsx to resolve Vite Fast Refresh (HMR) 
 * warnings caused by exporting non-component functions from a file 
 * containing React components.
 */

export const MIN_STRENGTH_RADAR_DIMENSIONS = 3;

/**
 * Normalizes strength radar data by ensuring numeric values are within [0, 100]
 * and filtering out invalid rows.
 */
export function normalizeStrengthRadarData(data = []) {
  return (Array.isArray(data) ? data : [])
    .filter(
      row =>
        row?.axis != null &&
        String(row.axis).trim() &&
        row?.val != null &&
        Number.isFinite(Number(row.val))
    )
    .map(row => ({
      ...row,
      axis: String(row.axis).trim(),
      val: Math.max(0, Math.min(100, Number(row.val))),
      leagueAverage:
        row?.leagueAverage != null && Number.isFinite(Number(row.leagueAverage))
          ? Math.max(0, Math.min(100, Number(row.leagueAverage)))
          : null,
    }));
}

/**
 * Determines the availability status of strength radar data.
 */
export function getStrengthRadarState(data = []) {
  const normalized = normalizeStrengthRadarData(data);
  if (!normalized.length) {
    return {
      status: "unavailable",
      data: normalized,
      message: "No verified current-season team dimensions are available.",
    };
  }
  if (normalized.length < MIN_STRENGTH_RADAR_DIMENSIONS) {
    return {
      status: "partial",
      data: normalized,
      message: `At least ${MIN_STRENGTH_RADAR_DIMENSIONS} verified dimensions are needed to draw the radar; ${normalized.length} are available.`,
    };
  }
  return { status: "ready", data: normalized, message: null };
}

/**
 * Checks if the league benchmark should be rendered on the strength radar.
 */
export function hasRenderableStrengthBenchmark(
  data = [],
  showLeagueBenchmark = false
) {
  const normalized = normalizeStrengthRadarData(data);
  return (
    showLeagueBenchmark &&
    normalized.length > 0 &&
    normalized.every(row => row.leagueAverage != null)
  );
}

/**
 * Determines the fill color for divisional WAR bars.
 */
export function getDivisionalWarFill(
  row,
  selectedTeam = "",
  selectedTeamAccent = "#14b8a6", // C.teal fallback
  defaultColor = "#a855f7" // C.purple fallback
) {
  if (!row) return defaultColor;
  // Handle both object and string inputs for selectedTeam
  const selectedAbbr = typeof selectedTeam === 'string' ? selectedTeam : selectedTeam?.abbr;
  const rowAbbr = row.team || row.teamAbbr;
  
  if (!selectedAbbr || !rowAbbr) return defaultColor;
  
  const isSelected = String(rowAbbr).toLowerCase() === String(selectedAbbr).toLowerCase();
  return isSelected ? selectedTeamAccent : defaultColor;
}
