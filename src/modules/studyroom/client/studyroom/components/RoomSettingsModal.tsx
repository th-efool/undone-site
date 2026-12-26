'use client';

import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import React, { useState, useEffect, useCallback } from 'react';
import {
  STUDY_ROOM_LIMITS,
  type RoomStatus,
  type RoomListing,
  type LifecycleAction,
  type DelegatedRoomRole,
  type RoomControllerDTO,
  type RoomAuditEntryDTO,
} from '@/src/modules/studyroom/shared/studyroom/contracts';
import RoomInvitePanel from './RoomInvitePanel';
import { parseTags } from '../utils/parseTags';
import { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';
import { Sheet } from './Sheet';
import ui from './ui.module.css';
import styles from './RoomSettingsModal.module.css';

export interface RoomSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  room: {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    listing: RoomListing;
    status: RoomStatus;
    capacity: number;
    rules: string | null;
    tags: string[];
    language: string;
    revision: number;
  };
  onUpdated?: (updated: { revision: number; status?: RoomStatus }) => void;
  isOwner?: boolean;
  /** People in the room now, offered by name when giving out a role or the room itself. */
  people?: { userId: string; name: string }[];
}

type TabKey = 'settings' | 'controllers' | 'transfer' | 'audit';

const STATUS_COPY: Record<RoomStatus, string> = {
  DRAFT: 'Draft. Only you can see it.',
  OPEN: 'Open. People can join.',
  CLOSED: 'Closed. Nobody can join.',
  ARCHIVED: 'Archived. Hidden from everyone.',
};

const LIFECYCLE: Record<RoomStatus, readonly { action: LifecycleAction; label: string; danger?: boolean }[]> = {
  DRAFT: [{ action: 'PUBLISH', label: 'Open room' }],
  OPEN: [{ action: 'CLOSE', label: 'Close room', danger: true }],
  CLOSED: [
    { action: 'REOPEN', label: 'Reopen room' },
    { action: 'ARCHIVE', label: 'Archive room', danger: true },
  ],
  ARCHIVED: [{ action: 'RESTORE', label: 'Restore room' }],
};

/** How far a room is open. */
const REACH: Record<RoomListing, number> = { PRIVATE: 0, UNLISTED: 1, LISTED: 2 };

/** 'ROOM_SETTINGS_UPDATED' reads as 'Room settings updated'. */
function readable(action: string): string {
  const words = action.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Picks someone in the room by name, or takes a user ID for someone who is not here. */
function PersonField({
  label,
  people,
  value,
  onChange,
}: {
  label: string;
  people: { userId: string; name: string }[];
  value: string;
  onChange: (userId: string) => void;
}) {
  const [typing, setTyping] = useState(people.length === 0);
  return (
    <>
      {people.length > 0 && (
        <label className={ui.field}>
          {label}
          <select
            className={ui.input}
            value={typing ? 'other' : value}
            onChange={(e) => {
              const isOther = e.target.value === 'other';
              setTyping(isOther);
              onChange(isOther ? '' : e.target.value);
            }}
          >
            <option value="">Choose a person</option>
            {people.map((person) => (
              <option key={person.userId} value={person.userId}>
                {person.name}
              </option>
            ))}
            <option value="other">Someone who is not here</option>
          </select>
        </label>
      )}
      {typing && (
        <label className={ui.field}>
          User ID
          <input type="text" className={ui.input} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
        </label>
      )}
    </>
  );
}

export function RoomSettingsModal({
  isOpen,
  onClose,
  room,
  onUpdated,
  isOwner = true,
  people = [],
}: RoomSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('settings');

  // Settings form state
  const [title, setTitle] = useState(room.title);
  const [description, setDescription] = useState(room.description || '');
  const [listing, setListing] = useState<RoomListing>(room.listing);
  const [capacity, setCapacity] = useState(String(room.capacity));
  const [tagsInput, setTagsInput] = useState(room.tags.join(', '));
  const [rules, setRules] = useState(room.rules || '');
  const [currentRevision, setCurrentRevision] = useState(room.revision);
  const [currentStatus, setCurrentStatus] = useState<RoomStatus>(room.status);

  // Controllers state
  const [controllers, setControllers] = useState<RoomControllerDTO[]>([]);
  const [loadingControllers, setLoadingControllers] = useState(false);
  const [newControllerUserId, setNewControllerUserId] = useState('');
  const [newControllerRole, setNewControllerRole] = useState<DelegatedRoomRole>('HOST');

  // Transfer state
  const [transferRecipientId, setTransferRecipientId] = useState('');
  const [pendingTransferId, setPendingTransferId] = useState<string | null>(null);

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<RoomAuditEntryDTO[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Form submission and messages
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLifecycleLoading, setIsLifecycleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const actionFailure = errorMessage && errorMessage !== 'Room title cannot be empty.' ? errorMessage : null;
  useFailureToast(actionFailure, 'Could not confirm the room change. Your form is kept; check the current room state.', 'RoomSettings');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [asking, setAsking] = useState<Omit<ConfirmDialogProps, 'onClose'> | null>(null);

  // Load controllers
  const loadControllers = useCallback(async () => {
    setLoadingControllers(true);
    try {
      const res = await fetch(`/api/studyroom/${room.slug}/controllers`);
      if (!res.ok) throw new Error();
      setControllers(await res.json());
    } catch {
      setErrorMessage('The list of helpers could not be loaded.');
    } finally {
      setLoadingControllers(false);
    }
  }, [room.slug]);

  // Load audit logs
  const loadAuditLogs = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const res = await fetch(`/api/studyroom/${room.slug}/audit?limit=20`);
      if (res.ok) {
        const data = await res.json();
        setAuditLogs(data.entries || []);
      }
    } catch {
      // Ignored
    } finally {
      setLoadingAudit(false);
    }
  }, [room.slug]);

  useEffect(() => {
    if (!isOpen) return;
    let ignore = false;
    if (activeTab === 'controllers') {
      void Promise.resolve().then(() => {
        if (!ignore) void loadControllers();
      });
    } else if (activeTab === 'audit') {
      void Promise.resolve().then(() => {
        if (!ignore) void loadAuditLogs();
      });
    }
    return () => {
      ignore = true;
    };
  }, [isOpen, activeTab, loadControllers, loadAuditLogs]);

  if (!isOpen) return null;

  const nameOf = (userId: string) => people.find((person) => person.userId === userId)?.name ?? userId;
  const tabs: readonly { id: TabKey; label: string }[] = [
    { id: 'settings', label: 'Room' },
    { id: 'controllers', label: 'Helpers' },
    ...(isOwner ? [{ id: 'transfer' as const, label: 'Owner' }] : []),
    { id: 'audit', label: 'History' },
  ];

  const requestSave = () => {
    if (REACH[listing] <= REACH[room.listing]) return void handleSaveSettings();
    setAsking({
      title: 'Let more people in?', text: 'Everybody who comes in can read what was written in the chat so far.', action: 'Open it up',
      onConfirm: () => void handleSaveSettings(),
    });
  };

  const requestLifecycle = (action: LifecycleAction) => {
    if (action !== 'CLOSE') return void handleLifecycleAction(action);
    setAsking({ title: 'Close this room?', text: 'Everybody inside has to leave. You can open it again.', action: 'Close room', danger: true, onConfirm: () => void handleLifecycleAction(action) });
  };

  const handleSaveSettings = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMessage('Room title cannot be empty.');
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch(`/api/studyroom/${room.slug}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedRevision: currentRevision,
          title: cleanTitle,
          description: description.trim() || null,
          listing,
          capacity: Number(capacity) || room.capacity,
          rules: rules.trim() || null,
          tags: parseTags(tagsInput),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.error || 'Failed to update room settings.');
        setIsSubmitting(false);
        return;
      }

      setCurrentRevision(data.revision);
      setSuccessMessage('Saved.');
      setIsSubmitting(false);

      if (onUpdated) {
        onUpdated({ revision: data.revision });
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Network error updating settings.');
      setIsSubmitting(false);
    }
  };

  const handleLifecycleAction = async (action: LifecycleAction) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsLifecycleLoading(true);

    try {
      const res = await fetch(`/api/studyroom/${room.slug}/lifecycle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          expectedRevision: currentRevision,
          requestId: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `life-${Date.now()}`,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.error || `Failed to ${action.toLowerCase()} room.`);
        setIsLifecycleLoading(false);
        return;
      }

      setCurrentStatus(data.status);
      setCurrentRevision(data.revision);
      setSuccessMessage(STATUS_COPY[data.status as RoomStatus] ?? 'Saved.');
      setIsLifecycleLoading(false);

      if (onUpdated) {
        onUpdated({ revision: data.revision, status: data.status });
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Network error triggering lifecycle.');
      setIsLifecycleLoading(false);
    }
  };

  // Controller delegation
  const handleAssignController = async () => {
    const target = newControllerUserId.trim();
    if (!target) return;

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      const res = await fetch(`/api/studyroom/${room.slug}/controllers/${target}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newControllerRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to assign controller');

      const helps = controllers.some((c) => c.userId === target && !c.asked);
      setSuccessMessage(helps ? `${nameOf(target)} is now a ${newControllerRole.toLowerCase()}.` : `Asked ${nameOf(target)}. They need to say yes.`);
      setNewControllerUserId('');
      void loadControllers();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to assign controller');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevokeController = async (userId: string) => {
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetch(`/api/studyroom/${room.slug}/controllers/${userId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to revoke controller');

      setSuccessMessage('Role removed.');
      void loadControllers();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to revoke controller');
    }
  };

  // Ownership transfer
  const handleProposeTransfer = async () => {
    const recipient = transferRecipientId.trim();
    if (!recipient) return;

    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      const res = await fetch(`/api/studyroom/${room.slug}/ownership-transfers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientUserId: recipient,
          expectedRevision: currentRevision,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to propose ownership transfer');

      setPendingTransferId(data.transfer?.id || 'pending');
      setSuccessMessage(`Offered to ${nameOf(recipient)}. They need to accept it.`);
      setTransferRecipientId('');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to propose transfer');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelTransfer = async () => {
    if (!pendingTransferId) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSubmitting(true);

    try {
      const res = await fetch(`/api/studyroom/${room.slug}/ownership-transfers/${pendingTransferId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to cancel ownership transfer');

      setPendingTransferId(null);
      setSuccessMessage('Offer withdrawn.');
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to cancel transfer');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Sheet
      title="Manage room"
      variant="dialog"
      tall
      onClose={onClose}
      footer={
        activeTab === 'settings' && (
          <button
            type="button"
            className={ui.primary}
            onClick={requestSave}
            disabled={isSubmitting || isLifecycleLoading}
          >
            {isSubmitting ? 'Saving' : 'Save'}
          </button>
        )
      }
    >
      <div className={ui.segments} role="tablist" aria-label="Manage room">
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => {
              setErrorMessage(null);
              setSuccessMessage(null);
              setActiveTab(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {errorMessage && !actionFailure && (
        <p className={ui.error} role="alert">
          {errorMessage}
        </p>
      )}
      {successMessage && (
        <p className={styles.success} role="status">
          {successMessage}
        </p>
      )}

      {activeTab === 'settings' && (
        <div className={styles.fields}>
          <label className={ui.field}>
            Name
            <input
              type="text"
              className={ui.input}
              value={title}
              maxLength={STUDY_ROOM_LIMITS.TITLE_MAX_LENGTH}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isSubmitting}
            />
          </label>
          <label className={ui.field}>
            Who can join
            <select
              className={ui.input}
              value={listing}
              onChange={(e) => setListing(e.target.value as RoomListing)}
              disabled={isSubmitting}
            >
              <option value="LISTED">Everyone</option>
              <option value="UNLISTED">Anyone with the link</option>
              <option value="PRIVATE">Invited people only</option>
            </select>
          </label>
          {room.listing === listing && listing !== 'LISTED' && (
            <RoomInvitePanel key={listing} roomSlug={room.slug} onReset={() => onUpdated?.({ revision: currentRevision })} />
          )}
          {room.listing !== listing && listing === 'UNLISTED' && <p className={ui.note}>The room gets a new link. The old one stops working.</p>}
          <label className={ui.field}>
            What is it for?
            <textarea
              className={ui.input}
              value={description}
              maxLength={STUDY_ROOM_LIMITS.DESCRIPTION_MAX_LENGTH}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSubmitting}
            />
          </label>
          <label className={ui.field}>
            House rules
            <textarea
              className={ui.input}
              value={rules}
              placeholder="Quiet focus only, breaks in chat"
              maxLength={STUDY_ROOM_LIMITS.RULES_MAX_LENGTH}
              onChange={(e) => setRules(e.target.value)}
              disabled={isSubmitting}
            />
          </label>
          <div className={`${ui.inline} ${styles.seatsRow}`}>
            <label className={ui.field}>
              Seats
              <input
                type="number"
                inputMode="numeric"
                min={STUDY_ROOM_LIMITS.CAPACITY_MIN}
                max={STUDY_ROOM_LIMITS.CAPACITY_MAX}
                className={ui.input}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                disabled={isSubmitting}
              />
            </label>
            <label className={ui.field}>
              Tags, separated by commas
              <input
                type="text"
                className={ui.input}
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                disabled={isSubmitting}
              />
            </label>
          </div>

          <section className={styles.lifecycle} aria-label="Room status">
            <p className={ui.note}>{STATUS_COPY[currentStatus]}</p>
            <div className={ui.inline}>
              {LIFECYCLE[currentStatus].map(({ action, label, danger }) => (
                <button
                  key={action}
                  type="button"
                  className={danger ? ui.danger : ui.secondary}
                  onClick={() => requestLifecycle(action)}
                  disabled={isLifecycleLoading || isSubmitting}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {activeTab === 'controllers' && (
        <>
          <p className={ui.note}>
            Hosts change the scene, the sound and the group sprint. Moderators can also remove people.
          </p>
          {loadingControllers ? (
            <p className={ui.note}>Loading</p>
          ) : (
            controllers.length > 0 && (
              <ul className={ui.rows}>
                {controllers.map((c) => (
                  <li key={c.userId} className={ui.row}>
                    <span className={ui.rowMain}>
                      {c.name || c.username || c.userId}
                      <small>{c.role === 'MODERATOR' ? 'Moderator' : 'Host'}{c.asked && ', has not said yes yet'}</small>
                    </span>
                    {isOwner && (
                      <button type="button" className={ui.text} onClick={() => void handleRevokeController(c.userId)}>
                        {c.asked ? 'Take it back' : 'Remove role'}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )
          )}
          <div className={styles.fields}>
            <PersonField
              key={controllers.length}
              label="Add a helper"
              people={people.filter((person) => !controllers.some((c) => c.userId === person.userId))}
              value={newControllerUserId}
              onChange={setNewControllerUserId}
            />
            <div className={ui.inline}>
              <label className={ui.field}>
                Role
                <select
                  className={ui.input}
                  value={newControllerRole}
                  onChange={(e) => setNewControllerRole(e.target.value as DelegatedRoomRole)}
                >
                  <option value="HOST">Host</option>
                  <option value="MODERATOR">Moderator</option>
                </select>
              </label>
              <button
                type="button"
                className={ui.secondary}
                onClick={() => void handleAssignController()}
                disabled={!newControllerUserId.trim() || isSubmitting}
              >
                Ask
              </button>
            </div>
          </div>
        </>
      )}

      {activeTab === 'transfer' && isOwner && (
        <>
          <p className={ui.note}>Hand this room to someone else. You stay the owner until they accept.</p>
          {pendingTransferId ? (
            <div className={ui.row}>
              <span className={ui.rowMain}>Waiting for them to accept</span>
              <button type="button" className={ui.text} onClick={() => void handleCancelTransfer()} disabled={isSubmitting}>
                Withdraw offer
              </button>
            </div>
          ) : (
            <div className={styles.fields}>
              <PersonField label="New owner" people={people} value={transferRecipientId} onChange={setTransferRecipientId} />
              <button
                type="button"
                className={`${ui.secondary} ${styles.wide}`}
                onClick={() => void handleProposeTransfer()}
                disabled={!transferRecipientId.trim() || isSubmitting}
              >
                Offer ownership
              </button>
            </div>
          )}
        </>
      )}

      {activeTab === 'audit' &&
        (loadingAudit ? (
          <p className={ui.note}>Loading</p>
        ) : auditLogs.length === 0 ? (
          <p className={ui.note}>Nothing has been changed yet.</p>
        ) : (
          <ul className={ui.rows}>
            {auditLogs.map((log) => (
              <li key={log.id} className={ui.row}>
                <span className={ui.rowMain}>
                  {readable(log.action)}
                  <small>
                    {log.actorName || log.actorId},{' '}
                    {new Date(log.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        ))}
      {asking && <ConfirmDialog {...asking} onClose={() => setAsking(null)} />}
    </Sheet>
  );
}

export default RoomSettingsModal;
