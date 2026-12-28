import { getCreationOwner } from '@/src/server/infrastructure/auth/getCreationOwner';
import { acceptPdfUpload } from '@/src/server/infrastructure/db/postgres/cohort-pdf-upload';
import { PDF_SOURCE_BYTES } from '@/src/modules/cohort-builder/server/cohort-builder/source-policy';
import { dispatchInteractionExecution } from '@/src/server/interaction-dispatch.runtime';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import { z } from 'zod';
import { after } from 'next/server';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const reply = (body:unknown,status:number) => Response.json(body,{ status, headers:{ 'Cache-Control':'private, no-store' } });
/** Malformed percent-encoding is a client error, not a server failure. */
const decodeLabel = (raw:string|null):string|null => { try { return decodeURIComponent(raw ?? ''); } catch { return null; } };
export async function POST(request:Request,{ params }:{ params:Promise<{workspaceId:string}> }) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return reply({ code:'INVALID_ORIGIN' },403);
  const { workspaceId } = await params;
  if (!z.uuid().safeParse(workspaceId).success) return reply({ code:'NOT_FOUND' },404);
  const ownerId = await getCreationOwner(); if (!ownerId) return reply({ code:'UNAUTHORIZED' },401);
  const ent = await resolveEntitlementsForUserId(ownerId);
  const maxPdfBytes = Math.min(PDF_SOURCE_BYTES, ent.limits.maxPdfBytes);
  if (maxPdfBytes <= 0 || !(await countTry('tier-pdf-daily', ownerId, ent.limits.pdfUploadsPerDay, 24 * 60))) {
    return reply({ code:'TIER_QUOTA_EXCEEDED', upgradeUrl:'/settings?tab=billing' }, 429);
  }
  if (request.headers.get('x-owner-id') !== ownerId) return reply({ code:'SESSION_CHANGED' },409);
  if (request.headers.get('content-type') !== 'application/pdf') return reply({ code:'INVALID_PDF_UPLOAD' },415);
  if (!/^\d+$/.test(request.headers.get('x-workspace-revision')??'')) return reply({code:'INVALID_PDF_UPLOAD'},400);
  const label = decodeLabel(request.headers.get('x-source-label'));
  if (label === null) return reply({ code:'INVALID_PDF_UPLOAD' },400);
  const reader = request.body?.getReader(); if (!reader) return reply({ code:'INVALID_PDF_UPLOAD' },400);
  const chunks:Uint8Array[] = []; let count = 0;
  try {
    while (true) { const next = await reader.read(); if (next.done) break;
      count += next.value.length; if (count > maxPdfBytes) { await reader.cancel(); return reply({ code:'PDF_SIZE_LIMIT' },413); } chunks.push(next.value); }
    const result = await acceptPdfUpload(ownerId,{ workspaceId,
      requestId:request.headers.get('idempotency-key'), expectedRevision:Number(request.headers.get('x-workspace-revision')),
      label },Buffer.concat(chunks));
    // Committed: wake processing without blocking or failing the 202.
    after(() => dispatchInteractionExecution().catch(error => console.error('[cohort-pdf] dispatch failed after upload commit', error)));
    return reply(result,202);
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'WORKSPACE_NOT_FOUND' || code === 'ARTIFACT_NOT_FOUND') return reply({ code:'NOT_FOUND' },404);
    if (['STALE_WORKSPACE','IDEMPOTENCY_MISMATCH','WORKSPACE_NOT_ACTIVE'].includes(code)) return reply({code},409);
    if (code === 'SOURCE_CAPABILITY_DISABLED') return reply({code},403);
    if (code === 'S4B_SCHEMA_NOT_INSTALLED' || code === 'DURABLE_DRIVER_REQUIRED') return reply({code},503);
    if (code === 'INVALID_PDF_UPLOAD' || error instanceof Error && error.name === 'ZodError') return reply({code:'INVALID_PDF_UPLOAD'},400);
    return reply({code:'UPLOAD_UNAVAILABLE'},503);
  }
}
