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
    baselineUrl:
      "https://files.manuscdn.com/user_upload_by_module/session_file/310519663329132947/eOheOiXLBxFVCDGo.png",
    expectsBottomNavigation: true,
  },
  {
    key: "players",
    route: "/",
    quickWorkspace: "Player",
    readySelector: 'input[aria-label="Search any MLB player by name"]',
    baselineUrl:
      "https://files.manuscdn.com/user_upload_by_module/session_file/310519663329132947/apECjwrWkqLvmibq.png",
    expectsBottomNavigation: true,
  },
  {
    key: "intelligence",
    route: "/",
    quickWorkspace: "Intelligence",
    readySelector: '[aria-label="Intelligence data provenance"]',
    baselineUrl:
      "https://files.manuscdn.com/user_upload_by_module/session_file/310519663329132947/fMWJtcDZaCmcxUdR.png",
    expectsBottomNavigation: true,
  },
  {
    key: "settings",
    route: "/",
    quickWorkspace: "Settings",
    readySelector: 'select[aria-label="Default Team Overview"]',
    baselineUrl:
      "https://files.manuscdn.com/user_upload_by_module/session_file/310519663329132947/llFafGPNJUKmpkmb.png",
    expectsBottomNavigation: true,
  },
  {
    key: "player-profile",
    route: "/?preview=player-profile",
    readySelector: "#player-profile-previews-title",
    baselineUrl:
      "https://files.manuscdn.com/user_upload_by_module/session_file/310519663329132947/WMaEfXkQtkpdkZWh.png",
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
