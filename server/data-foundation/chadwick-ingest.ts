import type { InsertPlayerProviderIdentity } from "../../drizzle/schema.js";
import { buildChadwickProviderClaims, parseChadwickCrosswalkCsv } from "./chadwick";

export type ChadwickImportDependencies = {
  getPlayerMasterByMlbId: (mlbId: string) => Promise<{ id: number } | undefined>;
  upsertPlayerProviderIdentity: (identity: InsertPlayerProviderIdentity) => Promise<void>;
  recordSourceImport: (input: {
    source: string;
    sourceVersion: string;
    sourceUrl: string;
    checksum?: string | null;
    rowCount: number;
  }) => Promise<void>;
};

export type ChadwickIngestInput = {
  csv: string;
  sourceVersion: string;
  sourceUrl: string;
  checksum?: string | null;
  importedAt?: Date;
};

/**
 * Joins Chadwick only through a verified MLBAM value to an existing MLB-backed
 * player master. It intentionally does not create players from third-party
 * names, resolve ambiguous rows, or retire prior identities automatically.
 */
export async function ingestChadwickCrosswalk(
  input: ChadwickIngestInput,
  dependencies: ChadwickImportDependencies
) {
  const crosswalks = parseChadwickCrosswalkCsv(input.csv, input.sourceVersion);
  const verifiedAt = input.importedAt || new Date();
  let matchedPlayers = 0;
  let writtenClaims = 0;

  for (const crosswalk of crosswalks) {
    const player = await dependencies.getPlayerMasterByMlbId(crosswalk.mlbId);
    if (!player) continue;
    matchedPlayers += 1;
    for (const claim of buildChadwickProviderClaims(crosswalk)) {
      await dependencies.upsertPlayerProviderIdentity({
        playerMasterId: player.id,
        provider: claim.provider,
        providerId: claim.providerId,
        source: claim.source,
        sourceVersion: claim.sourceVersion,
        matchMethod: claim.matchMethod,
        confidence: claim.confidence,
        lastVerifiedAt: verifiedAt,
      });
      writtenClaims += 1;
    }
  }

  await dependencies.recordSourceImport({
    source: "Chadwick Register",
    sourceVersion: input.sourceVersion,
    sourceUrl: input.sourceUrl,
    checksum: input.checksum,
    rowCount: crosswalks.length,
  });

  return {
    parsedCrosswalks: crosswalks.length,
    matchedPlayers,
    writtenClaims,
  };
}
