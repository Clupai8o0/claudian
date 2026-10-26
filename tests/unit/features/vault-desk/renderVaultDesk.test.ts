/** @jest-environment jsdom */

import { testDate } from '@test/helpers/testClock';
import { fireEvent, within } from '@testing-library/dom';
import { axe } from 'jest-axe';

import type { LiveSession } from '@/features/vault-desk/liveSessions';
import { formatAge, renderVaultDesk, type VaultDeskHandlers } from '@/features/vault-desk/renderVaultDesk';

const now = testDate().getTime();

function session(overrides: Partial<LiveSession>): LiveSession {
  return {
    name: 'brain-c0', account: 'main', pid: 1, sessionId: 's-1', cwd: '/Users/sam/brain', status: 'busy',
    updatedAt: testDate({ minutes: -5 }).getTime(), messageable: true, note: null, ...overrides,
  };
}

function handlers(): jest.Mocked<VaultDeskHandlers> {
  return { onButton: jest.fn(), onCreateNote: jest.fn(), onOpenNote: jest.fn(), onRefresh: jest.fn(), onMessage: jest.fn() };
}

describe('renderVaultDesk', () => {
  it('starts a chat from a button and messages only messageable sessions', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const actions = handlers();
    const scratch = { label: 'Process scratch', prompt: 'Process my notes' };
    const claude = session({ note: 'doing the desk' });
    const codex = session({ name: 'repo-cx0e', account: 'codex', messageable: false, status: 'idle', cwd: '/repo' });

    renderVaultDesk(root, { buttons: [scratch], notePath: 'buttons.md', sessions: [claude, codex], now }, actions);
    const desk = within(root);

    fireEvent.click(desk.getByRole('button', { name: 'Process scratch' }));
    expect(actions.onButton).toHaveBeenCalledWith(scratch);
    fireEvent.click(desk.getByRole('button', { name: 'Message brain-c0' }));
    expect(actions.onMessage).toHaveBeenCalledWith(claude);
    expect(desk.queryByRole('button', { name: 'Message repo-cx0e' })).toBeNull();
    expect(desk.getByText('repo-cx0e')).toBeTruthy();
    expect(desk.getByText('main · brain · 5m')).toBeTruthy();
    expect(desk.getByText('doing the desk')).toBeTruthy();
    fireEvent.click(desk.getByRole('button', { name: 'Edit buttons note' }));
    expect(actions.onOpenNote).toHaveBeenCalled();
    fireEvent.click(desk.getByRole('button', { name: 'Refresh sessions' }));
    expect(actions.onRefresh).toHaveBeenCalled();
    expect(await axe(root)).toHaveNoViolations();

    // A re-render replaces the content instead of appending to it.
    renderVaultDesk(root, { buttons: [scratch], notePath: 'buttons.md', sessions: [], now }, actions);
    expect(desk.getAllByRole('button', { name: 'Process scratch' })).toHaveLength(1);
    expect(desk.getByText('No live sessions.')).toBeTruthy();
    root.remove();
  });

  it('offers to create the buttons note when it is missing', () => {
    const root = document.createElement('div');
    const actions = handlers();
    renderVaultDesk(root, { buttons: null, notePath: 'meta/buttons.md', sessions: [], now }, actions);
    expect(within(root).getByText('No buttons note at meta/buttons.md.')).toBeTruthy();
    fireEvent.click(within(root).getByRole('button', { name: 'Create buttons note' }));
    expect(actions.onCreateNote).toHaveBeenCalled();
  });
});

describe('formatAge', () => {
  it.each([[-5_000, 'now'], [59_000, 'now'], [5 * 60_000, '5m'], [3 * 3_600_000, '3h'], [50 * 3_600_000, '2d']])(
    '%i ms reads %s', (ms, expected) => expect(formatAge(ms)).toBe(expected),
  );
});
