import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../client/src/App.jsx";

vi.mock("../client/src/hooks/useAuth.js", () => ({
  useAuth: () => ({ user: null, isLoggedIn: false, isLoading: false }),
}));

vi.mock("../client/src/lib/trpc", () => ({
  trpc: {
    ai: {
      query: {
        useMutation: () => ({
          mutate: vi.fn(),
          isPending: false,
          data: null,
          error: null,
        }),
      },
    },
    notes: { sync: { useMutation: () => ({ mutateAsync: vi.fn() }) } },
  },
}));

function setPhoneViewport() {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 375,
  });
  window.matchMedia = query => ({
    matches: query.includes("max-width: 720px"),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

beforeEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
  window.localStorage.clear();
  setPhoneViewport();
  global.__consoleErrors.length = 0;
});

describe("SKIP rendered mobile shell", () => {
  it("keeps the primary phone navigation visible and can move between workspace groups while providers are unavailable", async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() =>
      expect(
        document.querySelector(".skip-mobile-workspace-switcher")
      ).toBeVisible()
    );
    const quickSwitcher = screen.getByRole("navigation", {
      name: "Quick workspace switcher",
    });
    const bottomNavigation = document.querySelector(".skip-mobile-bottom-nav");

    expect(
      document.querySelector(".skip-mobile-nav-toggle")
    ).toBeInTheDocument();
    expect(document.querySelector(".skip-mobile-nav-toggle")).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    expect(quickSwitcher.querySelectorAll("button")).toHaveLength(7);
    expect(bottomNavigation).toBeVisible();
    expect(bottomNavigation?.querySelectorAll("button")).toHaveLength(5);
    expect(bottomNavigation).toHaveTextContent("Overview");
    expect(bottomNavigation).toHaveTextContent("Talent");
    expect(bottomNavigation).toHaveTextContent("Intelligence");
    expect(document.body).not.toHaveTextContent("This tab failed to load.");

    await user.click(
      within(quickSwitcher).getByRole("button", { name: "Talent", exact: true })
    );
    await waitFor(() =>
      expect(document.querySelector(".skip-topbar")).toHaveTextContent("Talent")
    );
    expect(screen.getByRole("tab", { name: "Players" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(document.body).not.toHaveTextContent("This tab failed to load.");
  });

  it("keeps the deterministic profile preview separate from live ticker and bottom-navigation state", async () => {
    window.history.replaceState({}, "", "/?preview=player-profile");
    render(<App />);

    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Player Profile feature previews" })
      ).toBeVisible()
    );
    expect(
      screen.getByText("Isolated UI fixture · not live baseball data")
    ).toBeVisible();
    expect(document.querySelector(".skip-mobile-bottom-nav")).toBeNull();
    expect(document.querySelector(".skip-ticker-shell")).toBeNull();
    expect(document.body).not.toHaveTextContent("This tab failed to load.");
  });
});
