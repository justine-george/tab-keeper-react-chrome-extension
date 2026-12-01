import { useEffect, useId, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { css } from '@emotion/react';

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
import {
  rowsFromText,
  rowsToText,
  type EditRow,
} from '../../utils/functions/copyEditRows';
import { COPY_EDIT_BODY_PX, CopyEditList } from './CopyEditList';
import {
  dialogButtonStyles,
  flushLinkCss,
  pairCss,
  tallButtonCss,
} from './dialogButtons';
import { dialogFitsWindow } from './dialogFit';
import { dialogRiseCss } from './dialogRise';
import { dialogTitleSize } from './dialogTitleSize';

// A button that is shown but does nothing yet: dimmed, as Import is (ImportBookmarksDialog).
const dimmedCss = css`
  &[aria-disabled='true'] {
    opacity: 0.45;
    cursor: default;
  }
`;

/**
 * Edit copied links (KAN-1051): what a Copy all links just put on the
 * clipboard, to change and copy again. It opens on a list (C2): a row per
 * link, its title to type in, and notes; Edit as text shows the same as the
 * plain text (B2), and Edit as list reads it back into rows. Copy reads each line back (a link, or
 * text) and puts both forms on the clipboard; Cancel and Escape leave it as it
 * was. A refused write keeps the dialog open with the text, and says nothing,
 * as every Copy does (KAN-713).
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
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const leaveRef = useLeaveRef<HTMLDialogElement>(DIALOG_LEAVE, dialogRef);
  const hasRisen = useHasRisen(dialogRef);
  const titleId = useId();
  const hintId = useId();
  const buttons = dialogButtonStyles(COLORS);
  const [mode, setMode] = useState<'list' | 'text'>('list');
  const [rows, setRows] = useState<EditRow[]>(() => rowsFromText(edit.text));
  const [typed, setText] = useState(edit.text);
  const [focusId, setFocusId] = useState<number | null>(null);
  const text = mode === 'list' ? rowsToText(rows, edit.layout) : typed;
  const links = countLinks(readBack(text));
  const unchanged = typed === edit.text;
  const blank = text.trim() === '';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const copy = async () => {
    if (blank) return;
    const count = await copyEditedText(text);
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
        edit: { text, layout: edit.layout, icons: edit.icons },
      })
    );
  };

  return (
    <dialog
      ref={leaveRef}
      aria-labelledby={titleId}
      onCancel={onClose}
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
      <h2
        id={titleId}
        css={css`
          margin: 0 0 12px 0;
          font-size: ${dialogTitleSize()};
          font-weight: inherit;
          color: ${COLORS.TEXT_COLOR};
        `}
      >
        {t('CopyEditTitle')}
      </h2>
      {mode === 'list' ? (
        <CopyEditList
          rows={rows}
          setRows={setRows}
          icons={edit.icons}
          focusId={focusId}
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
            value={typed}
            onChange={(event) => setText(event.target.value)}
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
            {t(
              edit.layout === 'links-only'
                ? 'CopyEditHintLinksOnly'
                : 'CopyEditHintWithHeadings'
            )}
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
        {/* KAN-1036. A footer link sits flush with the text above it. */}
        {mode === 'list' ? (
          <button
            type="button"
            css={[buttons.link, flushLinkCss]}
            onClick={() => {
              const id = Math.max(-1, ...rows.map((row) => row.id)) + 1;
              setRows([{ id, kind: 'note', text: '' }, ...rows]);
              setFocusId(id);
            }}
          >
            {t('CopyEditAddNote')}
          </button>
        ) : (
          <button
            type="button"
            css={[buttons.link, flushLinkCss, dimmedCss]}
            aria-disabled={unchanged || undefined}
            onClick={() => {
              if (!unchanged) setText(edit.text);
            }}
          >
            {t('Reset')}
          </button>
        )}
        <button
          type="button"
          css={[buttons.link, flushLinkCss]}
          onClick={() => {
            if (mode === 'list') {
              setText(rowsToText(rows, edit.layout));
              setMode('text');
            } else {
              setRows(rowsFromText(typed));
              setFocusId(null);
              setMode('list');
            }
          }}
        >
          {t(mode === 'list' ? 'CopyEditAsText' : 'CopyEditAsList')}
        </button>
        <div
          css={css`
            ${pairCss}
            margin-left: auto;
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
