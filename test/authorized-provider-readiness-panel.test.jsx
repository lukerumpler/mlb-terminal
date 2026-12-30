import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { AuthorizedProviderReadinessPanelContent } from "../client/src/components/AuthorizedProviderReadinessPanel.jsx";

describe("AuthorizedProviderReadinessPanel", () => {
  it("shows readiness without implying a live vendor connection or data", () => {
    render(<AuthorizedProviderReadinessPanelContent />);
    expect(screen.getByText("0 live connections")).toBeInTheDocument();
    expect(screen.getByText("BATS")).toBeInTheDocument();
    expect(screen.getByText("TrackMan")).toBeInTheDocument();
    expect(screen.getAllByText("CONTRACT REQUIRED")).toHaveLength(5);
    expect(screen.getByText(/does not request, estimate, or display vendor data/i)).toBeInTheDocument();
  });
});
