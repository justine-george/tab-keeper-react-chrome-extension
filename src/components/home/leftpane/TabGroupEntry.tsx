import React, {
  MouseEventHandler,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { useSelector } from 'react-redux';

import { css, keyframes } from '@emotion/react';

import ClickableRow from '../../common/ClickableRow';
import Icon from '../../common/Icon';
import { NormalLabel } from '../../common/Label';
import { RootState } from '../../../redux/store';
import { useFontFamily } from '../../../hooks/useFontFamily';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { formatGroupCounts } from '../../../utils/functions/local';
import { isDeleteKey } from '../../../utils/functions/deleteKey';
import { useSavedSearch } from '../../../hooks/useSavedSearch';
import { tabContainerData } from '../../../redux/slices/tabContainerDataStateSlice';
import { useToday } from '../../../hooks/useToday';
import {
  sessionDateLabel,
  sessionDateTitle,
} from '../../../utils/functions/sessionDate';
import { isTabView } from '../../../utils/functions/viewMode';
import { useTranslation } from 'react-i18next';
import { corners } from '../../../styles/corners';
import {
  ROW_GUTTER_END,
  ROW_GUTTER_PX,
  ROW_RADIUS,
  rowEndCorners,
  rowHighlightCss,
} from '../../../styles/rowHighlight';
import { DURATION, ICON, TYPE } from '../../../styles/scale';
import { NON_INTERACTIVE_ICON_STYLE } from '../../../utils/constants/common';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { springSweepStyle } from '../../common/springOpen';
import { focusRingRowCss, whileKeyNav } from '../../common/focusRing';
import {
  LINE_HIDDEN,
  lineBeforeWrapped,
  linesBeside,
} from '../../common/rowLines';
import { SAVED_TEXT_INSET } from './savedListInset';
import { DragHandle } from '../rightpane/rowDrag/DragHandle';
import type { RowMenuProps } from '../../common/rowMenu/useRowContextMenu';
import { useIsOpenBlockedByTour } from '../../../hooks/useIsOpenBlockedByTour';
import { sessionOpenLabelKey } from '../openWhere';
import {
  selectEndingRowId,
  selectRunEngagedRowId,
  selectRunHoldsDelete,
  selectRunLitRowButton,
} from '../../../redux/firstRun';
import {
  useIsSessionRenaming,
  useShownSessionTitle,
} from '../sessionRenameDraft';

const pencilIn = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;
const pencilOut = keyframes`
  from { opacity: 1; }
  to { opacity: 0; }
`;

/**
 * How far a row's action icon sits inside the row, per side, in CSS px.
 *
 * Stated here rather than left to fall out of the icon's own padding (KAN-101).
 * The icon used to be sized by its content and centred in the row, which left
 * ~0.27px over -- a number nobody chose, below one device pixel, and therefore
 * rounded to a 0px gap on some rows and 1px on others. Now the icon's height is
 * derived FROM the row and this is the only thing standing between them.
 *
 * `e2e/row-action-inset.spec.ts` asserts this value, and asserts it survives
 * the row changing height.
 */
const ACTION_ICON_INSET = 2;

/**
 * This row as a carry's target (KAN-350): what the pointer carrying a tab,
 * group or window is resting on. Absent when it is not the target.
 * `dwellSweep` sweeps the fill in while the rest counts down to the
 * spring-open; false for the session already on screen, which does not open
 * again, and under reduced motion, which lights in full and opens after the
 * same wait.
 */
export interface CarryTargetLook {
  dwellSweep: boolean;
}

interface TabGroupEntryProps {
  tabGroupData: tabContainerData;
  /**
   * Takes no event. It was typed MouseEventHandler while its only caller
   * passed a zero-argument arrow, which is what let the old keyboard path get
   * away with `onTabGroupClick(e as any)` -- handing a KeyboardEvent to
   * something the compiler believed was a MouseEventHandler.
   */
  onTabGroupClick: () => void;
  onOpenAllClick: MouseEventHandler;
  onFocusClick: MouseEventHandler;
  // KAN-581. The ⋮ menu's Replace this session with open windows, on the row.
  onReplaceClick: MouseEventHandler;
  // KAN-592. The ⋮ menu's Delete session, by key on the focused row.
  onDeleteKey: () => void;
  deleteKeyShortcuts: string;
  carryTarget?: CarryTargetLook;
  // KAN-708. The right-click menu's handlers, and the held look while its menu is open.
  rowMenuProps?: RowMenuProps;
}

const TabGroupEntry: React.FC<TabGroupEntryProps> = ({
  tabGroupData,
  onTabGroupClick,
  onOpenAllClick,
  onFocusClick,
  onReplaceClick,
  onDeleteKey,
  deleteKeyShortcuts,
  carryTarget,
  rowMenuProps,
}) => {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t, i18n } = useTranslation();

  const { isSearching } = useSavedSearch();

  // Which date the rows show. Device-local, set by the sort menu (KAN-141).
  const sessionDateBasis = useSelector(
    (state: RootState) => state.settingsDataState.sessionDateBasis
  );
  const timeFormat = useSelector(
    (state: RootState) => state.settingsDataState.timeFormat
  );
  // Redraws the date when the local day changes (KAN-347).
  const today = useToday();

  const { windowCount, tabCount } = tabGroupData;
  // KAN-917. While the header renames this session, the name as it would be saved.
  const title = useShownSessionTitle(
    tabGroupData.tabGroupId,
    tabGroupData.title
  );
  // KAN-1098. A pencil after the name while the header renames this session;
  // it stays mounted through its fade out, unless Reduce motion is on.
  const isRenaming = useIsSessionRenaming(tabGroupData.tabGroupId);
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [pencil, setPencil] = useState<'in' | 'out' | null>(
    isRenaming ? 'in' : null
  );
  if (isRenaming && pencil !== 'in') setPencil('in');
  if (!isRenaming && pencil === 'in') setPencil(reducedMotion ? null : 'out');
  // The full timestamp the row's trimmed date label stands for (KAN-347).
  const sessionDate = sessionDateTitle(
    tabGroupData,
    sessionDateBasis,
    i18n.language,
    timeFormat,
    t
  );

  // KAN-999. Folded too: the saved session's card says where it went.
  const drawsSelection = tabGroupData.isSelected;

  // KAN-413. Open and Switch on the tour's sample wait for it; a filter dims them, since the row's reveal owns their opacity.
  const isOpenBlocked = useIsOpenBlockedByTour(tabGroupData.tabGroupId);
  // KAN-892. Open's tooltip says which way it goes.
  const openSavedWindowsIn = useSelector(
    (state: RootState) => state.settingsDataState.openSavedWindowsIn
  );
  // Each button says which one waits (KAN-586).
  const afterTheTour = isOpenBlocked
    ? {
        open: t('Open works after the tour'),
        switch: t('Switch works after the tour'),
        replace: t('Replace works after the tour'),
      }
    : null;
  // KAN-879. The ending card's row is drawn engaged as the run's is.
  const isEngaged = useSelector(
    (state: RootState) =>
      selectRunEngagedRowId(state) === tabGroupData.tabGroupId ||
      selectEndingRowId(state) === tabGroupData.tabGroupId
  );
  // The button the step lights stays at full strength, though still blocked.
  const litButton = useSelector((state: RootState) =>
    selectRunEngagedRowId(state) === tabGroupData.tabGroupId
      ? selectRunLitRowButton(state)
      : null
  );
  // KAN-870. 57px where its word fits, else the word plus 6px a side.
  const blockedStyle = (lit: boolean) =>
    `padding: 14px 6px; min-width: 57px;${
      isOpenBlocked && !lit ? ' filter: opacity(0.3);' : ''
    }`;

  // KAN-582. While the tour's Delete step shows, the key is held as the header's ⋮ is.
  const holdsDelete = useSelector((state: RootState) =>
    selectRunHoldsDelete(state, tabGroupData.tabGroupId)
  );

  // KAN-582. Only the session shown (or the tour's or the ending's row) has its actions.
  const shown = drawsSelection || isEngaged;
  const strip = useRef<HTMLDivElement>(null);
  const press =
    (act: MouseEventHandler): MouseEventHandler =>
    (e) => {
      e.stopPropagation();
      // KAN-698. A double-click presses once: its second click presses nothing.
      if (e.detail <= 1) act(e);
    };

  // KAN-721 (the date clip). While the strip is drawn, the text column ends
  // where it begins, so no line runs under it. The strip is sized by its
  // words, so it is measured, per locale and per font size.
  // Keyed on whether it is DRAWN: a search hides it and a cleared one draws a
  // new element, which the observer has to follow (final review, finding 1).
  const drawsStrip = !isSearching && shown;
  const [stripWidth, setStripWidth] = useState(0);
  useLayoutEffect(() => {
    const el = strip.current;
    if (!drawsStrip || el === null) {
      setStripWidth(0);
      return;
    }
    const measure = () => setStripWidth(el.getBoundingClientRect().width);
    measure();
    // As SlidingPair: jsdom has none; Chrome always does.
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [drawsStrip]);
  // The strip's width while it is drawn; else 8px less the row's end gutter.
  const textEnd =
    stripWidth > 0 ? `${stripWidth}px` : `calc(8px - ${ROW_GUTTER_END})`;

  // A plain string, not css``, because it is handed to ClickableRow's `style`
  // prop, which composes it into the button's own reset.
  const leftStyle = `
    display: flex;
    flex-direction: column;
    justify-content: center;
    /* Less the row's 4px gutter (KAN-721), so the text stays where it was. */
    padding: 8px ${textEnd} 8px calc(${SAVED_TEXT_INSET} - ${ROW_GUTTER_PX}px);
    align-items: flex-start;
    width: 100%;
    min-width: 0;
    ${whileKeyNav('&:focus-visible')} {
      outline: none;
    }
  `;

  const titleLineStyle = css`
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
  `;

  const pencilStyle = css`
    display: flex;
    flex: none;
    animation: ${pencil === 'out' ? pencilOut : pencilIn} ${DURATION.COLOR}
      ease-out both;
    @media (prefers-reduced-motion: reduce) {
      animation: none;
    }
  `;

  const rightStyle = css`
    position: absolute;
    /* Both edges pinned to the row, NOT centred with a percentage and a
       transform (KAN-103).

       top: 50% is a layout value and is quantised to 1/64px; the matching
       translateY(-50%) is a float computed from the element's own height.
       On a row whose height makes those disagree -- which is most of them,
       since the height is font-metric derived and never round -- the block
       ended up 0.0036px above the row. Measured on 11 of 17 sampled row
       heights.

       That is far below one device pixel and would not matter, except the mask
       is opaque and the row separator is the very next thing beneath it. At
       dpr 2.2 the block's bottom edge landed on 573.93 and the separator began
       at 573.94 -- the same device pixel -- so the mask antialiased over the
       separator and the line visibly broke where the strip began. Reported with
       a zoomed screenshot showing exactly that.

       Pinning both edges makes the box the row's box, with no arithmetic in
       between and nothing to quantise. Same lesson as ACTION_ICON_INSET above,
       one level out: derive the box, do not approximate it. */
    top: 0;
    bottom: 0;
    right: 0;
    display: flex;
    flex-direction: row;
    justify-content: flex-start;
    /* stretch, NOT center (KAN-101). Centring sized each icon by its own
       content and left the difference between that and the row as a remainder
       -- 0.27px, which no one chose and which is below one device pixel, so it
       rendered as a gap on some rows and no gap on others. Stretching makes the
       icon's height derive from the row, and ACTION_ICON_INSET below is then
       the only thing between them. */
    align-items: stretch;
    /* THE MASK LIVES HERE, ON ONE ELEMENT (KAN-98), AND IT NEVER FADES
       (KAN-100).

       This block is absolutely positioned over the title, so it has to be
       opaque or the text reads through the controls (KAN-92). That mask used
       to be painted by the three Icons individually, via a backgroundColor
       prop carrying the ROW's state colour, which made one property carry both
       the row's state and each icon's own gesture (KAN-98).

       It then used to FADE, via this block's opacity, over a row whose fill was
       still travelling. That cannot be made to agree by tuning timings, and the
       algebra says why. An opaque layer at alpha a over the row's fill L shows
       a*H + (1-a)*L, which equals L only when a is 0 or L has already reached
       H. So matching the two durations does not help -- it leaves f(1-f)(P-H),
       which peaks at a quarter of the full colour distance halfway through.
       Measured before this change: the strip arrived at 100ms and the row at
       183ms, 18 disagreeing frames of 64 with a hard vertical edge between them.

       The only shapes that agree are "the mask is invisible" and "the row has
       already arrived". So the mask is declared with NO transition and the fill
       below has none either: both land in the same frame, in both directions.

       What still eases is the icons, below. They are glyphs sitting on a
       background that is already uniform, so fading them cannot produce an
       edge -- which is the whole difference between them and this mask. */
    background-color: transparent;
    /* Its right corners are the fill's (KAN-721). */
    ${rowEndCorners()}

    /* Hidden by default. What reveals them lives on the CONTAINER, not here --
       see the engagement comment on containerStyle for why the two cannot be
       allowed to drift apart. */
    & > * {
      opacity: 0;
      transition: opacity ${DURATION.COLOR} ease-out;
      margin: ${ACTION_ICON_INSET}px 0;
    }
  `;

  // KAN-205. How a SELECTED row is told apart from a HOVERED one is an open
  // question, not a decision this file has made.
  //
  // Two attempts were built and rejected: an inset edge marker (read as a rail
  // down the side of the list) and a heavier title (read as arbitrary emphasis).
  // Until it is settled, selection is its fill alone -- which on Warm Light and
  // the dark themes is 1.01-1.03:1 from a hovered row, i.e. not actually
  // distinguishable. Recorded on KAN-205 rather than papered over here.
  const fill = (color: string) => `box-shadow: inset 0 0 0 100vw ${color};`;

  // What "engaged" paints. Declared once and used by both rules below, so the
  // hover and keyboard branches cannot drift apart -- which is the whole point
  // of KAN-92 and the reason they are not written out twice.
  const engagedStyle = `
    ${drawsSelection ? '' : fill(COLORS.HOVER_COLOR)}
    [data-row-actions] {
      background-color: ${
        drawsSelection ? COLORS.SELECTION_COLOR : COLORS.HOVER_COLOR
      };
    }
    [data-row-actions] > * {
      opacity: 1;
    }
  `;

  // The press (KAN-205). Nothing in this app confirmed a click before: every
  // surface went straight from hover to whatever the click did, so a click that
  // took a moment to land read as a click that had not registered.
  // KAN-1072: the row press fill, which a selected row can't be mistaken for.
  const pressedStyle = `
    ${fill(COLORS.ROW_PRESS_COLOR)}
    [data-row-actions] {
      background-color: ${COLORS.ROW_PRESS_COLOR};
    }
  `;

  const containerStyle = css`
    position: relative;
    /* KAN-671. The row's ring, over the actions strip; the button's own is off.
       KAN-721: inside the fill, which sits 4px in at 8. */
    ${focusRingRowCss(COLORS, '&:has(> button:focus-visible)')}
    ${rowHighlightCss()}
    /* KAN-721 (his R7 pick). Lifted in its list, the shadow is the fill's own,
       so it hugs the rounded highlight (the wrapper draws none: liftedByRow). */
    [data-drag-held] > & {
      filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.35));
    }
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-family: ${FONT_FAMILY};
    cursor: pointer;
    /* Hover and selection are deliberately on DIFFERENT properties.
       
       A CSS transition is declared on a property, not on a reason, so while
       both wrote background-color the 0.2s ease meant for hover also animated
       selection. Creating a session unshifts it and selects it, which left the
       previously selected row -- now row TWO -- fading its highlight out over
       200ms while being pushed down a slot. Measured every frame in a live
       popup: 24 intermediate frames of rgba(59,59,59,a). That reads as the
       second row flashing (KAN-82).
       
       Selecting is a fact and must land in one frame; hovering is a gesture
       and may ease. background-color carries the fact, an inset shadow carries
       the gesture, and only the shadow transitions.
       
       The shadow is declared transparent up front rather than left as 'none'
       so that the row's fill is always readable as a colour, in every state,
       by anything measuring it. The spread must exceed half the row's largest
       dimension to fill it, and 100vw is comfortably past that at any popup
       size. */
    box-shadow: inset 0 0 0 100vw transparent;
    /* THE FILL DOES NOT EASE, IN EITHER DIRECTION (KAN-100).

       KAN-82 established that selecting is a fact and must land in one frame,
       while hovering is a gesture and MAY ease -- and for a while it did, over
       0.2s. KAN-97 then had to remove that ease while selected, because the
       shadow paints on top of the background and eased out over a freshly
       selected row.

       What was left still could not work. The action strip is an opaque mask
       over the title, and a mask is only invisible when it is fully
       transparent or when the row underneath has already arrived at the
       colour the mask is painted. While the fill travelled, the strip -- which
       is at its destination colour from frame zero -- ran ahead of it, and the
       row filled in two halves with a hard vertical edge between them.

       No timing fixes that. Equalising the two durations still leaves
       f(1-f)(P-H) between the halves, a quarter of the full colour distance at
       the midpoint. The fill has to arrive in one frame so that there is never
       an intermediate state for the mask to disagree with.

       So engagement is now a fact too, and lands like one. What remains a
       gesture, and still eases, is the icons appearing -- see rightStyle. */

    /* ENGAGEMENT IS ONE STATE, SO IT GETS ONE CONDITION (KAN-92).

       A row engaged with does two things: it reveals its Open/Switch/Replace
       block, and it fills. Those used to run off different triggers -- the
       reveal off a React isHovered set by onMouseEnter/onMouseLeave, or the
       block's own :focus-within; the fill off this container's :hover alone.
       Two triggers for one state will eventually disagree, and both ways of
       making them disagree were reachable:

         - Tab to an action. The block's :focus-within revealed it while
           :hover stayed false, so the row did not fill.
         - Leave the window abruptly, which is exactly what pressing a
           screenshot hotkey does. onMouseLeave never fires, so the React
           state stayed true while :hover dropped in the same frame.

       Either way the action Icons -- which carry an opaque HOVER_COLOR
       background, load-bearing because the block is positioned over the title
       and has to mask it -- became a hover-coloured strip glued to the right
       of a row with no fill, with a hard vertical edge through the title.

       So the reveal is stated HERE, next to the fill, sharing one condition.
       They can no longer drift, because there is nothing left to drift from:
       the React state is gone.

       That condition is :has(:focus-visible), NOT :focus-within (KAN-94).
       :focus-within matches any focus, including the focus a mouse click
       leaves behind -- so clicking a row engaged it indefinitely, and since a
       click draws no focus ring there was nothing on screen to explain why.
       It read as a stuck hover, and it shipped that way for half an hour.

       :focus-visible is the distinction that was wanted all along: the
       browser already decides whether a given focus deserves a visible
       indicator, and it answers no for a click and yes for a Tab. So the
       intent -- a row you have TABBED to should show what you can do with it
       -- is now stated by the selector rather than only by this comment.

       TWO RULES, not one selector list. An invalid selector anywhere in a
       comma-separated list invalidates the whole rule, so a combined
       "&:hover, &:has(...)" would take hover down with it on any engine
       without :has() (Chrome 105+). Split, :hover stands on its own and only
       the keyboard affordance degrades. The declarations are shared rather
       than typed twice, so the two rules cannot drift either.

       (No backticks anywhere in this comment: it lives inside a css template
       literal, and one would end the literal mid-comment.) */
    &:hover {
      ${engagedStyle}
    }
    ${whileKeyNav('&:has(:focus-visible)')} {
      ${engagedStyle}
    }
    /* KAN-708 (5B). The row whose right-click menu is open keeps the engaged look. */
    &[data-row-menu-held] {
      ${engagedStyle}
    }
    /* The run points at this row: one more condition for the same engaged look. */
    &[data-run-engaged] {
      ${engagedStyle}
    }
    /* After the two rules above, so a press wins over a hover -- the pointer is
       necessarily hovering whatever it is pressing. */
    &:active {
      ${pressedStyle}
    }
    background-color: ${drawsSelection && COLORS.SELECTION_COLOR};
    /* KAN-582. The session shown keeps its actions drawn at rest, not only on
       hover: they are its actions, and the only row's. Before the carry rule,
       which hides them mid-drag. */
    ${
      drawsSelection
        ? `[data-row-actions] { background-color: ${COLORS.SELECTION_COLOR}; }
           [data-row-actions] > * { opacity: 1; }`
        : ''
    }
    /* KAN-350 D2 A. The row a carry rests on: the press fill, a selected row
       included, and a 2px LABEL_L2 outline inside the edge. KAN-669: the
       press fill, not hover, which sat 1.06:1 off the list in Parchment and
       1.07 in Graphite and Ink, so the sweep could hardly be seen; the press
       fill is ~1.45:1 in every theme. The outline on it is 3.2:1 in the light
       themes and 2.98 in the dark ones, under 3:1 on purpose as KAN-668's
       dark control edges are.

       ONE CONDITION, the data-carry-target attribute, draws all of it, so the
       parts cannot disagree about which row is the target; the dwell sweep
       below only changes how the fill arrives. After the hover and press
       rules, so it wins over both.

       The outline is the row's ::before, which nothing else draws: the
       fill is the box-shadow (hover's and press's channel, which the target
       takes over here in full), the selection is background-color.
       Inside the fill's padding box (KAN-721), so the next row cannot paint over it.

       The actions are hidden while the row is a target: there is nothing to
       click mid-carry, and the mask behind them is painted for hover or
       selection, which the target look is neither of. */
    &[data-carry-target] {
      ${fill(COLORS.ACTIVE_COLOR)}
      /* KAN-721. On ::before, not outline: an outline follows the border box,
         which now includes the transparent gutter. The padding box is the fill's. */
      &::before {
        content: '';
        position: absolute;
        inset: 0;
        border: 2px solid ${COLORS.LABEL_L2_COLOR};
        ${corners(ROW_RADIUS)}
        pointer-events: none;
      }
      [data-row-actions] {
        background-color: transparent;
      }
      [data-row-actions] > * {
        opacity: 0;
      }
    }
    /* The sweep is the dwell's fill; the shadow would paint over it. */
    &[data-carry-dwell] {
      ${fill('transparent')}
      ${springSweepStyle(COLORS.ACTIVE_COLOR)}
    }
    /* KAN-721. The lines touching this row hide while it is filled: the
       same states as the fill above, so the two cannot disagree. */
    ${linesBeside(
      [
        '&:hover',
        '&:active',
        '&[data-row-menu-held]',
        '&[data-run-engaged]',
        '&[data-carry-target]',
        ...(drawsSelection ? ['&'] : []),
      ],
      lineBeforeWrapped
    )}
    ${whileKeyNav('&:has(:focus-visible) + [data-row-divider]')} {
      ${LINE_HIDDEN}
    }
    /* lineBeforeWrapped's selector, written out: the key-nav gate reads literals. */
    ${whileKeyNav(
      '[data-drag-row-id]:has(+ [data-drag-row-id] > & :focus-visible) > [data-row-divider]'
    )} {
      ${LINE_HIDDEN}
    }
  `;

  // The row's primary action lives on the inner ClickableRow, not on this
  // container, and that placement is the whole fix for KAN-64. The container
  // was a role-less div carrying tabIndex={0} and onClick: focusable, but
  // exposed as `generic`, where ARIA prohibits naming -- so it reached the
  // tab order as an anonymous stop that announced nothing.
  //
  // It cannot simply become a <button> or gain role="button" either, because
  // the Open/Switch/Replace controls are inside it and nesting buttons is
  // invalid HTML. Moving the action onto the left column instead makes them
  // siblings. `leftStyle` is width: 100%, so the clickable area is unchanged;
  // the action block is absolutely positioned on top of it.
  return (
    <div
      css={containerStyle}
      data-run-engaged={isEngaged ? '' : undefined}
      data-carry-target={carryTarget === undefined ? undefined : ''}
      data-carry-dwell={carryTarget?.dwellSweep ? '' : undefined}
      data-drag-handle-row=""
      {...rowMenuProps}
    >
      <DragHandle rowId={tabGroupData.tabGroupId} left="9px" />
      <ClickableRow
        ariaLabel={title}
        onClick={onTabGroupClick}
        style={leftStyle}
        ariaKeyShortcuts={deleteKeyShortcuts}
        onKeyDown={(e) => {
          if (!isDeleteKey(e)) return;
          // Before the repeat check: a held key must not fall through to the browser either.
          e.preventDefault();
          if (e.repeat || holdsDelete) return;
          onDeleteKey();
        }}
      >
        <div css={titleLineStyle}>
          <NormalLabel
            style="max-width: 100%;"
            value={title}
            color={COLORS.TEXT_COLOR}
            size="0.95rem;"
            tooltipText={title}
          />
          {pencil !== null && (
            <span
              aria-hidden="true"
              data-renaming-pencil={pencil}
              css={pencilStyle}
              onAnimationEnd={() => {
                if (pencil === 'out') setPencil(null);
              }}
            >
              <Icon
                type="edit"
                size={ICON.MARK}
                color={COLORS.LABEL_L1_COLOR}
                style={`${NON_INTERACTIVE_ICON_STYLE} padding: 0;`}
              />
            </span>
          )}
        </div>
        <NormalLabel
          value={formatGroupCounts(windowCount, tabCount, isSearching, t)}
          color={COLORS.LABEL_L1_COLOR}
          size={TYPE.META}
          style="margin-top: 2px; max-width: 100%;"
        />
        <div
          data-tooltip={sessionDate}
          aria-description={sessionDate}
          css={css`
            color: ${
              drawsSelection ? COLORS.LABEL_L1_COLOR : COLORS.LABEL_L2_COLOR
            };
            font-size: ${TYPE.META};
            margin-top: 5px;
            /* KAN-721. Ends in … before the strip; the full date is the tooltip and the description. */
            max-width: 100%;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          `}
        >
          {/* "Edited <date>" or "Created <date>" (an import's says where it
              came from, KAN-862), following whichever date
              order the sort menu last chose (KAN-141). The date shown is the
              one the list is ordered by, so the column reads top to bottom in
              both date sorts -- and the WORD is what keeps that from being a
              silent switch between two different numbers.
              i18n.language, not a constant: the date is formatted in the
              user's own locale (KAN-85). The label is trimmed (no seconds,
              no year this year) and the hover holds the full timestamp
              (KAN-347). */}
          {sessionDateLabel(
            tabGroupData,
            sessionDateBasis,
            i18n.language,
            timeFormat,
            t,
            today
          )}
        </div>
      </ClickableRow>
      {drawsStrip && (
        <div data-row-actions ref={strip} css={rightStyle}>
          <Icon
            tooltipText={
              afterTheTour?.open ?? t(sessionOpenLabelKey(openSavedWindowsIn))
            }
            text={t('Open')}
            ariaLabel={t('Open')}
            type="reopen_window"
            tourAnchor="row-open"
            disable={isOpenBlocked}
            onClick={press(onOpenAllClick)}
            style={blockedStyle(litButton === 'open')}
          />
          {/* KAN-279 D7. Switching closes the windows hosting Tab Keeper
              itself when this page IS the tab view, so hidden there. */}
          {!isTabView() && (
            <Icon
              tooltipText={afterTheTour?.switch ?? t('Switch to session')}
              text={t('Switch')}
              ariaLabel={t('Switch')}
              type="filter_center_focus"
              tourAnchor="row-switch"
              disable={isOpenBlocked}
              onClick={press(onFocusClick)}
              style={blockedStyle(litButton === 'switch')}
            />
          )}
          <Icon
            tooltipText={
              afterTheTour?.replace ??
              t('Replace this session with open windows')
            }
            text={t('Replace')}
            ariaLabel={t('Replace')}
            type="browser_updated"
            tourAnchor="row-replace"
            disable={isOpenBlocked}
            onClick={press(onReplaceClick)}
            style={blockedStyle(litButton === 'replace')}
          />
        </div>
      )}
    </div>
  );
};

export default TabGroupEntry;
