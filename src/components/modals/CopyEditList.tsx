import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { css } from '@emotion/react';

import Icon from '../common/Icon';
import { useFontFamily } from '../../hooks/useFontFamily';
import { useThemeColors } from '../../hooks/useThemeColors';
import { DURATION, ICON, RADIUS, TYPE } from '../../styles/scale';
import { corners } from '../../styles/corners';
import { NON_INTERACTIVE_ICON_STYLE } from '../../utils/constants/common';
import { moveRow, type EditRow } from '../../utils/functions/copyEditRows';
import { DragCardBody, dragCardCss } from '../home/dragCardView';
import { CARD_OFFSET_Y, cardLeft } from '../home/cardPlace';

// How near the list's top or bottom edge a drag starts scrolling it, and by how much per move.
const EDGE_PX = 24;
const EDGE_STEP_PX = 8;

interface Drag {
  id: number;
  from: number;
  startY: number;
  startScroll: number;
  // The list's scroll at the last move: an edge scroll moves the landing too.
  scroll: number;
  y: number;
  x: number;
  rowHeight: number;
  // The dialog's box: a transformed <dialog> is the card's containing block.
  originX: number;
  originY: number;
}

const siteOf = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/**
 * KAN-1051 C2. The copied links as rows: rename a link, remove a row, and move
 * one by its handle, by drag (the app's drag: the held row keeps its room, a
 * dashed slot shows the landing, the drag card follows the pointer) or by
 * ⌥↑/⌥↓. Notes are rows too. `focusId` is a row to focus once it is drawn.
 */
export function CopyEditList({
  rows,
  setRows,
  icons,
  focusId,
}: {
  rows: EditRow[];
  setRows: (rows: EditRow[]) => void;
  icons: Record<string, string>;
  focusId: number | null;
}) {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t } = useTranslation();
  const listRef = useRef<HTMLUListElement>(null);
  const handles = useRef(new Map<number, HTMLButtonElement>());
  const fields = useRef(new Map<number, HTMLInputElement>());
  const refocus = useRef<number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  // A moved row's handle keeps the focus: React moves the node, which blurs it.
  useLayoutEffect(() => {
    if (refocus.current === null) return;
    handles.current.get(refocus.current)?.focus();
    refocus.current = null;
  });
  useEffect(() => {
    if (focusId !== null) fields.current.get(focusId)?.focus();
  }, [focusId]);

  // Escape ends a drag where it began, and must not close the dialog too.
  useEffect(() => {
    if (drag === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setDrag(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [drag]);

  const scrolled = drag ? drag.scroll - drag.startScroll : 0;
  const landing =
    drag === null
      ? -1
      : Math.max(
          0,
          Math.min(
            rows.length - 1,
            drag.from +
              Math.round((drag.y - drag.startY + scrolled) / drag.rowHeight)
          )
        );
  const shiftOf = (index: number): number => {
    if (drag === null) return 0;
    if (index === drag.from) return (landing - drag.from) * drag.rowHeight;
    if (drag.from < landing && index > drag.from && index <= landing)
      return -drag.rowHeight;
    if (drag.from > landing && index < drag.from && index >= landing)
      return drag.rowHeight;
    return 0;
  };
  const nameOf = (row: EditRow) =>
    row.kind === 'link' ? row.title || row.url : row.text || t('CopyEditNote');
  const update = (id: number, patch: { title: string } | { text: string }) =>
    setRows(
      rows.map((row) =>
        row.id === id ? ({ ...row, ...patch } as EditRow) : row
      )
    );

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
  const held = drag === null ? null : rows[drag.from];

  return (
    <ul
      ref={listRef}
      css={css`
        list-style: none;
        margin: 0;
        padding: 4px 0;
        height: 300px;
        overflow: auto;
        box-sizing: border-box;
        border: 1px solid ${COLORS.CONTROL_BORDER_COLOR};
        ${corners(RADIUS.CONTROL)}
      `}
    >
      {rows.map((row, index) => (
        <li
          key={row.id}
          data-held={drag?.id === row.id || undefined}
          style={{ transform: `translateY(${shiftOf(index)}px)` }}
          css={css`
            position: relative;
            display: flex;
            align-items: center;
            gap: 6px;
            min-width: 0;
            padding: 2px 6px 2px 2px;
            transition: transform ${DURATION.MOVE} ease;
            @media (prefers-reduced-motion: reduce) {
              transition: none;
            }
            & > [data-remove] {
              opacity: 0;
            }
            &:hover > [data-remove],
            &:focus-within > [data-remove] {
              opacity: 1;
            }
            &[data-held] > :not([data-landing-slot]) {
              opacity: 0;
            }
          `}
        >
          <button
            type="button"
            ref={(el) => {
              if (el) handles.current.set(row.id, el);
              else handles.current.delete(row.id);
            }}
            aria-label={t('CopyEditMove', { title: nameOf(row) })}
            onKeyDown={(event) => {
              if (!event.altKey) return;
              const to =
                event.key === 'ArrowUp'
                  ? index - 1
                  : event.key === 'ArrowDown'
                    ? index + 1
                    : null;
              if (to === null) return;
              event.preventDefault();
              if (to < 0 || to >= rows.length) return;
              refocus.current = row.id;
              setRows(moveRow(rows, index, to));
            }}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture?.(event.pointerId);
              const li = event.currentTarget.closest('li');
              const box = event.currentTarget
                .closest('dialog')
                ?.getBoundingClientRect();
              setDrag({
                id: row.id,
                from: index,
                startY: event.clientY,
                startScroll: listRef.current?.scrollTop ?? 0,
                scroll: listRef.current?.scrollTop ?? 0,
                y: event.clientY,
                x: event.clientX,
                rowHeight: Math.max(1, li?.offsetHeight ?? 0),
                originX: box?.left ?? 0,
                originY: box?.top ?? 0,
              });
            }}
            onPointerMove={(event) => {
              if (drag?.id !== row.id) return;
              const list = listRef.current;
              if (list) {
                const edge = list.getBoundingClientRect();
                if (event.clientY < edge.top + EDGE_PX)
                  list.scrollTop -= EDGE_STEP_PX;
                else if (event.clientY > edge.bottom - EDGE_PX)
                  list.scrollTop += EDGE_STEP_PX;
              }
              setDrag({
                ...drag,
                x: event.clientX,
                y: event.clientY,
                scroll: list?.scrollTop ?? drag.scroll,
              });
            }}
            onPointerUp={() => {
              if (drag?.id !== row.id) return;
              setDrag(null);
              if (landing !== drag.from)
                setRows(moveRow(rows, drag.from, landing));
            }}
            onPointerCancel={() => setDrag(null)}
            css={css`
              flex: none;
              display: inline-flex;
              padding: 0;
              border: 0;
              background: transparent;
              color: ${COLORS.LABEL_L3_COLOR};
              cursor: grab;
              touch-action: none;
              ${corners(RADIUS.CONTROL)}
              &:active {
                cursor: grabbing;
              }
              &:focus-visible {
                outline: 2px solid ${COLORS.TEXT_COLOR};
              }
            `}
          >
            <Icon
              type="drag_indicator"
              size={ICON.SMALL}
              color={COLORS.LABEL_L3_COLOR}
              style={NON_INTERACTIVE_ICON_STYLE}
            />
          </button>
          {row.kind === 'link' ? (
            <>
              <Icon
                type="globe"
                faviconUrl={icons[row.url] || undefined}
                size={ICON.SMALL}
                style={NON_INTERACTIVE_ICON_STYLE}
              />
              <input
                ref={(el) => {
                  if (el) fields.current.set(row.id, el);
                  else fields.current.delete(row.id);
                }}
                aria-label={t('CopyEditLinkTitle')}
                placeholder={row.url}
                value={row.title}
                spellCheck={false}
                onChange={(event) =>
                  update(row.id, { title: event.target.value })
                }
                css={fieldCss}
              />
              <span
                title={row.url}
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
                {siteOf(row.url)}
              </span>
            </>
          ) : (
            <>
              <Icon
                type="edit"
                size={ICON.SMALL}
                color={COLORS.LABEL_L2_COLOR}
                style={NON_INTERACTIVE_ICON_STYLE}
              />
              <input
                ref={(el) => {
                  if (el) fields.current.set(row.id, el);
                  else fields.current.delete(row.id);
                }}
                aria-label={t('CopyEditNote')}
                placeholder={t('CopyEditNote')}
                value={row.text}
                onChange={(event) =>
                  update(row.id, { text: event.target.value })
                }
                css={[
                  fieldCss,
                  css`
                    font-style: italic;
                    color: ${COLORS.LABEL_L1_COLOR};
                  `,
                ]}
              />
            </>
          )}
          <span
            data-remove=""
            css={css`
              display: inline-flex;
            `}
          >
            <Icon
              type="close"
              size={ICON.SMALL}
              ariaLabel={t('CopyEditRemove', { title: nameOf(row) })}
              onClick={() => setRows(rows.filter((r) => r.id !== row.id))}
            />
          </span>
          {drag?.id === row.id && (
            <div
              aria-hidden="true"
              data-landing-slot=""
              css={css`
                position: absolute;
                top: 0;
                left: 0;
                right: 0;
                bottom: 0;
                pointer-events: none;
                border: 1.5px dashed var(--drag-landing-slot, currentColor);
                ${corners(RADIUS.CONTROL)}
              `}
            />
          )}
        </li>
      ))}
      {drag !== null && held !== undefined && held !== null && (
        <div
          aria-hidden="true"
          data-copy-edit-card=""
          css={css`
            ${dragCardCss(COLORS)}
            z-index: 1;
          `}
          style={{
            transform: `translate(${
              cardLeft(drag.x, window.innerWidth) - drag.originX
            }px, ${drag.y + CARD_OFFSET_Y - drag.originY}px)`,
          }}
        >
          {held.kind === 'link' ? (
            <DragCardBody
              card={{
                kind: 'tab',
                title: held.title || held.url,
                faviconUrl: icons[held.url] ?? '',
              }}
            />
          ) : (
            <>
              <Icon type="edit" style={NON_INTERACTIVE_ICON_STYLE} />
              <span
                css={css`
                  flex: 1;
                  min-width: 0;
                  overflow: hidden;
                  text-overflow: ellipsis;
                  white-space: nowrap;
                  font-style: italic;
                `}
              >
                {held.text || t('CopyEditNote')}
              </span>
            </>
          )}
        </div>
      )}
    </ul>
  );
}
