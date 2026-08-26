import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import SWarDetailDrawer, { getSwarSourceDisagreement, MATERIAL_SWAR_DISAGREEMENT_WAR } from '../client/src/components/SWarDetailDrawer.jsx';

afterEach(cleanup);

describe('sWAR source-detail drawer', () => {
  it('lists every verified blend input and its exact rounded average', () => {
    render(
      <SWarDetailDrawer
        open
        onClose={() => {}}
        entityLabel="San Diego Padres team"
        season={2026}
        resolution={{
          mode: 'blended',
          value: 2.9,
          sources: [
            { sourceId: 'fangraphs', source: 'FanGraphs', value: 3.2, season: 2026 },
            { sourceId: 'baseball-reference', source: 'Baseball-Reference', value: 2.6, season: 2026 },
          ],
        }}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'sWAR source detail' })).toBeInTheDocument();
    expect(screen.getByTestId('swar-calculation')).toHaveTextContent('(3.2 + 2.6) ÷ 2 = 2.9');
    expect(screen.getByText('3.2 WAR · 2026')).toBeInTheDocument();
    expect(screen.getByText('2.6 WAR · 2026')).toBeInTheDocument();
    expect(screen.getByText(/averages only distinct, verified sources/i)).toBeInTheDocument();
    expect(screen.queryByTestId('swar-disagreement')).toBeNull();
  });

  it('shows a compact review cue only when verified source inputs differ by at least 1.0 WAR', () => {
    render(<SWarDetailDrawer open onClose={() => {}} season={2026} resolution={{ mode: 'blended', value: 3.1, sources: [{ sourceId: 'fangraphs', source: 'FanGraphs', value: 3.7, season: 2026 }, { sourceId: 'baseball-reference', source: 'Baseball-Reference', value: 2.4, season: 2026 }] }} />);

    expect(MATERIAL_SWAR_DISAGREEMENT_WAR).toBe(1);
    expect(getSwarSourceDisagreement([{ value: 3.7 }, { value: 2.4 }])).toMatchObject({ isMaterial: true, spread: 1.3, threshold: 1 });
    expect(screen.getByTestId('swar-disagreement')).toHaveTextContent('Material source disagreement');
    expect(screen.getByTestId('swar-disagreement')).toHaveTextContent('1.3 WAR spread');
    expect(screen.getByTestId('swar-disagreement')).toHaveTextContent('1.0-WAR review threshold');
  });

  it('explains that one verified source is displayed without manufacturing an average', () => {
    render(<SWarDetailDrawer open onClose={() => {}} season={2026} resolution={{ mode: 'single-source', value: 1.7, sources: [{ sourceId: 'fangraphs', source: 'FanGraphs', value: 1.7, season: 2026 }] }} />);

    expect(screen.getByTestId('swar-calculation')).toHaveTextContent('1.7 · no average calculated');
    expect(screen.getByText(/does not manufacture an average from one source/i)).toBeInTheDocument();
    expect(screen.queryByTestId('swar-disagreement')).toBeNull();
  });

  it('keeps the missing-data state explicit and supports Escape dismissal', async () => {
    const user = userEvent.setup();
    let closed = false;
    render(<SWarDetailDrawer open onClose={() => { closed = true; }} season={2026} resolution={{ mode: 'unavailable', value: null, sources: [] }} />);

    expect(screen.getByText(/does not substitute a proxy, mirror, or estimate/i)).toBeInTheDocument();
    expect(screen.queryByTestId('swar-disagreement')).toBeNull();
    await user.keyboard('{Escape}');
    expect(closed).toBe(true);
  });

  it('retains the calculation, verified input, and close control at the compact mobile viewport', () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
    try {
      render(<SWarDetailDrawer open onClose={() => {}} entityLabel="San Diego Padres team" season={2026} resolution={{ mode: 'blended', value: 3.1, sources: [{ sourceId: 'fangraphs', source: 'FanGraphs', value: 3.7, season: 2026 }, { sourceId: 'baseball-reference', source: 'Baseball-Reference', value: 2.4, season: 2026 }] }} />);

      expect(window.innerWidth).toBe(375);
      expect(screen.getByRole('dialog', { name: 'sWAR source detail' })).toBeInTheDocument();
      expect(screen.getByTestId('swar-calculation')).toHaveTextContent('(3.7 + 2.4) ÷ 2 = 3.1');
      expect(screen.getByText('2.4 WAR · 2026')).toBeInTheDocument();
      expect(screen.getByTestId('swar-disagreement')).toHaveTextContent('1.3 WAR spread');
      expect(screen.getByRole('button', { name: 'Close sWAR source detail' })).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
    }
  });
});
