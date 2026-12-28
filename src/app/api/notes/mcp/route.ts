import { NextResponse } from 'next/server';
import {
  GitHubLeaseStorage,
  handleJsonRpcMessage,
  type CohortMcpAdapter,
  type JsonRpcRequest,
} from '@undone/notes-mcp';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import { authenticateMcpBearer, hasMcpScope, McpAuthError } from '@/src/server/infrastructure/mcp/mcpAuth';
import {
  COHORT_MCP_CONSTRAINTS,
  executeCohortMcpOperation,
  isCohortMcpWriteTool,
} from '@/src/modules/cohort-builder/server/mcp/cohortMcp.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_MCP_BODY_BYTES = 1_048_576;

export async function POST(request: Request) {
  const len = Number(request.headers.get('content-length') ?? '0');
  if (len > MAX_MCP_BODY_BYTES) {
    return NextResponse.json({ error: 'Request too large.' }, { status: 413 });
  }

  let authCtx: Awaited<ReturnType<typeof authenticateMcpBearer>>;
  try {
    authCtx = await authenticateMcpBearer(request.headers.get('authorization'));
  } catch (err) {
    if (err instanceof McpAuthError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!authCtx.entitlements.limits.mcpHostedHttpAllowed) {
    return NextResponse.json(
      {
        error: 'Hosted Remote HTTP MCP requires Elite or Elite+. Pro users can use the local CLI with --key.',
        code: 'UPGRADE_REQUIRED',
        requiredTier: 'ELITE',
        upgradeUrl: '/settings/plans?tab=mcp',
      },
      { status: 403 },
    );
  }

  if (!(await countTry('mcp-http-call', authCtx.userId, authCtx.entitlements.limits.mcpHostedHttpCallsPerHour, 60))) {
    return NextResponse.json({ error: 'Hourly Hosted MCP limit reached.', code: 'TIER_QUOTA_EXCEEDED' }, { status: 429 });
  }

  const rawText = await request.text();
  if (rawText.length > MAX_MCP_BODY_BYTES) {
    return NextResponse.json({ error: 'Request too large.' }, { status: 413 });
  }

  let rpcReq: JsonRpcRequest;
  try {
    rpcReq = JSON.parse(rawText) as JsonRpcRequest;
  } catch {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 });
  }

  const origin = new URL(request.url).origin;
  const authHeader = request.headers.get('authorization') ?? '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const storage = new GitHubLeaseStorage(origin, bearer);
  const cohortAdapter: CohortMcpAdapter = {
    callTool: async (name, args) => {
      const requiredScope = isCohortMcpWriteTool(name, args) ? 'cohorts:write' : 'cohorts:read';
      if (!hasMcpScope(authCtx.scopes, requiredScope)) {
        throw new McpAuthError(`MCP key is missing required scope: ${requiredScope}.`, 403, 'INSUFFICIENT_SCOPE');
      }
      return executeCohortMcpOperation(authCtx.userId, authCtx.entitlements, name, args);
    },
    getConstraints: () => COHORT_MCP_CONSTRAINTS,
  };

  const response = await handleJsonRpcMessage(storage, rpcReq, { cohortAdapter });
  if (!response) return new NextResponse(null, { status: 204 });
  return NextResponse.json(response, { headers: { 'Cache-Control': 'private, no-store' } });
}
