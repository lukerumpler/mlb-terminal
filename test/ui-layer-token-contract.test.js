import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MOTION,
  WARM_TOOLTIP,
  Z_INDEX,
} from "../client/src/constants/colors.js";

async function source(path) {
  return readFile(join(process.cwd(), path), "utf8");
}

describe("SKIP interface-layer token contract", () => {
  it("provides one ordered layer scale and retains the intentional chart-tooltip escape hatch", () => {
    expect(Z_INDEX.inline).toBeLessThan(Z_INDEX.popover);
    expect(Z_INDEX.popover).toBeLessThan(Z_INDEX.sticky);
    expect(Z_INDEX.sticky).toBeLessThan(Z_INDEX.mobileTopbar);
    expect(Z_INDEX.mobileTopbar).toBeLessThan(Z_INDEX.mobileBackdrop);
    expect(Z_INDEX.mobileBackdrop).toBeLessThan(Z_INDEX.mobileSidebar);
    expect(Z_INDEX.mobileSidebar).toBeLessThan(Z_INDEX.modal);
    expect(Z_INDEX.modal).toBeLessThan(Z_INDEX.drawer);
    expect(Z_INDEX.drawer).toBeLessThan(Z_INDEX.commandPalette);
    expect(Z_INDEX.chartTooltip).toBeGreaterThan(Z_INDEX.commandPalette);
    expect(WARM_TOOLTIP.wrapperStyle).toEqual({ zIndex: Z_INDEX.chartTooltip });
  });

  it("defines short, reduced-motion-aware control feedback without styling data cards as hover targets", async () => {
    expect(MOTION.quick).toBe("160ms");
    expect(MOTION.easeOut).toContain("cubic-bezier");

    const css = await source("client/src/index.css");
    expect(css).toContain("@media (hover: hover) and (prefers-reduced-motion: no-preference)");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain(":where(button:not(:disabled)):hover");
    const sharedHoverRule = css.match(
      /:where\(button:not\(:disabled\)\):hover\s*\{[^}]+\}/
    )?.[0];
    expect(sharedHoverRule).toBeDefined();
    expect(sharedHoverRule).not.toContain('[role="button"]');
  });

  it("makes the selected modal, palette, popover, and chart layers consume shared tokens", async () => {
    const [compare, command, playerCompare, prospect, notes, charts] = await Promise.all([
      source("client/src/components/CompareModal.jsx"),
      source("client/src/components/CommandPalette.jsx"),
      source("client/src/components/PlayerComparisonModal.jsx"),
      source("client/src/components/ProspectCard.jsx"),
      source("client/src/pages/ScoutingNotesPage.jsx"),
      source("client/src/components/OverviewCharts.jsx"),
    ]);

    expect(compare).toContain("Z_INDEX.modal");
    expect(command).toContain("Z_INDEX.commandPalette");
    expect(playerCompare).toContain("Z_INDEX.modal");
    expect(playerCompare).toContain("Z_INDEX.popover");
    expect(prospect).toContain("Z_INDEX.modal");
    expect(notes).toContain("Z_INDEX.modal");
    expect(charts).toContain("const TT = WARM_TOOLTIP;");
  });
});
