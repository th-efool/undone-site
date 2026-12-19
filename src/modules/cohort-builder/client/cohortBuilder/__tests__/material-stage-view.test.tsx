// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { cohortWorkspaceSchema, type CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';

const extractors = vi.hoisted(() => ({
  pdf: vi.fn(),
}));

vi.mock('@/src/client/lib/sourceExtractors/webClientExtractor', () => ({
  extractWebClient: vi.fn().mockResolvedValue({
    title: 'System design guide',
    host: 'example.com',
    kind: 'web',
    text: 'Extracted web content',
    locations: [{ start: 0, end: 20 }],
    provenance: { parserVersion: 'test', rawChecksum: 'b'.repeat(64), scope: 'main_article' },
    checksum: 'b'.repeat(64),
  }),
}));

vi.mock('@/src/client/lib/sourceExtractors/youtubeClientExtractor', () => ({
  extractYoutubeClient: vi.fn().mockResolvedValue({
    text: 'Extracted youtube transcript',
    locations: [{ start: 0, end: 28 }],
    provenance: { parserVersion: 'test', rawChecksum: 'c'.repeat(64), scope: 'video_observation' },
    checksum: 'c'.repeat(64),
  }),
}));

vi.mock('@/src/client/lib/sourceExtractors/pdfClientExtractor', () => ({
  extractPdfClient: (...args: unknown[]) => extractors.pdf(...args),
}));

import { MaterialStageView } from '../stages/MaterialStageView';
import { describePlaylistAdd, parsePastedInput } from '../stages/sourceIntake';

function workspaceWith(overrides?: Partial<CohortWorkspace>): CohortWorkspace {
  return cohortWorkspaceSchema.parse({
    schemaVersion: 1,
    title: 'Distributed Systems Cohort',
    intent: 'Master Distributed Consensus',
    audience: 'Engineers',
    dailyMinutes: 30,
    lessons: [],
    sources: [],
    chunks: [],
    understanding: [],
    analyses: [],
    processing: { status: 'idle', stage: 'done', generation: 1, sourceFingerprint: null, error: null },
    journey: { version: 1, step: 'material_input', branch: 'have_material', processingStarted: false, intentVersion: 0 },
    ...overrides,
  });
}

const note = (id: string, label = 'Notes') => ({
  id,
  version: 1,
  label,
  text: 'some content',
  checksum: null,
  state: 'ready' as const,
});

function setup(ws: CohortWorkspace, result: boolean | ((a: any) => boolean | Promise<boolean>) = true) {
  const actions: any[] = [];
  const dispatch = vi.fn(async (a: any) => {
    actions.push(a);
    return typeof result === 'function' ? result(a) : result;
  });
  const view = render(<MaterialStageView workspace={ws} dispatchAction={dispatch} />);
  return { actions, dispatch, ...view };
}

async function paste(value: string) {
  const box = screen.getByLabelText('Paste a link or your notes');
  await act(async () => {
    fireEvent.change(box, { target: { value } });
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  });
  return box as HTMLTextAreaElement;
}

describe('Sources view (material_input)', () => {
  beforeEach(() => {
    extractors.pdf.mockReset();
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }) as any;
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('offers one smart paste box, a working upload, and Find for me', () => {
    const { container } = setup(workspaceWith());
    expect(screen.getByRole('heading', { level: 1, name: 'Your sources' })).toBeTruthy();
    expect(screen.getByLabelText('Paste a link or your notes').tagName).toBe('TEXTAREA');
    const upload = screen.getByRole('button', { name: 'Upload a file' });
    expect(upload.hasAttribute('disabled')).toBe(false);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput.accept).toContain('.pdf');
    expect(screen.getByRole('button', { name: 'Find for me' })).toBeTruthy();
    // No fake mode toggles that do nothing.
    expect(container.querySelector('[aria-pressed]')).toBeNull();
  });

  it('classifies a YouTube link and a web article link', async () => {
    const { actions } = setup(workspaceWith());
    await paste('https://youtu.be/dQw4w9WgXcQ');
    expect(actions).toContainEqual(
      expect.objectContaining({ type: 'add_youtube_source', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', mode: 'video_observation' })
    );
    await paste('https://example.com/system-design');
    expect(actions).toContainEqual(
      expect.objectContaining({ type: 'add_web_source', url: 'https://example.com/system-design', label: 'System design guide' })
    );
  });

  it('adds plain pasted text as a text source with a readable title', async () => {
    const { actions } = setup(workspaceWith());
    const box = await paste('Raft keeps a replicated log.\nLeaders send heartbeats.');
    expect(actions).toContainEqual({
      type: 'add_text_source',
      label: 'Raft keeps a replicated log.',
      text: 'Raft keeps a replicated log.\nLeaders send heartbeats.',
    });
    expect(box.value).toBe('');
    expect(screen.getByRole('status').textContent).toMatch(/Added your text/);
  });

  it('keeps a failed link in the box with a plain error', async () => {
    setup(workspaceWith(), false);
    const box = await paste('https://example.com/my-article');
    expect(box.value).toBe('https://example.com/my-article');
    expect(screen.getByRole('alert').textContent).toMatch(/couldn't add that link/i);
  });

  it('tells the user when playlist videos are skipped instead of silently truncating', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        isPlaylist: true,
        title: 'Intro to Rust',
        videos: [
          { videoId: 'vid11111111', title: 'Lesson 1' },
          { videoId: 'vid22222222', title: 'Lesson 2' },
        ],
        skippedUnembeddableCount: 1,
      }),
    }) as any;
    const { actions } = setup(workspaceWith());
    await paste('https://www.youtube.com/playlist?list=PL12345');
    expect(actions).toContainEqual({
      type: 'add_youtube_sources_batch',
      videos: [
        { url: 'https://www.youtube.com/watch?v=vid11111111', label: 'Lesson 1', mode: 'video_observation' },
        { url: 'https://www.youtube.com/watch?v=vid22222222', label: 'Lesson 2', mode: 'video_observation' },
      ],
    });
    expect(screen.getByRole('status').textContent).toBe(
      "Added 2 of 3 videos from “Intro to Rust” — 1 can't be played here because its owner turned off embedding."
    );
  });

  it('explains capacity limits for playlists and blocks adds when full', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        isPlaylist: true,
        title: 'Course',
        videos: [
          { videoId: 'vid11111111', title: 'Lesson 1' },
          { videoId: 'vid22222222', title: 'Lesson 2' },
        ],
      }),
    }) as any;
    const sources = Array.from({ length: 99 }, (_, i) => note(`src-${i}`, `Source ${i}`));
    const { actions } = setup(workspaceWith({ sources }));
    await paste('https://www.youtube.com/playlist?list=PL12345');
    expect(actions[0].videos).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toMatch(/Added 1 of 2 videos .*didn't fit because a cohort holds up to 100 sources/);

    cleanup();
    setup(workspaceWith({ sources: [...sources, note('src-99')] }));
    expect((screen.getByLabelText('Paste a link or your notes') as HTMLTextAreaElement).disabled).toBe(true);
    expect(screen.getByText(/the most a cohort can hold/)).toBeTruthy();
  });

  it('dispatches once on rapid repeated submits', async () => {
    let calls = 0;
    render(
      <MaterialStageView
        workspace={workspaceWith()}
        dispatchAction={async () => {
          calls++;
          await new Promise(r => setTimeout(r, 30));
          return true;
        }}
      />
    );
    fireEvent.change(screen.getByLabelText('Paste a link or your notes'), { target: { value: 'https://example.com/once' } });
    const add = screen.getByRole('button', { name: 'Add' });
    await act(async () => {
      fireEvent.click(add);
      fireEvent.click(add);
      fireEvent.click(add);
      await new Promise(r => setTimeout(r, 60));
    });
    expect(calls).toBe(1);
  });

  it('reads PDFs with the PDF extractor and never as raw text', async () => {
    extractors.pdf.mockResolvedValue({
      text: 'Chapter one text',
      locations: [{ start: 0, end: 16, page: 1 }],
      provenance: { parserVersion: 'pdfjs-test', rawChecksum: 'd'.repeat(64), scope: 'selected_pages', pageCount: 1 },
      checksum: 'd'.repeat(64),
      pageCount: 1,
      thumbnailUrl: 'data:image/webp;base64,xx',
    });
    const { actions, container } = setup(workspaceWith());
    const file = new File(['%PDF-1.7 binary'], 'consensus_notes.pdf', { type: 'application/pdf' });
    await act(async () => {
      fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    });
    expect(extractors.pdf).toHaveBeenCalledWith(file);
    expect(actions).toEqual([
      {
        type: 'add_pdf_source',
        label: 'consensus notes',
        extraction: {
          text: 'Chapter one text',
          locations: [{ start: 0, end: 16, page: 1 }],
          provenance: { parserVersion: 'pdfjs-test', rawChecksum: 'd'.repeat(64), scope: 'selected_pages', pageCount: 1 },
          checksum: 'd'.repeat(64),
        },
      },
    ]);
    expect(JSON.stringify(actions)).not.toContain('%PDF');
  });

  it('explains scanned PDFs in plain words', async () => {
    extractors.pdf.mockRejectedValue(new Error('No selectable text found'));
    const { actions, container } = setup(workspaceWith());
    const file = new File(['%PDF'], 'scan.pdf', { type: 'application/pdf' });
    await act(async () => {
      fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    });
    expect(actions).toHaveLength(0);
    expect(screen.getByRole('alert').textContent).toMatch(/couldn't find any text in “scan.pdf”/);
  });

  it('uploads plain text files as text sources', async () => {
    const { actions, container } = setup(workspaceWith());
    const file = new File(['# Quorums\nMajorities overlap.'], 'quorums.md', { type: 'text/markdown' });
    await act(async () => {
      fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    });
    await waitFor(() =>
      expect(actions).toEqual([{ type: 'add_text_source', label: 'quorums', text: '# Quorums\nMajorities overlap.' }])
    );
  });

  it('renders added material cards with plain type labels and remove buttons', () => {
    setup(
      workspaceWith({
        sources: [
          { ...note('src-1', 'System Design Article'), input: { kind: 'web', url: 'https://example.com/a' } },
          {
            ...note('src-2', 'Lecture'),
            input: { kind: 'youtube', url: 'https://www.youtube.com/watch?v=12345678901', mode: 'video_observation' },
          },
          { ...note('src-3', 'Whitepaper'), input: { kind: 'pdf', uploadId: '11111111-1111-4111-8111-111111111111' } },
        ],
      })
    );
    const added = screen.getByRole('region', { name: 'Added material' });
    expect(added.textContent).toContain('Web Article');
    expect(added.textContent).toContain('YouTube Video');
    expect(added.textContent).toContain('PDF Document');
    expect(screen.getByRole('button', { name: 'Remove source 1' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Retry/i })).toBeNull();
  });

  it('surfaces a failed remove and keeps the source', async () => {
    setup(workspaceWith({ sources: [note('src-del-1', 'Source To Remove')] }), false);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Remove source 1' }));
    });
    expect(screen.getByRole('alert').textContent).toMatch(/couldn't remove that/);
    expect(screen.getByText('Source To Remove')).toBeTruthy();
  });

  it('puts "Build my cohort" at the end with a reason while disabled', async () => {
    const { rerender, actions, dispatch } = setup(workspaceWith());
    const build = screen.getByRole('button', { name: 'Build my cohort' }) as HTMLButtonElement;
    expect(build.disabled).toBe(true);
    const reasonId = build.getAttribute('aria-describedby');
    expect(reasonId && document.getElementById(reasonId)?.textContent).toMatch(/Add at least one link, file, or piece of text/);
    // Primary action comes after the material list, not above the heading.
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.compareDocumentPosition(build) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // With a goal and no sources, there is still a way forward.
    expect(screen.getByRole('button', { name: /Build from my goal alone/ })).toBeTruthy();

    rerender(<MaterialStageView workspace={workspaceWith({ sources: [note('src-1')] })} dispatchAction={dispatch} />);
    expect(build.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(build);
    });
    expect(actions).toContainEqual({ type: 'begin_material_processing' });
  });
});

describe('source input helpers', () => {
  it('parses link lists, normalises http and www, and keeps prose as text', () => {
    expect(parsePastedInput('www.example.com/a http://example.com/b')).toEqual({
      kind: 'links',
      links: ['https://www.example.com/a', 'https://example.com/b'],
      invalid: [],
    });
    expect(parsePastedInput('Read https://example.com later')).toEqual({ kind: 'text', text: 'Read https://example.com later' });
    expect(parsePastedInput('   ')).toEqual({ kind: 'empty' });
  });

  it('describes playlist adds plainly', () => {
    expect(describePlaylistAdd({ title: 'X', added: 8, available: 8, skippedUnembeddable: 4 })).toBe(
      "Added 8 of 12 videos from “X” — 4 can't be played here because their owners turned off embedding."
    );
    expect(describePlaylistAdd({ added: 3, available: 3, skippedUnembeddable: 0 })).toBe('Added 3 videos.');
  });
});
