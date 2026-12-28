import { NextResponse } from 'next/server';
import {
  COHORT_MCP_TOOLS,
  COHORT_MCP_PROMPTS,
} from '@undone/notes-mcp';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import { authenticateMcpBearer, McpAuthError } from '@/src/server/infrastructure/mcp/mcpAuth';
import {
  COHORT_MCP_CONSTRAINTS,
  CohortMcpError,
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

  const rawText = await request.text();
  if (rawText.length > MAX_MCP_BODY_BYTES) {
    return NextResponse.json({ error: 'Request too large.' }, { status: 413 });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 });
  }

  const isJsonRpc = typeof body.method === 'string';
  const toolName = isJsonRpc
    ? body.method === 'tools/call'
      ? String((body.params as { name?: unknown } | undefined)?.name ?? '')
      : ''
    : String(body.tool ?? '');
  const toolArgs = isJsonRpc
    ? (body.params as { arguments?: unknown } | undefined)?.arguments ?? {}
    : body.arguments ?? {};

  const requiredScope = toolName
    ? isCohortMcpWriteTool(toolName, toolArgs)
      ? 'cohorts:write'
      : 'cohorts:read'
    : 'cohorts:read';

  let authCtx: Awaited<ReturnType<typeof authenticateMcpBearer>>;
  try {
    authCtx = await authenticateMcpBearer(request.headers.get('authorization'), requiredScope);
  } catch (err) {
    if (err instanceof McpAuthError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!(await countTry('mcp-cohort-call', authCtx.userId, authCtx.entitlements.limits.mcpCohortCallsPerHour, 60))) {
    return NextResponse.json({ error: 'Hourly Cohort MCP limit reached.', code: 'TIER_QUOTA_EXCEEDED' }, { status: 429 });
  }

  // Direct tool execution mode (used by local `@undone/notes-mcp --key ...` CLI for Pro+ & Elite+ users)
  if (!isJsonRpc) {
    try {
      const result = await executeCohortMcpOperation(authCtx.userId, authCtx.entitlements, toolName, toolArgs);
      return NextResponse.json({ ok: true, result }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (err) {
      if (err instanceof CohortMcpError) {
        return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
      }
      return NextResponse.json({ error: err instanceof Error ? err.message : 'Cohort MCP error' }, { status: 400 });
    }
  }

  // Remote JSON-RPC 2.0 mode (Elite / Elite+ Hosted HTTP MCP)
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

  const id = (body.id as string | number | null | undefined) ?? null;
  const method = String(body.method);
  if (method === 'notifications/initialized' || body.id === undefined) {
    return new NextResponse(null, { status: 204 });
  }

  try {
    switch (method) {
      case 'initialize':
        return NextResponse.json({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {}, resources: {}, prompts: {} },
            serverInfo: { name: '@undone/cohort-mcp', version: '0.1.0' },
          },
        });
      case 'ping':
        return NextResponse.json({ jsonrpc: '2.0', id, result: {} });
      case 'tools/list':
        return NextResponse.json({ jsonrpc: '2.0', id, result: { tools: COHORT_MCP_TOOLS } });
      case 'tools/call': {
        const result = await executeCohortMcpOperation(authCtx.userId, authCtx.entitlements, toolName, toolArgs);
        return NextResponse.json({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] },
        });
      }
      case 'resources/list':
        return NextResponse.json({
          jsonrpc: '2.0',
          id,
          result: {
            resources: [
              { uri: 'undone://cohorts/workspaces', name: 'Cohort Workspaces', mimeType: 'application/json' },
              { uri: 'undone://cohorts/constraints', name: 'Cohort MCP Constraints', mimeType: 'application/json' },
            ],
          },
        });
      case 'resources/read': {
        const uri = String((body.params as { uri?: unknown } | undefined)?.uri ?? '');
        if (uri === 'undone://cohorts/constraints') {
          return NextResponse.json({
            jsonrpc: '2.0',
            id,
            result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(COHORT_MCP_CONSTRAINTS, null, 2) }] },
          });
        }
        if (uri === 'undone://cohorts/workspaces') {
          const data = await executeCohortMcpOperation(authCtx.userId, authCtx.entitlements, 'list_cohort_workspaces', {});
          return NextResponse.json({
            jsonrpc: '2.0',
            id,
            result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }] },
          });
        }
        return NextResponse.json({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown resource URI: ${uri}` } });
      }
      case 'prompts/list':
        return NextResponse.json({ jsonrpc: '2.0', id, result: { prompts: COHORT_MCP_PROMPTS } });
      case 'prompts/get': {
        const name = String((body.params as { name?: unknown } | undefined)?.name ?? '');
        const p = COHORT_MCP_PROMPTS.find((item) => item.name === name);
        if (!p) return NextResponse.json({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown prompt: ${name}` } });
        return NextResponse.json({
          jsonrpc: '2.0',
          id,
          result: {
            description: p.description,
            messages: [{ role: 'user', content: { type: 'text', text: `${p.description} Start by calling list_cohort_workspaces.` } }],
          },
        });
      }
      default:
        return NextResponse.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Cohort MCP error';
    return NextResponse.json({ jsonrpc: '2.0', id, error: { code: -32000, message } });
  }
}
