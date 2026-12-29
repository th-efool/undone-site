import { describe, expect, it } from 'vitest';
import { AI_TOOLS, isConfig, type AiToolId } from '../aiTools';

const URL = 'https://undone.test/api/mcp';
const texts = (id: AiToolId) => AI_TOOLS.find((tool) => tool.id === id)!.setup(URL, 'k_1').copy.map(({ text }) => text);

describe('connecting an AI tool', () => {
  it('gives every tool the address and the key, and only configs that parse', () => {
    for (const tool of AI_TOOLS) {
      const all = texts(tool.id);
      expect(all.join('\n'), tool.id).toContain(URL);
      expect(all.join('\n'), tool.id).toContain('k_1');
      for (const text of all) if (isConfig(text)) expect(() => JSON.parse(text), tool.id).not.toThrow();
    }
    expect(new Set(AI_TOOLS.map(({ id }) => id)).size).toBe(AI_TOOLS.length);
  });
  it('uses each tool’s own words for the address', () => {
    expect(JSON.parse(texts('antigravity')[1]).mcpServers.undone).toEqual({ serverUrl: URL, headers: { Authorization: 'Bearer k_1' } });
    expect(JSON.parse(texts('cursor')[0]).mcpServers.undone.url).toBe(URL);
    expect(JSON.parse(texts('vscode')[0]).servers.undone.type).toBe('http');
    expect(JSON.parse(texts('zed')[0]).context_servers.undone.url).toBe(URL);
    expect(texts('codex')[0]).toBe(`[mcp_servers.undone]\nurl = "${URL}"\nhttp_headers = { "Authorization" = "Bearer k_1" }`);
  });
});
