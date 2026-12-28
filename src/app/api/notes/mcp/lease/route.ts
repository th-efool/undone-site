import { NextResponse } from 'next/server';
import { issueMcpGitHubLease, McpAuthError } from '@/src/modules/notes/server/mcp/mcpKeys.service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const lease = await issueMcpGitHubLease(request.headers.get('authorization'));
    return NextResponse.json(lease, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    if (err instanceof McpAuthError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Could not issue MCP lease.' }, { status: 500 });
  }
}
