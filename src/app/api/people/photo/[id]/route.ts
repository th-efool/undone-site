import { readPhoto } from '@/src/modules/social/server/photos';

/** Public, and never changes: a new photo has a new address. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const photo = await readPhoto((await params).id).catch((error) => { console.error('[people] photo failed', error); return undefined; });
  if (!photo) return new Response(null, { status: photo === null ? 404 : 503, headers: { 'Cache-Control': 'no-store' } });
  return new Response(new Uint8Array(photo.bytes), { headers: { 'Content-Type': photo.type, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
}
