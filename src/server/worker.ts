import http from 'http';
import { z } from 'zod';
import { safeSecretEqual } from './infrastructure/auth/safeEqual';
import { connectToMongoDB } from './infrastructure/db/mongodb/client';
import { runCohortVectorizationWorkflow, WorkflowInput } from './infrastructure/workflows/cohortVectorizationWorkflow';

const PORT = Number(process.env.PORT) || 4001;
const WORKER_HOST = process.env.WORKER_HOST || '127.0.0.1';
const WORKER_SECRET = process.env.WORKER_SECRET || '';
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MiB

const WorkflowInputSchema = z.object({
  cohortId: z.string().min(1).max(128),
  lessonId: z.string().min(1).max(128).optional(),
  fullTranscript: z.string().min(1).max(500_000),
  chunks: z
    .array(
      z.object({
        chunkIndex: z.number().int().min(0).max(10_000),
        chunkId: z.string().min(1).max(160),
        text: z.string().min(1).max(100_000),
        title: z.string().max(300).optional(),
        startSeconds: z.number().finite().min(0).max(86_400).optional(),
        endSeconds: z.number().finite().min(0).max(86_400).optional(),
        duration: z.number().finite().min(0).max(86_400).optional(),
      }),
    )
    .max(500),
});

function isAuthorized(req: http.IncomingMessage): boolean {
  if (!WORKER_SECRET) return false;
  const auth = req.headers['authorization'];
  const header = Array.isArray(auth) ? auth[0] : auth;
  if (!header || !header.startsWith('Bearer ')) return false;
  return safeSecretEqual(header.slice(7), WORKER_SECRET);
}

async function handleRequest(req: http.IncomingMessage, res: http.ServerResponse) {
  if (req.method !== 'POST' || req.url !== '/run') {
    res.writeHead(404).end('Not found');
    return;
  }

  if (!WORKER_SECRET) {
    res.writeHead(503).end('Worker authentication not configured');
    return;
  }

  if (!isAuthorized(req)) {
    res.writeHead(401).end('Unauthorized');
    return;
  }

  let size = 0;
  let aborted = false;
  const chunks: Buffer[] = [];
  req.on('error', () => {
    aborted = true;
  });
  req.on('data', (chunk: Buffer) => {
    if (aborted) return;
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      aborted = true;
      if (!res.writableEnded && !res.destroyed) {
        res.writeHead(413, { 'Content-Type': 'application/json', Connection: 'close' });
        res.end(JSON.stringify({ error: 'Payload too large' }), () => req.destroy());
      } else {
        req.destroy();
      }
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', async () => {
    if (aborted || res.writableEnded || res.destroyed) return;
    try {
      const rawBody = Buffer.concat(chunks).toString('utf8');
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawBody);
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON body' }));
        return;
      }

      const parsed = WorkflowInputSchema.safeParse(parsedJson);
      if (!parsed.success) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid workflow payload' }));
        return;
      }

      const input: WorkflowInput = parsed.data;
      console.log('[Worker] Starting workflow for cohort:', input.cohortId);
      const result = await runCohortVectorizationWorkflow(input);
      console.log('[Worker] Done:', input.cohortId, 'chunks:', result.chunksProcessed);
      if (!res.writableEnded && !res.destroyed) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      }
    } catch (err: unknown) {
      console.error('[Worker] Failed:', err instanceof Error ? err.message : String(err));
      if (!res.writableEnded && !res.destroyed) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Workflow execution failed' }));
      }
    }
  });
}

async function main() {
  if (!WORKER_SECRET) {
    throw new Error('WORKER_SECRET must be set before starting the worker');
  }
  await connectToMongoDB();
  console.log('[Worker] MongoDB connected');
  const server = http.createServer(handleRequest);
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  server.listen(PORT, WORKER_HOST, () => {
    console.log(`[Worker] Listening on ${WORKER_HOST}:${PORT}`);
  });
}

main().catch((err) => {
  console.error('[Worker] Fatal startup error:', err);
  process.exit(1);
});
