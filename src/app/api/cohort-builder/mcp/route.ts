import { NextResponse } from 'next/server';
import {
  COHORT_MCP_TOOLS,
  COHORT_MCP_PROMPTS,
  LIVE_COHORT_INSTRUCTIONS,
  LIVE_COHORT_PROMPTS,
  liveCohortToolsFor,
  protocolVersionFor,
} from '@undone/notes-mcp';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import { authenticateMcpBearer, hasMcpScope, McpAuthError } from '@/src/server/infrastructure/mcp/mcpAuth';
import {
  COHORT_MCP_CONSTRAINTS,
  CohortMcpError,
  executeCohortMcpOperation,
  isCohortMcpWriteTool,
} from '@/src/modules/cohort-builder/server/mcp/cohortMcp.service';
import { isLiveTool, runLiveTool } from '@/src/modules/cohort/server/manage/mcp';
import { siteOrigin } from '@/src/server/infrastructure/mcp/siteOrigin';
import { accessOf } from '@/src/modules/cohort/shared/manage';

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

  // What a live tool needs is asked where the page is asked too: in the cohort's own rules.
  const live = isLiveTool(toolName);
  const requiredScope = toolName && !live
    ? isCohortMcpWriteTool(toolName, toolArgs)
      ? 'cohorts:write'
      : 'cohorts:read'
    : undefined;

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

  const access = accessOf(authCtx.scopes);
  const runLive = async () => (live ? runLiveTool({ userId: authCtx.userId, keyName: authCtx.keyName, access }, toolName, toolArgs, siteOrigin(request)) : null);

  // Direct tool execution mode (used by local `@undone/notes-mcp --key ...` CLI for Pro+ & Elite+ users)
  if (!isJsonRpc) {
    const done = await runLive();
    if (done) return done.ok ? NextResponse.json(done, { headers: { 'Cache-Control': 'private, no-store' } }) : NextResponse.json({ error: done.error, code: done.code }, { status: done.status });
    if (!toolName) return NextResponse.json({ error: 'Say which tool.', code: 'INVALID' }, { status: 400 });
    try {
      const result = await executeCohortMcpOperation(authCtx.userId, authCtx.entitlements, toolName, toolArgs);
      return NextResponse.json({ ok: true, result }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (err) {
      if (err instanceof CohortMcpError) {
        return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
      }
      console.error('[cohort-builder/mcp] operation failed:', err instanceof Error ? err.message : String(err));
      return NextResponse.json({ error: 'Cohort MCP error' }, { status: 400 });
    }
  }

  // Remote JSON-RPC 2.0 mode. Keys for live cohorts work here on every plan that has keys; the studio's tools stay with Elite / Elite+.
  const { mcpHostedHttpAllowed } = authCtx.entitlements.limits;
  const drafts = mcpHostedHttpAllowed && hasMcpScope(authCtx.scopes, 'cohorts:read');
  if (!access && !mcpHostedHttpAllowed) {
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
    return new NextResponse(null, { status: 202 });
  }

  try {
    switch (method) {
      case 'initialize':
        return NextResponse.json({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: protocolVersionFor((body.params as { protocolVersion?: unknown } | undefined)?.protocolVersion),
            capabilities: { tools: {}, resources: {}, prompts: {} },
            serverInfo: { name: '@undone/cohort-mcp', version: '0.2.0' },
            ...(access && { instructions: LIVE_COHORT_INSTRUCTIONS }),
          },
        });
      case 'ping':
        return NextResponse.json({ jsonrpc: '2.0', id, result: {} });
      case 'tools/list':
        return NextResponse.json({ jsonrpc: '2.0', id, result: { tools: [...(access ? liveCohortToolsFor(access.can) : []), ...(drafts ? COHORT_MCP_TOOLS : [])] } });
      case 'tools/call': {
        const done = await runLive();
        if (done) {
          const text = done.ok ? JSON.stringify(done.result) : done.error;
          return NextResponse.json({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }], ...(!done.ok && { isError: true }) } }, { headers: { 'Cache-Control': 'private, no-store' } });
        }
        if (!mcpHostedHttpAllowed) return NextResponse.json({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'Working on drafts in the studio over HTTP needs Elite or Elite+. Live cohorts work on this plan: start with list_my_cohorts.' }], isError: true } });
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
            resources: !drafts ? [] : [
              { uri: 'undone://cohorts/workspaces', name: 'Cohort Workspaces', mimeType: 'application/json' },
              { uri: 'undone://cohorts/constraints', name: 'Cohort MCP Constraints', mimeType: 'application/json' },
            ],
          },
        });
      case 'resources/read': {
        if (!drafts) return NextResponse.json({ jsonrpc: '2.0', id, error: { code: -32602, message: 'This key does not open the studio.' } });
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
        return NextResponse.json({ jsonrpc: '2.0', id, result: { prompts: [...(access ? LIVE_COHORT_PROMPTS : []), ...(drafts ? COHORT_MCP_PROMPTS : [])].map(({ name, description }) => ({ name, description })) } });
      case 'prompts/get': {
        const name = String((body.params as { name?: unknown } | undefined)?.name ?? '');
        const ready = access && LIVE_COHORT_PROMPTS.find((item) => item.name === name);
        if (ready) return NextResponse.json({ jsonrpc: '2.0', id, result: { description: ready.description, messages: [{ role: 'user', content: { type: 'text', text: ready.text } }] } });
        const p = drafts ? COHORT_MCP_PROMPTS.find((item) => item.name === name) : undefined;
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
    if (err instanceof CohortMcpError) {
      return NextResponse.json({ jsonrpc: '2.0', id, error: { code: -32000, message: err.message } });
    }
    console.error('[cohort-builder/mcp] JSON-RPC error:', err instanceof Error ? err.message : String(err));
    return NextResponse.json({ jsonrpc: '2.0', id, error: { code: -32000, message: 'Cohort MCP error' } });
  }
}
