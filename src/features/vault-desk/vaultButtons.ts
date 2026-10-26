/** A Vault desk button: its label and the prompt a click starts a new session with. */
export interface VaultButton {
  readonly label: string;
  readonly prompt: string;
}

export const DEFAULT_BUTTONS_NOTE_PATH = '30-resources/_meta/claudian-buttons.md';

/** Written when the user asks for the note; the user owns it afterwards. */
export const DEFAULT_BUTTONS_NOTE = `---
id: 20261026-claudian-buttons
title: Claudian buttons
type: note
status: seedling
tags: []
created: 2026-10-26
updated: 2026-10-26
related: []
---

# Claudian buttons

Each \`##\` heading is a button in Claudian's Vault desk. The text under it is the prompt a click starts a new chat with. Edit, add or remove buttons here; the desk updates when this note is saved.

## Process scratch

Process my notes: run the "Process notes" workflow from the vault CLAUDE.md on every file in scratch/.

## Organise

Use the command-centre skill to organise and clean up the command centre, the master plan and the sphere notes.

## What now?

What should I do now? Read 90-command/index.md and 90-command/focus-blocks.md, then plan my next focus block (1 Active + 1 Half active + 1 Unactive).

## Process inbox

Process 00-inbox/: route each note to the right folder following the vault CLAUDE.md, link it from that folder's index, and list what moved where.

## Weekly review

Run my weekly review with the command-centre skill: review 90-command/index.md, master-plan.md and the sphere notes, clear finished items, flag stale ones, and propose the top 3 priorities for next week.
`;

const BUTTON_HEADING = /^##\s+(.+?)(?:\s+#+)?\s*$/;
const TITLE_HEADING = /^#\s/;
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;

/** Each `## Label` heading is a button; the text under it, up to the next `#` or `##` heading, is its prompt. */
export function parseVaultButtons(markdown: string): VaultButton[] {
  const buttons: VaultButton[] = [];
  let current: { label: string; lines: string[] } | null = null;
  const flush = (): void => {
    const prompt = current?.lines.join('\n').trim();
    if (current && prompt) buttons.push({ label: current.label, prompt });
    current = null;
  };
  for (const line of markdown.replace(FRONTMATTER, '').split(/\r?\n/)) {
    const heading = BUTTON_HEADING.exec(line);
    if (heading) {
      flush();
      current = { label: heading[1], lines: [] };
    } else if (TITLE_HEADING.test(line)) {
      flush();
    } else {
      current?.lines.push(line);
    }
  }
  flush();
  return buttons;
}
