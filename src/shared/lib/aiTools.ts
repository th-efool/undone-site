/**
 * How popular AI tools connect to one of our MCP addresses with a key: a remote server over HTTP with `Authorization: Bearer <key>`.
 * Checked against each tool's own documentation on 2026-12-29. Used wherever Undone hands out a key, so the steps are written once.
 */
export interface AiToolSetup {
  /** What to do with it, in one or two sentences. */
  steps: string;
  /** Each is copied by itself. `label` only where there are several. */
  copy: { label?: string; text: string }[];
}
export interface AiTool { id: string; name: string; setup: (url: string, key: string) => AiToolSetup }

const bearer = (key: string) => `Bearer ${key}`;
const json = (value: unknown) => JSON.stringify(value, null, 2);
const servers = (server: object) => json({ mcpServers: { undone: server } });

export const AI_TOOLS = [
  { id: 'claude-code', name: 'Claude Code', setup: (url, key) => ({ steps: 'Run this once in a terminal.', copy: [{ text: `claude mcp add --transport http --scope user undone ${url} --header "Authorization: ${bearer(key)}"` }] }) },
  {
    id: 'claude', name: 'Claude app', setup: (url, key) => ({
      steps: 'In Claude, open Customize, Connectors, Add custom connector and paste the address. Choose API key as the way to sign in, sent as Authorization: Bearer, then paste the key.', copy: [{ label: 'Address', text: url }, { label: 'Key', text: key }],
    }),
  },
  {
    id: 'codex', name: 'Codex', setup: (url, key) => ({
      steps: 'Add this to the file .codex/config.toml in your home folder, then start Codex again. The command line, the editor extension and the desktop app all read it.', copy: [{ text: `[mcp_servers.undone]\nurl = "${url}"\nhttp_headers = { "Authorization" = "${bearer(key)}" }` }],
    }),
  },
  {
    id: 'antigravity', name: 'Antigravity', setup: (url, key) => ({
      steps: 'Run the command in a terminal. Or open MCP Servers in Antigravity, edit its config and put the second part in.',
      copy: [{ label: 'Command', text: `agy mcp add --type http -H "Authorization: ${bearer(key)}" undone ${url}` }, { label: 'Config', text: servers({ serverUrl: url, headers: { Authorization: bearer(key) } }) }],
    }),
  },
  { id: 'cursor', name: 'Cursor', setup: (url, key) => ({ steps: 'Put this in the file .cursor/mcp.json in your home folder, then start Cursor again.', copy: [{ text: servers({ url, headers: { Authorization: bearer(key) } }) }] }) },
  {
    id: 'vscode', name: 'VS Code', setup: (url, key) => ({
      steps: 'For GitHub Copilot. Open the Command Palette, run “MCP: Open User Configuration” and put this in the file.', copy: [{ text: json({ servers: { undone: { type: 'http', url, headers: { Authorization: bearer(key) } } } }) }],
    }),
  },
  { id: 'gemini', name: 'Gemini CLI', setup: (url, key) => ({ steps: 'Run this once in a terminal.', copy: [{ text: `gemini mcp add --scope user --transport http --header "Authorization: ${bearer(key)}" undone ${url}` }] }) },
  { id: 'windsurf', name: 'Windsurf', setup: (url, key) => ({ steps: 'Now called Devin Desktop. Open its MCP settings, edit the config file, put this in and press refresh.', copy: [{ text: servers({ url, headers: { Authorization: bearer(key) } }) }] }) },
  { id: 'zed', name: 'Zed', setup: (url, key) => ({ steps: 'Run “zed: open settings file” and add this to it.', copy: [{ text: json({ context_servers: { undone: { url, headers: { Authorization: bearer(key) } } } }) }] }) },
  { id: 'cline', name: 'Cline', setup: (url, key) => ({ steps: 'Open MCP Servers, Configure, Configure MCP Servers and put this in the file.', copy: [{ text: servers({ type: 'streamableHttp', url, headers: { Authorization: bearer(key) } }) }] }) },
  {
    id: 'other', name: 'Another', setup: (url, key) => ({
      steps: 'Any tool that takes a remote MCP server over HTTP with a header of its own. ChatGPT on the web can’t: it only takes servers you sign in to. Codex can.',
      copy: [{ label: 'Address', text: url }, { label: 'Header', text: `Authorization: ${bearer(key)}` }],
    }),
  },
] as const satisfies readonly AiTool[];
export type AiToolId = (typeof AI_TOOLS)[number]['id'];
/** Several are already in the file: this one goes beside them. */
export const isConfig = (text: string) => text.startsWith('{');
