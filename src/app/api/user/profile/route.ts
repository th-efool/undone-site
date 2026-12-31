import { NextRequest, NextResponse } from 'next/server';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { userRepo } from '@/src/server/infrastructure/db/postgres/repositories/user.repo';
import { jsonWithEtag } from '@/src/server/infrastructure/http/etag';

export const dynamic = 'force-dynamic';

/** Our own pictures, and those of the ways to sign in. Any other server would see who looks at it. */
const PICTURE_HOSTS = ['avatars.githubusercontent.com', 'avatars.slack-edge.com', 'secure.gravatar.com', 'avatar.vercel.sh'];
function mayBePicture(image: string): boolean {
  if (!image) return true;
  if (/^\/(images|mock)\/[\w./-]+$/.test(image) && !image.includes('..')) return true;
  const url = URL.canParse(image) ? new URL(image) : null;
  return url?.protocol === 'https:' && PICTURE_HOSTS.includes(url.host);
}

/**
 * GET /api/user/profile
 * Returns current authenticated user's profile details including username
 */
export async function GET(request?: Request) {
  try {
    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        image: true,
        bio: true,
        role: true,
        createdAt: true,
      },
    });

    if (!dbUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    return jsonWithEtag(request, dbUser, {
      cacheControl: 'private, max-age=60, must-revalidate',
    });
  } catch (error) {
    console.error('Failed to get user profile:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * PATCH /api/user/profile
 * Update current authenticated user's name, bio, or image
 */
export async function PATCH(req: NextRequest) {
  try {
    const originCheck = validateMutationOrigin(req);
    if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse;

    const user = await getUser();
    if (!user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (isSharedGuestAccount(user)) {
      return NextResponse.json({ error: 'Every guest shares this account. Make your own to change its profile.' }, { status: 403 });
    }

    let body: { name?: string; bio?: string; image?: string };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const { name, bio, image } = body ?? {};
    if (typeof image === 'string' && !mayBePicture(image.trim())) {
      return NextResponse.json({ error: 'That picture can’t be used.' }, { status: 400 });
    }
    const updated = await userRepo.update(user.id, {
      name: typeof name === 'string' ? name.trim().slice(0, 100) : undefined,
      bio: typeof bio === 'string' ? bio.trim().slice(0, 500) : undefined,
      image: typeof image === 'string' ? image.trim() : undefined,
    });

    return NextResponse.json(
      {
        success: true,
        user: {
          id: updated.id,
          name: updated.name,
          username: updated.username,
          image: updated.image,
          bio: updated.bio,
        },
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    console.error('Failed to update user profile:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
