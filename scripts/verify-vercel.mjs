#!/usr/bin/env node
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');

function step(name, cmd) {
  console.log(`\n▶ [Vercel Pre-Verify] ${name}...`);
  const start = Date.now();
  try {
    execSync(cmd, { cwd: rootDir, stdio: 'inherit', env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=4096' } });
    const duration = ((Date.now() - start) / 1000).toFixed(1);
    console.log(`✔ [Vercel Pre-Verify] ${name} PASSED in ${duration}s`);
  } catch (err) {
    console.error(`\n✖ [Vercel Pre-Verify] ${name} FAILED!`);
    process.exit(1);
  }
}

console.log('🔍 ========================================================');
console.log('   Running Vercel Deployment Pre-Verification Pipeline     ');
console.log('===========================================================');

// 1. Verify and initialize submodules
step('Checking Git Submodules', 'node scripts/ensure-submodules.mjs');

// 2. Prebuild internal packages (guarantees up-to-date declaration files)
step('Building Internal Packages', 'npm run prebuild');

// 3. Prisma Client Generation (guarantees up-to-date database client types)
step('Prisma Client Generation', 'npx prisma generate');

// 4. TypeScript Verification (authoritative blocker across entire codebase)
step('TypeScript Verification', 'npx tsc --noEmit --incremental false');

// 5. Full Production Build (matching Vercel serverless environment)
step('Production Build Simulation', 'node --max-old-space-size=4096 --import ./scripts/register-root-environment.mjs ./node_modules/next/dist/bin/next build');

// 6. Verify no dynamic client chunk compiled to `export default void 0` (React #306)
console.log('\n▶ [Vercel Pre-Verify] Checking built client chunks for void 0 default exports...');
const chunksDir = join(rootDir, '.next', 'static', 'chunks');
if (existsSync(chunksDir)) {
  const badChunks = [];
  for (const file of readdirSync(chunksDir)) {
    if (!file.endsWith('.js')) continue;
    const content = readFileSync(join(chunksDir, file), 'utf8');
    if (content.length < 350 && content.includes('t.s(["default",0,void 0])')) {
      badChunks.push(file);
    }
  }
  if (badChunks.length > 0) {
    console.error(`\n✖ [Vercel Pre-Verify] Found void 0 default-export chunk(s): ${badChunks.join(', ')}`);
    process.exit(1);
  }
}
console.log('✔ [Vercel Pre-Verify] Client chunks verified.');

console.log('\n===========================================================');
console.log('🎉 VERIFICATION SUCCESS: Project is ready for Vercel deploy!');
console.log('===========================================================\n');
