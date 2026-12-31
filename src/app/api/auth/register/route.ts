import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { userRepo } from '@/src/server/infrastructure/db/postgres/repositories/user.repo';
import { addressOf, countTry } from '@/src/server/infrastructure/rateLimit';
import { usernameService, validateUsername } from '@/src/modules/auth-user/server/user/username.service';
import { hashPassword, MAX_PASSWORD_LENGTH } from '@/src/server/infrastructure/auth/password';

export const dynamic = 'force-dynamic';

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, email, username, password } = body ?? {};

    if (!email || typeof email !== 'string' || email.trim().length > 254 || !isValidEmail(email.trim())) {
      return NextResponse.json(
        { error: 'A valid email address is required.' },
        { status: 400 }
      );
    }

    if (!password || typeof password !== 'string' || password.length < 8) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters long.' },
        { status: 400 }
      );
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: `Password must be at most ${MAX_PASSWORD_LENGTH} characters long.` },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();

    // Determine and validate username
    // Without one they get a name that says nothing about their email; they can change it on their profile.
    const wanted = typeof username === 'string' ? username.trim().replace(/^@+/, '') : '';
    const { valid, error: badName, cleanHandle: cleanUsername } = validateUsername(wanted || `explorer_${randomBytes(4).toString('hex')}`);
    if (!valid) return NextResponse.json({ error: badName }, { status: 400 });

    // Protect sign-up DB & abuse budget from anonymous burst traffic.
    const address = addressOf(req);
    if (address && !(await countTry('register', address, 10))) {
      return NextResponse.json({ error: 'Too many tries from here. Give it an hour.' }, { status: 429 });
    }

    // Check if email already taken
    const existingByEmail = await userRepo.findByEmail(cleanEmail);
    if (existingByEmail) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409 }
      );
    }

    // Check if username already taken
    if (!(await usernameService.checkAvailability(cleanUsername)).available) {
      return NextResponse.json(
        { error: 'This username is already taken. Please choose another.' },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(password);
    const user = await userRepo.create({
      email: cleanEmail,
      username: cleanUsername,
      name: name && typeof name === 'string' && name.trim() ? name.trim().slice(0, 100) : cleanUsername,
      passwordHash,
    });

    return NextResponse.json(
      {
        ok: true,
        user: {
          id: user.id,
          email: user.email,
          username: user.username,
          name: user.name,
        },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('[auth/register] Failed to create account:', error);
    return NextResponse.json(
      { error: 'Failed to create account. Please try again.' },
      { status: 500 }
    );
  }
}
