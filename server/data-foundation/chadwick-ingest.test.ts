import { describe, expect, it, vi } from "vitest";
import { ingestChadwickCrosswalk } from "./chadwick-ingest";

const CSV = `key_uuid,key_mlbam,key_fangraphs,key_bbref,key_bbref_minors,key_retro,name_first,name_last
known-uuid,42,100,known01,,known001,Known,Player
unknown-uuid,99,200,unkno01,,unkno001,Unknown,Player`;

describe("Chadwick identity ingestion", () => {
  it("writes source-versioned claims only for existing MLB-authoritative masters", async () => {
    const getPlayerMasterByMlbId = vi.fn(async (mlbId: string) =>
      mlbId === "42" ? { id: 7 } : undefined
    );
    const upsertPlayerProviderIdentity = vi.fn().mockResolvedValue(undefined);
    const recordSourceImport = vi.fn().mockResolvedValue(undefined);

    const result = await ingestChadwickCrosswalk(
      {
        csv: CSV,
        sourceVersion: "2026-08-02",
        sourceUrl: "https://github.com/chadwickbureau/register",
        checksum: "verified-fixture",
        importedAt: new Date("2026-08-26T00:00:00.000Z"),
      },
      { getPlayerMasterByMlbId, upsertPlayerProviderIdentity, recordSourceImport }
    );

    expect(result).toEqual({ parsedCrosswalks: 2, matchedPlayers: 1, writtenClaims: 4 });
    expect(upsertPlayerProviderIdentity).toHaveBeenCalledWith(
      expect.objectContaining({
        playerMasterId: 7,
        provider: "chadwick",
        providerId: "known-uuid",
        sourceVersion: "2026-08-02",
        matchMethod: "exact-mlbam-crosswalk",
      })
    );
    expect(upsertPlayerProviderIdentity).not.toHaveBeenCalledWith(
      expect.objectContaining({ providerId: "unknown-uuid" })
    );
    expect(recordSourceImport).toHaveBeenCalledWith({
      source: "Chadwick Register",
      sourceVersion: "2026-08-02",
      sourceUrl: "https://github.com/chadwickbureau/register",
      checksum: "verified-fixture",
      rowCount: 2,
    });
  });
});
