import { useRef, useState } from 'react';

import { css } from '@emotion/react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import ChevronGlyph from '../../common/ChevronGlyph';
import { GROUP_CHEVRON_BOX_STYLE } from '../../common/groupChevronBox';
import ClickableRow from '../../common/ClickableRow';
import {
  focusRingOverTickCss,
  rowFocusCss,
  whileKeyNav,
} from '../../common/focusRing';
import { renameOnClickStyle } from '../../common/renameOnClickStyle';
import GroupColorPicker from '../../common/GroupColorPicker';
import Icon from '../../common/Icon';
import OverflowMenu from '../../common/OverflowMenu';
import type { OverflowMenuItem } from '../../common/OverflowMenu';
import type { MenuColorRow } from '../../common/MenuPanel';
import { holdBackDoubleClickTail } from '../../common/doubleClickTail';
import { onFirstClickOnly } from '../../common/firstClickOnly';
import RowTextButton from '../../common/RowTextButton';
import { RowMarkIcon, RowMarkSlot } from '../../common/RowMarks';
import { NormalLabel } from '../../common/Label';
import { RowTag } from '../../common/RowTag';
import {
  HIDE_TAGS_UNDER_STRIP,
  markTagsUnderStrip,
} from '../../common/tagsUnderStrip';
import { useFocusOnRemount } from '../../../hooks/useFocusOnRemount';
import { useFontFamily } from '../../../hooks/useFontFamily';
import { useSavedSearch } from '../../../hooks/useSavedSearch';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { NON_INTERACTIVE_ICON_STYLE } from '../../../utils/constants/common';
import { copyLinkItem } from '../../common/rowMenu/copyLinkItem';
import { copyAllLinksItem } from '../../common/rowMenu/copyAllLinksItem';
import { withoutRename } from '../../common/rowMenu/withoutRename';
import { copyScopeLinks } from '../../../utils/functions/copySessionLinks';
import { toSavedWindow } from '../../../utils/functions/openWindowsToSession';
import { liveDuplicatesToClose } from '../../../utils/functions/liveDuplicates';
import {
  groupLinkScope,
  windowLinkScope,
} from '../../../utils/functions/sessionExportHtml';
import { useRowContextMenu } from '../../common/rowMenu/useRowContextMenu';
import type { AppDispatch, RootState } from '../../../redux/store';
import {
  sortOpenGroupBySite,
  sortOpenWindowBySite,
  sortOpenWindowGroupsByName,
} from '../../../redux/sortOpenWindow';
import {
  canSortOpenGroupLive,
  canSortOpenWindowLive,
  isOpenGroupSortedBySite,
  isOpenWindowGroupsSortedByName,
  isOpenWindowSortedBySite,
} from '../../../utils/functions/openNowSort';
import { updateLiveGroup } from '../../../utils/functions/liveTabGroups';
import {
  formatTabCount,
  resolveFaviconUrl,
  formatActionOnItem,
} from '../../../utils/functions/local';
import { tooltipAddress } from '../../../utils/functions/tabTitle';
import { renameKeyDown } from '../../../utils/functions/renameKeyDown';
import { placeholderStyle } from '../../../styles/placeholder';
import {
  openSplitPartners,
  withoutSplitFollowers,
} from '../../../utils/functions/splitPartners';
import { unsplitApi } from '../../../utils/functions/splitView';
import { endOpenSplit } from '../../../redux/endSplit';
import {
  focusOpenWindow,
  groupLandingTab,
  switchToOpenTab,
} from '../../../utils/functions/openNow';
import { readRecentTabs } from '../../../utils/functions/recentTabs';
import type { OpenTab, OpenWindow } from '../../../utils/functions/openNow';
import {
  itemIdOf,
  partitionTabsIntoItems,
  sanitizeTabGroupColor,
} from '../../../utils/functions/tabGroups';
import type { chromeTabGroupData } from '../../../utils/functions/tabGroups';
import {
  ADJACENT_GROUP_GAP_PX,
  BAND_MARGIN_PX,
} from '../rightpane/bandSpacing';
import { SAVE_OF } from '../leftpane/saveScopes';
import { DraggableRow } from '../rightpane/rowDrag/RowDragArea';
import { DragHandle, DragHandleSwap } from '../rightpane/rowDrag/DragHandle';
import { useDragState } from '../rightpane/rowDrag/dragContext';
import { DROP_TARGET_TINT } from '../rightpane/bandTint';
import { markRowContainer } from '../rightpane/rowDrag/dropRules';
import { GroupFrameFollower } from '../rightpane/rowDrag/GroupFrameFollower';
import { DURATION, RADIUS, TYPE, WEIGHT } from '../../../styles/scale';
import {
  OPEN_ITEMS_SCOPE,
  OPEN_TABS_SCOPE,
  OPEN_WINDOWS_SCOPE,
} from './useOpenNowDrop';
import { corners } from '../../../styles/corners';
import { landingFill, landingLook } from '../../common/dropBoxStyle';
import {
  ROW_PULL,
  ROW_PULL_END,
  ROW_RADIUS,
  rowEndCorners,
  rowHighlightCss,
} from '../../../styles/rowHighlight';
import {
  GO_TO_WINDOW_HELD,
  HEADER_HELD,
  TAB_HELD,
  rowPressCss,
} from '../../../styles/rowPress';
import { panes, prepareLayoutGlide } from '../../common/layoutGlide';

// WindowEntryContainer's GROUP_TITLE_SIZE, the one documented off-scale size
// (scaleConformance.test.ts). Copied rather than exported from there, for the
// reason the styles below are.
const GROUP_TITLE_SIZE = '0.85rem';

// The row's marks, the pin (O11c), the split (KAN-564), then the speaker
// (O10b), in RowMarkSlot (KAN-566).
const markStyle = css`
  display: flex;
  align-items: center;
`;
// Screen-reader text for the pin and the sound (KAN-280 O11c, O10b), as
// ExportPage's copied status is hidden (KAN-221). The row is
// position: relative, so it stays in.
const descriptionStyle = css`
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
`;

// A held Enter or Space repeats into whatever has focus, and after a close
// that is the next row's × (KAN-280 O7b). Its repeats stop here, in the
// capture phase, before the Icon's own keydown turns each into a click: one
// press closes one tab. Other keys pass, so a held Tab still moves on.
function holdBackRepeatedActivation(event: React.KeyboardEvent) {
  if (!event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  event.stopPropagation();
}

interface OpenNowWindowProps {
  openWindow: OpenWindow;
  // "Window N": its place in Chrome's order, not where it is drawn (KAN-472).
  number: number;
  // KAN-475. A tab drawn with the active mark though not active: the one This
  // window came from. Null for every other window.
  lastUsedTabId: number | null;
  // KAN-330 O14a. The ids of this window's tabs a search matches, or null
  // when no search is held and every tab is drawn. The window itself stays
  // whole: a tab's click and close still act on the real tab. The window's own
  // Save and Close are not offered while a search is held (O14e).
  matchedTabIds: ReadonlySet<number> | null;
  // KAN-822 D6. The groups a search folds, drawing only, by string id; null while no search is held.
  searchFoldedGroupIds: ReadonlySet<string> | null;
  // KAN-822 D6. Folds or unfolds a group in the search's own set.
  onSearchGroupFoldToggle: (groupId: string) => void;
  // KAN-739. The pane moves focus if this rename takes the group out of the search.
  onGroupRenameCommitted: (groupId: number) => void;
  isOpen: boolean;
  onToggle: () => void;
  onCloseTab: (tab: OpenTab) => void;
  onSaveWindow: () => void;
  // KAN-696. A live group's Save, Ungroup and Close group, by Chrome's group id.
  onSaveGroup: (groupId: number) => void;
  onUngroup: (groupId: number) => void;
  onCloseGroup: (groupId: number) => void;
  // Absent for "This window": closing it would close the tab view itself.
  onCloseWindow?: () => void;
  // KAN-867. Closes this window's extra copies (liveDuplicatesToClose).
  onRemoveDuplicates: () => void;
}

// One live window in the Open now pane (KAN-280): its row, its group bands
// and its tab rows, with the fold, click-to-switch and the close controls
// (O7a), and Save window (O13). The pane owns what a close or a save does.
export default function OpenNowWindow({
  openWindow,
  number,
  lastUsedTabId,
  matchedTabIds,
  searchFoldedGroupIds,
  onSearchGroupFoldToggle,
  onGroupRenameCommitted,
  isOpen,
  onToggle,
  onCloseTab,
  onSaveWindow,
  onSaveGroup,
  onUngroup,
  onCloseGroup,
  onCloseWindow,
  onRemoveDuplicates,
}: OpenNowWindowProps) {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t, i18n } = useTranslation();
  // KAN-568. The saved band's rename (WindowEntryContainer), on Chrome's group: the draft is seeded at start (KAN-51).
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupDraft, setGroupDraft] = useState('');
  const groupRenameCancelled = useRef(false);
  const titleFocus = useFocusOnRemount();
  // Open now re-reads ~50ms after Chrome's event, and measured, the old name showed again for those frames.
  // So the new one stands in while Chrome still reports the name it replaced (or until the update fails).
  const [renamed, setRenamed] = useState<{
    groupId: string;
    replaced: string;
    title: string;
  } | null>(null);
  const titleOf = (group: { groupId: string; title: string }) =>
    renamed?.groupId === group.groupId && renamed.replaced === group.title
      ? renamed.title
      : group.title;
  const liveTitle = renamed
    ? openWindow.groups.find((group) => String(group.id) === renamed.groupId)
        ?.title
    : undefined;
  // Once the read moves on, from Chrome or from this edit, the stand-in is spent (set during render, not in an effect).
  if (renamed && liveTitle !== renamed.replaced) setRenamed(null);
  const startEditingGroup = (group: { groupId: string; title: string }) => {
    groupRenameCancelled.current = false;
    setGroupDraft(titleOf(group));
    setEditingGroupId(group.groupId);
  };
  // Opening and closing the field writes nothing; a blank leaves the group unnamed, as Chrome allows.
  const commitGroupRename = (group: { groupId: string; title: string }) => {
    if (groupRenameCancelled.current) return;
    setEditingGroupId(null);
    if (titleOf(group) !== groupDraft) {
      const edit = {
        groupId: group.groupId,
        replaced: group.title,
        title: groupDraft,
      };
      setRenamed(edit);
      void updateLiveGroup(Number(group.groupId), { title: groupDraft }).then(
        (updated) => {
          if (!updated) setRenamed((now) => (now === edit ? null : now));
        }
      );
    }
  };
  // Enter or the tick: focus comes back to the title, if the search still draws it.
  const commitGroupRenameToTitle = (group: {
    groupId: string;
    title: string;
  }) => {
    titleFocus.ask(group.groupId);
    onGroupRenameCommitted(Number(group.groupId));
    commitGroupRename(group);
  };
  const cancelGroupRename = () => {
    groupRenameCancelled.current = true;
    setEditingGroupId(null);
  };

  // KAN-822 D2. Outside a search the fold is Chrome's collapse, drawn from the next read.
  const isGroupFolded = (group: chromeTabGroupData) =>
    searchFoldedGroupIds === null
      ? group.collapsed === true
      : searchFoldedGroupIds.has(group.groupId);
  const toggleGroupFold = (group: chromeTabGroupData) => {
    prepareLayoutGlide(panes('open-now'), 'fold');
    const folded = isGroupFolded(group);
    if (searchFoldedGroupIds === null) {
      void updateLiveGroup(Number(group.groupId), { collapsed: !folded });
      return;
    }
    onSearchGroupFoldToggle(group.groupId);
  };

  // How far this window's block moves to make room for a row landing in
  // another one (KAN-184), as a saved window's does. Either list can carry a
  // row across windows, and only one of them is ever dragging.
  const windowKey = String(openWindow.id);
  const tabDrag = useDragState(OPEN_TABS_SCOPE);
  const itemDrag = useDragState(OPEN_ITEMS_SCOPE);
  const windowShift =
    (tabDrag?.windowShifts[windowKey] ?? 0) ||
    (itemDrag?.windowShifts[windowKey] ?? 0);

  const [isParentHovered, setIsParentHovered] = useState(false);
  // The ⋮ menu is open: the strip stays shown and sits above the rows below, as a saved window's does.
  const [isWindowMenuOpen, setIsWindowMenuOpen] = useState(false);
  // Which group's ⋮ is open, guarded on identity as the saved band's is: opening a second closes the first, and that close can land after the open.
  const [openMenuGroupId, setOpenMenuGroupId] = useState<string | null>(null);
  const dispatch = useDispatch<AppDispatch>();
  const hasTabGroups = useSelector(
    (state: RootState) => state.globalState.hasTabGroupsPermission
  );
  const copyLinksLayout = useSelector(
    (state: RootState) => state.settingsDataState.copyLinksLayout
  );
  // Only where the live sort would run and change something.
  const offersSort =
    canSortOpenWindowLive(openWindow, hasTabGroups) &&
    !isOpenWindowSortedBySite(openWindow);
  const title = t('WindowNumbered', { number });
  const duplicateCount = liveDuplicatesToClose(openWindow).length;
  // KAN-696. Close window is last, as Delete window is on a saved row. This window has none.
  // KAN-783. Copy all links is first, as on a session, so every window, This window too, has a ⋮.
  const windowMenuItems: OverflowMenuItem[] = [
    copyAllLinksItem(
      () =>
        copyScopeLinks(
          windowLinkScope(title, toSavedWindow(openWindow, [])),
          t,
          copyLinksLayout
        ),
      { t, dispatch }
    ),
    ...(offersSort
      ? [
          {
            key: 'sortBySite',
            label: t('Sort tabs by site'),
            icon: 'sort' as const,
            onSelect: () => void dispatch(sortOpenWindowBySite(openWindow.id)),
          },
        ]
      : []),
    // KAN-746 Part 2. Only while two or more groups are out of name order.
    ...(hasTabGroups &&
    !isOpenWindowGroupsSortedByName(openWindow, i18n.language)
      ? [
          {
            key: 'sortGroupsByName',
            label: t('Sort groups by name'),
            icon: 'sort_by_alpha' as const,
            onSelect: () =>
              void dispatch(
                sortOpenWindowGroupsByName({
                  windowId: openWindow.id,
                  locale: i18n.language,
                })
              ),
          },
        ]
      : []),
    // KAN-867. Lighter than Close window; only while this window repeats an address.
    ...(duplicateCount > 0
      ? [
          {
            key: 'duplicates',
            label: t('RemoveDuplicateTabs', { count: duplicateCount }),
            icon: 'stack_off' as const,
            onSelect: onRemoveDuplicates,
          },
        ]
      : []),
    ...(onCloseWindow
      ? [
          {
            key: 'closeWindow',
            label: t('Close window'),
            icon: 'close' as const,
            danger: true,
            onSelect: () => {
              // The menu is gone on the first click; the second would hit what slid under it.
              holdBackDoubleClickTail();
              onCloseWindow();
            },
          },
        ]
      : []),
  ];
  // O14e. While a search is held its Save window and Close window would act on
  // tabs the search hides, with nothing on screen saying so, so the strip is
  // not rendered at all (out of the tab order too). Clearing the search
  // brings both back.
  const offersWindowActions = matchedTabIds === null;
  const { isSearching: isSavedSearching } = useSavedSearch();
  // KAN-331 O15. The row takes you to its window: not "This window" (W2 A,
  // you are in it), and not while a search is held (S2).
  const goesToWindow = !openWindow.isThisWindow && matchedTabIds === null;
  // KAN-793. A right-click leads with the title's Go to and the strip's Save, each where the row has it; the ⋮ beside Save does not.
  const windowRowButtons: OverflowMenuItem[] = [
    ...(goesToWindow
      ? [
          {
            key: 'goToWindow',
            actionRowLabel: t('GoToWindowShort'),
            label: t('Go to window'),
            icon: 'filter_center_focus' as const,
            // As the title's click: Chrome rejects when the window closed after this row was drawn.
            onSelect: () =>
              void focusOpenWindow(openWindow.id).catch(() => undefined),
          },
        ]
      : []),
    ...(isSavedSearching
      ? []
      : [
          {
            key: 'saveWindow',
            actionRowLabel: t('Save'),
            label: t('Save window as a session'),
            icon: SAVE_OF['current-window'].icon,
            onSelect: onSaveWindow,
          },
        ]),
  ];
  // KAN-708. The window row's right-click shows its buttons, then the items its ⋮ does, and holds the row as hovered.
  const windowMenu = useRowContextMenu({
    kind: 'openWindow',
    ariaLabel: () => formatActionOnItem(t('More actions'), title, t),
    itemsFor: () =>
      offersWindowActions ? [...windowRowButtons, ...windowMenuItems] : null,
  });
  const menuOpen = isWindowMenuOpen || windowMenu.heldId !== null;
  // By Chrome tab id, not by position, for KAN-127's reason: a re-read (and,
  // later, a drag) moves rows, and a position-keyed flag would then reveal
  // whichever tab moved into the hovered slot.
  const [hoveredTabId, setHoveredTabId] = useState<number | null>(null);

  // Copied from WindowEntryContainer's own containerStyle, parentStyle,
  // parentLeftStyle, childrenContainerStyle, childrenStyle, childLeftStyle and
  // windowChildLinkStyle (WindowEntryContainer.tsx:334-478 when copied), NOT
  // imported: the drag engine owns that file's CSS
  // channels, so the saved pane must not change for this one. Live and saved
  // rows must still measure the same (KAN-280, "Rows look like saved rows"),
  // which e2e/open-now.spec.ts tests 7, 7b and 7c pin.
  const containerStyle = css`
    display: flex;
    flex-direction: column;
    font-family: ${FONT_FAMILY};
    margin-bottom: 8px;
    /* KAN-892 D. A saved window carried over it lands here: the whole block lights. */
    &[data-landing] {
      ${landingLook(COLORS, 'outline')}
      ${corners(RADIUS.PANEL)}
    }
    /* KAN-892 D. A dropped window's new tabs: one fill behind them, placed by useArrival.
       A layer of its own only while filled: always, its ⋮ menu would go under the next window. */
    &:has(> [data-arrival]) {
      position: relative;
      isolation: isolate;
    }
    & > [data-arrival] {
      position: absolute;
      z-index: -1;
      pointer-events: none;
      ${corners(ROW_RADIUS)}
      ${landingFill(COLORS)}
    }
  `;

  // KAN-700. Every row with a strip shades on hover, "This window" too, as
  // the saved list's do; under a search there is no strip and no button.
  const parentStyle = css`
    position: relative;
    display: flex;
    justify-content: space-between;
    /* KAN-721. The fill 4px in at 8; the content back where it was. */
    ${rowHighlightCss()}
    & > :first-child {
      ${ROW_PULL}
    }
    ${
      offersWindowActions
        ? // KAN-815. Not under a carry: the landing slot says where it goes.
          `html:not([data-carrying]) &:hover { background-color: ${COLORS.HOVER_COLOR}; }`
        : ''
    }
    /* KAN-708. Held while its right-click menu is open, as if hovered. */
    ${
      windowMenu.heldId !== null
        ? `background-color: ${COLORS.HOVER_COLOR};`
        : ''
    }
    /* KAN-1072. Held, the row presses, strip and all: on Go to window, which
       covers the row, or on the body of This window, which only drags. */
    ${
      offersWindowActions
        ? rowPressCss(COLORS, goesToWindow ? GO_TO_WINDOW_HELD : HEADER_HELD)
        : ''
    }
    /* KAN-1073. Focused on Go to window, the row fills and rings. */
    ${rowFocusCss(COLORS)}
    /* KAN-723. A covered tag hides under parentRightStyle's two reveals: its opacity, and the keyboard's. A search removes the strip. */
    ${offersWindowActions && (isParentHovered || menuOpen) ? HIDE_TAGS_UNDER_STRIP : ''}
    ${whileKeyNav('&:has([data-row-actions] :focus-visible)')} {
      ${HIDE_TAGS_UNDER_STRIP}
    }
  `;

  // KAN-723. Measured as pointer or focus enters the row; the row's CSS decides when a marked tag hides.
  const measureTagsUnder =
    (stripSelector: string) => (e: React.SyntheticEvent<HTMLElement>) =>
      markTagsUnderStrip(
        e.currentTarget,
        e.currentTarget.querySelector<HTMLElement>(stripSelector)
      );

  const parentLeftStyle = css`
    display: flex;
    align-items: center;
    flex-grow: 1;
    min-width: 0;
  `;

  // The action strips (KAN-280 O7a), copied from WindowEntryContainer's
  // parentRightStyle and childRightStyle for the same reason, less the
  // saved row's editing and search cases. KAN-100: the mask lands in one
  // frame with the row's fill and only the icons ease, or the row fills in
  // two halves with an edge between them. Keyboard focus reveals them too
  // (KAN-68), and only keyboard focus: after a mouse close, focus moves to
  // the next row's × (O7b), and :focus-within would show it under a pointer
  // that has moved on (KAN-280 O7d). :has(:focus-visible), as KAN-94's
  // TabGroupEntry does.
  const parentRightStyle = css`
    display: flex;
    position: absolute;
    top: 50%;
    right: 0;
    transform: translateY(-50%);
    ${rowEndCorners()}
    /* An open menu paints over the tab rows below, later siblings. */
    z-index: ${menuOpen ? 3 : 'auto'};
    background-color: ${
      isParentHovered || menuOpen ? COLORS.HOVER_COLOR : 'transparent'
    };
    & > * {
      opacity: ${isParentHovered || menuOpen ? 1 : 0};
      transition: opacity ${DURATION.COLOR} ease-out;
    }
    ${whileKeyNav('&:has(:focus-visible)')} {
      background-color: ${COLORS.HOVER_COLOR};
      & > * {
        opacity: 1;
      }
    }
  `;

  // A group row engaged: its actions shown over a matching mask.
  const groupActionsShown = `
    background-color: ${COLORS.HOVER_COLOR};
    & > * {
      opacity: 1;
    }
  `;

  // KAN-708. A tab row's strip shows on hover, and while its right-click menu is open.
  const isTabEngaged = (tabId: number) =>
    hoveredTabId === tabId || tabMenu.heldId === String(tabId);

  const childRightStyle = (tabId: number) => css`
    position: absolute;
    top: 50%;
    right: 0;
    transform: translateY(-50%);
    ${rowEndCorners()}
    background-color: ${
      isTabEngaged(tabId) ? COLORS.HOVER_COLOR : 'transparent'
    };
    & > * {
      opacity: ${isTabEngaged(tabId) ? 1 : 0};
      transition: opacity ${DURATION.COLOR} ease-out;
    }
    ${whileKeyNav('&:has(:focus-visible)')} {
      background-color: ${COLORS.HOVER_COLOR};
      & > * {
        opacity: 1;
      }
    }
  `;

  const childrenContainerStyle = css`
    padding-left: 70px;
  `;

  const childrenStyle = css`
    position: relative;
    display: flex;
    align-items: stretch;
    justify-content: space-between;
    /* KAN-721. Indented: the fill starts with the row, in line with the group
       band; its end sits 4px in at 8. The row's ring is inside it. */
    ${rowHighlightCss({ fillFromRowStart: true })}
    /* KAN-1073. Focused, the row fills and rings, as a session row. */
    ${rowFocusCss(COLORS)}
    /* KAN-815. Not under a carry: the landing slot says where it goes. */
    html:not([data-carrying]) &:hover {
      background-color: ${COLORS.HOVER_COLOR};
    }
    /* KAN-1072. A held tab presses, strip and all. */
    ${rowPressCss(COLORS, TAB_HELD)}
  `;
  // KAN-708. Held while its right-click menu is open, as if hovered.
  const heldTabStyle = css`
    background-color: ${COLORS.HOVER_COLOR};
  `;

  // A plain string, not css``: handed to ClickableRow's `style` prop.
  const childLeftStyle = `
    display: flex;
    align-items: center;
    flex-grow: 1;
    min-width: 0;
  `;

  const windowChildLinkStyle = css`
    text-decoration: none;
    color: inherit;
    display: flex;
    align-items: center;
    height: 100%;
    flex-grow: 1;
    min-width: 0;
    margin-left: 4px;
    margin-right: 4px;
    cursor: pointer;
  `;

  // The window glyph and the title, as one box: a button when the row goes
  // to its window, a plain box otherwise. The same layout either way, so a
  // row's title does not move when it stops being a button (S2).
  const windowHeaderStyle = `
    display: flex;
    align-items: center;
    flex-grow: 1;
    min-width: 0;
    height: 100%;
  `;

  const windowTitleStyle = css`
    display: flex;
    align-items: center;
    height: 100%;
    flex-grow: 1;
    min-width: 0;
    padding-right: 9px;
  `;

  // KAN-330 O14a. What this window draws: every tab, or a search's matches.
  // Only drawing narrows; the handlers below still get the whole window.
  const drawnTabs =
    matchedTabIds === null
      ? openWindow.tabs
      : openWindow.tabs.filter((tab) => matchedTabIds.has(tab.id));

  // KAN-280 Part F (D3 A). The row's glyph and title pick the window up; the chevron and the actions sit outside it.
  const windowHeader = (
    <div data-open-window-drag-handle="" css={css(windowHeaderStyle)}>
      <DragHandleSwap scope={OPEN_WINDOWS_SCOPE} rowId={String(openWindow.id)}>
        <Icon type="web_asset" style={NON_INTERACTIVE_ICON_STYLE} />
      </DragHandleSwap>
      <div css={windowTitleStyle}>
        <NormalLabel
          value={title}
          color={COLORS.TEXT_COLOR}
          size={TYPE.BODY}
          style="padding-left: 8px; height: 100%; max-width: 100%;"
        />
        {/* KAN-720. The rows drawn, so a search counts its matches; the box's right padding is the tag's clearance. */}
        <RowTag value={formatTabCount(drawnTabs.length, t)} />
        {openWindow.isThisWindow && <RowTag value={t('This window')} />}
        {/* KAN-896. A saved window of the other kind does not drop into it; this says why. */}
        {openWindow.incognito && <RowTag value={t('Incognito')} />}
      </div>
    </div>
  );

  // The adapters partitionTabsIntoItems takes, keyed back to the OpenTab by id
  // afterwards. One partition rule for both panes, so a live group draws where
  // the saved one would -- and the one the drag geometry counts rows with
  // (useOpenNowDrop), so a drop's index names the row drawn there (KAN-131).
  // That geometry reads the whole window, not only what a search draws: safe
  // because under a search a tab drag only carries out (O14c amended), which
  // lands nowhere here, and a search that starts mid-drag ends an in-pane
  // drag (KAN-335).
  // KAN-564. Each drawn half of a live split, and its other half.
  const splitPartners = openSplitPartners(drawnTabs);
  const tabsById = new Map(openWindow.tabs.map((tab) => [String(tab.id), tab]));
  // KAN-708. A live tab's items: Switch to tab, Copy link, Close tab. Only a drawn row has a menu.
  const tabMenu = useRowContextMenu({
    kind: 'openTab',
    ariaLabel: (tabId) => tabsById.get(tabId)?.title ?? '',
    itemsFor: (tabId) => {
      const tab = drawnTabs.find((candidate) => String(candidate.id) === tabId);
      if (!tab) return null;
      const partner = splitPartners.get(tab.id);
      return [
        {
          key: 'switch',
          label: t('Switch to tab'),
          icon: 'filter_center_focus' as const,
          // Chrome rejects when the tab closed after this row was drawn; the next read drops the row.
          onSelect: () => void switchToOpenTab(tab).catch(() => undefined),
        },
        copyLinkItem(tab.url, { t, dispatch }),
        // KAN-942. Above the red item, on either half of a marked split.
        ...(partner !== undefined && unsplitApi() !== null
          ? [
              {
                key: 'endSplit',
                label: t('End split view'),
                icon: 'view_column_2' as const,
                onSelect: () => void dispatch(endOpenSplit(tab, partner)),
              },
            ]
          : []),
        {
          key: 'close',
          label: t('Close tab'),
          icon: 'close' as const,
          danger: true,
          onSelect: () => {
            holdBackDoubleClickTail();
            onCloseTab(tab);
          },
        },
      ];
    },
  });
  const items = partitionTabsIntoItems(
    withoutSplitFollowers(drawnTabs).map((tab) => ({
      tabId: String(tab.id),
      favicon: tab.favIconUrl,
      title: tab.title,
      url: tab.url,
      chromeGroupId: tab.groupId === null ? undefined : String(tab.groupId),
    })),
    openWindow.groups.map((group) => ({
      groupId: String(group.id),
      title: group.title,
      color: group.color,
      // KAN-822. The saved shape: present only when Chrome reports it collapsed.
      ...(group.collapsed ? { collapsed: true as const } : {}),
    }))
  );

  // KAN-793. Its last used tab, by the worker's record read now; Chrome rejects when the tab closed after this row was drawn.
  const goToGroup = async (groupId: number) => {
    const recent = (await readRecentTabs([openWindow.id]))(openWindow.id);
    const tab = groupLandingTab(
      openWindow.tabs.filter((candidate) => candidate.groupId === groupId),
      recent
    );
    if (tab) await switchToOpenTab(tab).catch(() => undefined);
  };
  // KAN-793. A group's right-click leads with Go to, the strip's Save and the title's Rename; the ⋮ beside Save does not.
  const groupRowButtons = (group: {
    groupId: string;
    title: string;
  }): OverflowMenuItem[] => [
    {
      key: 'goToGroup',
      actionRowLabel: t('GoToGroupShort'),
      label: t('Go to group'),
      icon: 'filter_center_focus',
      onSelect: () => void goToGroup(Number(group.groupId)),
    },
    ...(isSavedSearching
      ? []
      : [
          {
            key: 'saveGroup',
            actionRowLabel: t('Save'),
            label: t('Save group as a session'),
            icon: 'group_add' as const,
            onSelect: () => onSaveGroup(Number(group.groupId)),
          },
        ]),
    {
      key: 'rename',
      actionRowLabel: t('Rename'),
      label: t('Rename group'),
      icon: 'edit',
      onSelect: () => startEditingGroup(group),
    },
  ];

  // KAN-708. One item source for a live group: its ⋮ and its right-click read the same list.
  const openGroupMenuItems = (groupId: string): OverflowMenuItem[] => [
    // KAN-783. First, as on the window. toSavedWindow keeps the i-th group as the i-th entry.
    copyAllLinksItem(
      () => {
        const saved = toSavedWindow(openWindow, []);
        const index = openWindow.groups.findIndex(
          (group) => String(group.id) === groupId
        );
        const group = items.find(
          (item) => item.kind === 'group' && item.group.groupId === groupId
        );
        const heading =
          (group?.kind === 'group' && titleOf(group.group)) ||
          t('Unnamed group');
        return copyScopeLinks(
          groupLinkScope(
            heading,
            saved,
            saved.chromeTabGroups?.[index]?.groupId ?? ''
          ),
          t,
          copyLinksLayout
        );
      },
      { t, dispatch }
    ),
    // KAN-805. As on a saved group.
    {
      key: 'rename',
      label: t('Rename group'),
      icon: 'edit',
      onSelect: () => {
        const band = items.find(
          (item) => item.kind === 'group' && item.group.groupId === groupId
        );
        if (band?.kind === 'group') startEditingGroup(band.group);
      },
    },
    // KAN-746. First, as on the window, and only where the live sort would run and change the group.
    ...(canSortOpenGroupLive(openWindow, Number(groupId), hasTabGroups) &&
    !isOpenGroupSortedBySite(openWindow, Number(groupId))
      ? [
          {
            key: 'sortBySite',
            label: t('Sort tabs by site'),
            icon: 'sort' as const,
            onSelect: () =>
              void dispatch(
                sortOpenGroupBySite({
                  windowId: openWindow.id,
                  groupId: Number(groupId),
                })
              ),
          },
        ]
      : []),
    {
      key: 'ungroup',
      label: t('Ungroup'),
      icon: 'label_off',
      onSelect: () => onUngroup(Number(groupId)),
    },
    // Last, as Close window is.
    {
      key: 'closeGroup',
      label: t('Close group'),
      icon: 'close',
      danger: true,
      onSelect: () => {
        // As Close window: the second click of a double-click would hit what slid under the menu.
        holdBackDoubleClickTail();
        onCloseGroup(Number(groupId));
      },
    },
  ];
  // KAN-936. The strip's colors, in the group's ⋮ and right-click menus.
  const openGroupColorRow = (groupId: string): MenuColorRow | undefined => {
    const band = items.find(
      (item) => item.kind === 'group' && item.group.groupId === groupId
    );
    return band?.kind === 'group'
      ? {
          ariaLabel: t('Change group color'),
          color: band.group.color,
          onPick: (color) => void updateLiveGroup(Number(groupId), { color }),
        }
      : undefined;
  };
  const groupMenu = useRowContextMenu({
    kind: 'openGroup',
    ariaLabel: (groupId) => {
      const group = items.find(
        (item) => item.kind === 'group' && item.group.groupId === groupId
      );
      return formatActionOnItem(
        t('More actions'),
        group?.kind === 'group'
          ? titleOf(group.group) || t('Unnamed group')
          : '',
        t
      );
    },
    itemsFor: (groupId) => {
      const band = items.find(
        (item) => item.kind === 'group' && item.group.groupId === groupId
      );
      return editingGroupId !== groupId &&
        offersWindowActions &&
        band?.kind === 'group'
        ? [
            ...groupRowButtons(band.group),
            ...withoutRename(openGroupMenuItems(groupId)),
          ]
        : null;
    },
    colorRowFor: openGroupColorRow,
  });

  function renderTab(tab: OpenTab, grouped: boolean, rowId: string) {
    // KAN-280 O10b: the speaker shows Chrome's sound and changes nothing.
    // Tab Keeper never mutes, because Chrome's own controls cannot undo an
    // extension's mute (KAN-315, measured). Muted wins over playing.
    // t() on literals: keyCoverage cannot see a key passed as a variable.
    const sound = tab.muted
      ? t('Audio muted')
      : tab.audible
        ? t('Audio playing')
        : null;
    const soundId = `open-now-sound-${tab.id}`;
    // "Last used tab" (KAN-475), "Pinned" (O11c), then the sound. One id
    // each, so each phrase stays the locale's own and the browser joins them
    // (no joiner, KAN-307).
    const pinnedId = `open-now-pinned-${tab.id}`;
    const isLastUsed = tab.id === lastUsedTabId;
    const lastUsedId = `open-now-last-used-${tab.id}`;
    // KAN-564. Both halves of a split are on screen, so the active mark
    // covers the pair (P), whichever half Chrome calls active.
    const partner = splitPartners.get(tab.id);
    const splitId = `open-now-split-${tab.id}`;
    const splitText =
      partner === undefined
        ? null
        : t('In a split view with {{title}}', { title: partner.title });
    const isFront = (other: OpenTab) =>
      other.active || other.id === lastUsedTabId;
    const isOnScreen =
      isFront(tab) || (partner !== undefined && isFront(partner));
    const describedBy = [
      ...(isLastUsed ? [lastUsedId] : []),
      ...(tab.pinned ? [pinnedId] : []),
      ...(splitText === null ? [] : [splitId]),
      ...(sound === null ? [] : [soundId]),
    ].join(' ');
    return (
      <div
        key={tab.id}
        css={
          tabMenu.heldId === String(tab.id)
            ? [childrenStyle, heldTabStyle]
            : childrenStyle
        }
        data-open-tab-id={tab.id}
        data-drag-handle-row=""
        onMouseEnter={() => setHoveredTabId(tab.id)}
        onMouseLeave={() => setHoveredTabId(null)}
        {...tabMenu.rowProps(String(tab.id))}
      >
        <DragHandle
          scope={OPEN_TABS_SCOPE}
          rowId={rowId}
          left={grouped ? '-40px' : '-24px'}
          outsideRow
          reachesRow={!grouped}
        />
        <ClickableRow
          ariaLabel={formatActionOnItem(t('Switch to tab'), tab.title, t)}
          ariaCurrent={tab.active}
          ariaDescribedBy={describedBy === '' ? undefined : describedBy}
          // KAN-824. Where it goes, as a saved tab's: seen, not said.
          tooltipText={tooltipAddress(tab.url)}
          announceTooltip={false}
          // KAN-825. A cut-off title goes above the address.
          tooltipLead={tab.title}
          // Chrome rejects when the tab closed after this row was drawn. There
          // is nothing to switch to, and the next read drops the row.
          onClick={() => void switchToOpenTab(tab).catch(() => undefined)}
          style={childLeftStyle}
          rowStop
        >
          <Icon
            faviconUrl={resolveFaviconUrl(tab.favIconUrl, tab.url)}
            type="globe"
            style={`&:hover {background-color: unset;}`}
          />
          <div css={windowChildLinkStyle}>
            <NormalLabel
              value={tab.title}
              color={COLORS.TEXT_COLOR}
              size={TYPE.BODY}
              // KAN-567 B. The tab on screen is marked by its title's weight
              // alone, so nothing competes with a group's strip and hover
              // stays the row's only fill (WEIGHT.ACTIVE_ROW).
              style={`padding-left: 4px; height: 100%; max-width: 100%;${
                isOnScreen ? ` font-weight: ${WEIGHT.ACTIVE_ROW};` : ''
              }`}
            />
          </div>
          {(tab.pinned || splitText !== null || sound !== null) && (
            // Inside the Switch button, so a click on a mark switches to the
            // tab, where Chrome's own pin and mute are. A presentational Icon
            // is aria-hidden; the descriptions below say the pin and the
            // sound instead.
            <RowMarkSlot>
              {tab.pinned && (
                <span data-pin css={markStyle}>
                  <RowMarkIcon type="keep" />
                </span>
              )}
              {splitText !== null && (
                <span data-split css={markStyle}>
                  <RowMarkIcon type="view_column_2" tooltipText={splitText} />
                </span>
              )}
              {sound !== null && (
                <span data-speaker css={markStyle}>
                  <RowMarkIcon type={tab.muted ? 'volume_off' : 'volume_up'} />
                </span>
              )}
            </RowMarkSlot>
          )}
        </ClickableRow>
        {isLastUsed && (
          <span id={lastUsedId} css={descriptionStyle}>
            {t('Last used tab')}
          </span>
        )}
        {tab.pinned && (
          <span id={pinnedId} css={descriptionStyle}>
            {t('Pinned')}
          </span>
        )}
        {splitText !== null && (
          <span id={splitId} css={descriptionStyle}>
            {splitText}
          </span>
        )}
        {sound !== null && (
          <span id={soundId} css={descriptionStyle}>
            {sound}
          </span>
        )}
        {/* data-row-actions: the stylesheet's hook for hiding the strip
            during a drag (KAN-135), which an emotion class cannot give it.
            data-close-tab: where the pane finds this row's × after a close
            (KAN-280 O7b); the strip holds the × alone. */}
        <div
          data-row-actions
          data-close-tab
          css={childRightStyle(tab.id)}
          onKeyDownCapture={holdBackRepeatedActivation}
        >
          <Icon
            tooltipText={t('Close tab')}
            ariaLabel={formatActionOnItem(t('Close tab'), tab.title, t)}
            type="close"
            danger
            // On a close, the row below moves up under the pointer: a second click would close it too.
            onClick={onFirstClickOnly(() => onCloseTab(tab))}
          />
        </div>
      </div>
    );
  }

  // A row of the `tabs` list (KAN-280 Part E): one tab, or both halves of a split, named by the first (KAN-486). A search can draw a half alone: it carries out only, and liveTabCarryOut finds its other half.
  const renderTabRow = (tabId: string, grouped: boolean) => {
    const tab = tabsById.get(tabId);
    if (!tab) return null;
    const partner = splitPartners.get(tab.id);
    return (
      <DraggableRow key={tabId} scope={OPEN_TABS_SCOPE} rowId={tabId}>
        {renderTab(tab, grouped, tabId)}
        {partner && renderTab(partner, grouped, tabId)}
      </DraggableRow>
    );
  };

  return (
    // KAN-280 Part F (D3 A). The whole block is the windows list's row, picked up by its header's handle.
    <DraggableRow scope={OPEN_WINDOWS_SCOPE} rowId={String(openWindow.id)}>
      {/* data-drop-window-id: the whole block is what the drag engine
      hit-tests for "this window" (KAN-132), header and a folded window
      included. Its shift is published back so that hit test can subtract it,
      and is not eased, as in WindowEntryContainer (KAN-184). */}
      <div
        css={containerStyle}
        data-open-window-id={openWindow.id}
        // KAN-1030. The tour's drag arrow aims at another window first.
        data-this-window={openWindow.isThisWindow ? '' : undefined}
        // KAN-892 D. A saved window lands only in a window of its kind.
        data-window-incognito={openWindow.incognito ? '' : undefined}
        data-drop-window-id={windowKey}
        data-window-shift={windowShift || undefined}
        style={{
          transform: windowShift ? `translateY(${windowShift}px)` : undefined,
        }}
      >
        <div
          css={parentStyle}
          // The e2e specs find a window's row by this.
          data-window-row
          data-drag-handle-row=""
          {...windowMenu.rowProps(String(openWindow.id))}
          onMouseEnter={() => setIsParentHovered(true)}
          onMouseLeave={() => setIsParentHovered(false)}
          onPointerEnter={measureTagsUnder('[data-row-actions]')}
          onFocus={measureTagsUnder('[data-row-actions]')}
        >
          <div css={parentLeftStyle}>
            <Icon
              tooltipText={isOpen ? t('Collapse') : t('Expand')}
              // Names its window, as the tab rows name their tab, so N windows
              // are not N identical "Collapse" buttons (KAN-280).
              ariaLabel={formatActionOnItem(
                isOpen ? t('Collapse') : t('Expand'),
                title,
                t
              )}
              ariaExpanded={isOpen}
              type={isOpen ? 'expand_less' : 'expand_more'}
              // KAN-757. Turns over on a fold change rather than swapping glyphs.
              renderGlyph={(glyphCss) => (
                <ChevronGlyph open={isOpen} glyphCss={glyphCss} />
              )}
              onClick={onToggle}
            />
            {goesToWindow ? (
              <ClickableRow
                ariaLabel={formatActionOnItem(t('Go to window'), title, t)}
                tooltipText={t('Go to window')}
                // Chrome rejects when the window closed after this row was
                // drawn. There is nothing to go to, and the next read drops
                // the row. Nothing runs after the focus (O15).
                onClick={() =>
                  void focusOpenWindow(openWindow.id).catch(() => undefined)
                }
                style={windowHeaderStyle}
                rowStop
              >
                {windowHeader}
              </ClickableRow>
            ) : (
              <div css={css(windowHeaderStyle)}>{windowHeader}</div>
            )}
          </div>
          {offersWindowActions && (
            <div data-row-actions css={parentRightStyle}>
              {!isSavedSearching && (
                <RowTextButton
                  // KAN-780. Saves this one window: Save current window's glyph.
                  iconType={SAVE_OF['current-window'].icon}
                  text={t('Save')}
                  tooltipText={t('Save window as a session')}
                  ariaLabel={formatActionOnItem(
                    t('Save window as a session'),
                    title,
                    t
                  )}
                  onClick={onSaveWindow}
                />
              )}
              <OverflowMenu
                ariaLabel={formatActionOnItem(t('More actions'), title, t)}
                onOpenChange={setIsWindowMenuOpen}
                items={windowMenuItems}
              />
            </div>
          )}
        </div>
        {isOpen && (
          // markRowContainer: this box holds one window's worth of the
          // pane-wide lists, so no row's footprint is measured on it (KAN-132).
          <div css={childrenContainerStyle} ref={markRowContainer}>
            {items.map((item, itemIndex) => {
              // A loose tab is one row of each list: the `items` list, where a
              // group is one row too, and the `tabs` list inside it.
              if (item.kind === 'tab') {
                return (
                  <DraggableRow
                    key={itemIdOf(item)}
                    scope={OPEN_ITEMS_SCOPE}
                    rowId={itemIdOf(item)}
                  >
                    {renderTabRow(item.tab.tabId, false)}
                  </DraggableRow>
                );
              }
              // Already a TabGroupColor on the way in; the partition hands it
              // back as the saved shape's string, so it is narrowed again.
              const color = sanitizeTabGroupColor(item.group.color);
              const groupTitle = titleOf(item.group);
              const groupName = groupTitle || t('Unnamed group');
              // KAN-708. Held: the right-click menu is open, and the header fills. Engaged: that or the ⋮ open, and the strip shows.
              const groupHeld = groupMenu.heldId === item.group.groupId;
              // KAN-797. Where its right-click offers Go to: no search held, and not while its name is being edited.
              const groupClickGoes =
                offersWindowActions && editingGroupId !== item.group.groupId;
              const groupEngaged =
                openMenuGroupId === item.group.groupId || groupHeld;
              const groupFolded = isGroupFolded(item.group);
              return (
                // The saved band, at rest (KAN-280: a live grouped tab sits
                // exactly where a saved one does). Copied, not shared, for the
                // reason the styles above are:
                // (line numbers as of the copy; the names are what to search)
                //   band        the role="group" band's css in
                //               WindowEntryContainer.tsx (945-966)
                //   strip       bandStyle in GroupColorPicker.tsx (101-125)
                //   column      the band's flex: 1 column in
                //               WindowEntryContainer.tsx (1073-1077)
                //   title row   the data-group-drag-handle row and its
                //               ClickableRow style (1098-1120, 1218)
                //   title label groupTitleLabel in
                //               WindowEntryContainer.tsx (516-522)
                // With the drag rules too (KAN-280 Part E): the band is the
                // `items` list's row for its group, and its frame follows a tab
                // drag through GroupFrameFollower, as a saved band's does. The
                // strip and title are the saved band's controls (KAN-568).
                <DraggableRow
                  key={itemIdOf(item)}
                  scope={OPEN_ITEMS_SCOPE}
                  rowId={itemIdOf(item)}
                >
                  <div
                    data-band-id={item.group.groupId}
                    role="group"
                    aria-label={groupName}
                    data-after-group={
                      itemIndex > 0 && items[itemIndex - 1].kind === 'group'
                        ? ''
                        : undefined
                    }
                    data-before-group={
                      items[itemIndex + 1]?.kind === 'group' ? '' : undefined
                    }
                    // KAN-822. Folded as drawn: Chrome's collapse, or the search's own (D6).
                    data-group-folded={groupFolded ? '' : undefined}
                    css={css`
                      display: flex;
                      align-items: stretch;
                      margin: ${BAND_MARGIN_PX}px 0;
                      &[data-after-group] {
                        margin-top: ${ADJACENT_GROUP_GAP_PX}px;
                      }
                      /* KAN-186: the held group paints its row's hover fill,
                       so its strip's margin is no window onto the rows it
                       passes over. */
                      [data-drag-held] & {
                        background-color: ${COLORS.HOVER_COLOR};
                      }
                      /* KAN-169: a drop that empties this group fades its
                       title row and strip as the rows below close up. */
                      &[data-drag-removed] [data-group-drag-handle],
                      &[data-drag-removed] [data-group-color-strip] {
                        opacity: 0;
                        transition: opacity ${DURATION.MOVE} ease;
                      }
                      /* KAN-164: a tab released here joins this group, which
                       answers in its own colour. */
                      &[data-drop-target] {
                        ${DROP_TARGET_TINT}
                      }
                    `}
                  >
                    <GroupFrameFollower
                      groupId={item.group.groupId}
                      scope={OPEN_TABS_SCOPE}
                    />
                    {/* KAN-568. The saved band's picker: Chrome's group, so the next read shows the colour. */}
                    <GroupColorPicker
                      color={color}
                      ariaLabel={formatActionOnItem(
                        t('Change group color'),
                        groupName,
                        t
                      )}
                      onSelect={(picked) =>
                        void updateLiveGroup(Number(item.group.groupId), {
                          color: picked,
                        })
                      }
                    />
                    <div
                      css={css`
                        flex: 1;
                        min-width: 0;
                      `}
                    >
                      {/* data-group-drag-handle: a group is held by this row
                      (KAN-160). data-fixed-row-id: drawn in the tab list
                      but not one of its rows (KAN-166); it glides with the
                      rows (KAN-165). Fills on hover as the saved row does. */}
                      <div
                        data-group-drag-handle
                        data-drag-handle-row=""
                        data-fixed-row-id={item.group.groupId}
                        data-click-goes={groupClickGoes ? '' : undefined}
                        {...groupMenu.rowProps(item.group.groupId)}
                        // KAN-797. A click on the row's own space goes to the group, as its right-click's Go to; the name, the field and the strip keep their clicks.
                        onClick={
                          groupClickGoes
                            ? (e) => {
                                if (
                                  e.target instanceof Element &&
                                  e.target.closest(
                                    'button, input, [role="menu"]'
                                  ) !== null
                                )
                                  return;
                                void goToGroup(Number(item.group.groupId));
                              }
                            : undefined
                        }
                        css={css`
                          position: relative;
                          ${groupClickGoes ? 'cursor: pointer;' : ''}
                          ${
                            groupHeld
                              ? `background-color: ${COLORS.HOVER_COLOR};`
                              : ''
                          }
                          display: flex;
                          align-items: center;
                          min-height: 32px;
                          /* KAN-721. Indented: the fill starts with the row, in line with the band; its end sits 4px in at 8, and the tag ends where it did. */
                          ${rowHighlightCss({ fillFromRowStart: true })}
                          & > :has(> [data-row-tag]) {
                            ${ROW_PULL_END}
                          }
                          transition: transform ${DURATION.MOVE} ease;
                          /* Keyboard focus only (KAN-636), in its own rule beside :hover (KAN-94). */
                          /* KAN-815. Not under a carry: the landing slot says where it goes. */
                          html:not([data-carrying]) &:hover {
                            background-color: ${COLORS.HOVER_COLOR};
                          }
                          ${whileKeyNav('&:has(:focus-visible)')} {
                            background-color: ${COLORS.HOVER_COLOR};
                          }
                          /* The mask lands with the fill; only the controls ease (KAN-100), as the saved band's. */
                          &:hover .group-actions {
                            ${groupActionsShown}
                          }
                          ${whileKeyNav('&:has(:focus-visible) .group-actions')} {
                            ${groupActionsShown}
                          }
                          /* KAN-1072. Held on its body, the row presses, strip and all. */
                          ${rowPressCss(COLORS, HEADER_HELD)}
                          /* KAN-1073. Focused on its title, the row rings too. */
                          ${rowFocusCss(COLORS)}
                          /* KAN-723. Each reveal also hides the tags its strip would cover. A search removes the strip. */
                          ${
                            offersWindowActions
                              ? `&:hover { ${HIDE_TAGS_UNDER_STRIP} }
                                 ${whileKeyNav('&:has(:focus-visible)')} { ${HIDE_TAGS_UNDER_STRIP} }`
                              : ''
                          }
                          ${groupEngaged ? HIDE_TAGS_UNDER_STRIP : ''}
                        `}
                        onPointerEnter={measureTagsUnder('.group-actions')}
                        onFocus={measureTagsUnder('.group-actions')}
                      >
                        {/* KAN-822. The window row's chevron, in the tab rows' icon column; stopped so it never goes to the group (KAN-797). */}
                        <Icon
                          tooltipText={
                            groupFolded ? t('Expand') : t('Collapse')
                          }
                          ariaLabel={formatActionOnItem(
                            groupFolded ? t('Expand') : t('Collapse'),
                            groupName,
                            t
                          )}
                          ariaExpanded={!groupFolded}
                          style={GROUP_CHEVRON_BOX_STYLE}
                          type={groupFolded ? 'expand_more' : 'expand_less'}
                          renderGlyph={(glyphCss) => (
                            <ChevronGlyph
                              open={!groupFolded}
                              glyphCss={glyphCss}
                            />
                          )}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleGroupFold(item.group);
                          }}
                        />
                        <DragHandle
                          scope={OPEN_ITEMS_SCOPE}
                          rowId={itemIdOf(item)}
                          left="-40px"
                          outsideRow
                        />
                        {editingGroupId === item.group.groupId ? (
                          <>
                            {/* KAN-822. The ring hugs the field, leaving the chevron outside it, as the saved band's does. */}
                            <div
                              css={css`
                                display: flex;
                                align-self: stretch;
                                flex: 1;
                                min-width: 0;
                                ${focusRingOverTickCss(
                                  COLORS,
                                  '&:has(> input:focus-visible)'
                                )}
                              `}
                            >
                              <input
                                value={groupDraft}
                                aria-label={formatActionOnItem(
                                  t('Rename group'),
                                  groupName,
                                  t
                                )}
                                onBlur={() => commitGroupRename(item.group)}
                                onChange={(e) => setGroupDraft(e.target.value)}
                                placeholder={t('Name this group')}
                                onKeyDown={(e) =>
                                  renameKeyDown(
                                    e,
                                    () => commitGroupRenameToTitle(item.group),
                                    () => {
                                      titleFocus.ask(item.group.groupId);
                                      cancelGroupRename();
                                    }
                                  )
                                }
                                autoFocus
                                css={css`
                                  color: ${COLORS.TEXT_COLOR};
                                  background-color: ${COLORS.PRIMARY_COLOR};
                                  border: 1px solid
                                    ${COLORS.CONTROL_BORDER_COLOR};
                                  ${corners(RADIUS.CONTROL)}
                                  display: flex;
                                  align-items: center;
                                  font-family: ${FONT_FAMILY};
                                  font-size: ${GROUP_TITLE_SIZE};
                                  padding-left: 8px;
                                  align-self: stretch;
                                  width: 100%;
                                  min-width: 0;
                                  &:focus {
                                    outline: none;
                                  }
                                  ${placeholderStyle(COLORS.PLACEHOLDER_COLOR)}
                                `}
                              />
                            </div>
                            {/* preventDefault keeps focus in the input, so onClick is the one commit path. */}
                            <span
                              css={css`
                                position: absolute;
                                top: 50%;
                                /* KAN-721. The field ends with the fill, 4px in; the tick ends it there. */
                                right: 0;
                                transform: translateY(-50%);
                                display: flex;
                                align-items: center;
                                z-index: 1;
                              `}
                              onMouseDown={(e) => e.preventDefault()}
                            >
                              <Icon
                                tooltipText={t('Save changes')}
                                ariaLabel={t('Save changes')}
                                type="done"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  commitGroupRenameToTitle(item.group);
                                }}
                              />
                            </span>
                          </>
                        ) : (
                          // Shrunk to its text, as the saved title is, so the rest of the row is only a drag handle.
                          // The ghost reaches 4px past the text without padding, as the saved band's (KAN-631, D10).
                          <ClickableRow
                            ariaLabel={formatActionOnItem(
                              t('Rename group'),
                              groupName,
                              t
                            )}
                            onClick={() => startEditingGroup(item.group)}
                            // KAN-825. Seen when cut off, as the saved group title's.
                            tooltipText={groupName}
                            announceTooltip={false}
                            buttonRef={titleFocus.refFor(item.group.groupId)}
                            rowStop
                            style={
                              'display: flex; align-items: center; align-self: stretch; min-width: 0; box-sizing: border-box; flex: 0 1 auto; max-width: 100%;' +
                              renameOnClickStyle(COLORS, COLORS.HOVER_COLOR) +
                              '&::before { right: -4px; }'
                            }
                          >
                            <NormalLabel
                              value={groupName}
                              color={
                                groupTitle
                                  ? COLORS.LABEL_L2_COLOR
                                  : COLORS.LABEL_L3_COLOR
                              }
                              size={GROUP_TITLE_SIZE}
                              style={`padding-left: 4px;${
                                groupTitle ? '' : ' font-style: italic;'
                              }`}
                            />
                          </ClickableRow>
                        )}
                        {editingGroupId !== item.group.groupId && (
                          // KAN-720. The rename input takes the title's place, so the count steps aside; 9px clears the row's edge.
                          <span
                            css={css`
                              display: flex;
                              flex-shrink: 0;
                              padding-right: 9px;
                            `}
                          >
                            <RowTag
                              // Tabs drawn, not rows: a split inside counts twice (KAN-486).
                              value={formatTabCount(
                                drawnTabs.filter(
                                  (tab) =>
                                    String(tab.groupId) === item.group.groupId
                                ).length,
                                t
                              )}
                            />
                          </span>
                        )}
                        {editingGroupId !== item.group.groupId &&
                          offersWindowActions && (
                            // data-row-actions: hidden while any drag is in flight (KAN-135); it covers the end of a long name.
                            <div
                              data-row-actions
                              className="group-actions"
                              css={css`
                                position: absolute;
                                top: 50%;
                                right: 0;
                                transform: translateY(-50%);
                                ${rowEndCorners()}
                                display: flex;
                                align-items: center;
                                /* A stacking context (transform): lifted, so its open menu paints over the rows below. */
                                z-index: ${groupEngaged ? 3 : 1};
                                background-color: ${
                                  groupEngaged
                                    ? COLORS.HOVER_COLOR
                                    : 'transparent'
                                };
                                & > * {
                                  opacity: ${groupEngaged ? 1 : 0};
                                  transition: opacity ${DURATION.COLOR} ease-out;
                                }
                              `}
                            >
                              {!isSavedSearching && (
                                <RowTextButton
                                  iconType="group_add"
                                  text={t('Save')}
                                  tooltipText={t('Save group as a session')}
                                  ariaLabel={formatActionOnItem(
                                    t('Save group as a session'),
                                    groupName,
                                    t
                                  )}
                                  onClick={() =>
                                    onSaveGroup(Number(item.group.groupId))
                                  }
                                />
                              )}
                              <OverflowMenu
                                ariaLabel={formatActionOnItem(
                                  t('More actions'),
                                  groupName,
                                  t
                                )}
                                onOpenChange={(open) =>
                                  setOpenMenuGroupId((prev) =>
                                    open
                                      ? item.group.groupId
                                      : prev === item.group.groupId
                                        ? null
                                        : prev
                                  )
                                }
                                items={openGroupMenuItems(item.group.groupId)}
                                colorRow={openGroupColorRow(item.group.groupId)}
                              />
                            </div>
                          )}
                      </div>
                      {/* data-group-tabs: the held group folds to its title
                      row (App.css, KAN-160). The zero-height marker is the
                      group's tail in the drawn list (KAN-175). */}
                      {/* KAN-822. Folded: no member rows and no tail, not hidden ones (zero rects break the drag index). */}
                      {!groupFolded && (
                        <div data-group-tabs>
                          {item.tabs.map((tab) =>
                            renderTabRow(tab.tabId, true)
                          )}
                          <div
                            aria-hidden="true"
                            data-fixed-row-id={`${item.group.groupId}:tail`}
                            css={css`
                              height: 0;
                            `}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </DraggableRow>
              );
            })}
          </div>
        )}
        {/* KAN-708. Outside every row that carries a menu's handlers (R1). */}
        {windowMenu.menu}
        {groupMenu.menu}
        {tabMenu.menu}
      </div>
    </DraggableRow>
  );
}
