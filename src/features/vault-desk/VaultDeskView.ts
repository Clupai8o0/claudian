import { execFile } from 'child_process';
import * as fs from 'fs';
import type { TAbstractFile, WorkspaceLeaf } from 'obsidian';
import { FileSystemAdapter, ItemView, Notice, TFile } from 'obsidian';
import * as os from 'os';
import * as path from 'path';

import { getEnhancedPath } from '@/core/process/env';
import {
  attachNotes,
  type ClaimsNote,
  type LiveSession,
  type LiveSessionSource,
  parseClaimsNotes,
  readLiveSessions,
} from '@/features/vault-desk/liveSessions';
import { renderVaultDesk } from '@/features/vault-desk/renderVaultDesk';
import {
  DEFAULT_BUTTONS_NOTE,
  DEFAULT_BUTTONS_NOTE_PATH,
  parseVaultButtons,
  type VaultButton,
} from '@/features/vault-desk/vaultButtons';

export const VIEW_TYPE_VAULT_DESK = 'claudian-vault-desk';

/** The shared claims script, relative to the vault root. */
const CLAIMS_SCRIPT = '30-resources/_meta/claude-shared/hooks/claims.py';
const REFRESH_MS = 15_000;
const NOTES_TIMEOUT_MS = 5_000;

/** What the desk asks of the chat; wired by the composition root. */
export interface VaultDeskActions {
  /** Starts a new chat session with `prompt` as the user's first message and shows it. */
  startSession(prompt: string): Promise<void>;
  /** Puts a request to message `sessionName` in the chat composer, unsent. */
  draftMessage(sessionName: string): Promise<void>;
}

const nodeSessionSource: LiveSessionSource = {
  listDir: dir => {
    try {
      return fs.readdirSync(dir);
    } catch {
      return [];
    }
  },
  readFile: file => {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch {
      return null;
    }
  },
  isAlive: pid => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'EPERM';
    }
  },
};

/** Vault buttons that start chats, and the live agent sessions on this machine. */
export class VaultDeskView extends ItemView {
  private buttons: VaultButton[] | null = null;
  private sessions: LiveSession[] = [];
  private refreshing = false;
  private closed = false;
  /** Bumped per note read so a slower, older read never replaces a newer one. */
  private buttonsGeneration = 0;

  constructor(leaf: WorkspaceLeaf, private readonly actions: VaultDeskActions) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_VAULT_DESK;
  }

  getDisplayText(): string {
    return 'Vault desk';
  }

  getIcon(): string {
    return 'layout-dashboard';
  }

  async onOpen(): Promise<void> {
    const onNoteChange = (file: TAbstractFile, oldPath?: string): void => {
      if (file.path === DEFAULT_BUTTONS_NOTE_PATH || oldPath === DEFAULT_BUTTONS_NOTE_PATH) void this.loadButtons();
    };
    this.registerEvent(this.app.vault.on('modify', onNoteChange));
    this.registerEvent(this.app.vault.on('create', onNoteChange));
    this.registerEvent(this.app.vault.on('delete', onNoteChange));
    this.registerEvent(this.app.vault.on('rename', onNoteChange));
    this.registerInterval(window.setInterval(() => {
      if (this.containerEl.isShown()) void this.refreshSessions();
    }, REFRESH_MS));
    this.render();
    await Promise.all([this.loadButtons(), this.refreshSessions()]);
  }

  async onClose(): Promise<void> {
    this.closed = true;
  }

  private render(): void {
    if (this.closed) return;
    renderVaultDesk(this.contentEl, {
      buttons: this.buttons,
      notePath: DEFAULT_BUTTONS_NOTE_PATH,
      sessions: this.sessions,
      now: Date.now(),
    }, {
      onButton: button => { void this.run(() => this.actions.startSession(button.prompt)); },
      onCreateNote: () => { void this.run(() => this.createNote()); },
      onOpenNote: () => { void this.run(() => this.app.workspace.openLinkText(DEFAULT_BUTTONS_NOTE_PATH, '', true)); },
      onRefresh: () => { void this.refreshSessions(); },
      onMessage: session => { void this.run(() => this.actions.draftMessage(session.name)); },
    });
  }

  private async run(action: () => Promise<unknown>): Promise<void> {
    try {
      await action();
    } catch (error) {
      new Notice(`Vault desk: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async loadButtons(): Promise<void> {
    const generation = ++this.buttonsGeneration;
    const file = this.app.vault.getAbstractFileByPath(DEFAULT_BUTTONS_NOTE_PATH);
    let buttons: VaultButton[] | null = null;
    if (file instanceof TFile) {
      try {
        buttons = parseVaultButtons(await this.app.vault.cachedRead(file));
      } catch (error) {
        new Notice(`Vault desk: could not read ${DEFAULT_BUTTONS_NOTE_PATH}: ${error instanceof Error ? error.message : String(error)}`);
        return;
      }
    }
    if (generation !== this.buttonsGeneration) return;
    this.buttons = buttons;
    this.render();
  }

  private async createNote(): Promise<void> {
    const folder = path.posix.dirname(DEFAULT_BUTTONS_NOTE_PATH);
    if (!this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
    await this.app.vault.create(DEFAULT_BUTTONS_NOTE_PATH, DEFAULT_BUTTONS_NOTE);
  }

  private async refreshSessions(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      const sessions = readLiveSessions(os.homedir(), nodeSessionSource);
      const adapter = this.app.vault.adapter;
      const script = adapter instanceof FileSystemAdapter ? path.join(adapter.getBasePath(), CLAIMS_SCRIPT) : null;
      const cwds = [...new Set(sessions.map(session => session.cwd).filter(Boolean))];
      const notes = script && fs.existsSync(script)
        ? (await Promise.all(cwds.map(cwd => readClaimsNotes(script, cwd)))).flat()
        : [];
      this.sessions = attachNotes(sessions, notes);
      this.render();
    } finally {
      this.refreshing = false;
    }
  }
}

function readClaimsNotes(script: string, cwd: string): Promise<ClaimsNote[]> {
  return new Promise(resolve => {
    execFile(
      'python3',
      [script, 'list', '--json', cwd],
      { timeout: NOTES_TIMEOUT_MS, env: { ...process.env, PATH: getEnhancedPath() } },
      (error, stdout) => resolve(error ? [] : parseClaimsNotes(stdout)),
    );
  });
}
