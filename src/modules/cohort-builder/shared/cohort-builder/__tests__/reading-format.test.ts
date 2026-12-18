import { describe, expect, it } from 'vitest';
import { cleanReadingText, isPlaceholderTitle, parseReadingBlocks, readingChunkTitle, readingMinutes } from '../reading-format';

describe('reading format', () => {
  it('parses headings, paragraphs and lists into inert blocks without citation markers', () => {
    const blocks = parseReadingBlocks('## Phases\n\n### Overview\n\nThe genome is copied.[32] Then **split**.\n\n- Prophase\n- Metaphase [a]');
    expect(blocks).toEqual([
      { kind: 'heading', level: 2, text: 'Phases' },
      { kind: 'heading', level: 3, text: 'Overview' },
      { kind: 'paragraph', text: 'The genome is copied. Then split.' },
      { kind: 'list', items: ['Prophase', 'Metaphase'] },
    ]);
  });

  it('never yields markup characters from untrusted text as structure', () => {
    expect(cleanReadingText('<b>x</b> [citation needed]')).toBe('<b>x</b>');
    expect(cleanReadingText('in prometaphase.[12][13]:58–67 Next')).toBe('in prometaphase. Next');
  });

  it('titles a chunk from its heading, a generic heading from its parent, or the previous heading', () => {
    const source = '# Mitosis\n\nIntro text.\n\n## Phases\n\n### Overview\n\nBody.\n\nMore body.';
    expect(readingChunkTitle('## Phases\n\n### Overview\n\nBody.', source, source.indexOf('## Phases'))).toBe('Phases');
    expect(readingChunkTitle('### Overview\n\nBody.', source, source.indexOf('### Overview'))).toBe('Phases: Overview');
    expect(readingChunkTitle('More body.', source, source.indexOf('More body.'))).toBe('Phases (continued)');
    expect(readingChunkTitle('Plain text only.')).toBeNull();
  });

  it('estimates reading minutes and detects placeholder titles', () => {
    expect(readingMinutes('word '.repeat(600))).toBe(3);
    expect(readingMinutes('')).toBe(1);
    expect(isPlaceholderTitle('Part 2')).toBe(true);
    expect(isPlaceholderTitle('Part 3: Key Concept')).toBe(true);
    expect(isPlaceholderTitle('Phases')).toBe(false);
  });
});
