export const MCP_APPS = { code: 'Claude Code', codex: 'Codex', vscode: 'VS Code', desktop: 'Claude Desktop, Antigravity, Cursor and others', folder: 'A folder, free', http: 'Nothing to install, Elite' } as const;
export type McpApp = keyof typeof MCP_APPS;

/** What to paste where. The program comes from this site: `packages/notes-mcp/build.mjs` packs it into `public/mcp`. */
export function mcpSetup(app: McpApp, origin: string, key: string): { line: string; text: string } {
  const program = `${origin}/mcp/undone-mcp.tgz`;
  const other = origin === 'https://www.undone.one' ? [] : ['--url', origin];
  const file = (undone: object) => JSON.stringify({ mcpServers: { undone } }, null, 2);
  switch (app) {
    case 'code':
      // Another option has to stand between --env and the name, or Claude Code takes the name for a variable.
      return { line: 'Run this once in a terminal. It needs Node.js on your computer.', text: `claude mcp add --env UNDONE_MCP_KEY=${key} --scope user undone -- npx -y ${[program, ...other].join(' ')}` };
    case 'codex':
      return { line: 'Run this once in a terminal, then start Codex again. It needs Node.js on your computer.', text: `codex mcp add undone --env UNDONE_MCP_KEY=${key} -- npx -y ${[program, ...other].join(' ')}` };
    case 'vscode':
      return { line: 'For GitHub Copilot. Open the Command Palette, run “MCP: Open User Configuration” and put this in the file. It needs Node.js on your computer.', text: JSON.stringify({ servers: { undone: { type: 'stdio', command: 'npx', args: ['-y', program, ...other], env: { UNDONE_MCP_KEY: key } } } }, null, 2) };
    case 'desktop':
      return { line: 'In Claude Desktop: Settings, Developer, Edit Config. In Antigravity, Cursor, Windsurf, Gemini CLI or Cline: their MCP settings file. Put this in it and start the tool again. It needs Node.js on your computer.', text: file({ command: 'npx', args: ['-y', program, ...other], env: { UNDONE_MCP_KEY: key } }) };
    case 'folder':
      return { line: 'For a folder on your computer, such as a clone of your notes repository. No key, and nothing leaves your computer.', text: file({ command: 'npx', args: ['-y', program, '--dir', '/path/to/your/notes'] }) };
    case 'http':
      return { line: 'Run this once in a terminal. Other tools take the same address and header.', text: `claude mcp add --scope user --transport http undone ${origin}/api/notes/mcp --header "Authorization: Bearer ${key}"` };
  }
}
