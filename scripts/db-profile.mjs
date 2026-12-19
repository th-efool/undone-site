// Dev-only database profiles: keep several Postgres accounts and swap which one the root .env uses.
// Profiles live in .env.db/<name>.env (gitignored) and hold only the database keys. Values are never printed.
//   npm run db -- list            show profiles, marking the active one
//   npm run db -- save <name>     store the current .env database keys as <name>
//   npm run db -- use <name>      write <name>'s keys into .env (restart the dev server after)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

const KEYS = ['DATABASE_URL', 'DIRECT_URL'];
const root = process.cwd();
const envFile = path.join(root, '.env');
const dir = path.join(root, '.env.db');

const fail = message => { console.error(message); process.exit(1); };
const readEnv = () => (existsSync(envFile) ? readFileSync(envFile, 'utf8') : '');
const pick = text => Object.fromEntries(Object.entries(parseEnv(text)).filter(([key]) => KEYS.includes(key)));
const profileFile = name => {
  if (!/^[\w.-]+$/.test(name ?? '')) fail('Give a profile name made of letters, digits, dots, dashes or underscores.');
  return path.join(dir, `${name}.env`);
};
const profiles = () => (existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.env')).map(f => f.slice(0, -4)) : []);

const [command, name] = process.argv.slice(2);

if (command === 'list' || !command) {
  const current = JSON.stringify(pick(readEnv()));
  const names = profiles();
  if (!names.length) console.log('No profiles yet. Save one with: npm run db -- save <name>');
  for (const n of names) {
    const active = JSON.stringify(pick(readFileSync(profileFile(n), 'utf8'))) === current;
    console.log(`${active ? '*' : ' '} ${n}`);
  }
} else if (command === 'save') {
  const values = pick(readEnv());
  if (!values.DATABASE_URL) fail('.env has no DATABASE_URL to save.');
  mkdirSync(dir, { recursive: true });
  writeFileSync(profileFile(name), KEYS.filter(k => values[k]).map(k => `${k}=${values[k]}`).join('\n') + '\n');
  console.log(`Saved the current database as "${name}".`);
} else if (command === 'use') {
  const file = profileFile(name);
  if (!existsSync(file)) fail(`No profile "${name}". Known: ${profiles().join(', ') || 'none'}.`);
  const values = pick(readFileSync(file, 'utf8'));
  if (!values.DATABASE_URL) fail(`Profile "${name}" has no DATABASE_URL.`);
  const lines = readEnv().split(/\r?\n/).filter(line => !KEYS.some(k => line.startsWith(`${k}=`)));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  for (const k of KEYS) if (values[k]) lines.push(`${k}=${values[k]}`);
  writeFileSync(envFile, lines.join('\n') + '\n');
  console.log(`.env now uses "${name}". Restart the dev server and worker to pick it up.`);
} else {
  fail('Usage: npm run db -- list | save <name> | use <name>');
}
