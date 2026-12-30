import { describe, expect, it } from 'vitest';
import { frontOrder } from '../ProfileParts';

const shown = ['a', 'b', 'c', 'd', 'e'];
describe('putting a badge somewhere else', () => {
  it('keeps the order it is given at the front', () => {
    expect(frontOrder(shown, ['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'c', 'a']);
    expect(frontOrder(shown, ['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
  });
  it('keeps everybody before it too, or it would not stay there', () => expect(frontOrder(shown, [], 'd', 'b')).toEqual(['a', 'd']));
  it('takes it off the front when it is put further back', () => expect(frontOrder(shown, ['a', 'b', 'c'], 'a', 'e')).toEqual(['b', 'c']));
  it('does nothing where nothing changes', () => {
    expect(frontOrder(shown, ['a'], 'a', 'a')).toBeNull();
    expect(frontOrder(shown, ['a'], 'd', 'e')).toBeNull();
    expect(frontOrder(shown, ['a'], 'd', 'gone')).toBeNull();
  });
});
