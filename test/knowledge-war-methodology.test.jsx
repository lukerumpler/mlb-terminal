import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import KnowledgePage from '../client/src/pages/KnowledgePage.jsx';

afterEach(cleanup);

describe('Knowledge WAR Methodology view', () => {
  it('presents the supplied conceptual formulas and source-gated sWAR comparison rules without inventing live values', async () => {
    const user = userEvent.setup();
    render(<KnowledgePage />);

    await user.click(screen.getByRole('button', { name: 'WAR Methodology' }));

    expect(screen.getAllByText('WAR Methodology').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/fWAR ≈ \(wRAA \+ BsR \+ Def \+ Pos \+ Replacement Runs\)/)).toBeInTheDocument();
    expect(screen.getByText(/bWAR ≈ Runs Above Replacement/)).toBeInTheDocument();
    expect(screen.getByText(/FIP = \[13HR \+ 3\(BB \+ HBP\) − 2K\]/)).toBeInTheDocument();
    expect(screen.getByText(/bWARₚ ≈ Runs Prevented vs. Replacement/)).toBeInTheDocument();
    expect(screen.getByText('bWAR − fWAR')).toBeInTheDocument();
    expect(screen.getByText(/only when both are distinct, verified values for the exact same player and season/i)).toBeInTheDocument();
    expect(screen.getByText(/does not draw placeholder trends/i)).toBeInTheDocument();
    expect(screen.getAllByText(/not a full official/i).length).toBeGreaterThanOrEqual(2);
  });

  it('retains the WAR Methodology guidance and source-gated states at the compact mobile viewport', async () => {
    const user = userEvent.setup();
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    try {
      render(<KnowledgePage />);
      await user.click(screen.getByRole('button', { name: 'WAR Methodology' }));

      expect(window.innerWidth).toBe(375);
      expect(screen.getByText(/conceptual guides—not complete official or proprietary provider calculations/i)).toBeInTheDocument();
      expect(screen.getByText('bWAR − fWAR')).toBeInTheDocument();
      expect(screen.getByText(/does not draw placeholder trends/i)).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    }
  });
});
