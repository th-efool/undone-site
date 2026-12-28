/**
 * Keeps the package publishable on its own: no imports outside it, no host app code,
 * and every layer depends only on itself and `core`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED_BARE_BY_LAYER: Record<string, ReadonlySet<string>> = {
  react: new Set(['react', 'react-dom']),
  blocks: new Set(['react']),
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const importsOf = (code: string) =>
  [...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)].map((match) => match[1] as string);

/** `core`, `import-excalidraw`, `react`, …, or `.` for files directly in src. */
const layerOf = (path: string) => {
  const parts = relative(SRC, path).split(sep);
  return parts.length > 1 ? (parts[0] as string) : '.';
};

const files = sourceFiles(SRC);

describe('package boundaries', () => {
  it('has source files to check', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it.each(files.map((file) => [relative(SRC, file), file]))('%s imports only allowed packages or relative .js paths that exist', (_name, file) => {
    const layer = layerOf(file);
    const allowedBare = ALLOWED_BARE_BY_LAYER[layer];
    for (const spec of importsOf(readFileSync(file, 'utf8'))) {
      if (!spec.startsWith('./') && !spec.startsWith('../')) {
        expect(allowedBare?.has(spec) ?? false, `disallowed bare import "${spec}" in layer "${layer}"`).toBe(true);
        continue;
      }
      expect(spec.endsWith('.js'), `"${spec}" needs a .js extension for Node ESM`).toBe(true);
      const base = resolve(dirname(file), spec.replace(/\.js$/, ''));
      const exists = existsSync(`${base}.ts`) || existsSync(`${base}.tsx`);
      expect(exists, `"${spec}" does not exist`).toBe(true);
      expect(base.startsWith(SRC), `"${spec}" leaves the package`).toBe(true);
    }
  });

  it.each(files.filter((file) => layerOf(file) !== '.').map((file) => [relative(SRC, file), file]))(
    '%s depends only on its own layer and core',
    (_name, file) => {
      const layer = layerOf(file);
      for (const spec of importsOf(readFileSync(file, 'utf8'))) {
        if (!spec.startsWith('./') && !spec.startsWith('../')) continue;
        const target = layerOf(resolve(dirname(file), spec));
        expect([layer, 'core'], `${layer} imports ${target}`).toContain(target);
      }
    },
  );
});
