import { configDefaults, defineConfig } from 'vitest/config';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    // Auth.js uses Next's extensionless server imports; let Vite resolve them.
    server: { deps: { inline: ['next-auth'] } },
    exclude: [...configDefaults.exclude, '**/.tmp/**', '**/out/**', '**/.next/**'],
    testTimeout: 30000,
    hookTimeout: 30000,
    env: {
      MONGODB_URI: 'mongodb://localhost:27017/test',
    },
  },
  resolve: {
    alias: {
      '@undone/canvas/core': path.resolve(__dirname, './packages/canvas/src/core/index.ts'),
      '@undone/canvas/import-excalidraw': path.resolve(__dirname, './packages/canvas/src/import-excalidraw/index.ts'),
      '@undone/canvas/react': path.resolve(__dirname, './packages/canvas/src/react/index.ts'),
      '@undone/canvas/blocks': path.resolve(__dirname, './packages/canvas/src/blocks/index.ts'),
      '@undone/canvas/collab': path.resolve(__dirname, './packages/canvas/src/collab/index.ts'),
      '@undone/canvas': path.resolve(__dirname, './packages/canvas/src/index.ts'),
      '@undone/notes-board/canvas': path.resolve(__dirname, './packages/notes-board/src/canvas.ts'),
      '@undone/notes-board/merge': path.resolve(__dirname, './packages/notes-board/src/merge.ts'),
      '@undone/notes-board/feel': path.resolve(__dirname, './packages/notes-board/src/feel.ts'),
      '@undone/notes-board/kanban': path.resolve(__dirname, './packages/notes-board/src/kanban.ts'),
      '@undone/notes-board/surfaces': path.resolve(__dirname, './packages/notes-board/src/surfaces.ts'),
      '@undone/notes-board': path.resolve(__dirname, './packages/notes-board/src/index.ts'),
      '@undone/notes-mcp': path.resolve(__dirname, './packages/notes-mcp/src/index.ts'),
      '@': path.resolve(__dirname, './'),
    },
  },
});
