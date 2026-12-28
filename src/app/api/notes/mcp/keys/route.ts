import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { createMcpKey, listMcpKeys, McpAuthError, revokeMcpKey } from '@/src/modules/notes/server/mcp/mcpKeys.service';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json(await listMcpKeys(user.id), { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = z.object({ name: z.string().min(1).max(60) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Key name is required.' }, { status: 400 });
  try {
    return NextResponse.json(await createMcpKey(user.id, parsed.data.name), { status: 201 });
  } catch (err) {
    if (err instanceof McpAuthError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    return NextResponse.json({ error: 'Could not create MCP key.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const origin = validateMutationOrigin(request);
  if (!origin.valid) return origin.errorResponse!;
  const user = await getUser();
  if (!user?.id || isSharedGuestAccount(user)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const parsed = z.object({ keyId: z.string().min(1) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'keyId is required.' }, { status: 400 });
  try {
    return NextResponse.json(await revokeMcpKey(user.id, parsed.data.keyId));
  } catch (err) {
    if (err instanceof McpAuthError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    return NextResponse.json({ error: 'Could not revoke MCP key.' }, { status: 500 });
  }
}
