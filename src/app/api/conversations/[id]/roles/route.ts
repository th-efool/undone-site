import { NextRequest, NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { conversationService } from '@/src/modules/messaging/server/messaging/conversation.service';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (isSharedGuestAccount(user)) {
      return NextResponse.json({ error: 'Forbidden for guest accounts' }, { status: 403 });
    }

    const { id: conversationId } = await params;
    const body = await req.json().catch(() => ({}));
    const { targetUserId, role } = body;

    if (!targetUserId || !role) {
      return NextResponse.json({ error: 'targetUserId and role are required' }, { status: 400 });
    }

    if (!['ADMIN', 'MEMBER'].includes(role)) {
      return NextResponse.json({ error: 'Role must be ADMIN or MEMBER' }, { status: 400 });
    }

    const result = await conversationService.updateParticipantRole(
      user.id,
      conversationId,
      targetUserId,
      role
    );

    return NextResponse.json(result, {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error: any) {
    console.error('Failed to update participant role:', error);
    const status = error.message?.includes('not found') ? 404 : 403;
    return NextResponse.json({ error: error.message || 'Failed to update role' }, { status });
  }
}
