import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { chromium } from "playwright";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import {
  MOBILE_LAYOUT_CONTRACT,
  MOBILE_VISUAL_MAX_DIFFERENT_PIXELS,
  MOBILE_VISUAL_VIEWPORT,
  MOBILE_VISUAL_WORKSPACES,
  isMobileVisualRecordMode,
  resolveMobileVisualBaseUrl,
} from "./helpers/mobileVisualConfig.js";

const RECORD_MODE = isMobileVisualRecordMode();
const BASE_URL = resolveMobileVisualBaseUrl();
const ARTIFACT_DIRECTORY =
  process.env.SKIP_VISUAL_ARTIFACT_DIR ||
  "/home/ubuntu/webdev-static-assets/skip-mobile-visual-baselines";
const PROVIDER_PROXY_ROUTE =
  /\/api\/(?:mlb|savant|fangraphs-models|baseball-reference|ncaa|news|playoffstatus-odds|team-financials|player-identity)(?:[/?]|$)/;
const CACHE_HEALTH_ROUTE = /\/api\/cache-health(?:[/?]|$)/;
const CACHE_HEALTH_FIXTURE = Object.freeze({
  day: "2026-08-27",
  providers: {},
  source: "SKIP cache telemetry",
});

let browser;

function visualUrl(route) {
  return new URL(route, `${BASE_URL}/`).toString();
}

function expectedScreenshotError(workspace) {
  return `Mobile visual baseline for "${workspace.key}" is not configured. Run "pnpm test:mobile-visual:record", review the generated image, upload the approved image, then add its permanent storage URL to test/helpers/mobileVisualConfig.js.`;
}

async function readPng(buffer) {
  return PNG.sync.read(buffer);
}

async function compareToBaseline(actualBuffer, workspace) {
  if (!workspace.baselineUrl)
    throw new Error(expectedScreenshotError(workspace));
  const baselineUrl = new URL(workspace.baselineUrl, `${BASE_URL}/`).toString();
  const response = await fetch(baselineUrl);
  if (!response.ok)
    throw new Error(
      `Could not load the approved "${workspace.key}" mobile baseline (${response.status}).`
    );

  const [actual, expected] = await Promise.all([
    readPng(actualBuffer),
    response.arrayBuffer().then(value => readPng(Buffer.from(value))),
  ]);
  assert.equal(
    actual.width,
    expected.width,
    `${workspace.key} baseline width changed unexpectedly`
  );
  assert.equal(
    actual.height,
    expected.height,
    `${workspace.key} baseline height changed unexpectedly`
  );

  const diff = new PNG({ width: actual.width, height: actual.height });
  const differentPixels = pixelmatch(
    expected.data,
    actual.data,
    diff.data,
    actual.width,
    actual.height,
    { threshold: 0.1, includeAA: false }
  );
  if (differentPixels > MOBILE_VISUAL_MAX_DIFFERENT_PIXELS) {
    const diffPath = path.join(
      "/tmp",
      `skip-mobile-visual-diff-${workspace.key}.png`
    );
    await fs.writeFile(diffPath, PNG.sync.write(diff));
    throw new Error(
      `Mobile visual regression in "${workspace.key}": ${differentPixels} pixels changed; allowed ${MOBILE_VISUAL_MAX_DIFFERENT_PIXELS}. Review ${diffPath}.`
    );
  }
}

async function captureOrCompare(page, workspace) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const image = await page.screenshot({
      animations: "disabled",
      fullPage: false,
    });
    if (RECORD_MODE) {
      await fs.mkdir(ARTIFACT_DIRECTORY, { recursive: true });
      await fs.writeFile(
        path.join(ARTIFACT_DIRECTORY, `skip-mobile-${workspace.key}.png`),
        image
      );
      return;
    }
    try {
      await compareToBaseline(image, workspace);
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      await page.waitForTimeout(250);
    }
  }
}

async function createStableMobilePage() {
  const context = await browser.newContext({
    viewport: {
      width: MOBILE_VISUAL_VIEWPORT.width,
      height: MOBILE_VISUAL_VIEWPORT.height,
    },
    deviceScaleFactor: MOBILE_VISUAL_VIEWPORT.deviceScaleFactor,
    isMobile: MOBILE_VISUAL_VIEWPORT.isMobile,
    hasTouch: MOBILE_VISUAL_VIEWPORT.hasTouch,
    colorScheme: "light",
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const nativeMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = query => {
      const matches = query.includes("max-width: 720px")
        ? true
        : query.includes("prefers-color-scheme: dark")
          ? false
          : nativeMatchMedia(query).matches;
      return {
        matches,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      };
    };
    localStorage.setItem("skip-theme", "light");
    // The isolated profile fixture includes optional external video thumbnails.
    // Keep those heavy remote images out of the visual gate so the comparison
    // measures the profile layout rather than third-party image timing.
    localStorage.setItem(
      "skip-low-data-mode",
      window.location.search.includes("preview=player-profile")
        ? "true"
        : "false"
    );
    localStorage.removeItem("skip-recent-history");
  });
  await page.route(PROVIDER_PROXY_ROUTE, route =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        error:
          "Visual regression fixture intentionally disables live provider data.",
      }),
    })
  );
  await page.route(CACHE_HEALTH_ROUTE, route =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(CACHE_HEALTH_FIXTURE),
    })
  );
  return { context, page };
}

async function selectWorkspace(page, workspace) {
  if (!workspace.quickWorkspace) return;
  const quickSwitcher = page.locator(".skip-mobile-workspace-switcher");
  await quickSwitcher.waitFor({ state: "visible", timeout: 10_000 });
  const workspaceButton = quickSwitcher.getByRole("button", {
    name: new RegExp(
      `^${workspace.quickWorkspace.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`
    ),
  });
  await workspaceButton.scrollIntoViewIfNeeded();
  await workspaceButton.click({ timeout: 10_000 });
  await page.waitForFunction(
    label => {
      const controls = [
        ...document.querySelectorAll(".skip-mobile-workspace-switcher button"),
      ];
      return controls.some(
        button =>
          button.textContent?.includes(label) &&
          button.getAttribute("aria-current") === "page"
      );
    },
    workspace.quickWorkspace,
    { timeout: 10_000 }
  );
}

async function assertStableMobileShell(page, workspace) {
  await page
    .locator(workspace.readySelector)
    .waitFor({ state: "visible", timeout: 20_000 });
  // Settings mounts source-health and release panels after its 90 ms page
  // gate; wait through that late layout work before measuring or capturing.
  await page.waitForTimeout(500);
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(200);
  await page.addStyleTag({
    content:
      "*,*::before,*::after{animation:none!important;transition:none!important;}",
  });
  if (workspace.key === "player-profile") {
    await page.addStyleTag({
      content: `
        *,*::before,*::after {
          font-family: Arial, Helvetica, sans-serif !important;
        }
        code,[style*="DM Mono"] {
          font-family: "Courier New", monospace !important;
        }
      `,
    });
  }
  assert.equal(
    await page.getByText("This tab failed to load.").count(),
    0,
    `${workspace.key} reached a lazy-load error boundary`
  );
  const layout = await page.evaluate(contract => {
    const rect = element => element?.getBoundingClientRect?.();
    const quickControls = [
      ...document.querySelectorAll(".skip-mobile-workspace-switcher button"),
    ];
    const menuControl = document.querySelector(".skip-mobile-nav-toggle");
    const bottomNavigation = document.querySelector(".skip-mobile-bottom-nav");
    const visible = element =>
      Boolean(element && rect(element)?.width && rect(element)?.height);
    return {
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      menuHeight: rect(menuControl)?.height || 0,
      quickControlHeights: quickControls
        .filter(visible)
        .map(button => rect(button).height),
      bottomNavigationHeight: rect(bottomNavigation)?.height || 0,
      hasBottomNavigation: visible(bottomNavigation),
      compactMobile: window.matchMedia("(max-width: 720px)").matches,
      contract,
    };
  }, MOBILE_LAYOUT_CONTRACT);
  assert.ok(
    layout.scrollWidth <=
      layout.viewportWidth + layout.contract.maxHorizontalOverflowPx,
    `${workspace.key} creates horizontal overflow (${layout.scrollWidth}px content in ${layout.viewportWidth}px viewport)`
  );
  assert.equal(
    layout.compactMobile,
    true,
    `${workspace.key} browser fixture did not enter mobile mode`
  );
  assert.ok(
    layout.menuHeight >= layout.contract.menuControlMinHeightPx,
    `${workspace.key} mobile menu control is too short`
  );
  assert.ok(
    layout.quickControlHeights.every(
      height => height >= layout.contract.quickWorkspaceControlMinHeightPx
    ),
    `${workspace.key} quick workspace control is too short`
  );
  assert.equal(
    layout.hasBottomNavigation,
    workspace.expectsBottomNavigation,
    `${workspace.key} bottom-navigation visibility changed`
  );
  if (workspace.expectsBottomNavigation) {
    assert.ok(
      layout.bottomNavigationHeight >=
        layout.contract.bottomNavigationMinHeightPx,
      `${workspace.key} bottom navigation is too short`
    );
  }
}

describe("SKIP mobile visual regression checks", () => {
  beforeAll(async () => {
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox"],
    });
  });

  for (const workspace of MOBILE_VISUAL_WORKSPACES) {
    it(`${RECORD_MODE ? "records" : "compares"} the ${workspace.key} mobile workspace without live provider data`, async () => {
      const { context, page } = await createStableMobilePage();
      try {
        await page.goto(visualUrl(workspace.route), {
          waitUntil: "domcontentloaded",
          timeout: 30_000,
        });
        await selectWorkspace(page, workspace);
        await assertStableMobileShell(page, workspace);
        await captureOrCompare(page, workspace);
      } finally {
        await context.close();
      }
    }, 45_000);
  }

  afterAll(async () => {
    await browser?.close();
  });
});
