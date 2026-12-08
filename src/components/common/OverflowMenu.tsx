import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { css } from '@emotion/react';

import { growMenuIn } from './popoverMotion';
import Icon from './Icon';
import { ICON } from '../../styles/scale';
import type { IconName } from './iconNames';
import { usePopoverList } from '../../hooks/usePopoverList';
import { MenuPanel, menuItemCount, menuRows } from './MenuPanel';
import { VIEWPORT_GUTTER_PX } from './rowMenu/placeMenu';
import { isMenuKey } from './rowMenu/useRowContextMenu';
import { useMacKeys } from '../../hooks/useIsMac';
import { useThemeColors } from '../../hooks/useThemeColors';
import type { MenuColorRow, OverflowMenuItem } from './MenuPanel';

// Moved to MenuPanel (KAN-708); kept importable from here.
export type { OverflowMenuItem };

interface OverflowMenuProps {
  /** Names the trigger. Must be translated. */
  ariaLabel: string;
  items: OverflowMenuItem[];
  /**
   * The trigger's Material Symbols ligature.
   *
   * Defaults to `more_vert`, which is what "a menu of secondary actions behind
   * one trigger" looks like and what the row consumers want. A menu whose items
   * are all one KIND of thing wants a glyph naming that kind instead -- the
   * session sort menu (KAN-136) is a sort control, not an overflow.
   */
  triggerIcon?: IconName;
  /**
   * Fires whenever the menu opens or closes.
   *
   * Exists because the menu cannot solve its own z-order: it is confined to
   * the stacking context of whichever action strip hosts it, so a SIBLING
   * strip with the same z-index paints over it purely by DOM order. The host
   * has to lift the row that owns the open menu, and this is how it learns
   * which row that is.
   */
  onOpenChange?: (isOpen: boolean) => void;
  /**
   * Which edge of the trigger the menu lines up with (KAN-193).
   *
   * `'end'`, the default, pins the menu's right edge to the trigger's, so it
   * opens leftward -- right for a trigger at the END of a row, like the tab
   * group title. `'start'` pins the left edges instead, for a trigger near the
   * start: in the session header an end-aligned menu opened across the pane
   * divider, over the session list.
   */
  align?: 'start' | 'end';
  /**
   * Extra CSS for the trigger's own box, after Icon's own rules (KAN-208).
   *
   * The save row's trigger is a SEGMENT of a bordered group, the same height
   * as the button beside it, so its hover and pressed fills cover the segment
   * the way the button's do. An Icon's box is otherwise content-sized, which
   * leaves a dead strip above and below it inside the group.
   */
  triggerStyle?: string;
  // KAN-1095. A lighter glyph in the full-size target, as the search glass is.
  triggerGlyphSize?: string;
  /**
   * The trigger takes the full height the menu is given, rather than its
   * content's (KAN-492): the save row's segment, whose height follows the row.
   */
  fillsHeight?: boolean;
  // KAN-582. The trigger is held: it opens nothing (the tour's Delete step explains only).
  disabled?: boolean;
  // KAN-936. Swatches above the items.
  colorRow?: MenuColorRow;
  // KAN-1094. A right-click anywhere in it works the menu as one on the trigger does: the save row's group, whose main button is the menu's.
  rightClickAreaRef?: React.RefObject<HTMLElement | null>;
  // KAN-1095. The trigger's tooltip, when it says more than its name: the sort button names the order.
  tooltipText?: string;
  // KAN-1095. A still dot at the trigger's top right: a sort other than the default is on.
  marked?: boolean;
}

/**
 * A menu of secondary actions behind a single trigger.
 *
 * Exists so that a crowded row can keep two or three prominent actions and
 * push the rest here, rather than growing another always-visible icon every
 * time a feature lands. The first consumer is the Chrome tab group row; the
 * window and session rows are the intended next ones.
 *
 * NOT built on the native Popover API, which would have supplied light
 * dismiss and Escape for free. jsdom 30 implements none of it -- `'popover'
 * in el` is false and showPopover is undefined -- so a popover-based menu
 * would throw in every component test and ship with no coverage. The E2E
 * suite cannot stand in either: it has no way to grant the tabGroups
 * permission, so it never renders a group row to hang a menu on. Twenty lines
 * of listeners in one shared component is the cheaper trade.
 *
 * Surface tokens come from Toast and the radius scale rather than being
 * invented (RADIUS.MENU, KAN-721). The shadow (KAN-267) is the theme's
 * FLOATING_SHADOW rather than a value of this component's own: a menu is
 * the one surface here that floats.
 *
 * CONSUMER CONSTRAINT, learned the hard way. The menu's z-index only reaches
 * as far as its nearest STACKING CONTEXT, and every action strip in this app
 * is centred with `transform: translateY(-50%)`, which creates one. Inside
 * such a strip the menu paints behind any later sibling that is positioned --
 * the tab rows, in the first consumer. The strip itself must therefore carry a
 * z-index. A component cannot fix an ancestor's stacking context from the
 * inside, so this is the caller's job; see the note on group-actions in
 * WindowEntryContainer. jsdom computes no paint order, so only a real browser
 * shows this.
 */
const OverflowMenu: React.FC<OverflowMenuProps> = ({
  ariaLabel,
  items,
  triggerIcon = 'more_vert',
  onOpenChange,
  align = 'end',
  triggerStyle,
  triggerGlyphSize,
  fillsHeight = false,
  disabled = false,
  colorRow,
  rightClickAreaRef,
  tooltipText = ariaLabel,
  marked = false,
}) => {
  const isMac = useMacKeys();
  const COLORS = useThemeColors();
  const {
    isOpen,
    setOpen,
    openByPointer,
    close,
    wrapperRef,
    triggerRef,
    registerItem,
    handleKeyDown,
  } = usePopoverList({
    count: menuItemCount(items, colorRow),
    axis: 'vertical',
    rows: menuRows(items, colorRow),
    onOpenChange,
    // KAN-1094. A right press in the area works the menu, so it is no press outside it.
    pressIsInside: (e) =>
      (e.button === 2 || (isMac && e.button === 0 && e.ctrlKey)) &&
      e.target instanceof Node &&
      rightClickAreaRef?.current?.contains(e.target) === true,
  });

  /**
   * How far the menu has been pushed back inside the window (KAN-230).
   *
   * The menu is anchored to ONE edge of its trigger, so its other edge is
   * wherever the widest label puts it -- and in a language whose labels are
   * longer than English's, that was off the side of the popup. Measured on
   * main, the sort menu's left edge sat at -11.4 (es), -12.3 (fr) and -6.2
   * (ru), cutting off the glyph column and the border.
   *
   * A measurement rather than a media query because the overflow depends on
   * the rendered text: no threshold can be written down in advance, and the
   * same menu fits in seven locales and not in three.
   *
   * useLayoutEffect, so the correction lands in the same paint as the menu --
   * a useEffect would show the clipped position for a frame first.
   */
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [shiftX, setShiftX] = useState(0);
  // KAN-982. Whether this opening has grown in yet.
  const grown = useRef(false);
  useLayoutEffect(() => {
    // Deliberately NOT cleared on close. A stale shift cannot mislead the next
    // open, because the measurement below takes the transform off first and so
    // never reads the previous correction; and the menu is unmounted while
    // closed, so nothing wears it in the meantime. Resetting here instead
    // meant calling setState unconditionally from an effect, which is the
    // cascading-render the lint rule is there to stop.
    if (!isOpen) {
      grown.current = false;
      return;
    }
    const element = menuRef.current;
    if (!element) return;

    // Measured with the shift taken OFF, so what comes back is always the
    // menu's natural box. Reading the shifted box and subtracting looks
    // equivalent and is not: a rect includes the element's transform only
    // where there is a layout engine to apply it. Under jsdom every rect is
    // zero and the transform is ignored, so the subtraction recovered a
    // position 4px further left on every pass and the correction walked --
    // an update loop that took out 21 component tests.
    //
    // Sound in the browser too, and cheaper to reason about: there is exactly
    // one definition of the natural box, and it is the measured one. The write
    // and the read are both inside a layout effect, so nothing paints between
    // them.
    element.style.transform = 'none';
    const rect = element.getBoundingClientRect();
    element.style.transform = '';

    // No layout engine, no measurement to trust: jsdom reports a zero box for
    // everything. Correcting from that would invent a shift for a menu whose
    // position is not known at all.
    if (rect.width === 0 && rect.height === 0) return;

    let next = 0;
    if (rect.left < VIEWPORT_GUTTER_PX) {
      next = VIEWPORT_GUTTER_PX - rect.left;
    } else if (rect.right > window.innerWidth - VIEWPORT_GUTTER_PX) {
      next = window.innerWidth - VIEWPORT_GUTTER_PX - rect.right;
    }
    // Converges on the second pass, which measures the same natural box and
    // agrees -- so this settles rather than looping.
    if (next !== shiftX) {
      setShiftX(next);
      return;
    }
    // KAN-982. Settled: grow from the trigger's side, at the top. Only now, so
    // no pass above ever measures it mid-grow; once per opening.
    if (grown.current) return;
    grown.current = true;
    growMenuIn(element, align === 'start' ? '0 0' : '100% 0');
  }, [isOpen, shiftX, align]);

  const positionCss = `
    position: absolute;
    top: 100%;
    ${align === 'start' ? 'left: 0;' : 'right: 0;'}
    /* KAN-230. Pushed back inside the window when a long translation would
       otherwise carry it off the edge. Zero in the common case, and never
       animated -- the menu must open where it is going to stay. */
    transform: translateX(${shiftX}px);
  `;

  // KAN-1093. Whether the menu was open when the pointer pressed the trigger; null with no press pending.
  const pressedOpen = useRef<boolean | null>(null);
  // KAN-1093. The right-click already answered this press; its trailing click does nothing.
  const swallowClick = useRef(false);
  // KAN-1094. isOpen for the area's own listeners, which outlive a render.
  const openNow = useRef(isOpen);
  useLayoutEffect(() => {
    openNow.current = isOpen;
  }, [isOpen]);

  const notePress = useCallback(() => {
    pressedOpen.current = openNow.current;
    swallowClick.current = false;
  }, []);

  // KAN-1093. A right-click works the menu as a press does. With no press before it, it is the menu key's own contextmenu, which only opens.
  const answerRightClick = useCallback(
    (e: Pick<MouseEvent, 'preventDefault' | 'stopPropagation'>) => {
      e.preventDefault();
      e.stopPropagation();
      if (pressedOpen.current === null) setOpen(true);
      else if (pressedOpen.current) setOpen(false);
      else openByPointer();
      pressedOpen.current = null;
      // KAN-1093. A Mac's Ctrl+click clicks after its right-click; that click is not a second press.
      swallowClick.current = true;
    },
    [setOpen, openByPointer]
  );

  // KAN-1094. The area's right-click, outside the menu's own box (its trigger and items answer for themselves).
  useEffect(() => {
    const area = rightClickAreaRef?.current;
    if (!area || disabled) return;
    const inArea = (e: Event) =>
      e.target instanceof Node && !wrapperRef.current?.contains(e.target);
    const onMouseDown = (e: MouseEvent) => {
      if (inArea(e)) notePress();
    };
    const onContextMenu = (e: MouseEvent) => {
      if (inArea(e)) answerRightClick(e);
    };
    // Capture, so the control under it never hears the Ctrl+click's click.
    const onClick = (e: MouseEvent) => {
      if (!inArea(e) || !swallowClick.current || !e.ctrlKey) return;
      swallowClick.current = false;
      e.preventDefault();
      e.stopPropagation();
    };
    area.addEventListener('mousedown', onMouseDown);
    area.addEventListener('contextmenu', onContextMenu);
    area.addEventListener('click', onClick, true);
    return () => {
      area.removeEventListener('mousedown', onMouseDown);
      area.removeEventListener('contextmenu', onContextMenu);
      area.removeEventListener('click', onClick, true);
    };
  }, [rightClickAreaRef, disabled, wrapperRef, notePress, answerRightClick]);

  const fillStyle = css`
    display: flex;
  `;
  // KAN-1095. The glyph's own ink, clear of the arrows' tops; the press still reaches the trigger.
  const markStyle = css`
    position: absolute;
    top: 5px;
    right: 5px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: ${COLORS.TEXT_COLOR};
    pointer-events: none;
  `;

  return (
    <div
      ref={wrapperRef}
      css={css`
        position: relative;
        display: flex;
        align-items: ${fillsHeight ? 'stretch' : 'center'};
      `}
    >
      <div
        ref={triggerRef}
        css={fillsHeight ? fillStyle : undefined}
        // KAN-1093. A right-click on the trigger is a press on it: it opens or
        // closes its own menu, never the row's right-click menu, nor Chrome's. A
        // held trigger leaves it to the row, where the tour explains (KAN-582).
        onMouseDown={notePress}
        onContextMenu={(e) => {
          if (!disabled) answerRightClick(e);
        }}
        onKeyDown={(e) => {
          pressedOpen.current = null;
          swallowClick.current = false;
          if (disabled || !isMenuKey(e)) return;
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <Icon
          type={triggerIcon}
          {...(triggerGlyphSize === undefined
            ? {}
            : { size: triggerGlyphSize, boxSizedFor: ICON.DEFAULT })}
          tooltipText={tooltipText}
          ariaLabel={ariaLabel}
          ariaHasPopup="menu"
          ariaExpanded={isOpen}
          style={triggerStyle}
          disable={disabled}
          onClick={(e) => {
            e.stopPropagation();
            pressedOpen.current = null;
            if (swallowClick.current) {
              swallowClick.current = false;
              return;
            }
            setOpen(!isOpen);
          }}
        />
      </div>
      {marked && <span aria-hidden="true" data-trigger-mark css={markStyle} />}
      {/* The menu is named from the trigger's label, so items may be as terse
          as the menu allows without going unmoored: the sort menu's "Name" is
          only unambiguous once the menu around it announces "Sort sessions". */}
      {isOpen && (
        <MenuPanel
          menuRef={menuRef}
          ariaLabel={ariaLabel}
          items={items}
          registerItem={registerItem}
          handleKeyDown={handleKeyDown}
          close={() => close(false)}
          positionCss={positionCss}
          colorRow={colorRow}
        />
      )}
    </div>
  );
};

export default OverflowMenu;
