import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { __resetNcaaClientStateForTests } from "../client/src/api/ncaa.js";
import { NcaaWatchPanel } from "../client/src/pages/OtherPages.jsx";

afterEach(() => {
  vi.unstubAllGlobals();
  __resetNcaaClientStateForTests();
});

describe("NCAA Watch cache freshness tooltip", () => {
  it("shows the verified cache time and transient source reason on the stale-data label", async () => {
    const cacheHeaders = {
      "X-Proxy-Freshness": "stale-cached",
      "X-Proxy-Cache": "STALE",
      "X-Proxy-Stale-Reason": "upstream-rate-limit",
      "X-Proxy-Cached-At": "2026-08-27T05:30:00.000Z",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async url =>
          new Response(
            JSON.stringify(
              String(url).includes("/scoreboard/")
                ? { games: [] }
                : { rankings: [] }
            ),
            { status: 200, headers: cacheHeaders }
          )
      )
    );

    render(<NcaaWatchPanel />);

    const badge = await screen.findByRole("note", {
      name: /Cached NCAA data was last verified and stored at 2026-08-27 05:30 UTC/,
    });
    fireEvent.focus(badge);
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "The live NCAA source is temporarily rate-limited."
    );
    expect(badge).toHaveAttribute(
      "aria-describedby",
      "ncaa-cache-freshness-tooltip"
    );
    expect(
      screen.getByText(/Hover or focus the Cached NCAA label/)
    ).toBeInTheDocument();
  });
});
