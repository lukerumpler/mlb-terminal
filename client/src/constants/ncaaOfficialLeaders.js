// This is intentionally a dated NCAA.com reference snapshot—not a live feed
// and not a fallback for NCAA mirror scores or rankings. Keep provenance next
// to every displayed value so a mirror outage cannot turn old facts into
// implied live data.
export const NCAA_OFFICIAL_LEADER_SNAPSHOT = Object.freeze({
  status: "official-reference-snapshot",
  source: "NCAA.com",
  sourceUrl: "https://www.ncaa.com/stats/baseball/d1",
  division: "Division I",
  season: 2026,
  throughGames: "Monday, June 22, 2026",
  leaders: Object.freeze([
    Object.freeze({
      metric: "Batting average",
      abbreviation: "BA",
      player: "Tanner Mally",
      team: "Western Michigan",
      value: ".446",
    }),
    Object.freeze({
      metric: "Earned run average",
      abbreviation: "ERA",
      player: "Jackson Flora",
      team: "UC Santa Barbara",
      value: "1.06",
    }),
  ]),
});

export function buildNcaaOfficialLeaderCards(
  snapshot = NCAA_OFFICIAL_LEADER_SNAPSHOT
) {
  return Array.isArray(snapshot?.leaders)
    ? snapshot.leaders.map(leader => ({
        ...leader,
        source: snapshot.source,
        sourceUrl: snapshot.sourceUrl,
        season: snapshot.season,
        throughGames: snapshot.throughGames,
        status: snapshot.status,
      }))
    : [];
}
