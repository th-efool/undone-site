import { describe, expect, it } from 'vitest';
import { createStore } from '../../core/store.js';
import { parseCanvasDoc } from '../../core/validate.js';
import { createBlockRegistry, type BlockDefinition } from '../registry.js';

const flashcardDef: BlockDefinition<{ front: string; back: string }, string> = {
  type: 'flashcard',
  label: 'Flashcard',
  defaultSize: { w: 280, h: 160 },
  defaultProps: () => ({ front: '', back: '' }),
  normalizeProps: (raw) => ({
    front: typeof raw.front === 'string' ? raw.front.trim() : '',
    back: typeof raw.back === 'string' ? raw.back.trim() : '',
  }),
  render: (ctx) => `${ctx.object.props.front} / ${ctx.object.props.back}`,
};

describe('createBlockRegistry', () => {
  it('registers, rejects duplicates unless replace=true, unregisters, and lists', () => {
    const reg = createBlockRegistry<string>();
    reg.register(flashcardDef);
    expect(reg.has('flashcard')).toBe(true);
    expect(reg.list()).toHaveLength(1);

    expect(() => reg.register(flashcardDef)).toThrow(/already registered/);
    expect(() => reg.register({ ...flashcardDef, type: '   ' })).toThrow(/non-empty/);

    reg.register({ ...flashcardDef, label: 'Card v2' }, { replace: true });
    expect(reg.get('flashcard')?.label).toBe('Card v2');

    expect(reg.unregister('flashcard')).toBe(true);
    expect(reg.has('flashcard')).toBe(false);
  });

  it('creates valid BlockObjects and put ops that pass parseCanvasDoc', () => {
    const reg = createBlockRegistry<string>([flashcardDef]);
    expect(() => reg.createObject('missing', { id: 'x', x: 0, y: 0, z: 1 })).toThrow(/unregistered/);

    const store = createStore();
    store.apply([
      reg.createPutOp('flashcard', {
        id: 'fc-1',
        x: 50,
        y: 80,
        z: 1,
        props: { front: '  Q1  ', back: 123 as unknown as string },
      }),
    ]);

    const doc = store.getDoc();
    expect(parseCanvasDoc(doc)).toEqual({ ok: true, doc });
    expect(doc.objects['fc-1']).toMatchObject({
      type: 'block',
      w: 280,
      h: 160,
      blockType: 'flashcard',
      props: { front: 'Q1', back: '' },
    });
  });
});
