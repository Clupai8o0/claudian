import * as path from 'path';

/** The agent account whose registry listed a session. */
export type SessionAccount = 'main' | 'cx' | 'codex' | 'opencode' | 'dsh' | 'kimi' | 'grok';

/** A live agent session on this machine, as its registry entry reports it. */
export interface LiveSession {
  readonly name: string;
  readonly account: SessionAccount;
  readonly pid: number;
  readonly sessionId: string | null;
  readonly cwd: string;
  readonly status: string;
  /** Epoch milliseconds of the last status change. */
  readonly updatedAt: number;
  /** Claude sessions with a messaging socket can receive `SendMessage`. */
  readonly messageable: boolean;
  /** The session's latest `claims.py note` for its repo. */
  readonly note: string | null;
}

/** Registry folders under the home directory. Claude Code writes the first two; the shared agent hook the rest. */
export const SESSION_REGISTRIES: ReadonlyArray<{ readonly account: SessionAccount; readonly dir: string }> = [
  { account: 'main', dir: '.claude/sessions' },
  { account: 'cx', dir: '.claude-exec/sessions' },
  { account: 'codex', dir: '.codex/agent-sessions' },
  { account: 'opencode', dir: '.local/state/opencode/agent-sessions' },
  { account: 'dsh', dir: '.dsh/agent-sessions' },
  { account: 'kimi', dir: '.kimi-code/agent-sessions' },
  { account: 'grok', dir: '.grok/agent-sessions' },
];

/** Written by `session_mirror.py`: maps each cross-account copy of a registry entry to its original. */
export const SESSION_MIRROR_STATE = '.local/state/session-mirror.json';

/** File-system and process access, injected so the reader runs against fakes in tests. */
export interface LiveSessionSource {
  listDir(dir: string): string[];
  readFile(file: string): string | null;
  isAlive(pid: number): boolean;
}

/** Live sessions from every registry, most recently active first; mirror copies and dead processes are skipped. */
export function readLiveSessions(home: string, source: LiveSessionSource): LiveSession[] {
  const copies = readMirrorCopies(source.readFile(path.join(home, SESSION_MIRROR_STATE)));
  const sessions: LiveSession[] = [];
  for (const registry of SESSION_REGISTRIES) {
    const dir = path.join(home, registry.dir);
    for (const entry of source.listDir(dir)) {
      if (!entry.endsWith('.json')) continue;
      const file = path.join(dir, entry);
      if (copies.has(file)) continue;
      const session = parseRegistryEntry(source.readFile(file), registry.account);
      if (session && source.isAlive(session.pid)) sessions.push(session);
    }
  }
  return sessions.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** A note from `claims.py list --json`, keyed by the session id that wrote it. */
export interface ClaimsNote {
  readonly session: string;
  readonly text: string;
}

/** The notes in a `claims.py list --json` snapshot; empty when the output is not a snapshot. */
export function parseClaimsNotes(output: string): ClaimsNote[] {
  let snapshot: unknown;
  try {
    snapshot = JSON.parse(output);
  } catch {
    return [];
  }
  const notes = (snapshot as { notes?: unknown } | null)?.notes;
  if (!Array.isArray(notes)) return [];
  return notes.flatMap(note => {
    const { session, text } = (note ?? {}) as { session?: unknown; text?: unknown };
    return typeof session === 'string' && typeof text === 'string' ? [{ session, text }] : [];
  });
}

/** Each session with the note its own session id wrote, if any. */
export function attachNotes(sessions: readonly LiveSession[], notes: readonly ClaimsNote[]): LiveSession[] {
  const bySession = new Map(notes.map(note => [note.session, note.text]));
  return sessions.map(session => {
    const note = session.sessionId ? bySession.get(session.sessionId) : undefined;
    return note === undefined ? session : { ...session, note };
  });
}

function readMirrorCopies(raw: string | null): ReadonlySet<string> {
  if (!raw) return new Set();
  try {
    const state = JSON.parse(raw) as unknown;
    return state && typeof state === 'object' ? new Set(Object.keys(state)) : new Set();
  } catch {
    return new Set();
  }
}

function parseRegistryEntry(raw: string | null, account: SessionAccount): LiveSession | null {
  if (!raw) return null;
  let record: Record<string, unknown>;
  try {
    record = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!record || typeof record !== 'object' || typeof record.pid !== 'number') return null;
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  const stamp = Number(record.statusUpdatedAt ?? record.updatedAt ?? record.startedAt ?? 0);
  return {
    name: text(record.name) || `pid ${record.pid}`,
    account,
    pid: record.pid,
    sessionId: text(record.sessionId) || null,
    cwd: text(record.cwd),
    status: text(record.status) || 'unknown',
    updatedAt: Number.isFinite(stamp) ? stamp : 0,
    messageable: (account === 'main' || account === 'cx') && text(record.messagingSocketPath) !== '',
    note: null,
  };
}
