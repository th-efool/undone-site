// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { emptyDoc } from '@undone/canvas/core';
import { NotesCanvas } from '../NotesCanvas';
import {
  chunkDeepLink,
  extractBacklinks,
  extractFlashcards,
  miniKanbanBlock,
} from '../learningBlocks';
import { UNDONE_BLOCK_REGISTRY } from '../undoneBlocks';

afterEach(cleanup);

describe('Learning OS Blocks', () => {
  it('flips flashcards and cycles mastery interactively inside NotesCanvas', () => {
    const doc = emptyDoc();
    doc.objects['fc-1'] = UNDONE_BLOCK_REGISTRY.createObject('undone:flashcard', {
      id: 'fc-1',
      x: 20,
      y: 20,
      z: 1,
      props: { front: 'What is spaced repetition?', back: 'Reviewing at increasing intervals.', mastery: 'new' },
    });

    const onSceneChange = vi.fn();
    render(
      <NotesCanvas
        noteId="n-fc"
        initialScene={{ doc: doc as unknown as Record<string, unknown>, elements: [], appState: { viewBackgroundColor: '#000000' }, files: {} }}
        onSceneChange={onSceneChange}
      />,
    );

    expect(screen.getByText('What is spaced repetition?')).toBeTruthy();
    fireEvent.click(screen.getByText('Flip'));
    expect(screen.getByText('Reviewing at increasing intervals.')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Mastery: new'));
    expect(screen.getByLabelText('Mastery: learning')).toBeTruthy();
    expect(onSceneChange).toHaveBeenCalled();
  });

  it('toggles mini-kanban tasks and exports Markdown checklists', () => {
    const doc = emptyDoc();
    doc.objects['kb-1'] = UNDONE_BLOCK_REGISTRY.createObject('undone:mini-kanban', {
      id: 'kb-1',
      x: 20,
      y: 20,
      z: 1,
      props: {
        title: 'Week 2',
        columns: [{ id: 'todo', title: 'To Do', items: [{ id: 'i1', text: 'Read paper', done: false }] }],
      },
    });

    const md = miniKanbanBlock.toMarkdown!(doc.objects['kb-1'] as never);
    expect(md).toContain('### Week 2');
    expect(md).toContain('- [ ] Read paper');

    render(
      <NotesCanvas
        noteId="n-kb"
        initialScene={{ doc: doc as unknown as Record<string, unknown>, elements: [], appState: { viewBackgroundColor: '#000000' }, files: {} }}
        onSceneChange={vi.fn()}
      />,
    );

    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
  });

  it('builds safe chunk deep links and extracts flashcards + backlinks', () => {
    expect(chunkDeepLink({ cohortId: 'c1', lessonId: 'l2', chunkId: 'k3', timestampSec: 45.8 })).toBe(
      '/play?cohort=c1&lesson=l2&chunk=k3&t=45',
    );

    const doc = emptyDoc();
    doc.objects['fc-1'] = UNDONE_BLOCK_REGISTRY.createObject('undone:flashcard', {
      id: 'fc-1',
      x: 0,
      y: 0,
      z: 1,
      props: { front: 'Q', back: 'A', mastery: 'mastered', sourceChunkId: 'k3' },
    });
    doc.objects['bl-1'] = UNDONE_BLOCK_REGISTRY.createObject('undone:backlink', {
      id: 'bl-1',
      x: 0,
      y: 200,
      z: 2,
      props: { noteId: 'n-other', title: 'Memory Consolidation' },
    });
    doc.objects['txt-1'] = {
      id: 'txt-1',
      type: 'text',
      x: 0,
      y: 350,
      w: 200,
      h: 40,
      rotation: 0,
      z: 3,
      parentId: null,
      locked: false,
      opacity: 1,
      meta: {},
      text: 'See also [[Active Recall]] and [[Memory Consolidation]]',
      fontSize: 16,
      font: 'sans',
      align: 'left',
      color: '#fff',
    };

    expect(extractFlashcards(doc)).toEqual([
      { id: 'fc-1', front: 'Q', back: 'A', mastery: 'mastered', sourceChunkId: 'k3' },
    ]);
    const links = extractBacklinks(doc);
    expect(links.map((l) => l.title)).toEqual(['Memory Consolidation', 'Active Recall', 'Memory Consolidation']);
  });
});
