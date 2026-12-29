import * as esbuild from 'esbuild';
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const canvas = (name) => path.resolve(`../canvas/dist/${name}/index.js`);
const options = {
  bundle: true, platform: 'node', format: 'esm', target: 'node20', legalComments: 'none', logLevel: 'warning',
  alias: { '@undone/canvas/core': canvas('core'), '@undone/canvas/import-excalidraw': canvas('import-excalidraw') },
  // Only this bundle sees them: a global DOMParser would make other code on a server think it runs in a browser.
  inject: ['src/dom.ts'],
};

fs.rmSync('dist', { recursive: true, force: true });
await esbuild.build({ ...options, entryPoints: ['src/index.ts'], outfile: 'dist/index.js' });
// Everything in one file, so that nothing has to be installed next to it.
await esbuild.build({ ...options, entryPoints: ['src/cli.ts'], outfile: 'dist/cli.js', minify: true, banner: { js: '#!/usr/bin/env node' } });
execFileSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.resolve('typescript'))), 'tsc.js'), '-p', 'tsconfig.build.json'], { stdio: 'inherit' });
// `npx` can run a packed program straight from an address, so the site serves it itself.
const out = path.resolve('../../public/mcp');
fs.mkdirSync(out, { recursive: true });
const [{ filename }] = JSON.parse(execSync(`npm pack --json --ignore-scripts --pack-destination ${JSON.stringify(out)}`, { encoding: 'utf8' }));
fs.renameSync(path.join(out, filename), path.join(out, 'undone-mcp.tgz'));
fs.writeFileSync('dist/index.d.ts', "export * from './types/notes-mcp/src/index';\n");
