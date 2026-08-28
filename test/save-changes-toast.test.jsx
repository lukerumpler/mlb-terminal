import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { useSaveChangesToast } from "../client/src/components/SaveChangesToast.jsx";
import { PlayerMediaPanel } from "../client/src/features/player-profile/PlayerMediaPanel.jsx";

function ToastHarness() {
  const { showSaveChanges, saveChangesToast } = useSaveChangesToast(40);
  return (
    <div>
      <button type="button" onClick={showSaveChanges}>
        Save preference
      </button>
      {saveChangesToast}
    </div>
  );
}

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("Save Changes toast", () => {
  it("announces a save and auto-dismisses with a cancellable timer", () => {
    vi.useFakeTimers();
    render(<ToastHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Save preference" }));
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByText("Save Changes")).toBeInTheDocument();
    expect(
      screen.getByText("Changes saved in this browser.")
    ).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(39));
    expect(screen.getByText("Save Changes")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText("Save Changes")).not.toBeInTheDocument();
  });

  it("notifies the Profile media panel after a valid clip save", () => {
    const onSaved = vi.fn();
    render(
      <PlayerMediaPanel
        player={{ id: 42 }}
        profile={{
          fullName: "Test Player",
          currentTeam: { name: "Test Club", abbreviation: "TST" },
        }}
        accent="#157a6e"
        onSaved={onSaved}
      />
    );

    fireEvent.change(
      screen.getByRole("textbox", { name: "Verified YouTube clip URL" }),
      {
        target: { value: "https://www.youtube.com/watch?v=abc123" },
      }
    );
    fireEvent.click(screen.getByRole("button", { name: "Save clip" }));
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("keeps Settings, Profile, and reduced-motion wiring connected to the shared toast contract", () => {
    const settings = readFileSync(
      resolve(process.cwd(), "client/src/pages/OtherPages.jsx"),
      "utf8"
    );
    const profile = readFileSync(
      resolve(process.cwd(), "client/src/pages/PlayersPage.jsx"),
      "utf8"
    );
    const media = readFileSync(
      resolve(
        process.cwd(),
        "client/src/features/player-profile/PlayerMediaPanel.jsx"
      ),
      "utf8"
    );
    const styles = readFileSync(
      resolve(process.cwd(), "client/src/index.css"),
      "utf8"
    );

    expect(settings).toContain("useSaveChangesToast");
    expect(settings).toContain("runSaveChange");
    expect(settings).toContain("{saveChangesToast}");
    expect(profile).toContain("useSaveChangesToast");
    expect(profile).toContain("showSaveChanges");
    expect(profile).toContain("onSaved={showSaveChanges}");
    expect(media).toContain("onSaved?.()");
    expect(styles).toContain(".skip-save-toast");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
  });
});
