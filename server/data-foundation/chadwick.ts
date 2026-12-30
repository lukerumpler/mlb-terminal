export type ChadwickCrosswalk = {
  chadwickUuid: string;
  mlbId: string;
  displayName: string | null;
  providerIds: {
    fangraphs: string | null;
    baseballReference: string | null;
    baseballReferenceMinors: string | null;
    retrosheet: string | null;
  };
  source: "Chadwick Register";
  sourceVersion: string;
  matchMethod: "exact-mlbam-crosswalk";
  confidence: "source-crosswalk";
};

function parseCsvLine(line: string) {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      cells.push(cell);
      cell = "";
    } else {
      cell += character;
    }
  }
  cells.push(cell);
  return cells.map(value => value.trim());
}

function field(row: Record<string, string>, key: string) {
  const value = row[key]?.trim();
  return value || null;
}

/**
 * Parses a public Chadwick CSV shard. Rows without an exact numeric MLBAM ID
 * are rejected: name-only matching is intentionally not part of the import.
 */
export function parseChadwickCrosswalkCsv(csv: string, sourceVersion: string): ChadwickCrosswalk[] {
  const lines = String(csv || "").split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const header = parseCsvLine(lines[0]);
  const seenMlbIds = new Set<string>();
  const crosswalks: ChadwickCrosswalk[] = [];

  for (const line of lines.slice(1)) {
    const cells = parseCsvLine(line);
    const row = Object.fromEntries(header.map((key, index) => [key, cells[index] || ""]));
    const chadwickUuid = field(row, "key_uuid");
    const mlbId = field(row, "key_mlbam");
    if (!chadwickUuid || !mlbId || !/^\d+$/.test(mlbId) || seenMlbIds.has(mlbId)) continue;
    seenMlbIds.add(mlbId);
    const nameParts = [field(row, "name_first"), field(row, "name_last")].filter(Boolean);
    crosswalks.push({
      chadwickUuid,
      mlbId,
      displayName: nameParts.length ? nameParts.join(" ") : null,
      providerIds: {
        fangraphs: field(row, "key_fangraphs"),
        baseballReference: field(row, "key_bbref"),
        baseballReferenceMinors: field(row, "key_bbref_minors"),
        retrosheet: field(row, "key_retro"),
      },
      source: "Chadwick Register",
      sourceVersion,
      matchMethod: "exact-mlbam-crosswalk",
      confidence: "source-crosswalk",
    });
  }
  return crosswalks;
}

export function buildChadwickProviderClaims(crosswalk: ChadwickCrosswalk) {
  return [
    ["chadwick", crosswalk.chadwickUuid],
    ["fangraphs", crosswalk.providerIds.fangraphs],
    ["baseball-reference", crosswalk.providerIds.baseballReference],
    ["baseball-reference-minors", crosswalk.providerIds.baseballReferenceMinors],
    ["retrosheet", crosswalk.providerIds.retrosheet],
  ]
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([provider, providerId]) => ({
      provider,
      providerId,
      source: crosswalk.source,
      sourceVersion: crosswalk.sourceVersion,
      matchMethod: crosswalk.matchMethod,
      confidence: crosswalk.confidence,
    }));
}
