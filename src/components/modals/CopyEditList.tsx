import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { css } from '@emotion/react';

import Icon from '../common/Icon';
import { whileKeyNav } from '../common/focusRing';
import { useFontFamily } from '../../hooks/useFontFamily';
import { useThemeColors } from '../../hooks/useThemeColors';
import { ICON, RADIUS, TYPE } from '../../styles/scale';
import { corners } from '../../styles/corners';
import { NON_INTERACTIVE_ICON_STYLE } from '../../utils/constants/common';
import type { OutlineItem } from '../../utils/functions/copyEditSource';
import { cutForTooltip } from '../../utils/functions/tabTitle';

// The dialog's body is this tall in both views, list and text (his 11-30 note).
export const COPY_EDIT_BODY_PX = 300;

// A note you add above the copy.
export interface EditNote {
  id: number;
  text: string;
}

// A row to give focus to: its ×, or the list itself.
export type RowFocus = { tab: string } | { note: number } | { list: true };

// Group tabs sit one icon and its gap in from their window's tabs.
const GROUP_INDENT_PX = 24;

const siteOf = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/**
 * KAN-1051 H1. What was copied, as a list: your notes on top, then the copy
 * as it pastes (With headings, its headings with live counts; Links only, the
 * tabs alone). A tab's title is a field to rename it, and × removes a tab or
 * a note. Nothing reorders: Edit as text is the way to.
 */
export function CopyEditList({
  outline,
  notes,
  focusId,
  rowFocus = null,
  onRename,
  onRemove,
  onNote,
  onNoteRemove,
}: {
  outline: OutlineItem[];
  notes: EditNote[];
  focusId: number | null;
  // A row an undo or redo from the keyboard brought back, or the list (KAN-1055).
  rowFocus?: RowFocus | null;
  onRename: (key: string, title: string) => void;
  onRemove: (key: string) => void;
  onNote: (id: number, text: string) => void;
  onNoteRemove: (id: number) => void;
}) {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t } = useTranslation();
  const listRef = useRef<HTMLUListElement>(null);
  const noteFields = useRef(new Map<number, HTMLInputElement>());
  const tabFields = useRef(new Map<string, HTMLInputElement>());
  // Where focus goes once a removed row is gone: × unmounts itself. A new
  // object per removal, so the same target twice still moves focus.
  const [refocus, setRefocus] = useState<RowFocus | null>(null);

  useEffect(() => {
    if (focusId !== null) noteFields.current.get(focusId)?.focus();
  }, [focusId]);
  // Its row's ×, not its field: a removal must not start an edit (his 11-30 note).
  const focusRow = (target: RowFocus) => {
    const field =
      'tab' in target
        ? tabFields.current.get(target.tab)
        : 'note' in target
          ? noteFields.current.get(target.note)
          : null;
    const remove = field
      ?.closest('li')
      ?.querySelector<HTMLElement>('[data-remove] [role="button"]');
    (remove ?? listRef.current)?.focus();
  };
  // Each moves focus in the render that removed the row: a second render in
  // between left a quick ⌘Z on <body>, outside the dialog (KAN-1055). The
  // newest wins; each is a new object per move.
  useEffect(() => {
    if (refocus !== null) focusRow(refocus);
  }, [refocus]);
  useEffect(() => {
    if (rowFocus !== null) focusRow(rowFocus);
  }, [rowFocus]);

  const tabKeys = outline.flatMap((item) =>
    item.kind === 'tab' ? [item.key] : []
  );
  // After removing a tab: the next tab's ×, or the one before at the end.
  const removeTab = (key: string) => {
    const at = tabKeys.indexOf(key);
    const neighbour = tabKeys[at + 1] ?? tabKeys[at - 1];
    setRefocus(neighbour === undefined ? { list: true } : { tab: neighbour });
    onRemove(key);
  };
  // After removing a note: the next note, else the one before, else the first tab.
  const removeNote = (id: number) => {
    const ids = notes.map((note) => note.id);
    const neighbour = ids[ids.indexOf(id) + 1] ?? ids[ids.indexOf(id) - 1];
    setRefocus(
      neighbour !== undefined
        ? { note: neighbour }
        : tabKeys[0] !== undefined
          ? { tab: tabKeys[0] }
          : { list: true }
    );
    onNoteRemove(id);
  };

  const fieldCss = css`
    flex: 1;
    min-width: 0;
    box-sizing: border-box;
    height: 28px;
    margin: 0;
    padding: 0 6px;
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.BODY};
    color: ${COLORS.TEXT_COLOR};
    background: transparent;
    border: 1px solid transparent;
    ${corners(RADIUS.CONTROL)}
    text-overflow: ellipsis;
    &:hover {
      border-color: ${COLORS.PANEL_BORDER_COLOR};
    }
    &:focus {
      outline: none;
      border-color: ${COLORS.CONTROL_BORDER_COLOR};
      background: ${COLORS.PRIMARY_LIGHT};
    }
    &::placeholder {
      color: ${COLORS.PLACEHOLDER_COLOR};
    }
  `;
  // A row's × shows on hover, or for keyboard focus inside it (KAN-636).
  // A hovered row fills like a row in the main list, so × reads as its own
  // (KAN-1058); the margin keeps the text where it was.
  const rowCss = (indentPx: number) => css`
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    margin: 0 4px;
    padding: 2px 2px 2px ${6 + indentPx}px;
    ${corners(RADIUS.CONTROL)}
    &:hover {
      background-color: ${COLORS.HOVER_COLOR};
    }
    & > [data-remove] {
      opacity: 0;
    }
    &:hover > [data-remove] {
      opacity: 1;
    }
    ${whileKeyNav('&:has(:focus-visible) > [data-remove]')} {
      opacity: 1;
    }
  `;
  const labelCss = (indentPx: number) => css`
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 12px 2px ${14 + indentPx}px;
    color: ${COLORS.LABEL_L2_COLOR};
  `;
  // × names the row it removes, in its tooltip and to a screen reader.
  const removeButton = (name: string, onClick: () => void) => {
    const label = t('CopyEditRemove', { title: cutForTooltip(name) });
    return (
      <span
        data-remove=""
        css={css`
          display: inline-flex;
        `}
      >
        <Icon
          type="close"
          size={ICON.SMALL}
          ariaLabel={label}
          tooltipText={label}
          onClick={onClick}
        />
      </span>
    );
  };

  return (
    <ul
      ref={listRef}
      data-copy-edit-list=""
      tabIndex={-1}
      css={css`
        outline: none;
        list-style: none;
        margin: 0;
        padding: 4px 0 8px;
        height: ${COPY_EDIT_BODY_PX}px;
        overflow: auto;
        box-sizing: border-box;
        border: 1px solid ${COLORS.CONTROL_BORDER_COLOR};
        ${corners(RADIUS.CONTROL)}
      `}
    >
      {notes.map((note) => (
        <li key={`note-${note.id}`} data-copy-edit-row="" css={rowCss(0)}>
          <Icon
            type="edit"
            size={ICON.SMALL}
            color={COLORS.LABEL_L2_COLOR}
            style={NON_INTERACTIVE_ICON_STYLE}
          />
          <input
            ref={(el) => {
              if (el) noteFields.current.set(note.id, el);
              else noteFields.current.delete(note.id);
            }}
            aria-label={t('CopyEditNote')}
            placeholder={t('CopyEditNote')}
            value={note.text}
            onChange={(event) => onNote(note.id, event.target.value)}
            css={[
              fieldCss,
              css`
                font-style: italic;
                color: ${COLORS.LABEL_L1_COLOR};
              `,
            ]}
          />
          {removeButton(note.text || t('CopyEditNote'), () =>
            removeNote(note.id)
          )}
        </li>
      ))}
      {outline.map((item, index) => {
        switch (item.kind) {
          case 'title':
            return (
              <li
                key={`title-${index}`}
                data-copy-edit-row=""
                css={css`
                  padding: 8px 12px 0 14px;
                  font-size: ${TYPE.SECTION};
                  font-weight: 600;
                  color: ${COLORS.TEXT_COLOR};
                  overflow-wrap: anywhere;
                `}
              >
                {item.text}
              </li>
            );
          case 'counts':
            return (
              <li
                key={`counts-${index}`}
                data-copy-edit-row=""
                css={css`
                  padding: 0 12px 2px 14px;
                  font-size: ${TYPE.SECONDARY};
                  color: ${COLORS.LABEL_L2_COLOR};
                `}
              >
                {item.text}
              </li>
            );
          case 'window':
            return (
              <li
                key={`window-${item.key}`}
                data-copy-edit-row=""
                css={[
                  labelCss(0),
                  css`
                    font-size: ${TYPE.META};
                  `,
                ]}
              >
                <span
                  css={css`
                    font-weight: 600;
                    letter-spacing: 0.06em;
                  `}
                >
                  {item.name}
                </span>
                <span>· {item.count}</span>
              </li>
            );
          case 'group':
            return (
              <li
                key={`group-${item.key}`}
                data-copy-edit-row=""
                css={[
                  // Its icon is a smaller glyph than a favicon: 4px back puts their edges in line.
                  labelCss(GROUP_INDENT_PX - 4),
                  css`
                    font-size: ${TYPE.SECONDARY};
                  `,
                ]}
              >
                <Icon
                  type="tab_group"
                  size={ICON.XSMALL}
                  color={COLORS.LABEL_L2_COLOR}
                  style={NON_INTERACTIVE_ICON_STYLE}
                />
                {item.name && (
                  <span
                    css={css`
                      font-weight: 600;
                    `}
                  >
                    {item.name}
                  </span>
                )}
                <span>
                  {item.name ? '· ' : ''}
                  {item.count}
                </span>
              </li>
            );
          case 'tab': {
            const { tab, key } = item;
            return (
              <li
                key={`tab-${key}`}
                data-copy-edit-row=""
                css={rowCss(item.inGroup ? GROUP_INDENT_PX : 0)}
              >
                <Icon
                  type="globe"
                  faviconUrl={tab.favicon || undefined}
                  size={ICON.SMALL}
                  style={NON_INTERACTIVE_ICON_STYLE}
                />
                <input
                  ref={(el) => {
                    if (el) tabFields.current.set(key, el);
                    else tabFields.current.delete(key);
                  }}
                  aria-label={t('CopyEditLinkTitle')}
                  placeholder={tab.url}
                  value={tab.title}
                  spellCheck={false}
                  onChange={(event) => onRename(key, event.target.value)}
                  css={fieldCss}
                />
                <span
                  title={tab.url}
                  css={css`
                    flex: none;
                    max-width: 30%;
                    overflow: hidden;
                    white-space: nowrap;
                    text-overflow: ellipsis;
                    font-size: ${TYPE.SECONDARY};
                    color: ${COLORS.LABEL_L2_COLOR};
                  `}
                >
                  {siteOf(tab.url)}
                </span>
                {removeButton(tab.title || tab.url, () => removeTab(key))}
              </li>
            );
          }
        }
      })}
    </ul>
  );
}
