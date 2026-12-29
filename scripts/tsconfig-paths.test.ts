import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const { paths } = JSON.parse(readFileSync(new URL('../tsconfig.json', import.meta.url), 'utf8')).compilerOptions as {
  paths: Record<string, string[]>;
};

describe('tsconfig paths', () => {
  // The site build follows these too. A types file bundles as nothing, so the import is undefined (React #306 on /notes).
  it('never points an import at a types file', () => {
    expect(Object.entries(paths).filter(([, files]) => files.some((file) => file.endsWith('.d.ts')))).toEqual([]);
  });
});
