// src/server/infrastructure/auth/auth.edge.ts
// Edge-safe NextAuth config — NO Prisma, NO Node-only imports.
// Used ONLY by middleware.ts which runs on Vercel Edge Runtime.
import NextAuth from 'next-auth';
import GitHub from 'next-auth/providers/github';
import Slack from 'next-auth/providers/slack';
import { authSecret, configureRequestOriginAuth } from './auth.environment';

configureRequestOriginAuth();

export const { auth } = NextAuth({
  basePath: '/api/auth',
  trustHost: true,
  secret: authSecret(),
  providers: [
    GitHub({
      clientId: process.env.AUTH_GITHUB_ID || 'placeholder_github_id',
      clientSecret: process.env.AUTH_GITHUB_SECRET || 'placeholder_github_secret',
    }),
    Slack({
      clientId: process.env.AUTH_SLACK_ID || 'placeholder_slack_id',
      clientSecret: process.env.AUTH_SLACK_SECRET || 'placeholder_slack_secret',
    }),
  ],
  session: {
    strategy: 'jwt',
  },
  callbacks: {
    session({ session, token }) {
      if (session.user) {
        const id =
          (typeof token.id === 'string' && token.id) ||
          (typeof token.sub === 'string' && token.sub) ||
          '';
        if (id) {
          session.user.id = id;
        }
      }
      return session;
    },
  },
  pages: {
    signIn: '/auth',
  },
});
