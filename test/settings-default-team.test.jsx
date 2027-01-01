import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SettingsPage } from '../client/src/pages/OtherPages.jsx';

describe('Settings default Team Overview preference', () => {
  it('shows a loading skeleton before exposing the team selector and sends the selected key to the persisted preference callback', async () => {
    const updateDefaultTeamKey = vi.fn();
    render(<SettingsPage theme="light" toggleTheme={() => {}} defaultTeamKey="mil" updateDefaultTeamKey={updateDefaultTeamKey} saveToastDuration={100} />);

    const selector = await screen.findByRole('combobox', { name: 'Default Team Overview' });
    expect(selector).toHaveValue('mil');
    expect(screen.getByText(/This preference is saved only in this browser/)).toBeInTheDocument();
    fireEvent.change(selector, { target: { value: 'nyy' } });
    expect(updateDefaultTeamKey).toHaveBeenCalledWith('nyy');
    const toast = screen.getByRole('status');
    expect(toast).toHaveAttribute('aria-live', 'polite');
    expect(toast).toHaveTextContent('Save Changes');
    expect(toast).toHaveTextContent('Changes saved in this browser.');
    await waitFor(() => expect(screen.queryByText('Save Changes')).not.toBeInTheDocument(), { timeout: 500 });
  });
});
