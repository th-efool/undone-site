import { createInterface } from 'node:readline';
import { stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { HttpCohortMcpAdapter } from './cohort/httpCohortAdapter.js';
import { handleJsonRpcMessage, SERVER_VERSION, type JsonRpcRequest } from './protocol/jsonRpcServer';
import { GitHubFiles, leaseFrom } from './storage/githubLeaseStorage';
import { LocalFiles } from './storage/localDirStorage';
import { Workspace } from './storage/workspace';
import { runNotesTool } from './tools/index';

const HELP = `Undone MCP ${SERVER_VERSION}: your notes, tasks and cohorts for Claude and other AI tools.

  --key <undone_mcp_...>   your notes on Undone (or UNDONE_MCP_KEY)
  --dir <folder>           a folder of notes on this computer (or UNDONE_NOTES_DIR)
  --read-only              look, but never change notes
  --check                  say whether it works, and stop
  --url <address>          another Undone site (or UNDONE_URL)

With both --key and --dir, notes come from the folder and cohorts from Undone.`;

const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};

function readArgs() {
  try {
    return parseArgs({ options: { key: { type: 'string' }, dir: { type: 'string' }, url: { type: 'string' }, 'read-only': { type: 'boolean' }, check: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } }).values;
  } catch (error) {
    return stop(`${(error as Error).message}\n\n${HELP}`);
  }
}

const args = readArgs();
if (args.help || args.version) {
  console.log(args.help ? HELP : SERVER_VERSION);
  process.exit(0);
}
const dir = args.dir ?? process.env.UNDONE_NOTES_DIR;
const key = args.key ?? process.env.UNDONE_MCP_KEY;
const site = args.url ?? process.env.UNDONE_URL ?? 'https://www.undone.one';
if (!dir && !key) stop(HELP);
const address = URL.canParse(site) ? new URL(site) : stop(`"${site}" isn't an address.`);
// The key would be readable on the way.
if (key && address.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(address.hostname)) stop('The key is only sent over https.');
if (dir && !(await stat(dir).then((found) => found.isDirectory(), () => false))) stop(`There is no folder "${dir}".`);

const workspace = new Workspace(dir ? new LocalFiles(dir) : new GitHubFiles(leaseFrom(address.origin, key!)));
const options = { notes: { read: true, write: !args['read-only'] }, ...(key && { cohortAdapter: new HttpCohortMcpAdapter(address.origin, key) }) };

if (args.check) {
  try {
    const { notebooks, total } = (await runNotesTool(workspace, 'list_notes', { limit: 1 })) as { notebooks: unknown[]; total: number };
    console.log(`It works: ${notebooks.length} notebooks, ${total} notes.`);
    process.exit(0);
  } catch (error) {
    stop((error as Error).message);
  }
}

const send = (message: unknown) => process.stdout.write(`${JSON.stringify(message)}\n`);
createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', (line) => {
  if (!line.trim()) return;
  let message: JsonRpcRequest;
  try {
    message = JSON.parse(line) as JsonRpcRequest;
  } catch {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'That is not JSON.' } });
  }
  void handleJsonRpcMessage(workspace, message, options).then((answer) => answer && send(answer));
});
