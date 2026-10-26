import { DEFAULT_BUTTONS_NOTE, parseVaultButtons } from '@/features/vault-desk/vaultButtons';

describe('parseVaultButtons', () => {
  it('reads each ## heading as a button with the multi-line text under it as its prompt', () => {
    const note = [
      '---',
      'title: Buttons',
      '## Not a button: inside frontmatter',
      '---',
      '# Title ends no button but starts none',
      'Intro text belongs to no button.',
      '## Process scratch',
      '',
      'First line.',
      '### Sub heading stays in the prompt',
      'Last line.',
      '',
      '## Empty',
      '',
      '## What now? ##',
      'Plan a block.',
      '# Appendix',
      'Not part of What now?',
    ].join('\n');
    expect(parseVaultButtons(note)).toEqual([
      { label: 'Process scratch', prompt: 'First line.\n### Sub heading stays in the prompt\nLast line.' },
      { label: 'What now?', prompt: 'Plan a block.' },
    ]);
  });

  it('parses the default note into its five starting buttons', () => {
    expect(parseVaultButtons(DEFAULT_BUTTONS_NOTE).map(button => button.label)).toEqual([
      'Process scratch', 'Organise', 'What now?', 'Process inbox', 'Weekly review',
    ]);
  });
});
