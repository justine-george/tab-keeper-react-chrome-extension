import { useEffect, useId, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { css } from '@emotion/react';

import {
  prepareLayoutGlide,
  type ChangeSource,
  type GlideKind,
} from '../common/layoutGlide';
import { DIALOG_LEAVE, useLeaveRef } from '../common/popoverMotion';
import { useHasRisen } from '../../hooks/useHasRisen';
import { useFontFamily } from '../../hooks/useFontFamily';
import { useThemeColors } from '../../hooks/useThemeColors';
import type { AppDispatch } from '../../redux/store';
import type { CopyEdit } from '../../redux/toastStack';
import { showToast } from '../../redux/slices/globalStateSlice';
import { RADIUS, DIALOG, TYPE } from '../../styles/scale';
import { corners } from '../../styles/corners';
import { TOAST_MESSAGES } from '../../utils/constants/common';
import { copyEditedText } from '../../utils/functions/copySessionLinks';
import { countLinks, readBack } from '../../utils/functions/copyEditReadBack';
import { applyEdits, outlineOf } from '../../utils/functions/copyEditSource';
import {
  canRedo,
  canUndo,
  redo,
  settle,
  startHistory,
  step,
  typing,
  undo,
  type EditHistory,
} from '../../utils/functions/editHistory';
import {
  linkTexts,
  writeLinks,
  type CopyLinksLayout,
} from '../../utils/functions/copySessionLinks';
import { escapeHtml } from '../../utils/functions/local';
import Icon from '../common/Icon';
import SlidingPair from '../common/SlidingPair';
import { SETTINGS_PAIR_METRICS } from '../common/slidingPairMetrics';
import {
  COPY_EDIT_BODY_PX,
  CopyEditList,
  type EditNote,
  type RowFocus,
} from './CopyEditList';
import {
  dialogButtonStyles,
  flushLinkCss,
  pairCss,
  tallButtonCss,
} from './dialogButtons';
import { dialogFitsWindow } from './dialogFit';
import { dialogRiseCss } from './dialogRise';
import { dialogTitleSize } from './dialogTitleSize';

// What the list's Undo and Redo take back (KAN-1055).
interface ListEdits {
  removed: string[];
  titles: Record<string, string>;
  notes: EditNote[];
  layout: CopyLinksLayout;
}

// The row a step brings back, to give its × the focus.
function restoredRow(from: ListEdits, to: ListEdits): RowFocus | null {
  const tab = from.removed.find((key) => !to.removed.includes(key));
  if (tab !== undefined) return { tab };
  const note = to.notes.find((n) => !from.notes.some((m) => m.id === n.id));
  return note ? { note: note.id } : null;
}

// Whether a step from `from` to `to` brings a row back or takes one away, in
// the same layout (KAN-1057). Renames and note text move nothing.
function rowsChange(from: ListEdits, to: ListEdits): boolean {
  if (from.layout !== to.layout) return false;
  const ids = (edits: ListEdits) => edits.notes.map((note) => note.id).join();
  return from.removed.length !== to.removed.length || ids(from) !== ids(to);
}

// A button that is shown but does nothing yet: dimmed, as Import is (ImportBookmarksDialog).
const dimmedCss = css`
  &[aria-disabled='true'] {
    opacity: 0.45;
    cursor: default;
  }
`;

/**
 * Edit copied links (KAN-1051): the copy a Copy all links just made, to
 * change and copy again. It opens on a list of that copy (rename, remove,
 * notes on top) in either layout; Copy writes it through the same builders as
 * Copy all links. Edit as text shows the same text; once that text is
 * changed it is the copy, read back line by line. Cancel and Escape leave the
 * clipboard as it was, and a refused write keeps the dialog open, saying
 * nothing, as every Copy does (KAN-713).
 */
export function CopyEditDialog({
  edit,
  onClose,
}: {
  edit: CopyEdit;
  onClose: () => void;
}) {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t, i18n } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const leaveRef = useLeaveRef<HTMLDialogElement>(DIALOG_LEAVE, dialogRef);
  const hasRisen = useHasRisen(dialogRef);
  const titleId = useId();
  const hintId = useId();
  const buttons = dialogButtonStyles(COLORS);
  const [mode, setMode] = useState<'list' | 'text'>('list');
  // KAN-1055. This dialog's own Undo and Redo: they end when it closes, and
  // are never stored or synced. The app's ⌘Z stands aside while it is open.
  const [history, setHistory] = useState<EditHistory<ListEdits>>(() =>
    startHistory({
      removed: [],
      titles: {},
      notes: edit.notes.map((text, id) => ({ id, text })),
      layout: edit.layout,
    })
  );
  const { removed, titles, notes, layout } = history.present;
  const change = (update: (now: ListEdits) => Partial<ListEdits>) =>
    setHistory((h) => step(h, { ...h.present, ...update(h.present) }));
  const typeIn = (update: (now: ListEdits) => Partial<ListEdits>) =>
    setHistory((h) => typing(h, { ...h.present, ...update(h.present) }));
  // Where focus goes after a step from the keyboard brings a row back.
  const [rowFocus, setRowFocus] = useState<RowFocus | null>(null);
  // KAN-1057. The list's next change, drawn as the main list's delete or
  // arrival. Measured now, before the change commits.
  const glideList = (kind: GlideKind, source: ChangeSource) => {
    const list = dialogRef.current?.querySelector('[data-copy-edit-list]');
    if (list) prepareLayoutGlide([list], kind, source);
  };
  const takeStep = (take: typeof undo<ListEdits>, fromKeyboard: boolean) => {
    const next = take(history);
    // A row back or gone moves, from the keyboard too (KAN-996); a layout step redraws at once.
    if (rowsChange(settle(history).present, next.present))
      glideList('delete', 'undo or redo');
    setHistory(next);
    const row = restoredRow(settle(history).present, next.present);
    if (fromKeyboard) setRowFocus(row ?? { list: true });
  };
  const [focusId, setFocusId] = useState<number | null>(null);
  // A note's id is never reused, so a new note always takes the cursor (KAN-1052).
  const [nextNoteId, setNextNoteId] = useState(edit.notes.length);
  // A copy in flight: a second press waits for nothing and writes nothing (KAN-1052).
  const [copying, setCopying] = useState(false);
  // Text typed over the list's text; null while the text view shows the list's own.
  const [typed, setTyped] = useState<string | null>(null);

  const edited = applyEdits(edit.source, { removed, titles });
  const body = linkTexts(edited, layout, t, i18n.language);
  const noteLines = notes
    .map((note) => note.text)
    .filter((text) => text.trim());
  // Headings with no tab under them say nothing: a copy of none is the notes alone.
  const listText = [...noteLines, ...(body.count > 0 ? [body.plain] : [])].join(
    '\n'
  );
  const changed = typed !== null && typed !== listText;
  const text = changed ? typed : listText;
  const links = changed ? countLinks(readBack(text)) : body.count;
  const blank = text.trim() === '';
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // Copy from the list writes the copy itself (headings, rich lists) after the
  // notes; changed text is the copy as typed, read back.
  const copy = async () => {
    if (blank || copying) return;
    setCopying(true);
    let count: number | null;
    if (changed) {
      count = await copyEditedText(text);
    } else {
      const notesHtml = noteLines.map(escapeHtml).join('<br>');
      const html = [notesHtml, body.count > 0 ? body.html : '']
        .filter(Boolean)
        .join('<br>');
      count = (await writeLinks(html, text)) ? body.count : null;
    }
    setCopying(false);
    if (count === null) return;
    onClose();
    void dispatch(
      showToast({
        toastText:
          count > 0
            ? TOAST_MESSAGES.COPY_LINKS_SUCCESS
            : TOAST_MESSAGES.TEXT_COPIED,
        toastParams: count > 0 ? { count } : undefined,
        stacksOnTwin: true,
        // Its Edit reopens this edit; typed text is no list to reopen.
        ...(changed
          ? {}
          : { edit: { source: edited, layout, notes: noteLines } }),
      })
    );
  };

  return (
    <dialog
      ref={leaveRef}
      aria-labelledby={titleId}
      onCancel={onClose}
      // A field's own text undo comes first: typing settles into one step when it loses focus.
      onBlur={() => setHistory(settle)}
      onKeyDown={(event) => {
        // Changed text is the copy, and the pair hides with the switch: the keys stand aside too.
        if (changed || (!event.metaKey && !event.ctrlKey)) return;
        const { target } = event;
        if (
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement
        )
          return;
        const key = event.key.toLowerCase();
        if (key === 'y' || (key === 'z' && event.shiftKey)) {
          event.preventDefault();
          takeStep(redo, true);
        } else if (key === 'z') {
          event.preventDefault();
          takeStep(undo, true);
        }
      }}
      data-testid="copy-edit-dialog"
      css={[
        css`
          /* The UA gives <dialog> its own box; reset it back to the modal's geometry. */
          position: fixed;
          top: 50%;
          left: 50%;
          transform: translate(-50%, -50%);
          margin: 0;
          padding: 20px;
          box-sizing: border-box;
          width: ${DIALOG.WIDTH};
          max-width: none;
          ${dialogFitsWindow()}
          background-color: ${COLORS.PRIMARY_COLOR};
          color: ${COLORS.LABEL_L1_COLOR};
          border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
          ${corners(RADIUS.DIALOG)}
          font-family: ${FONT_FAMILY};
          font-size: ${TYPE.BODY};

          &[open] {
            display: block;
          }

          &::backdrop {
            background: ${COLORS.MODAL_BACKDROP};
          }
        `,
        dialogRiseCss(hasRisen),
      ]}
    >
      <div
        css={css`
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin: 0 0 12px 0;
        `}
      >
        <h2
          id={titleId}
          css={css`
            margin: 0;
            font-size: ${dialogTitleSize()};
            font-weight: inherit;
            color: ${COLORS.TEXT_COLOR};
          `}
        >
          {t('CopyEditTitle')}
        </h2>
        {/* The Settings control; it changes this copy only (his 11-30 idea).
            Hidden once the text is changed: typed text has its own layout. */}
        {/* Hidden in place, not removed, so the title row keeps its height. */}
        <div
          css={css`
            flex: none;
            display: flex;
            align-items: center;
            gap: 12px;
            visibility: ${changed ? 'hidden' : 'visible'};
          `}
        >
          {/* KAN-1055 P. The toolbar's pair, dimmed until there is a step to take. */}
          <div
            css={css`
              display: flex;
              align-items: center;
              gap: 4px;
            `}
          >
            <Icon
              ariaLabel={t('Undo')}
              tooltipText={t('Undo')}
              type="undo"
              onClick={() => takeStep(undo, false)}
              style={canUndo(history) ? 'opacity: 1;' : 'opacity: 0.3;'}
              disable={!canUndo(history)}
            />
            <Icon
              ariaLabel={t('Redo')}
              tooltipText={t('Redo')}
              type="redo"
              onClick={() => takeStep(redo, false)}
              style={canRedo(history) ? 'opacity: 1;' : 'opacity: 0.3;'}
              disable={!canRedo(history)}
            />
          </div>
          <SlidingPair
            label={t('Copy links')}
            options={[
              { value: 'links-only', label: t('Links only') },
              { value: 'with-headings', label: t('With headings') },
            ]}
            value={layout}
            onChange={(next) => {
              change(() => ({ layout: next }));
              setTyped(null);
            }}
            metrics={SETTINGS_PAIR_METRICS}
          />
        </div>
      </div>
      {mode === 'list' ? (
        <CopyEditList
          outline={outlineOf(edited, layout, t, i18n.language)}
          notes={notes}
          focusId={focusId}
          rowFocus={rowFocus}
          onRename={(key, title) =>
            typeIn((now) => ({ titles: { ...now.titles, [key]: title } }))
          }
          onRemove={(key) => {
            glideList('delete', 'this page');
            change((now) => ({ removed: [...now.removed, key] }));
          }}
          onNote={(id, value) =>
            typeIn((now) => ({
              notes: now.notes.map((note) =>
                note.id === id ? { ...note, text: value } : note
              ),
            }))
          }
          onNoteRemove={(id) => {
            glideList('delete', 'this page');
            change((now) => ({
              notes: now.notes.filter((note) => note.id !== id),
            }));
          }}
        />
      ) : (
        // The list's height, hint included: switching views moves nothing.
        <div
          css={css`
            display: flex;
            flex-direction: column;
            height: ${COPY_EDIT_BODY_PX}px;
          `}
        >
          <textarea
            ref={textRef}
            value={text}
            onChange={(event) => setTyped(event.target.value)}
            spellCheck={false}
            aria-labelledby={titleId}
            aria-describedby={hintId}
            css={css`
              display: block;
              box-sizing: border-box;
              width: 100%;
              flex: 1;
              min-height: 0;
              margin: 0;
              resize: none;
              padding: 10px;
              background: ${COLORS.PRIMARY_COLOR};
              color: ${COLORS.TEXT_COLOR};
              border: 1px solid ${COLORS.CONTROL_BORDER_COLOR};
              ${corners(RADIUS.CONTROL)}
              font-family: ${FONT_FAMILY};
              font-size: ${TYPE.SECONDARY};
              line-height: 1.6;
              white-space: pre-wrap;
              overflow-wrap: anywhere;
              overflow: auto;
            `}
          />
          <p
            id={hintId}
            css={css`
              margin: 8px 0 0 0;
              font-size: ${TYPE.SECONDARY};
              line-height: 1.5;
              color: ${COLORS.LABEL_L2_COLOR};
            `}
          >
            {/* His pick E (11-30): the pattern shown, not described. Only the
                lead and the title are words; the rest is the format itself. */}
            {t('CopyEditHintLead')}
            <code
              css={css`
                display: block;
                white-space: pre;
                overflow: hidden;
                text-overflow: ellipsis;
                font-family: ${FONT_FAMILY};
                font-size: ${TYPE.SECONDARY};
                color: ${COLORS.LABEL_L1_COLOR};
              `}
            >
              {layout === 'links-only'
                ? `https://example.com | ${t('CopyEditHintTitle')}`
                : `- ${t('CopyEditHintTitle')}\n  https://example.com`}
            </code>
          </p>
        </div>
      )}
      <div
        css={css`
          display: flex;
          align-items: center;
          gap: 12px;
          margin-top: 14px;
        `}
      >
        {/* KAN-1036. A footer link sits flush with the text above it. A label
            never breaks: where two don't fit side by side (de, it, pt, ru, sv)
            they stack, within the buttons' height, so both views keep one size. */}
        <div
          css={css`
            display: flex;
            flex-wrap: wrap;
            column-gap: 12px;
            row-gap: 0;
            min-width: 0;
            /* 24px each with their 1px borders, the least a target may be:
               two stacked fill exactly the buttons' 48px, so the footer never grows. */
            & > button {
              white-space: nowrap;
              padding-block: 0;
              line-height: 22px;
            }
          `}
        >
          {mode === 'list' && (
            <button
              type="button"
              css={[buttons.link, flushLinkCss]}
              onClick={() => {
                const id = nextNoteId;
                setNextNoteId(id + 1);
                glideList('arrive', 'this page');
                change((now) => ({ notes: [...now.notes, { id, text: '' }] }));
                setFocusId(id);
              }}
            >
              {t('CopyEditAddNote')}
            </button>
          )}
          {/* Changed text is the copy: Reset gives the list's text back, and with it Edit as list. */}
          {mode === 'text' && changed ? (
            <button
              type="button"
              css={[buttons.link, flushLinkCss]}
              // Reset unmounts itself: focus goes back to the box.
              onClick={() => {
                setTyped(null);
                textRef.current?.focus();
              }}
            >
              {t('Reset')}
            </button>
          ) : (
            <button
              type="button"
              css={[buttons.link, flushLinkCss]}
              onClick={() => {
                setTyped(null);
                setFocusId(null);
                setMode(mode === 'list' ? 'text' : 'list');
              }}
            >
              {t(mode === 'list' ? 'CopyEditAsText' : 'CopyEditAsList')}
            </button>
          )}
        </div>
        <div
          css={css`
            ${pairCss}
            margin-left: auto;
            flex: none;
            & > button {
              white-space: nowrap;
            }
          `}
        >
          <button
            type="button"
            css={[buttons.quiet, tallButtonCss(24)]}
            onClick={onClose}
          >
            {t('Cancel')}
          </button>
          <button
            type="button"
            css={[
              buttons.filled,
              tallButtonCss(24),
              dimmedCss,
              css`
                &[aria-disabled='true']:hover,
                &[aria-disabled='true']:active {
                  background-color: ${COLORS.TEXT_COLOR};
                  border-color: ${COLORS.TEXT_COLOR};
                }
              `,
            ]}
            aria-disabled={blank || undefined}
            onClick={() => void copy()}
          >
            {links > 0
              ? t('CopyEditCopyLinks', { count: links })
              : t('CopyEditCopyText')}
          </button>
        </div>
      </div>
    </dialog>
  );
}
