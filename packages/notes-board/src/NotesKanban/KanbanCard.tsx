'use client';
import {
  memo,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import {
  AlarmClock,
  AlignLeft,
  Calendar,
  Check,
  Clock,
  Flag,
  ListChecks,
  MoreHorizontal,
  Paperclip,
  Repeat,
} from 'lucide-react';
import {
  DEFAULT_PRIORITY,
  DEFAULT_TYPE,
  HUES,
  PRIORITIES,
  dueDay,
  examIn,
  formatDue,
  formatLength,
  hueStyle,
  isDueSoon,
  plainText,
  quietDaysOf,
  toIsoDay,
  type BoardLabel,
  type Card,
  type CustomFieldDef,
  type Hue,
} from './board';
import styles from './NotesKanban.module.css';

export interface DisplayOptions {
  labels: boolean;
  due: boolean;
  length: boolean;
  steps: boolean;
}

export const DEFAULT_DISPLAY: DisplayOptions = {
  labels: true,
  due: true,
  length: true,
  steps: true,
};

interface KanbanCardProps {
  card: Card;
  index?: number;
  bare?: boolean;
  open: boolean;
  selected?: boolean;
  lifted: boolean;
  finished?: boolean;
  focusActive?: boolean;
  canTick?: boolean;
  labelsMap?: ReadonlyMap<string, BoardLabel>;
  customFields?: readonly CustomFieldDef[];
  display?: DisplayOptions;
  resolveCoverUrl?: (cover: string) => string | undefined;
  onOpen: (card: Card, event?: MouseEvent<HTMLElement>) => void;
  onToggleDone?: (card: Card) => void;
  onMenu?: (card: Card, anchor: { x: number; y: number }) => void;
  onHover?: (cardId: Card['id'] | null) => void;
  /** Both are missing on a board that is only read. */
  onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>, card: Card) => void;
}

/**
 * Shows only what someone chose for this card: defaults and "updated today" say nothing.
 * Keeps `<li data-card>` as a direct child of `.list` so `.track` remains its `offsetParent`,
 * while sibling controls (`tick`, `more`) sit alongside `<button className={styles.card}>` (no nested buttons).
 */
export const KanbanCard = memo(function KanbanCard({
  card,
  index = 0,
  bare = false,
  open,
  selected = false,
  lifted,
  finished = false,
  focusActive = false,
  canTick = false,
  labelsMap,
  customFields,
  display = DEFAULT_DISPLAY,
  resolveCoverUrl,
  onOpen,
  onToggleDone,
  onMenu,
  onHover,
  onPointerDown,
  onKeyDown,
}: KanbanCardProps) {
  const dueVal = display.due && !finished ? dueDay(card) : '';
  const showDue = formatDue(dueVal);
  const dueSoon = Boolean(showDue && !showDue.overdue && isDueSoon(dueVal));
  const priority =
    card.priority && card.priority !== DEFAULT_PRIORITY
      ? PRIORITIES.find(({ value }) => value === card.priority)
      : null;
  const type = card.type && card.type !== DEFAULT_TYPE ? card.type : null;
  const steps = card.checklists ?? [];
  const doneSteps = steps.filter((step) => step.completed).length;
  const cardLabels =
    display.labels && labelsMap && card.labelIds?.length
      ? card.labelIds.map((id) => labelsMap.get(id)).filter((l): l is BoardLabel => Boolean(l))
      : [];
  const mins = display.length ? card.minutes ?? 0 : 0;
  const spent = display.length ? card.spentMinutes ?? 0 : 0;
  const lenText =
    mins > 0
      ? spent > 0
        ? `${formatLength(spent)} of ${formatLength(mins)}`
        : formatLength(mins)
      : spent > 0
        ? `${formatLength(spent)} spent`
        : '';
  const filesCount = (card.attachments?.length ?? 0) + (card.noteIds?.length ?? 0);
  const back = !finished && card.hiddenUntil && card.hiddenUntil >= toIsoDay(new Date()) ? formatDue(card.hiddenUntil) : null;
  const quiet = !finished && !back ? quietDaysOf(card) : 0;
  const coverSrc = card.cover ? (resolveCoverUrl ? resolveCoverUrl(card.cover) : card.cover) : undefined;
  const shownFields =
    customFields?.filter((f) => f.showOnCard && card.fields?.[f.id] !== undefined && card.fields?.[f.id] !== '') ?? [];

  const hasMeta = Boolean(
    priority ||
      back ||
      showDue ||
      type ||
      lenText ||
      (display.steps && steps.length > 0) ||
      card.description?.trim() ||
      filesCount > 0 ||
      card.repeat ||
      shownFields.length > 0,
  );

  const showFocusBar = focusActive || (spent > 0 && !finished);
  const focusPct = Math.min(100, Math.round((spent / Math.max(1, mins || 25)) * 100));
  const titleText = card.label?.trim() || 'Untitled';

  const RootTag = bare ? 'div' : 'li';

  return (
    <RootTag
      className={styles.cardItem}
      data-card={bare ? undefined : card.id}
      data-lifted={!bare && lifted ? '' : undefined}
      data-deferred={!bare && index >= 24 ? '' : undefined}
      onPointerEnter={onHover ? () => onHover(card.id) : undefined}
      onPointerLeave={onHover ? () => onHover(null) : undefined}
      onContextMenu={
        onMenu
          ? (event) => {
              event.preventDefault();
              onMenu(card, { x: event.clientX, y: event.clientY });
            }
          : undefined
      }
    >
      <button
        type="button"
        className={styles.card}
        data-id={card.id}
        data-open={open || undefined}
        data-selected={selected || undefined}
        data-done={finished || undefined}
        data-has-tick={(canTick && Boolean(onToggleDone)) || undefined}
        data-card-hue={card.hue && HUES[card.hue as Hue] ? card.hue : undefined}
        style={
          card.hue && HUES[card.hue as Hue]
            ? ({
                '--card-bg': `color-mix(in srgb, ${HUES[card.hue as Hue].pale} 46%, #ffffff)`,
                '--card-border': `color-mix(in srgb, ${HUES[card.hue as Hue].dot} 24%, transparent)`,
              } as React.CSSProperties)
            : undefined
        }
        aria-keyshortcuts={onKeyDown && 'Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight'}
        onClick={(event) => onOpen(card, event)}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown && ((event) => onKeyDown(event, card))}
      >
        {coverSrc && (
          <img
            className={styles.cover}
            src={coverSrc}
            alt=""
            loading={index >= 12 ? 'lazy' : undefined}
            draggable={false}
          />
        )}
        <span
          className={styles.cardTitle}
          data-empty={!card.label?.trim() || undefined}
        >
          {titleText}
        </span>
        {card.description?.trim() && (
          <span className={styles.cardNotes}>{plainText(card.description)}</span>
        )}
        {cardLabels.length > 0 && (
          <span className={styles.labelRow}>
            {cardLabels.map((lab) => (
              <span
                key={lab.id}
                className={styles.labelChip}
                style={hueStyle(lab.hue) as React.CSSProperties}
              >
                {lab.name}
                {!finished && examIn(lab) && <small>{examIn(lab)}</small>}
              </span>
            ))}
          </span>
        )}
        {hasMeta && (
          <span className={styles.meta}>
            {back && (
              <span>
                <AlarmClock size={12} aria-hidden="true" />
                {/^To/.test(back.label) ? `Back ${back.label.toLowerCase()}` : `Back ${back.label}`}
              </span>
            )}
            {priority && (
              <span
                data-urgent={priority.value === 'urgent' || undefined}
                data-strong={priority.value !== 'low' || undefined}
              >
                <Flag size={12} aria-hidden="true" />
                {priority.label}
              </span>
            )}
            {showDue && (
              <span
                data-overdue={showDue.overdue || undefined}
                data-soon={dueSoon || undefined}
              >
                <Calendar size={12} aria-hidden="true" />
                {showDue.label}
              </span>
            )}
            {type && <span>{type}</span>}
            {lenText && (
              <span>
                <Clock size={12} aria-hidden="true" />
                {lenText}
              </span>
            )}
            {display.steps && steps.length > 0 && (
              <span>
                <ListChecks size={12} aria-hidden="true" />
                {doneSteps} of {steps.length}
              </span>
            )}
            {card.repeat && (
              <span title="Repeats">
                <Repeat size={12} aria-hidden="true" />
                {card.repeat === 'revision' ? 'Revise' : card.repeat}
              </span>
            )}
            {filesCount > 0 && (
              <span>
                <Paperclip size={12} aria-hidden="true" />
                {filesCount}
              </span>
            )}
            {card.description?.trim() && !steps.length && !lenText && !showDue && !priority && !type && (
              <span aria-hidden="true">
                <AlignLeft size={12} />
              </span>
            )}
            {shownFields.map((field) => {
              const val = card.fields?.[field.id];
              const displayVal =
                field.kind === 'checkbox' ? (val ? field.name : '') : `${field.name}: ${String(val)}`;
              return displayVal ? <span key={field.id}>{displayVal}</span> : null;
            })}
          </span>
        )}
        {showFocusBar && (
          <span className={styles.focusTrack} aria-hidden="true">
            <i style={{ width: `${focusActive && !spent ? 15 : focusPct}%` }} />
          </span>
        )}
        {quiet >= 14 && <span className={styles.quietStamp}>Quiet for {quiet} days</span>}
      </button>

      {canTick && onToggleDone && (
        <button
          type="button"
          role="checkbox"
          aria-checked={finished}
          data-no-drag=""
          data-under-cover={coverSrc ? '' : undefined}
          className={styles.cardTick}
          data-checked={finished || undefined}
          aria-label={finished ? `Mark ${titleText} not done` : `Finish ${titleText}`}
          onClick={(event) => {
            event.stopPropagation();
            onToggleDone(card);
          }}
        >
          {finished && <Check size={12} strokeWidth={2.75} aria-hidden="true" />}
        </button>
      )}

      {onMenu && (
        <button
          type="button"
          data-no-drag=""
          className={styles.cardMore}
          aria-label="Card menu"
          onClick={(event) => {
            event.stopPropagation();
            const rect = event.currentTarget.getBoundingClientRect();
            onMenu(card, { x: rect.left, y: rect.bottom + 6 });
          }}
        >
          <MoreHorizontal size={15} aria-hidden="true" />
        </button>
      )}
    </RootTag>
  );
});
