import { describe, expect, it } from 'vitest';
import { uniqueTitleInNotebook } from '../notes.utils';

describe('uniqueTitleInNotebook', () => {
  it('keeps wanted title when free', () => {
    expect(uniqueTitleInNotebook('Untitled Note', [])).toBe('Untitled Note');
    expect(uniqueTitleInNotebook('Physics', ['Chemistry', 'Math'])).toBe('Physics');
  });

  it('auto-increments duplicate titles cleanly', () => {
    expect(uniqueTitleInNotebook('Untitled Note', ['Untitled Note'])).toBe('Untitled Note 2');
    expect(uniqueTitleInNotebook('Untitled Note', ['Untitled Note', 'Untitled Note 2'])).toBe('Untitled Note 3');
    expect(uniqueTitleInNotebook('Untitled Board', ['untitled board', 'Untitled Board 2', 'Untitled Board 3'])).toBe('Untitled Board 4');
  });

  it('fills gaps and increments numbered titles', () => {
    expect(uniqueTitleInNotebook('Lecture 2', ['Lecture', 'Lecture 2', 'Lecture 3'])).toBe('Lecture 4');
    expect(uniqueTitleInNotebook('   ', ['Untitled Note'])).toBe('Untitled Note 2');
  });
});
