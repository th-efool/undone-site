import 'server-only';
import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';

/**
 * Web push without a payload: the browser is only woken, and its worker (`public/push-sw.js`) asks us what is new.
 * So nothing personal passes through the push service, and only the VAPID signature is needed.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/];
const TWELVE_HOURS = 12 * 3600;

let signer: { key: KeyObject; publicKey: string } | null = null;
function vapid() {
  const { NEXT_PUBLIC_VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: d } = process.env;
  if (!publicKey || !d) return null;
  if (signer?.publicKey === publicKey) return signer;
  const point = Buffer.from(publicKey, 'base64url');
  const jwk = { kty: 'EC', crv: 'P-256', d, x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33, 65).toString('base64url') };
  signer = { key: createPrivateKey({ key: jwk, format: 'jwk' }), publicKey };
  return signer;
}

export function isPushEndpoint(endpoint: string): boolean {
  try {
    const { protocol, hostname } = new URL(endpoint);
    return protocol === 'https:' && PUSH_HOSTS.some((host) => host.test(hostname));
  } catch {
    return false;
  }
}

export function vapidHeader(endpoint: string, now = Date.now()): string | null {
  const keys = vapid();
  if (!keys) return null;
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
    aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + TWELVE_HOURS, sub: process.env.VAPID_SUBJECT || 'https://undone.in',
  })}`;
  const signature = sign('sha256', Buffer.from(body), { key: keys.key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `vapid t=${body}.${signature}, k=${keys.publicKey}`;
}

/** Wakes every browser of somebody who allowed it. Does nothing until the VAPID keys are set. */
export async function sendPush(userId: string): Promise<void> {
  if (!vapid()) return;
  const subscriptions = await prisma.pushSubscription.findMany({ where: { userId }, select: { id: true, endpoint: true } });
  const gone: string[] = [];
  await Promise.all(subscriptions.filter(({ endpoint }) => isPushEndpoint(endpoint)).map(async ({ id, endpoint }) => {
    const response = await fetch(endpoint, {
      method: 'POST', headers: { Authorization: vapidHeader(endpoint)!, TTL: '14400', Urgency: 'normal', 'Content-Length': '0' }, signal: AbortSignal.timeout(5000),
    }).catch((error: unknown) => { console.warn('[push] not delivered', error instanceof Error ? error.name : error); return null; });
    if (response && (response.status === 404 || response.status === 410)) gone.push(id);
  }));
  if (gone.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: gone } } });
}
