// src/server/infrastructure/auth/auth.config.ts
import NextAuth, { CredentialsSignin } from 'next-auth';
import { decode as defaultDecode } from 'next-auth/jwt';
import { PrismaAdapter } from '@auth/prisma-adapter';
import GitHub from 'next-auth/providers/github';
import Slack from 'next-auth/providers/slack';
import Credentials from 'next-auth/providers/credentials';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { configureRequestOriginAuth } from './auth.environment';
import { countTry, addressOf } from '@/src/server/infrastructure/rateLimit';
import { getGuestAccount, isSharedGuestAccount } from './guestAccount';
import { getCachedJwt, setCachedJwt } from './jwtCache';
import { withLiveAccount } from './liveAccount';
import { verifyPassword } from './password';

/** The database did not answer, so no account could be checked or made: tell the form, not just 'wrong details'. */
class AccountStoreUnavailable extends CredentialsSignin {
  code = 'unavailable';
}

/** Per 15 minutes. A whole campus can share one address, so that limit is wide. */
const TRIES = { account: 20, address: 200, minutes: 15 };
class TooManyTries extends CredentialsSignin {
  code = 'too_many';
}

configureRequestOriginAuth();

export const { handlers, auth, signIn, signOut } = NextAuth({
  basePath: '/api/auth',
  trustHost: true,
  secret:
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    'sidequest-hq-dev-secret-key-32-chars-minimum-12345',
  adapter: PrismaAdapter(prisma),
  providers: [
    GitHub({
      clientId: process.env.AUTH_GITHUB_ID || 'placeholder_github_id',
      clientSecret: process.env.AUTH_GITHUB_SECRET || 'placeholder_github_secret',
    }),
    Slack({
      clientId: process.env.AUTH_SLACK_ID || 'placeholder_slack_id',
      clientSecret: process.env.AUTH_SLACK_SECRET || 'placeholder_slack_secret',
    }),
    Credentials({
      name: 'Credentials',
      credentials: {
        email: { label: "Email or Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        try {
          const creds = credentials as Record<string, unknown> | undefined;
          const emailInput = (creds?.email ?? creds?.identifier) as string | undefined;
          const passwordInput = creds?.password as string | undefined;

          if (emailInput === 'guest@undone.com' || emailInput === 'guest@sidequesthq.com') {
            return await getGuestAccount(emailInput, prisma.user);
          }
          if (typeof emailInput === 'string' && emailInput.trim()) {
            const address = addressOf(request);
            if (address && !(await countTry('sign-in-from', address, TRIES.address, TRIES.minutes))) throw new TooManyTries();
            const clean = emailInput.trim().toLowerCase();
            const cleanHandle = clean.replace(/^@+/, '');
            const foundUser = await prisma.user.findFirst({
              where: {
                OR: [
                  { email: clean },
                  { username: { equals: cleanHandle, mode: 'insensitive' } },
                ],
              },
            });
            if (foundUser) {
              // By account, so its email and its username share one count.
              if (!(await countTry('sign-in', foundUser.id, TRIES.account, TRIES.minutes))) throw new TooManyTries();
              if (foundUser.passwordHash) {
                if (!passwordInput || !verifyPassword(passwordInput, foundUser.passwordHash)) {
                  return null;
                }
              } else {
                return null;
              }

              return {
                id: foundUser.id,
                name: foundUser.name,
                email: foundUser.email,
                image: foundUser.image,
                username: foundUser.username ?? undefined,
              };
            }
          }
          return null;
        } catch (error) {
          if (error instanceof TooManyTries) throw error;
          console.warn('[auth] Credentials sign-in could not resolve a database account.');
          throw new AccountStoreUnavailable();
        }
      },
    }),
  ],
  session: {
    strategy: 'jwt',  // Required for Credentials provider
  },
  jwt: {
    async decode(params) {
      if (!params.token) return null;
      const cached = getCachedJwt(params.token);
      if (cached) return cached;
      const token = await defaultDecode(params);
      const decoded = token && await withLiveAccount(token, prisma.user);
      if (decoded) {
        setCachedJwt(params.token, decoded);
      }
      return decoded;
    },
  },
  callbacks: {
    async jwt({ token, user, trigger }) {
      // Somebody changed their name, username or picture: read what is saved, never what the page sent. A copy, because the old one is cached.
      if (trigger === 'update' && token.sub) {
        const saved = await prisma.user.findUnique({ where: { id: token.sub }, select: { name: true, image: true, username: true } });
        return saved ? { ...token, name: saved.name, picture: saved.image, username: saved.username ?? undefined } : token;
      }
      if (user) {
        token.sub = user.id;
        token.name = user.name;
        token.email = user.email;
        token.username = 'username' in user && typeof user.username === 'string' ? user.username : undefined;
      }
      // Sign-ins from before were called "guest" when they had no username.
      if (token.username === 'guest' && !isSharedGuestAccount(token)) return { ...token, username: undefined };
      return token;
    },
    async session({ session, user, token }) {
      if (session.user) {
        if (user?.id) {
          session.user.id = user.id;
        } else if (token?.sub) {
          session.user.id = token.sub;
        }
        if (typeof token?.username === 'string') {
          (session.user as typeof session.user & { username?: string }).username = token.username;
        }
      }
      return session;
    },
  },
  pages: {
    signIn: '/auth',  // Your existing auth page
  },
});
