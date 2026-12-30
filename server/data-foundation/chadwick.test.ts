import { describe, expect, it } from "vitest";
import { buildChadwickProviderClaims, parseChadwickCrosswalkCsv } from "./chadwick";

const CSV = `key_uuid,key_mlbam,key_fangraphs,key_bbref,key_bbref_minors,key_retro,name_first,name_last
alpha-uuid,12345,678,alpha01,alpha01m,alphaa001,Alpha,Player
missing-mlbam,,999,missi01,,missm001,Missing,Id
duplicate-mlbam,12345,777,dupli01,,dupld001,Duplicate,Id`;

describe("Chadwick Register crosswalk", () => {
  it("accepts only exact numeric MLBAM crosswalks and preserves source provenance", () => {
    const rows = parseChadwickCrosswalkCsv(CSV, "2026-08-02");

    expect(rows).toEqual([
      expect.objectContaining({
        chadwickUuid: "alpha-uuid",
        mlbId: "12345",
        displayName: "Alpha Player",
        source: "Chadwick Register",
        sourceVersion: "2026-08-02",
        matchMethod: "exact-mlbam-crosswalk",
      }),
    ]);
  });

  it("emits only populated provider claims without inventing a name-based match", () => {
    const [row] = parseChadwickCrosswalkCsv(CSV, "2026-08-02");

    expect(buildChadwickProviderClaims(row)).toEqual([
      expect.objectContaining({ provider: "chadwick", providerId: "alpha-uuid" }),
      expect.objectContaining({ provider: "fangraphs", providerId: "678" }),
      expect.objectContaining({ provider: "baseball-reference", providerId: "alpha01" }),
      expect.objectContaining({ provider: "baseball-reference-minors", providerId: "alpha01m" }),
      expect.objectContaining({ provider: "retrosheet", providerId: "alphaa001" }),
    ]);
  });
});
