import { describe, expect, it } from "vitest";
import {
  MOBILE_LAYOUT_CONTRACT,
  MOBILE_VISUAL_VIEWPORT,
  MOBILE_VISUAL_WORKSPACES,
  isMobileVisualRecordMode,
  resolveMobileVisualBaseUrl,
} from "./helpers/mobileVisualConfig.js";

describe("mobile visual-regression configuration", () => {
  it("uses one fixed touch-capable phone viewport for reproducible captures", () => {
    expect(MOBILE_VISUAL_VIEWPORT).toEqual({
      width: 375,
      height: 812,
      deviceScaleFactor: 1,
      isMobile: false,
      hasTouch: true,
    });
  });

  it("covers the primary mobile workspace shells plus an isolated profile state", () => {
    const keys = MOBILE_VISUAL_WORKSPACES.map(workspace => workspace.key);
    expect(keys).toEqual([
      "overview",
      "players",
      "intelligence",
      "settings",
      "player-profile",
    ]);
    expect(new Set(keys).size).toBe(keys.length);
    expect(
      MOBILE_VISUAL_WORKSPACES.every(
        workspace => workspace.route && workspace.readySelector
      )
    ).toBe(true);
    expect(
      MOBILE_VISUAL_WORKSPACES.every(workspace =>
        /^(?:\/manus-storage\/skip-mobile-.+\.png|https:\/\/files\.manuscdn\.com\/user_upload_by_module\/session_file\/.+\.png)$/.test(
          workspace.baselineUrl || ""
        )
      )
    ).toBe(true);
    expect(
      MOBILE_VISUAL_WORKSPACES.filter(
        workspace => workspace.expectsBottomNavigation
      )
    ).toHaveLength(4);
  });

  it("keeps the visual test command opt-in and defaults to the local development server", () => {
    expect(isMobileVisualRecordMode({ SKIP_VISUAL_RECORD: "1" })).toBe(true);
    expect(isMobileVisualRecordMode({})).toBe(false);
    expect(resolveMobileVisualBaseUrl({})).toBe("http://127.0.0.1:3000");
    expect(
      resolveMobileVisualBaseUrl({ SKIP_VISUAL_URL: "https://example.test/" })
    ).toBe("https://example.test");
  });

  it("preserves explicit mobile geometry limits rather than relying on pixel snapshots alone", () => {
    expect(MOBILE_LAYOUT_CONTRACT).toEqual({
      maxHorizontalOverflowPx: 1,
      menuControlMinHeightPx: 34,
      quickWorkspaceControlMinHeightPx: 30,
      bottomNavigationMinHeightPx: 56,
    });
  });
});
