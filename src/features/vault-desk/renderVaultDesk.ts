import * as path from 'path';

import type { LiveSession } from '@/features/vault-desk/liveSessions';
import type { VaultButton } from '@/features/vault-desk/vaultButtons';

export interface VaultDeskModel {
  /** Null while the buttons note does not exist. */
  readonly buttons: readonly VaultButton[] | null;
  readonly notePath: string;
  readonly sessions: readonly LiveSession[];
  /** Epoch milliseconds the session ages are measured from. */
  readonly now: number;
}

export interface VaultDeskHandlers {
  onButton(button: VaultButton): void;
  onCreateNote(): void;
  onOpenNote(): void;
  onRefresh(): void;
  onMessage(session: LiveSession): void;
}

/** Replaces `root`'s content with the buttons and the live sessions. */
export function renderVaultDesk(root: HTMLElement, model: VaultDeskModel, handlers: VaultDeskHandlers): void {
  root.replaceChildren();
  root.classList.add('claudian-vault-desk');
  renderButtons(root.createDiv({ cls: 'claudian-vault-desk-section' }), model, handlers);
  renderSessions(root.createDiv({ cls: 'claudian-vault-desk-section' }), model, handlers);
}

function renderButtons(section: HTMLElement, model: VaultDeskModel, handlers: VaultDeskHandlers): void {
  const header = section.createDiv({ cls: 'claudian-vault-desk-header' });
  header.createEl('h4', { text: 'Buttons' });
  if (model.buttons === null) {
    section.createEl('p', { cls: 'claudian-vault-desk-empty', text: `No buttons note at ${model.notePath}.` });
    const create = section.createEl('button', { text: 'Create buttons note', attr: { type: 'button' } });
    create.addEventListener('click', () => handlers.onCreateNote());
    return;
  }
  const edit = header.createEl('button', { cls: 'claudian-vault-desk-link', text: 'Edit', attr: { type: 'button', 'aria-label': 'Edit buttons note' } });
  edit.addEventListener('click', () => handlers.onOpenNote());
  if (model.buttons.length === 0) {
    section.createEl('p', { cls: 'claudian-vault-desk-empty', text: 'The buttons note has no ## headings yet.' });
    return;
  }
  const grid = section.createDiv({ cls: 'claudian-vault-desk-buttons' });
  for (const button of model.buttons) {
    const el = grid.createEl('button', { text: button.label, attr: { type: 'button', title: button.prompt } });
    el.addEventListener('click', () => handlers.onButton(button));
  }
}

function renderSessions(section: HTMLElement, model: VaultDeskModel, handlers: VaultDeskHandlers): void {
  const header = section.createDiv({ cls: 'claudian-vault-desk-header' });
  header.createEl('h4', { text: `Sessions (${model.sessions.length})` });
  const refresh = header.createEl('button', { cls: 'claudian-vault-desk-link', text: 'Refresh', attr: { type: 'button', 'aria-label': 'Refresh sessions' } });
  refresh.addEventListener('click', () => handlers.onRefresh());
  if (model.sessions.length === 0) {
    section.createEl('p', { cls: 'claudian-vault-desk-empty', text: 'No live sessions.' });
    return;
  }
  const list = section.createEl('ul', { cls: 'claudian-vault-desk-sessions' });
  for (const session of model.sessions) {
    const item = list.createEl('li', { cls: 'claudian-vault-desk-session' });
    const top = item.createDiv({ cls: 'claudian-vault-desk-session-top' });
    top.createSpan({ cls: 'claudian-vault-desk-session-name', text: session.name });
    top.createSpan({
      cls: `claudian-vault-desk-status is-${session.status === 'busy' ? 'busy' : 'idle'}`,
      text: session.status,
    });
    if (session.messageable) {
      const message = top.createEl('button', {
        cls: 'claudian-vault-desk-link',
        text: 'Message',
        attr: { type: 'button', 'aria-label': `Message ${session.name}` },
      });
      message.addEventListener('click', () => handlers.onMessage(session));
    }
    const project = session.cwd ? path.basename(session.cwd) : 'no folder';
    item.createDiv({
      cls: 'claudian-vault-desk-session-meta',
      text: `${session.account} · ${project} · ${formatAge(model.now - session.updatedAt)}`,
    });
    if (session.note) item.createDiv({ cls: 'claudian-vault-desk-session-note', text: session.note });
  }
}

/** A short age such as `now`, `5m`, `3h` or `2d`. */
export function formatAge(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}
