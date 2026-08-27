export const MOBILE_VISUAL_VIEWPORT = Object.freeze({
  width: 375,
  height: 812,
  deviceScaleFactor: 1,
  // Keep Playwright's layout viewport at the literal CSS width. Mobile
  // emulation otherwise expands it to a device-width viewport before styles
  // load, which can suppress the app's max-width:720px mobile CSS.
  isMobile: false,
  hasTouch: true,
});

// Each route is captured after the app receives a deliberately unavailable
// provider response. That produces a stable, honest source-state shell rather
// than storing or comparing live baseball values that can change during a day.
export const MOBILE_VISUAL_WORKSPACES = Object.freeze([
  {
    key: "overview",
    route: "/",
    quickWorkspace: "Overview",
    readySelector: 'select[aria-label="Select team"]',
    baselineUrl: "/manus-storage/skip-mobile-overview_a45d8a45.png",
    expectsBottomNavigation: true,
  },
  {
    key: "players",
    route: "/",
    quickWorkspace: "Talent",
    readySelector: 'input[aria-label="Search any MLB player by name"]',
    baselineUrl: "/manus-storage/skip-mobile-players_3450ed75.png",
    expectsBottomNavigation: true,
  },
  {
    key: "intelligence",
    route: "/",
    quickWorkspace: "Intelligence",
    readySelector: '[aria-label="Intelligence data provenance"]',
    baselineUrl: "/manus-storage/skip-mobile-intelligence_31b41f77.png",
    expectsBottomNavigation: true,
  },
  {
    key: "settings",
    route: "/",
    quickWorkspace: "Settings",
    readySelector: 'select[aria-label="Default Team Overview"]',
    baselineUrl: "/manus-storage/skip-mobile-settings_df804928.png",
    expectsBottomNavigation: true,
  },
  {
    key: "player-profile",
    route: "/?preview=player-profile",
    readySelector: "#player-profile-previews-title",
    baselineUrl: "/manus-storage/skip-mobile-player-profile_560ca83b.png",
    expectsBottomNavigation: false,
  },
]);

export const MOBILE_VISUAL_MAX_DIFFERENT_PIXELS = 1200;

export const MOBILE_LAYOUT_CONTRACT = Object.freeze({
  maxHorizontalOverflowPx: 1,
  menuControlMinHeightPx: 34,
  quickWorkspaceControlMinHeightPx: 30,
  bottomNavigationMinHeightPx: 56,
});

export function isMobileVisualRecordMode(environment = process.env) {
  return environment.SKIP_VISUAL_RECORD === "1";
}

export function resolveMobileVisualBaseUrl(environment = process.env) {
  return (environment.SKIP_VISUAL_URL || "http://127.0.0.1:3000").replace(
    /\/$/,
    ""
  );
}
