// Copy a remote database into the local Docker Postgres (docker-compose.yml) and save it as the "local" profile.
//   npm run db:pull                 copy from the database .env uses now
//   npm run db:pull -- neon-new     copy from the saved profile .env.db/neon-new.env
// Then: npm run db -- use local     (and back with: npm run db -- use neon-new)
// Needs Docker Desktop running. pg_dump/psql run inside the postgres:17 image, so no local Postgres install is needed.
// Connection strings are never printed.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

const LOCAL_URL = 'postgresql://undone:undone@localhost:54329/undone';
const root = process.cwd();
const fail = message => { console.error(message); process.exit(1); };
const [profile] = process.argv.slice(2);
const source = profile ? path.join(root, '.env.db', `${profile}.env`) : path.join(root, '.env');
if (!existsSync(source)) fail(`No ${profile ? `profile "${profile}"` : '.env'} to copy from.`);
const env = parseEnv(readFileSync(source, 'utf8'));
const remote = env.DIRECT_URL || env.DATABASE_URL;
if (!remote) fail('Source has no DIRECT_URL or DATABASE_URL.');
if (remote.includes('localhost:54329')) fail('Source is already the local copy; pick a remote profile: npm run db:pull -- <profile>.');

const run = (args, label) => {
  const result = spawnSync('docker', args, { stdio: 'inherit', cwd: root });
  if (result.status !== 0) fail(`${label} failed. Is Docker Desktop running?`);
};
run(['compose', 'up', '-d', '--wait', 'db'], 'Starting local Postgres');
run(['compose', 'exec', '-T', 'db', 'psql', '-U', 'undone', '-d', 'undone', '-q', '-c',
  'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;'], 'Resetting local schema');

console.log('Dumping remote and restoring locally...');
const dump = spawn('docker', ['run', '--rm', '-e', 'SRC', 'postgres:17', 'sh', '-c',
  'pg_dump --no-owner --no-privileges --schema=public "$SRC"'], { env: { ...process.env, SRC: remote }, stdio: ['ignore', 'pipe', 'inherit'] });
const restore = spawn('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'undone', '-d', 'undone', '-q', '-v', 'ON_ERROR_STOP=1'],
  { cwd: root, stdio: ['pipe', 'ignore', 'inherit'] });
dump.stdout.pipe(restore.stdin);
const done = child => new Promise(resolve => child.on('close', resolve));
const [dumpCode, restoreCode] = await Promise.all([done(dump), done(restore)]);
if (dumpCode !== 0 || restoreCode !== 0) fail(`Copy failed (pg_dump ${dumpCode}, psql ${restoreCode}).`);

mkdirSync(path.join(root, '.env.db'), { recursive: true });
writeFileSync(path.join(root, '.env.db', 'local.env'), `DATABASE_URL=${LOCAL_URL}\nDIRECT_URL=${LOCAL_URL}\n`);
console.log('Local copy ready. Switch to it with: npm run db -- use local');
