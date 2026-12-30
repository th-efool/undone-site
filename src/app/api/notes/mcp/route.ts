import { NextResponse } from 'next/server';
import {
  GitHubFiles,
  handleJsonRpcMessage,
  NotesError,
  Workspace,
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
import { isLiveTool, runLiveTool } from '@/src/modules/cohort/server/manage/mcp';
import { accessOf } from '@/src/modules/cohort/shared/manage';
import { leaseForMcp } from '@/src/modules/notes/server/mcp/mcpKeys.service';
import { siteOrigin } from '@/src/server/infrastructure/mcp/siteOrigin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_MCP_BODY_BYTES = 1_048_576;

/** Nothing is ever sent without being asked, and there are no sessions to end. Clients expect to be told so. */
const notHere = () => NextResponse.json({ error: 'Send JSON-RPC requests with POST.' }, { status: 405, headers: { Allow: 'POST' } });
export { notHere as GET, notHere as DELETE };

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

  const workspace = new Workspace(new GitHubFiles(() => leaseForMcp(authCtx).catch((error: unknown) => {
    throw error instanceof McpAuthError ? new NotesError(error.message) : error;
  })));
  const notes = { read: hasMcpScope(authCtx.scopes, 'notes:read'), write: hasMcpScope(authCtx.scopes, 'notes:write') };
  const access = accessOf(authCtx.scopes);
  const cohortAdapter: CohortMcpAdapter = {
    live: Boolean(access),
    callTool: async (name, args) => {
      if (isLiveTool(name)) {
        const done = await runLiveTool({ userId: authCtx.userId, keyName: authCtx.keyName, access }, name, args, siteOrigin(request));
        if (!done.ok) throw new Error(done.error);
        return done.result;
      }
      const requiredScope = isCohortMcpWriteTool(name, args) ? 'cohorts:write' : 'cohorts:read';
      if (!hasMcpScope(authCtx.scopes, requiredScope)) {
        throw new McpAuthError(`MCP key is missing required scope: ${requiredScope}.`, 403, 'INSUFFICIENT_SCOPE');
      }
      return executeCohortMcpOperation(authCtx.userId, authCtx.entitlements, name, args);
    },
    getConstraints: () => COHORT_MCP_CONSTRAINTS,
  };

  const response = await handleJsonRpcMessage(workspace, rpcReq, { notes, ...((access || hasMcpScope(authCtx.scopes, 'cohorts:read')) && { cohortAdapter }) });
  if (!response) return new NextResponse(null, { status: 202 });
  return NextResponse.json(response, { headers: { 'Cache-Control': 'private, no-store' } });
}
