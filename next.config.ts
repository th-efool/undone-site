import { withWorkflow } from 'workflow/next';
import type { NextConfig } from 'next';
import path from 'path';
import * as nextEnvModule from '@next/env';
import { loadRootEnvironment, rootPublicEnvironment } from './scripts/root-environment.mjs';

const nextEnv = (nextEnvModule as any).default ?? nextEnvModule;
const { loadEnvConfig, processEnv, updateInitialEnv, initialEnv } = nextEnv;
const loaded = loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production');
loadRootEnvironment({ initialEnv: initialEnv ?? process.env, loadedEnvFiles: loaded.loadedEnvFiles });
updateInitialEnv(process.env);

const isMobileBuild = process.env.MOBILE_BUILD === 'true';

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  env: rootPublicEnvironment(),
  turbopack: {
    root: path.resolve('.'),
  },
  ...(isMobileBuild
    ? {
        output: 'export',
        trailingSlash: true,
      }
    : {}),
  serverExternalPackages: [],
  outputFileTracingIncludes: {
    '/.well-known/workflow/**': [
      './src/modules/cohort-builder/server/cohort-creation/materials/pdf-parser.worker.mjs',
      './node_modules/pdfjs-dist/legacy/build/**',
      './src/modules/cohort-builder/server/cohort-builder/source-web.worker.mjs',
    ],
  },
  transpilePackages: ['es-toolkit'],
  experimental: {
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
    optimizePackageImports: [
      'lucide-react',
      'framer-motion',
      '@tanstack/react-query',
      '@radix-ui/react-dialog',
      '@radix-ui/react-popover',
      '@radix-ui/react-tooltip',
    ],
  },
  async redirects() {
    if (isMobileBuild) {
      return [];
    }
    // Legacy cohort-creation entry points; the builder lives at /quest/start.
    return [
      { source: '/create-cohort/:path*', destination: '/quest/start', permanent: false },
      { source: '/quest/new', destination: '/quest/start', permanent: false },
      { source: '/quest/draft/:draftId', destination: '/quest/start', permanent: false },
    ];
  },
  async headers() {
    if (isMobileBuild) {
      return [];
    }
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(self), geolocation=(), payment=(), usb=(), browsing-topics=()',
          },
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin-allow-popups',
          },
          {
            // Enforced minimal directives with zero risk of breaking Next.js hydration, embeds, or OAuth popups.
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
          {
            // Full policy runs in report-only mode so violations can be audited before tightening to nonces.
            key: 'Content-Security-Policy-Report-Only',
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' https://www.youtube.com https://s.ytimg.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; frame-src 'self' blob: https://www.youtube.com https://www.youtube-nocookie.com https://open.spotify.com; worker-src 'self' blob:; connect-src 'self' https: wss: ws://localhost:8000; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
          },
        ],
      },
      {
        source: '/(fonts|icons|logos)/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/icon-:name.png',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/undone-logo-:name.:ext(png|svg)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/apple-touch-icon.png',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/pdf.worker.min.mjs',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/push-sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
        ],
      },
      {
        source: '/(videos|images)/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=604800, stale-while-revalidate=2592000',
          },
        ],
      },
    ];
  },
  images: {
    unoptimized: isMobileBuild,
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'i.ytimg.com',
      },
      {
        protocol: 'https',
        hostname: 'yt3.ggpht.com',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'unsplash.com',
      },
      // Profile pictures: GitHub and Slack sign-in, and the seeded dev users.
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'avatars.slack-edge.com',
      },
      {
        protocol: 'https',
        hostname: 'secure.gravatar.com',
      },
      {
        protocol: 'https',
        hostname: 'avatar.vercel.sh',
      },
    ],
  },
};

const workflowConfig = withWorkflow(nextConfig);
const rootEnvironment = { ...process.env };
export default async function configure(phase: string, context: { defaultConfig: NextConfig }) {
  const isLocalDevServer = phase === 'phase-development-server' && process.env.VERCEL !== '1';
  const configured = (isMobileBuild || isLocalDevServer) ? nextConfig : await workflowConfig(phase, context);
  // Workflow compilation may reload Next environment files. Reapply root-only policy
  // after that async boundary, before Next captures public build configuration.
  const current = loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production');
  loadRootEnvironment({ initialEnv: rootEnvironment, loadedEnvFiles: current.loadedEnvFiles });
  processEnv([], process.cwd(), console, true);
  updateInitialEnv(process.env);
  return configured;
}
