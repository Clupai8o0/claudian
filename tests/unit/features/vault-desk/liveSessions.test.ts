import { testDate } from '@test/helpers/testClock';
import * as path from 'path';

import {
  attachNotes,
  type LiveSessionSource,
  parseClaimsNotes,
  readLiveSessions,
} from '@/features/vault-desk/liveSessions';

const home = '/home/sam';

function fakeSource(files: Record<string, unknown>, alive: number[]): LiveSessionSource {
  const absolute = new Map(Object.entries(files).map(([file, content]) => [
    path.join(home, file),
    typeof content === 'string' ? content : JSON.stringify(content),
  ]));
  return {
    listDir: dir => [...absolute.keys()].filter(file => path.dirname(file) === dir).map(file => path.basename(file)),
    readFile: file => absolute.get(file) ?? null,
    isAlive: pid => alive.includes(pid),
  };
}

describe('readLiveSessions', () => {
  it('lists live sessions from every registry, newest first, skipping mirror copies, dead pids and bad entries', () => {
    const older = testDate({ minutes: -30 }).getTime();
    const newer = testDate({ minutes: -1 }).getTime();
    const source = fakeSource({
      '.claude/sessions/10.json': { pid: 10, sessionId: 's-10', cwd: '/vault', name: 'brain-c0', status: 'busy', statusUpdatedAt: older, messagingSocketPath: '/tmp/cc-socks/10.sock' },
      '.claude/sessions/10.abc.key': 'not json and not a registry entry',
      // session_mirror.py's copy of the same session in the other account.
      '.claude-exec/sessions/10.json': { pid: 10, sessionId: 's-10', name: 'brain-c0', messagingSocketPath: '/tmp/cc-socks/10.sock' },
      '.claude-exec/sessions/11.json': { pid: 11, sessionId: 's-11', cwd: '/repo', name: 'repo-cx', status: 'idle', updatedAt: newer, messagingSocketPath: '/tmp/cc-socks/11.sock' },
      '.claude-exec/sessions/12.json': { pid: 12, name: 'ended' },
      '.claude-exec/sessions/13.json': '{broken',
      '.codex/agent-sessions/20-x.json': { pid: 20, sessionId: 'c-20', cwd: '/repo', name: 'repo-cx0e', status: 'busy', statusUpdatedAt: older },
      '.local/state/session-mirror.json': { [path.join(home, '.claude-exec/sessions/10.json')]: path.join(home, '.claude/sessions/10.json') },
    }, [10, 11, 13, 20]);

    const sessions = readLiveSessions(home, source);

    expect(sessions.map(session => [session.name, session.account, session.messageable])).toEqual([
      ['repo-cx', 'cx', true],
      ['brain-c0', 'main', true],
      ['repo-cx0e', 'codex', false],
    ]);
    expect(sessions[0]).toMatchObject({ pid: 11, sessionId: 's-11', cwd: '/repo', status: 'idle', updatedAt: newer, note: null });
  });

  it('marks a Claude session without a messaging socket as not messageable', () => {
    const source = fakeSource({ '.claude/sessions/5.json': { pid: 5, name: 'sdk' } }, [5]);
    expect(readLiveSessions(home, source)).toMatchObject([{ name: 'sdk', messageable: false, status: 'unknown' }]);
  });
});

describe('claims notes', () => {
  it('attaches each session\'s own note from a claims snapshot and ignores malformed output', () => {
    const notes = parseClaimsNotes(JSON.stringify({
      top: '/repo',
      notes: [
        { session: 's-11', text: 'fixing the parser', at: 1 },
        { session: 42, text: 'bad id' },
        { session: 'gone', text: 'session ended' },
      ],
    }));
    expect(notes).toEqual([{ session: 's-11', text: 'fixing the parser' }, { session: 'gone', text: 'session ended' }]);
    expect(parseClaimsNotes('claims: OSError')).toEqual([]);
    expect(parseClaimsNotes('null')).toEqual([]);

    const source = fakeSource({
      '.claude/sessions/11.json': { pid: 11, sessionId: 's-11', name: 'with-note' },
      '.claude/sessions/12.json': { pid: 12, name: 'no-id' },
    }, [11, 12]);
    expect(attachNotes(readLiveSessions(home, source), notes).map(session => [session.name, session.note])).toEqual(
      expect.arrayContaining([['with-note', 'fixing the parser'], ['no-id', null]]),
    );
  });
});
