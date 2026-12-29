import { describe, expect, it } from 'vitest';
import { sectionOf } from '../sections';

describe('which part of Settings an address opens', () => {
  it('keeps every older link to plans, family and MCP working', () => {
    expect(sectionOf('plans', undefined)).toBe('plans');
    expect(sectionOf('plans', 'billing')).toBe('plans');
    expect(sectionOf(undefined, 'billing')).toBe('plans');
    expect(sectionOf('plans', 'family')).toBe('family');
    expect(sectionOf('plans', 'mcp')).toBe('mcp');
  });
  it('starts at the account when it does not know', () => {
    expect(sectionOf(undefined, undefined)).toBe('account');
    expect(sectionOf('nonsense', ['x'])).toBe('account');
  });
});
