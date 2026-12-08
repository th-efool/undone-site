import { createHttpTransport, TransportError, type InteractionTransport } from 'interaction-builder/client';
import type { CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { devLogger } from '@/src/shared/lib/dev-logger';

/** Retain a failed send's identity until acknowledgement, even if the store offers a new ID. */
export function createCohortTransport(
  workspaceId: string,
  base: InteractionTransport<CohortWorkspace> = createHttpTransport({ workspaceId })
): InteractionTransport<CohortWorkspace> {
  const logger = devLogger.scoped('CohortTransport');
  let attempt: { fingerprint: string; message: { id: string; parts: unknown[] }; key: string } | null = null;
  let actionAttempt: { fingerprint: string; envelope: unknown; key: string } | null = null;

  return {
    ...base,

    async getWorkspace() {
      logger.debug(`Fetching workspace snapshot for ${workspaceId}`);
      logger.time(`getWorkspace:${workspaceId}`);
      try {
        const ws = await base.getWorkspace();
        logger.timeEnd(`getWorkspace:${workspaceId}`, 1000);
        logger.info(`Fetched workspace snapshot. Revision: ${ws.revision}, Cursor: ${ws.cursor}`);
        return ws;
      } catch (err) {
        logger.timeEnd(`getWorkspace:${workspaceId}`);
        logger.error(`Failed to fetch workspace snapshot:`, err);
        logger.recordIssue({
          severity: 'ERROR',
          title: 'Failed to fetch workspace snapshot',
          details: err instanceof Error ? err.message : String(err),
          error: String(err),
        });
        throw err;
      }
    },

    async commit(envelope: unknown, key: string) {
      const input = envelope as { action: unknown; entityVersions: unknown; expectedRevision?: number };
      const actionType = (input.action as { type?: string })?.type || 'unknown_action';
      const fingerprint = JSON.stringify([input.action, input.entityVersions]);
      if (!actionAttempt || actionAttempt.fingerprint !== fingerprint) {
        actionAttempt = { fingerprint, envelope, key };
      }

      logger.debug(`Committing action "${actionType}" with expectedRevision=${input.expectedRevision}`, input.action);
      logger.time(`commit:${actionType}`);

      try {
        const result = await base.commit(actionAttempt.envelope, actionAttempt.key);
        const duration = logger.timeEnd(`commit:${actionType}`, 1200);
        logger.info(`Action "${actionType}" committed successfully in ${duration.toFixed(0)}ms. New Revision: ${result.revision}`);
        actionAttempt = null;
        return result;
      } catch (error: unknown) {
        logger.timeEnd(`commit:${actionType}`);

        // 409 STALE_WORKSPACE is rebased by the package store (conflictResolution: 'rebase'),
        // which re-plans the action against the fresh snapshot. Re-sending the same envelope
        // here with only a newer revision could silently overwrite concurrent changes.
        if (error instanceof TransportError && error.status >= 400 && error.status < 500) {
          actionAttempt = null;
        }

        logger.error(`Action "${actionType}" commit failed:`, error);
        logger.recordIssue({
          severity: 'ERROR',
          title: `Action commit failed for "${actionType}"`,
          details: error instanceof Error ? error.message : String(error),
          error: String(error),
          context: { actionType, status: (error as { status?: unknown })?.status, code: (error as { code?: unknown })?.code },
        });

        throw error;
      }
    },

    async sendMessage(message: { id: string; parts: unknown[] }, key: string) {
      if (!base.sendMessage) throw new Error('MESSAGE_TRANSPORT_UNAVAILABLE');
      const fingerprint = JSON.stringify(message.parts);
      if (!attempt || attempt.fingerprint !== fingerprint) attempt = { fingerprint, message, key };
      logger.debug(`Sending assistant message`, message);
      logger.time(`sendMessage:${message.id}`);
      try {
        const response = await base.sendMessage(attempt.message, attempt.key);
        logger.timeEnd(`sendMessage:${message.id}`, 1000);
        logger.info(`Message sent successfully. Cursor: ${response.cursor}`);
        attempt = null;
        return response;
      } catch (err: unknown) {
        logger.timeEnd(`sendMessage:${message.id}`);
        logger.error(`Failed to send message:`, err);
        logger.recordIssue({
          severity: 'ERROR',
          title: 'Failed to send assistant message',
          details: err instanceof Error ? err.message : String(err),
          error: String(err),
        });
        throw err;
      }
    },

    openEvents(cursor, onEvent, onClose) {
      logger.info(`Opening SSE event stream from cursor #${cursor}`);
      return base.openEvents(
        cursor,
        (raw: unknown) => {
          const event = raw as { type?: string; sequence?: number; revision?: number } | null;
          logger.debug(`SSE Event received: ${event?.type} (seq #${event?.sequence}, rev ${event?.revision ?? 'N/A'})`, event);
          onEvent(raw);
        },
        (info?: unknown) => {
          logger.warn(`SSE stream closed. Reconnection will follow.`);
          (onClose as (info?: unknown) => void)(info);
        }
      );
    },
  };
}
