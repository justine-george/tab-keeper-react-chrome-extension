import React, { Fragment, useState } from 'react';

import { css } from '@emotion/react';

import { focusRingCss, focusRingInInkCss } from './focusRing';
import { Glyph } from './Glyph';
import GroupColorSwatches, { SWATCH_COUNT } from './GroupColorSwatches';
import { tooltipDescription } from './tooltipRules';
import type { IconName } from './iconNames';
import { useFontFamily } from '../../hooks/useFontFamily';
import { MENU_LEAVE, useLeaveRef } from './popoverMotion';
import { useThemeColors } from '../../hooks/useThemeColors';
import { DURATION, RADIUS, TYPE } from '../../styles/scale';
import { corners } from '../../styles/corners';
import { nextActionNumber } from '../../redux/actionOrder';
import {
  sanitizeTabGroupColor,
  type TabGroupColor,
} from '../../utils/functions/tabGroups';
import { LAYER } from '../../styles/layers';

export interface OverflowMenuItem {
  /** Stable identity for the React key. Not shown. */
  key: string;
  /** The visible text, and the item's accessible name. Must be translated. */
  label: string;
  /** A Material Symbols ligature or an SVG glyph, rendered decoratively. */
  icon: IconName;
  onSelect: () => void;
  /** KAN-775. Draws the item in the action row above the list, under this short label; `label` becomes its tooltip and description. Row menus only: RowContextMenu walks the row. */
  actionRowLabel?: string;
  /** KAN-725. Red ink at rest; a red fill with white ink when touched. */
  danger?: boolean;
  /**
   * Marks this item as the state the list is currently in (KAN-136).
   *
   * Present on ANY item turns the whole menu into a radio group -- the items
   * become `menuitemradio` and each carries `aria-checked`, so a screen reader
   * reports the current choice rather than three indistinguishable commands.
   * The tick itself is decorative and aria-hidden: the state lives in
   * aria-checked, and a bare glyph in the accessible name is exactly the leak
   * KAN-56 fixed.
   */
  checked?: boolean;
  /** KAN-1095. A rule above this item: the sort menu sets Your order apart from the sorts. */
  dividerBefore?: boolean;
  /**
   * KAN-592, KAN-638. A key that runs this item while the menu is open, as a Mac menu's does.
   * `hint` is shown at the item's end, hidden from its name; `ariaKeyShortcuts` names the keys.
   */
  shortcut?: {
    hint: string;
    ariaKeyShortcuts: string;
    matches: (e: React.KeyboardEvent) => boolean;
  };
}

// KAN-936. A row of a group's colors in the menu. A pick leaves the menu open, since the change shows behind it.
export interface MenuColorRow {
  /** Names the row. Must be translated. */
  ariaLabel: string;
  /** The group's color, as stored: may be unrecognised. */
  color: string;
  /** `colorPickRun` is one number for as long as this menu stays open. */
  onPick: (color: TabGroupColor, colorPickRun: number) => void;
}

// KAN-936. How many items each row above the list holds, top down: the walk useMenuList needs.
export const menuRows = (
  items: OverflowMenuItem[],
  colorRow: MenuColorRow | undefined
): number[] => {
  const tiles = items.filter((i) => i.actionRowLabel !== undefined).length;
  return [
    ...(tiles > 0 ? [tiles] : []),
    ...(colorRow !== undefined ? [SWATCH_COUNT] : []),
  ];
};

export const menuItemCount = (
  items: OverflowMenuItem[],
  colorRow: MenuColorRow | undefined
): number => items.length + (colorRow !== undefined ? SWATCH_COUNT : 0);

function ColorRow({
  row,
  firstIndex,
  registerItem,
}: {
  row: MenuColorRow;
  firstIndex: number;
  registerItem: (index: number) => (el: HTMLElement | null) => void;
}): React.ReactElement {
  const COLORS = useThemeColors();
  // A menu unmounts on close, so this is new for each open.
  const [colorPickRun] = useState(nextActionNumber);
  return (
    <div
      role="group"
      aria-label={row.ariaLabel}
      data-menu-color-row
      css={css`
        display: flex;
        justify-content: space-between;
        gap: 6px;
        padding: 10px 12px;
        margin-bottom: 4px;
        border-bottom: 1px solid ${COLORS.PANEL_BORDER_COLOR};
        /* KAN-964. The Open · Rename row's 4px margin already sits above, so the dots stay 10px from each line. */
        [data-menu-action-row] + & {
          padding-top: 6px;
        }
      `}
    >
      <GroupColorSwatches
        current={sanitizeTabGroupColor(row.color)}
        registerItem={(index) => registerItem(firstIndex + index)}
        onPick={(color) => row.onPick(color, colorPickRun)}
      />
    </div>
  );
}

// A ligature written as JSX text would bypass IconName, and a name missing from
// the bundled subset renders as the word itself (KAN-215).
const RADIO_CHECK_ICON: IconName = 'check';

// The item fill's easing; a danger item's ink and key hint ease on it too (KAN-725).
const ITEM_EASING = 'cubic-bezier(0.2, 0, 0, 1)';

// KAN-708. The ⋮ and row menus' role="menu" box and items; the caller owns placement (positionCss), list behaviour and closing.
export function MenuPanel({
  ariaLabel,
  items,
  registerItem,
  handleKeyDown,
  close,
  positionCss,
  menuRef,
  dataRowMenu = false,
  colorRow,
}: {
  /** Names the menu. Must be translated. */
  ariaLabel: string;
  items: OverflowMenuItem[];
  registerItem: (index: number) => (el: HTMLElement | null) => void;
  handleKeyDown: (e: React.KeyboardEvent) => void;
  close: () => void;
  positionCss: string;
  menuRef?: React.MutableRefObject<HTMLDivElement | null>;
  dataRowMenu?: boolean;
  colorRow?: MenuColorRow;
}): React.ReactElement {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  // KAN-982. Its caller grows it in; on its way out a copy fades where it stood.
  const leaveRef = useLeaveRef<HTMLDivElement>(MENU_LEAVE, menuRef);

  // A menu whose items report a current selection is a radio group, not a list
  // of commands. Derived rather than a separate prop so the two cannot disagree.
  const isRadioGroup = items.some((item) => item.checked !== undefined);

  const menuStyle = css`
    ${positionCss}
    z-index: ${LAYER.MENU};
    min-width: 180px;
    background-color: ${COLORS.PRIMARY_COLOR};
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    ${corners(RADIUS.PANEL)}
    /* KAN-267. Same ground as the page, so the border alone read as a panel
       cut INTO it. A shadow says "above it"; a scrim would say "modal",
       which is the dialogs' signal and not true of a light-dismiss menu.
       Per theme: the dark grounds need a far heavier one to show anything. */
    box-shadow: ${COLORS.FLOATING_SHADOW};
    font-family: ${FONT_FAMILY};
    /* KAN-775. Every fill, row and list alike, sits 4px inside the border. */
    padding: 4px;
  `;

  // KAN-775. The row's buttons, then the list's items: the order focus walks.
  const rowItems = items.filter((item) => item.actionRowLabel !== undefined);
  const listItems = items.filter((item) => item.actionRowLabel === undefined);
  const listStart = rowItems.length + (colorRow ? SWATCH_COUNT : 0);

  // KAN-725. A danger item's hint sets its own ink, so it eases on the item's timing itself.
  const dangerHintEase = `
    transition-property: color;
    transition-duration: ${DURATION.COLOR};
    transition-timing-function: ${ITEM_EASING};`;

  const itemStyle = (danger?: boolean) => css`
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px 12px;
    border: 0;
    ${corners(RADIUS.CONTROL)}
    background: none;
    cursor: pointer;
    text-align: left;
    font-family: inherit;
    font-size: ${TYPE.BODY};
    /* One line per item. A wrapped label reads as two items squeezed together,
       and "Export as PDF / web page" wrapped at the menu's minimum width. The
       menu grows to fit instead. */
    white-space: nowrap;
    /* KAN-725. A danger item is red ink at rest; the glyph and key hint follow it. */
    color: ${danger ? COLORS.DANGER_INK : COLORS.TEXT_COLOR};
    /* Named properties, never the all keyword. KAN-725. A danger item's ink eases with its fill. */
    transition-property: ${danger ? 'background-color, color' : 'background-color'};
    transition-duration: ${DURATION.COLOR};
    transition-timing-function: ${ITEM_EASING};
    /* KAN-726. The app's ring, not Chrome's blue; a danger item's is its ink, so white on its red fill. */
    ${danger ? focusRingInInkCss() : focusRingCss(COLORS)}
    /* KAN-725. A danger item fills red under white ink; ON_DANGER_FILL, never TEXT_COLOR, which fails on the fill. */
    &:hover {
      background-color: ${danger ? COLORS.DANGER_FILL : COLORS.HOVER_COLOR};
      ${danger ? `color: ${COLORS.ON_DANGER_FILL};` : ''}
    }
    /* The key hint is LABEL_L1 at rest (4.5:1 in every theme, syncStatus.test.tsx),
       red on a danger item, and takes the item's ink once the row is touched. */
    [data-key-hint] {
      color: ${danger ? COLORS.DANGER_INK : COLORS.LABEL_L1_COLOR};
      ${danger ? dangerHintEase : ''}
    }
    &:hover [data-key-hint],
    &:active [data-key-hint] {
      color: ${danger ? COLORS.ON_DANGER_FILL : COLORS.TEXT_COLOR};
    }
    /* KAN-205. A menu item is the one place a press most needs confirming --
       the menu closes on release, so without this the only feedback a click
       gets is the menu disappearing. KAN-725. A danger item presses one rung deeper. */
    &:active {
      background-color: ${danger ? COLORS.DANGER_FILL_DEEP : COLORS.ACTIVE_COLOR};
      ${danger ? `color: ${COLORS.ON_DANGER_FILL};` : ''}
    }
  `;

  // KAN-775. Icon beside a short label, sized to fit, 8px taller than a list item so the row reads as a toolbar; the same side padding keeps the first glyph on the list's icon column.
  const rowStyle = css`
    display: flex;
    gap: 4px;
    padding-bottom: 4px;
    margin-bottom: 4px;
    border-bottom: 1px solid ${COLORS.PANEL_BORDER_COLOR};
  `;
  const dividerStyle = css`
    height: 1px;
    margin-block: 4px;
    background: ${COLORS.PANEL_BORDER_COLOR};
  `;
  const rowButtonStyle = css`
    ${itemStyle(false)}
    width: auto;
    /* KAN-1110. Where the list is wider, the row's buttons share the spare width, so a lone Save is a full row. */
    flex: 1 1 auto;
    gap: 6px;
    padding-block: 12px;
  `;

  const glyph = (icon: IconName) => (
    /* Presentational: the label already names the item, and the glyph is
       aria-hidden, so ligature text cannot leak into the accessible name
       (KAN-56). KAN-780: an SVG glyph draws here too. */
    <Glyph
      type={icon}
      className="overflow-menu-glyph"
      hidesLigatureText
      glyphCss={css`
        font-size: ${TYPE.SECTION};
        line-height: 1;
        /* KAN-203, KAN-725. The item's own ink, per state: the label's colour, never one of its own. */
        color: inherit;
      `}
    />
  );

  const choose = (item: OverflowMenuItem) => (e: React.MouseEvent) => {
    e.stopPropagation();
    close();
    item.onSelect();
  };

  return (
    <div
      ref={leaveRef}
      role="menu"
      aria-label={ariaLabel}
      data-row-menu={dataRowMenu ? '' : undefined}
      css={menuStyle}
      // KAN-708. Chrome's own menu must not open on ours, and a row under it must not hear it.
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        const item = items.find((i) => i.shortcut?.matches(e));
        if (item === undefined) {
          handleKeyDown(e);
          return;
        }
        // Before the repeat check: a held key must not fall through to the browser either.
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        close();
        item.onSelect();
      }}
    >
      {rowItems.length > 0 && (
        <div data-menu-action-row css={rowStyle}>
          {rowItems.map((item, index) => (
            // KAN-775. Named by the short label, described and tooltipped by the long one, as a row's own buttons.
            // KAN-793. No tooltip where the long label only repeats the short one.
            <button
              key={item.key}
              type="button"
              role="menuitem"
              aria-label={item.actionRowLabel}
              aria-description={tooltipDescription(
                item.label,
                item.actionRowLabel
              )}
              data-tooltip={
                item.label === item.actionRowLabel ? undefined : item.label
              }
              data-menu-item={item.key}
              ref={registerItem(index)}
              css={rowButtonStyle}
              onClick={choose(item)}
            >
              {glyph(item.icon)}
              {item.actionRowLabel}
            </button>
          ))}
        </div>
      )}
      {colorRow !== undefined && (
        <ColorRow
          row={colorRow}
          firstIndex={rowItems.length}
          registerItem={registerItem}
        />
      )}
      {listItems.map((item, index) => (
        <Fragment key={item.key}>
          {item.dividerBefore === true && (
            <div role="separator" css={dividerStyle} />
          )}
          <button
            type="button"
            role={isRadioGroup ? 'menuitemradio' : 'menuitem'}
            aria-checked={isRadioGroup ? !!item.checked : undefined}
            aria-keyshortcuts={item.shortcut?.ariaKeyShortcuts}
            data-menu-item={item.key}
            ref={registerItem(listStart + index)}
            css={itemStyle(item.danger)}
            onClick={choose(item)}
          >
            {glyph(item.icon)}
            {item.label}
            {item.shortcut !== undefined && (
              <span
                data-key-hint
                aria-hidden="true"
                css={css`
                  margin-left: auto;
                  padding-left: 16px;
                `}
              >
                {item.shortcut.hint}
              </span>
            )}
            {isRadioGroup && (
              /* Decorative. The state is on aria-checked above; this only
               makes it visible. Reserved width even when unticked, so the
               labels do not shift as the checked item changes. */
              <span
                aria-hidden="true"
                className="material-symbols-outlined"
                css={css`
                  margin-left: auto;
                  font-size: ${TYPE.SECTION};
                  line-height: 1;
                  width: 1.1rem;
                  color: ${COLORS.TEXT_COLOR};
                  visibility: ${item.checked ? 'visible' : 'hidden'};
                `}
              >
                {RADIO_CHECK_ICON}
              </span>
            )}
          </button>
        </Fragment>
      ))}
    </div>
  );
}
