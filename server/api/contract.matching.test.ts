import { describe, expect, it } from "vitest";
import {
  isAcceptableMatch,
  normalizeName,
  parseSpotracTable,
} from "./contract.js";

describe("contract player-name matching", () => {
  it("normalizes diacritics before comparing names", () => {
    expect(normalizeName("José Ramírez")).toBe("jose ramirez");
    expect(normalizeName("O'Neil")).toBe("oneil");
  });

  it("requires an exact match for short names", () => {
    expect(isAcceptableMatch("judge", "jones", 3)).toBe(false);
    expect(isAcceptableMatch("judge", "judge", 0)).toBe(true);
  });

  it("allows only a small, length-scaled distance for longer names", () => {
    expect(isAcceptableMatch("shohei ohtani", "shohei ohtani", 0)).toBe(true);
    expect(isAcceptableMatch("shohei ohtani", "shohei ohtan", 1)).toBe(true);
    expect(isAcceptableMatch("shohei ohtani", "completely different", 14)).toBe(
      false
    );
  });

  it("parses a matching Spotrac row without throwing", () => {
    const html = `<table id="table"><tbody><tr><th>1</th><td>Juan Soto</td><td>NYM</td><td>OF</td><td>15</td><td>$765,000,000</td><td>$51,000,000</td><td>2039</td></tr></tbody></table>`;
    expect(parseSpotracTable(html, "Juan Soto")).toMatchObject({
      found: true,
      player: "Juan Soto",
      years: 15,
      total: 765000000,
      aav: 51000000,
    });
  });
});
