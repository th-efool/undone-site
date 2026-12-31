import { NextRequest, NextResponse } from 'next/server';
import { messagingMetricsService } from '@/src/modules/messaging/server/messaging/metrics.service';
import { verifyProxyStaticKey, CENTRIFUGO_PROXY_KEY_HEADER } from '@/src/modules/messaging/server/messaging/proxy-auth.service';
import { safeSecretEqual } from '@/src/server/infrastructure/auth/safeEqual';

export const dynamic = 'force-dynamic';

function isAuthorizedInternal(req: NextRequest): boolean {
  const customSecret = req.headers.get('x-internal-secret');
  const expectedSecret = process.env.INTERNAL_API_KEY || process.env.CENTRIFUGO_HTTP_API_KEY;

  if (expectedSecret && safeSecretEqual(customSecret, expectedSecret)) {
    return true;
  }

  const proxyKey = req.headers.get(CENTRIFUGO_PROXY_KEY_HEADER);
  if (verifyProxyStaticKey(proxyKey)) {
    return true;
  }

  return false;
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedInternal(req)) {
    return NextResponse.json({ error: 'Forbidden: internal endpoint' }, { status: 403 });
  }

  try {
    const prometheusData = await messagingMetricsService.getPrometheusFormat();
    return new NextResponse(prometheusData, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
        'Cache-Control': 'no-store, private',
      },
    });
  } catch (error) {
    console.error('Metrics scrape failed:', error);
    return NextResponse.json({ error: 'Metrics scrape failed' }, { status: 500 });
  }
}
