import React, { useId, useMemo, useRef, useState } from 'react';

import { useDispatch, useSelector } from 'react-redux';

import { css } from '@emotion/react';

import ChevronGlyph from '../../common/ChevronGlyph';
import { GROUP_CHEVRON_BOX_STYLE } from '../../common/groupChevronBox';
import ClickableRow from '../../common/ClickableRow';
import {
  focusRingOverTickCss,
  rowFocusCss,
  whileKeyNav,
} from '../../common/focusRing';
import { renameOnClickStyle } from '../../common/renameOnClickStyle';
import { DropBoxLabel } from '../../common/dropBox';
import { dropBoxStyle } from '../../common/dropBoxStyle';
import Icon from '../../common/Icon';
import { RowMarkIcon, RowMarkSlot } from '../../common/RowMarks';
import OverflowMenu from '../../common/OverflowMenu';
import type { MenuColorRow, OverflowMenuItem } from '../../common/MenuPanel';
import { useRowContextMenu } from '../../common/rowMenu/useRowContextMenu';
import GroupColorPicker from '../../common/GroupColorPicker';
import { NormalLabel } from '../../common/Label';
import { useFontFamily } from '../../../hooks/useFontFamily';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { useSavedSearch } from '../../../hooks/useSavedSearch';
import { useIsOpenBlockedByTour } from '../../../hooks/useIsOpenBlockedByTour';
import { selectSkipsTabsAlreadyOpen } from '../../../redux/slices/settingsDataStateSlice';
import type { OpenSavedWindowsIn } from '../../../redux/slices/settingsDataStateSlice';
import {
  openWayIcon,
  savedWindowOpenWays,
  windowOpenLabelKey,
} from '../openWhere';
import { useThisWindowKind } from '../useThisWindowKind';
import { effectiveIncognito } from '../../../utils/functions/openIntoWindow';
import { useMacKeys } from '../../../hooks/useIsMac';
import { useOpenCopyAddresses, useOpenGroupKeys } from './openCopies';
import {
  hasOpenGroup,
  openGroupBesideActive,
  switchToOpenGroup,
} from '../../../utils/functions/openSavedGroup';
import type { SavedGroupContent } from '../../../utils/functions/openSavedGroup';
import {
  opensInBackground,
  hasOpenCopy,
  switchToOpenCopy,
} from '../../../utils/functions/openSavedTab';
import { AppDispatch, RootState } from '../../../redux/store';
import type { CarriedPick } from '../../../redux/carriedItem';
import { openSavedInNewWindow } from '../../../redux/openSavedInNewWindow';
import {
  resolveTabUrl,
  resolveFaviconUrl,
  formatTabCount,
  formatActionOnItem,
} from '../../../utils/functions/local';
import { RowTag } from '../../common/RowTag';
import {
  HIDE_TAGS_UNDER_STRIP,
  markTagsUnderStrip,
} from '../../common/tagsUnderStrip';
import { visuallyHiddenStyle } from '../../../styles/visuallyHidden';
import { NON_INTERACTIVE_ICON_STYLE } from '../../../utils/constants/common';
import { copyLinkItem } from '../../common/rowMenu/copyLinkItem';
import { copyAllLinksItem } from '../../common/rowMenu/copyAllLinksItem';
import { withoutRename } from '../../common/rowMenu/withoutRename';
import { copyScopeLinks } from '../../../utils/functions/copySessionLinks';
import {
  groupLinkScope,
  windowLinkScope,
} from '../../../utils/functions/sessionExportHtml';
import {
  deleteTab,
  renameSavedTab,
  tabData,
  updateChromeTabGroupTitle,
  addCurrTabToChromeGroup,
  ungroupSavedGroup,
  deleteChromeTabGroup,
  updateChromeTabGroupColor,
  setChromeTabGroupCollapsed,
  removeDuplicateTabs,
  replaceWindowWithCurrentWindow,
  sortGroupTabsBySite,
  sortTabsBySite,
  sortWindowGroupsByName,
  endSavedSplit,
} from '../../../redux/slices/tabContainerDataStateSlice';
import {
  isSavedGroupSortedBySite,
  isSavedWindowSortedBySite,
} from '../../../utils/functions/sortBySite';
import { isSavedWindowGroupsSortedByName } from '../../../utils/functions/sortGroupsByName';
import { countDuplicateTabs } from '../../../utils/functions/duplicateTabs';
import {
  collapsedWindowIdsOf,
  toggleWindowCollapse,
} from '../../../redux/slices/globalStateSlice';
import { useTranslation } from 'react-i18next';
import {
  partitionTabsIntoItems,
  itemIdOf,
} from '../../../utils/functions/tabGroups';
import type {
  chromeTabGroupData,
  GroupRun,
} from '../../../utils/functions/tabGroups';
import { savedSplitPartners } from '../../../utils/functions/splitPartners';
import { savedFollowerIds } from '../../../utils/functions/savedPairs';
import {
  openPairBesideActive,
  pairClickSwitches,
  switchToOpenPair,
} from '../../../utils/functions/openSavedPair';
import { isTabKeeperPage, toStoredTab } from '../../../utils/functions/capture';
import { useCanAddCurrentTab } from '../../../hooks/useCanAddCurrentTab';
import { useCanReplaceWithCurrentWindow } from '../../../hooks/useCanReplaceWithCurrentWindow';

import { DraggableRow } from './rowDrag/RowDragArea';
import { DragHandle, DragHandleSwap } from './rowDrag/DragHandle';
import { markRowContainer } from './rowDrag/dropRules';
import { useDragState } from './rowDrag/dragContext';
import { GroupFrameFollower } from './rowDrag/GroupFrameFollower';
import { ADJACENT_GROUP_GAP_PX, BAND_MARGIN_PX } from './bandSpacing';
import { DROP_TARGET_TINT } from './bandTint';
import { useIsSpringOpen } from '../../../redux/springOpenWindows';
import { springSweepStyle } from '../../common/springOpen';
import { NEW_LAST_WINDOW } from './newWindowTarget';
import RowOpenButton from './RowOpenButton';
import { CONTROL, DURATION, RADIUS, TYPE } from '../../../styles/scale';
import { placeholderStyle } from '../../../styles/placeholder';
import { windowLabel } from '../../../utils/functions/windowLabel';
import { renameKeyDown } from '../../../utils/functions/renameKeyDown';
import { useFocusOnRemount } from '../../../hooks/useFocusOnRemount';
import {
  addressTooltip,
  customTitleFrom,
  shownTitle,
} from '../../../utils/functions/tabTitle';
import { corners } from '../../../styles/corners';
import {
  ROW_PULL,
  ROW_PULL_END,
  ROW_PULL_START,
  rowEndCorners,
  rowHighlightCss,
} from '../../../styles/rowHighlight';
import { HEADER_HELD, TAB_HELD, rowPressCss } from '../../../styles/rowPress';
import { useNativeMouseLeave } from '../../../hooks/useNativeMouseLeave';
import {
  cutLayoutGlides,
  panes,
  prepareLayoutGlide,
} from '../../common/layoutGlide';
import { bandTitleRow, prepareAddLanding } from './addLanding';

/**
 * The Chrome group title, and the editor that replaces it (KAN-205).
 *
 * The one value in the popup deliberately BETWEEN two steps of the type scale,
 * and the reason is kept rather than inherited: the window title and the tab
 * titles are both TYPE.BODY, so a group at BODY reads as prominent as the
 * window holding it, and at TYPE.SECONDARY it is smaller than the tabs it
 * contains and reads as a caption. Compared in a browser before choosing.
 *
 * One constant rather than the same literal twice, because the label and its
 * editor drifting apart is exactly what chromeGroupRename's "the editor matches
 * the label it replaces" test caught the moment they did.
 */
const GROUP_TITLE_SIZE = '0.85rem';

interface WindowEntryContainerProps {
  // KAN-486. The trailing block's phantom stands for a split pair.
  carriesPair?: boolean;
  title: string;
  // Its place in the session, as TabGroupDetailsContainer numbers it (D1).
  number: number;
  tabs: tabData[];
  chromeTabGroups?: chromeTabGroupData[];
  tabGroupId: string;
  windowId: string;
  // KAN-460 Part 3. Saved from an incognito window.
  incognito?: true;
  // KAN-892. `where` is the ⋮ menu's other way; absent, Open saved windows decides.
  onOpenWindow: (where?: OpenSavedWindowsIn) => void;
  onUpdateWindowGroupTitle: (newTitle: string) => void;
  onAddCurrTabToWindowClick: () => void;
  onDeleteClick: () => void;
}

const WindowEntryContainer: React.FC<WindowEntryContainerProps> = ({
  title,
  number,
  tabs,
  chromeTabGroups,
  tabGroupId,
  windowId,
  incognito,
  carriesPair = false,
  onOpenWindow,
  onUpdateWindowGroupTitle,
  onAddCurrTabToWindowClick,
  onDeleteClick,
}) => {
  // How far this window's block moves to make room for a row landing in
  // another one (KAN-184). BOTH lists are asked because either can carry a row
  // across windows -- a tab in the `tabs` list, a whole group in `items` -- and
  // only one of them is ever dragging.
  const tabDrag = useDragState('tabs');
  const itemDrag = useDragState('items');
  const windowShift =
    (tabDrag?.windowShifts[windowId] ?? 0) ||
    (itemDrag?.windowShifts[windowId] ?? 0);

  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t, i18n } = useTranslation();
  const label = windowLabel(title, t('WindowNumbered', { number }));
  // A label the user did not choose is muted.
  const labelColor = label.named ? COLORS.TEXT_COLOR : COLORS.LABEL_L2_COLOR;

  const dispatch: AppDispatch = useDispatch();
  const canAddCurrentTab = useCanAddCurrentTab();
  const canReplaceWithCurrentWindow = useCanReplaceWithCurrentWindow();

  // KAN-206. Whether this window is folded shut, read from the store rather
  // than held here. It moved because the session header's "collapse all" has to
  // reach it, and that control is this component's SIBLING -- both hang off
  // RightPane -- so there was no prop path to it.
  //
  // DERIVED, not state, which is why there is no setter beside it: the truth is
  // one entry in globalState and this is a reading of it. The old name
  // `windowOpenState` described a thing this component owned, and it no longer
  // owns it.
  //
  // The selector returns a boolean deliberately. collapsedWindowIdsOf answers
  // with a fresh [] for a session that owns no set, and returning that array
  // straight from useSelector would be a new reference on every render.
  const isOpenInStore = useSelector(
    (state: RootState) =>
      !collapsedWindowIdsOf(
        state.globalState.collapsedWindows,
        tabGroupId
      ).includes(windowId)
  );
  // KAN-379. A window a drag opened is drawn open, with the stored fold intact.
  const isSpringOpened = useIsSpringOpen(windowId);
  const isWindowOpen = isOpenInStore || isSpringOpened;
  // KAN-413. Opens on the tour's own sample wait for it; drag, rename and fold do not.
  const isOpenBlocked = useIsOpenBlockedByTour(tabGroupId);
  // As the Mac Ctrl-click guard reads it: false until Chrome says Mac.
  const isMac = useMacKeys();
  const openAddresses = useOpenCopyAddresses();
  const openGroups = useOpenGroupKeys();
  const openBlockedBecause = isOpenBlocked
    ? t('Open works after the tour')
    : null;
  // KAN-892. Where Open goes; the menus offer the other way.
  const openSavedWindowsIn = useSelector(
    (state: RootState) => state.settingsDataState.openSavedWindowsIn
  );
  const thisWindow = useThisWindowKind();
  const openWays = savedWindowOpenWays(
    openSavedWindowsIn,
    thisWindow !== null &&
      effectiveIncognito(incognito, thisWindow.incognitoAllowed) !==
        thisWindow.incognito
  );
  const openLabel = t(windowOpenLabelKey(openWays.open));
  const otherOpenWay = openWays.other;
  const [newTitle, setNewTitle] = useState(title);
  const [isEditing, setIsEditing] = useState(false);
  // Set by Esc, so a blur dispatched before the editor unmounts cannot commit (D13).
  const renameCancelled = useRef(false);
  const [isParentHovered, setIsParentHovered] = useState(false);
  // KAN-724. Native: React builds onMouseLeave from mouseout, which a rename field gone from under the pointer never sends.
  const headerRow = useRef<HTMLDivElement>(null);
  // Which Chrome group is being renamed, by its capture-time uuid -- not a
  // boolean, because one window can hold several groups and a boolean would
  // put every one of them into edit mode at once.
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupDraft, setGroupDraft] = useState('');
  // The group field's Esc, read by its blur as renameCancelled is (D13).
  const groupRenameCancelled = useRef(false);
  // KAN-824. The saved tab being renamed, and its draft (KAN-51).
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [tabDraft, setTabDraft] = useState('');
  // Set once Enter, Esc, the tick or a blur ends the rename, so the next of them does nothing (D13).
  const tabRenameEnded = useRef(false);
  // Enter, Esc and the tick end a window or group rename on its title button (KAN-400); a blur leaves focus where it went.
  const titleFocus = useFocusOnRemount();
  // Which group's overflow menu is open, so its action strip can outrank its
  // siblings. Every strip is a stacking context of its own (transform), so
  // equal z-indexes leave DOM order deciding -- and a LOWER group's strip then
  // painted over an open menu belonging to the group above it.
  const [openMenuGroupId, setOpenMenuGroupId] = useState<string | null>(null);
  // The same, for the window's own menu (KAN-616).
  const [isWindowMenuOpen, setIsWindowMenuOpen] = useState(false);
  // KAN-616. Counted as the reducer counts, so the label promises what Remove does.
  const here = { windows: [{ windowId, tabs }] };
  const windowDuplicates = countDuplicateTabs(here, { windowId });
  const [hoveredTabId, setHoveredTabId] = useState<string | null>(null);

  // KAN-131. `tabs` here is whatever the pane handed down, and under a live
  // search that is a SUBSET of the stored window -- filterTabGroups narrows a
  // window's tabs, not just which windows are shown. A drag reports an index
  // into the rows on screen and moveTabInternal applies it to the stored
  // array, so in a narrowed list the tab lands somewhere the user never
  // pointed at, silently, and the session is dirtied for a cloud write.
  // The gate is searching (KAN-385).
  const { isSearching } = useSavedSearch();

  // Gates rendering on the LIVE permission, not on whether the data is
  // present. A session synced from a device that had the permission still
  // carries chromeTabGroups on a device that never granted it, and
  // applyTabGroups silently no-ops in that case (it feature-detects
  // chrome.tabGroups and returns without restoring the grouping) -- so
  // showing coloured bands here would promise a grouping restore will not
  // keep. Falling back to the flat, ungrouped rendering is honest about
  // what the pane can actually do; the individual tabs still render either
  // way, only the grouping UI disappears.
  const hasTabGroupsPermission = useSelector(
    (state: RootState) => state.globalState.hasTabGroupsPermission
  );
  const skipsTabsAlreadyOpen = useSelector(selectSkipsTabsAlreadyOpen);
  const copyLinksLayout = useSelector(
    (state: RootState) => state.settingsDataState.copyLinksLayout
  );

  // The window's top-level rows as drawn: each loose tab, and each group as
  // one item (KAN-160). useGroupDrop builds this window's stretch of the
  // pane-wide items list with the same function, and moveChromeGroupInternal
  // rebuilds it with the same function again (KAN-131: an index is only valid
  // in the list that produced it).
  const items = useMemo(
    () =>
      partitionTabsIntoItems(
        tabs,
        hasTabGroupsPermission ? chromeTabGroups : undefined
      ),
    [tabs, chromeTabGroups, hasTabGroupsPermission]
  );
  // KAN-361/366. The trailing block (NEW_LAST_WINDOW); described where it is styled.
  const isTrailingBlock = windowId === NEW_LAST_WINDOW;
  useNativeMouseLeave(
    (element) => element === headerRow.current,
    () => setIsParentHovered(false)
  );
  useNativeMouseLeave(
    (element) => element.hasAttribute('data-saved-tab-row'),
    // The next row's enter lands first, so a leave clears only its own row.
    (row) => {
      const left = row.getAttribute('data-saved-tab-row');
      setHoveredTabId((hovered) => (hovered === left ? null : hovered));
    }
  );

  // What a group is called on screen. An untitled group has no name, so it
  // borrows the string that already named it for assistive tech -- present
  // and translated in all ten locales since KAN-11.
  const groupDisplayName = (group: chromeTabGroupData) =>
    group.title || t('Unnamed group');

  // WCAG 2.5.3, same shape as the tab rows: the accessible name contains the
  // visible title, and says what the control actually does now.
  const groupDuplicateItem = (groupId: string): OverflowMenuItem[] => {
    const count = countDuplicateTabs(here, { windowId, groupId });
    return count > 0
      ? [
          {
            key: 'duplicates',
            label: t('RemoveDuplicateTabs', { count }),
            icon: 'stack_off',
            onSelect: () =>
              void dispatch(
                removeDuplicateTabs({
                  tabGroupId,
                  within: { windowId, groupId },
                })
              ),
          },
        ]
      : [];
  };

  // KAN-923. The menu has no dimmed item, so the tour leaves it out, as a saved tab's Open.
  const newWindowRow = (pick: CarriedPick): OverflowMenuItem[] =>
    isOpenBlocked
      ? []
      : [
          {
            key: 'openNewWindow',
            label: t('Open in new window'),
            icon: openWayIcon('new-window'),
            onSelect: () =>
              dispatch(openSavedInNewWindow(tabGroupId, pick, t('Go to URL'))),
          },
        ];

  // KAN-708. The window's items: the one source for its ⋮ and its right-click menu.
  const savedWindowMenuItems: OverflowMenuItem[] = [
    // KAN-892. First under the buttons. The menu has no dimmed item, so the tour leaves it out, as a saved tab's Open.
    ...(isOpenBlocked || otherOpenWay === null
      ? []
      : [
          {
            key: 'openOtherWay',
            label: t(windowOpenLabelKey(otherOpenWay)),
            icon: openWayIcon(otherOpenWay),
            onSelect: () => onOpenWindow(otherOpenWay),
          },
        ]),
    // KAN-783. First, as on a session: the one item that changes nothing.
    copyAllLinksItem(
      () =>
        copyScopeLinks(
          windowLinkScope(label.text, { tabs, chromeTabGroups }),
          t,
          copyLinksLayout
        ),
      { t, dispatch }
    ),
    // KAN-805. Right after Copy all links; the right-click draws it in its top row instead.
    {
      key: 'rename',
      label: t('Rename window'),
      icon: 'edit',
      onSelect: () => startEditing(),
    },
    // KAN-866. After Rename; only while the current window has a tab to take.
    ...(canReplaceWithCurrentWindow
      ? [
          {
            key: 'replaceWithCurrentWindow',
            label: t('Replace with current window'),
            icon: 'browser_updated' as const,
            onSelect: () =>
              void dispatch(
                replaceWindowWithCurrentWindow({ tabGroupId, windowId })
              ),
          },
        ]
      : []),
    // Only while sorting would change the order.
    ...(isSavedWindowSortedBySite({ tabs })
      ? []
      : [
          {
            key: 'sortBySite',
            label: t('Sort tabs by site'),
            icon: 'sort' as const,
            onSelect: () =>
              void dispatch(sortTabsBySite({ tabGroupId, windowId })),
          },
        ]),
    // KAN-746 Part 2. Only while groups are drawn and two or more are out of name order.
    ...(hasTabGroupsPermission &&
    !isSavedWindowGroupsSortedByName({ tabs, chromeTabGroups }, i18n.language)
      ? [
          {
            key: 'sortGroupsByName',
            label: t('Sort groups by name'),
            icon: 'sort_by_alpha' as const,
            onSelect: () =>
              void dispatch(
                sortWindowGroupsByName({
                  tabGroupId,
                  windowId,
                  locale: i18n.language,
                })
              ),
          },
        ]
      : []),
    // Only while there is one to remove, as in the session menu.
    ...(windowDuplicates > 0
      ? [
          {
            key: 'duplicates',
            label: t('RemoveDuplicateTabs', { count: windowDuplicates }),
            icon: 'stack_off' as const,
            onSelect: () =>
              void dispatch(
                removeDuplicateTabs({ tabGroupId, within: { windowId } })
              ),
          },
        ]
      : []),
    {
      key: 'delete',
      label: t('Delete window'),
      icon: 'delete',
      danger: true,
      onSelect: onDeleteClick,
    },
  ];

  // KAN-708. A group's items: the one source for its ⋮ and its right-click menu.
  const savedGroupMenuItems = (groupId: string): OverflowMenuItem[] => [
    ...newWindowRow({ kind: 'group', windowId, groupId }),
    // KAN-783. First, as on the window.
    copyAllLinksItem(
      () => {
        const group = chromeTabGroups?.find((g) => g.groupId === groupId);
        return copyScopeLinks(
          groupLinkScope(
            group ? groupDisplayName(group) : t('Unnamed group'),
            { tabs },
            groupId
          ),
          t,
          copyLinksLayout
        );
      },
      { t, dispatch }
    ),
    // KAN-805. As on the window.
    {
      key: 'rename',
      label: t('Rename group'),
      icon: 'edit',
      onSelect: () => {
        const group = chromeTabGroups?.find((g) => g.groupId === groupId);
        if (group) startEditingGroup(group);
      },
    },
    // KAN-746. First, as on the window, and only while sorting would change the group's order.
    ...(isSavedGroupSortedBySite({ tabs }, groupId)
      ? []
      : [
          {
            key: 'sortBySite',
            label: t('Sort tabs by site'),
            icon: 'sort' as const,
            onSelect: () =>
              void dispatch(
                sortGroupTabsBySite({ tabGroupId, windowId, groupId })
              ),
          },
        ]),
    {
      key: 'ungroup',
      label: t('Ungroup'),
      icon: 'label_off',
      onSelect: () =>
        void dispatch(ungroupSavedGroup({ tabGroupId, windowId, groupId })),
    },
    // KAN-616 (2A). Lighter than Delete group, heavier than Ungroup.
    ...groupDuplicateItem(groupId),
    {
      key: 'delete',
      label: t('Delete tab group'),
      icon: 'delete',
      danger: true,
      onSelect: () => {
        prepareLayoutGlide(panes('detail'), 'delete');
        dispatch(deleteChromeTabGroup({ tabGroupId, windowId, groupId }));
      },
    },
  ];

  // KAN-936. The strip's colors, in the group's ⋮ and right-click menus.
  const savedGroupColorRow = (groupId: string): MenuColorRow | undefined => {
    const group = chromeTabGroups?.find((g) => g.groupId === groupId);
    return (
      group && {
        ariaLabel: t('Change group color'),
        color: group.color,
        onPick: (color, colorPickRun) =>
          dispatch(
            updateChromeTabGroupColor({
              tabGroupId,
              windowId,
              groupId,
              color,
              colorPickRun,
            })
          ),
      }
    );
  };

  // KAN-793. A right-click leads with the strip's Open and Add current tab, and the title's Rename; the ⋮ beside them does not.
  // Lambdas: the handlers are declared further down.
  // No tour check: a running tour keeps every right-click menu shut.
  const windowRowButtons: OverflowMenuItem[] = [
    {
      key: 'open',
      actionRowLabel: t('Open'),
      label: openLabel,
      icon: 'reopen_window',
      onSelect: () => onOpenWindow(),
    },
    ...(canAddCurrentTab
      ? [
          {
            key: 'addTab',
            actionRowLabel: t('Add tab'),
            label: t('Add current tab'),
            icon: 'playlist_add' as const,
            onSelect: () => onAddCurrTabToWindowClick(),
          },
        ]
      : []),
    {
      key: 'rename',
      actionRowLabel: t('Rename'),
      label: t('Rename window'),
      icon: 'edit',
      onSelect: () => startEditing(),
    },
  ];
  const groupRowButtons = (run: GroupRun): OverflowMenuItem[] => [
    {
      key: 'open',
      actionRowLabel: t('Open'),
      label: t('Open group'),
      icon: 'reopen_window',
      onSelect: () => openGroup(run, true),
    },
    ...(canAddCurrentTab
      ? [
          {
            key: 'addTab',
            actionRowLabel: t('Add tab'),
            label: t('Add current tab to group'),
            icon: 'playlist_add' as const,
            onSelect: () => void addCurrentTabToGroup(run.group),
          },
        ]
      : []),
    {
      key: 'rename',
      actionRowLabel: t('Rename'),
      label: t('Rename group'),
      icon: 'edit',
      onSelect: () => startEditingGroup(run.group),
    },
  ];

  // KAN-708. A row's menu exists exactly when its ⋮ shows.
  const windowMenu = useRowContextMenu({
    kind: 'savedWindow',
    ariaLabel: () => formatActionOnItem(t('More actions'), label.text, t),
    itemsFor: () =>
      !isTrailingBlock && !isEditing && !isSearching
        ? [...windowRowButtons, ...withoutRename(savedWindowMenuItems)]
        : null,
  });
  const groupMenu = useRowContextMenu({
    kind: 'savedGroup',
    ariaLabel: (groupId) => {
      const group = chromeTabGroups?.find((g) => g.groupId === groupId);
      return formatActionOnItem(
        t('More actions'),
        group ? groupDisplayName(group) : '',
        t
      );
    },
    itemsFor: (groupId) => {
      const run = items.find(
        (i): i is GroupRun => i.kind === 'group' && i.group.groupId === groupId
      );
      return !isSearching && editingGroupId !== groupId && run !== undefined
        ? [
            ...groupRowButtons(run),
            ...withoutRename(savedGroupMenuItems(groupId)),
          ]
        : null;
    },
    colorRowFor: savedGroupColorRow,
  });

  const containerStyle = css`
    display: flex;
    flex-direction: column;
    font-family: ${FONT_FAMILY};
    margin-bottom: 8px;
  `;

  // KAN-708. The strip shows for the hovered row and for the one whose right-click menu is open.
  const isStripShown = isParentHovered || windowMenu.heldId !== null;
  const parentStyle = css`
    position: relative;
    display: flex;
    justify-content: space-between;
    /* KAN-721. The fill 4px in at 8; the content back where it was. While
       renaming, the field ends with the fill, 4px in, as the strip does at rest. */
    ${rowHighlightCss()}
    & > :first-child {
      ${isEditing ? ROW_PULL_START : ROW_PULL}
    }
    /* No transition on the fill, and none on the mask below (KAN-100). The
       action strip is opaque and sits over the title, so it is invisible only
       while it is fully transparent or while this row has already arrived at
       the colour the strip is painted. Easing the fill guarantees a window
       where neither is true, and the row fills in two halves with a hard
       vertical edge between them -- measured here at 17 frames of 52. */
    &:hover {
      background-color: ${COLORS.HOVER_COLOR};
    }
    /* KAN-708. The row whose right-click menu is open, held as if hovered. */
    ${
      isEditing
        ? ''
        : `&[data-row-menu-held] { background-color: ${COLORS.HOVER_COLOR}; }`
    }
    /* KAN-1072. Held on its body, the row presses, strip and all. */
    ${isEditing ? '' : rowPressCss(COLORS, HEADER_HELD)}
    /* KAN-1073. Focused on its title, the row fills and rings. */
    ${isEditing ? '' : rowFocusCss(COLORS)}
    /* KAN-723. A covered tag hides under parentRightStyle's two reveals: its opacity, and the keyboard's. A search empties the strip. */
    ${!isSearching && isStripShown ? HIDE_TAGS_UNDER_STRIP : ''}
    ${whileKeyNav('&:has([data-row-actions] :focus-visible)')} {
      ${HIDE_TAGS_UNDER_STRIP}
    }
    /* KAN-379. A drag resting here: the sweep, whose end opens the window.
       The press fill, as a session row's (KAN-669). */
    [data-spring-dwell] > & {
      ${springSweepStyle(COLORS.ACTIVE_COLOR)}
      @media (prefers-reduced-motion: reduce) {
        /* Lit at once; the animation stays, because it times the open (D7). */
        background-color: ${COLORS.ACTIVE_COLOR};
        background-image: none;
      }
    }
  `;

  const parentLeftStyle = css`
    display: flex;
    align-items: center;
    flex-grow: 1;
    min-width: 0;
  `;

  const parentRightStyle = css`
    display: flex;
    position: absolute;
    top: 50%;
    right: 0;
    transform: translateY(-50%);
    ${rowEndCorners()}
    /* An open menu paints over the tab rows below, later siblings; see openMenuGroupId. */
    z-index: ${isWindowMenuOpen ? 3 : 'auto'};
    /* The mask lands in one frame with the row's fill; only the icons ease
       (KAN-100). They are glyphs over a background that is already uniform, so
       fading them cannot produce an edge -- which is what separates them from
       the mask they sit on. */
    /* No mask while editing: the field is beneath this block, so painting
       HOVER_COLOR here would drop a grey box onto a white input. */
    background-color: ${
      isStripShown && !isEditing ? COLORS.HOVER_COLOR : 'transparent'
    };
    & > * {
      /* isEditing, because the confirm tick is not a hover affordance -- it is
         the editor's own control and has to be there whether or not the
         pointer is. Focus is in the INPUT while editing, which is outside this
         block, so neither isParentHovered nor the focus rule below ever fires
         and the tick was invisible unless the pointer happened to be over the
         row. */
      opacity: ${isStripShown || isEditing ? 1 : 0};
      transition: opacity ${DURATION.COLOR} ease-out;
    }
    /* The keyboard's equivalent of the hover reveal (KAN-68). Keyboard focus
       only (KAN-636, as KAN-94): :focus-within also matched the focus a click
       on ⋮ leaves, so the row stayed engaged after the pointer left. */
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

  // KAN-361/366. The trailing block (NEW_LAST_WINDOW): the one block after
  // the last window, drawn by the pane whatever is dragged. To the drag
  // engine it is a window: its block is marked, and it holds the phantom row
  // a carried tab or group is drawn as -- invisible, keeping its footprint --
  // so the list adopts it there, at the end, and nothing above it moves when
  // a carry starts (KAN-361 N1 B: the New window target is in the header).
  //
  // Zero height at rest: no border, no rows. While a tab or group is dragged
  // or carried in a list that already scrolls (App.css, keyed on
  // data-drag-new-window `room`) it takes its border and one row of room
  // (Q4), so a full list scrolled to its end has a place below its last
  // window. The room is the phantom's own when one rests here, and a blank
  // row (data-new-window-room) when none does, so the block is the same
  // height either way and a carry starting changes nothing.
  //
  // Drawn blank. Lit -- the header target's look (dropBoxStyle,
  // V2 A) and its name -- only while the landing is in it: a tab or group
  // let go below the last window makes a new last window (KAN-366 B). Lit,
  // it is one row tall with its borders whether or not the list gave it
  // room, so in a list that fits it draws its own box in the empty space.
  //
  // While lit, the landing slot is hidden: the lit box is what says where
  // the release lands, and a dashed slot in a dashed box says it twice. The
  // slot is the phantom's child, so it is inside this box wherever it is
  // drawn -- hence only while lit.
  //
  // V1 A: one row tall, whatever is carried, but a split pair, which is always
  // exactly two rows and lands as two (KAN-486). A carried GROUP's phantom is
  // held folded to its header, as any group drag holds the held group
  // (KAN-160) -- but always, not only once held, so the box does not shrink
  // under the pointer as it comes in. The phantom is the only thing this box
  // ever holds, and the engine measures it in this layout.
  //
  // Its band KEEPS its margins: the engine reads the band's own margin into
  // the footprint every preview opens (footprintOf), so a band without one
  // opened a gap 2px smaller than any group drag does (final review, finding
  // 4: derive the box). The box that holds the phantom takes them back
  // instead (trailingRowsStyle): margins that meet collapse, and a band's
  // 2px against that box's -2px is 0, so the header is exactly a tab row's
  // height inside the border.
  const trailingBlockStyle = css`
    position: relative;
    margin-bottom: 0;
    border-width: 0;
    &:not([data-landing]) {
      border-color: transparent;
      /* Not drawn at all: hidden, its content would still overflow the
         block's zero height at rest and add to the pane's scroll range. */
      & > [data-drop-label-unlit-hidden] {
        display: none;
      }
    }
    & [data-group-tabs] {
      display: none;
    }
    & [data-new-window-room] {
      display: none;
      height: ${CONTROL.ROW};
    }
    /* Lit, it is a box of its own whatever room the list gave it: one row
       -- its blank row of room, or the phantom resting in it -- and its
       borders, in the header target's look. In a list that fits it stands
       in the empty space below the last window and is a full row even where
       less than a row is free: the list scrolls a little while it is lit
       (Justine's pick, 2026-10-01; the engine refuses the zone under half a
       row free, publishNewWindowFree). */
    &[data-landing] {
      border-width: 1.5px;
      & [data-new-window-room] {
        display: block;
      }
    }
    &[data-landing] [data-drag-landing-slot] {
      visibility: hidden;
    }
  `;
  const pairRoomStyle = css`
    height: ${CONTROL.ROW};
  `;
  const trailingRowsStyle = items.some((item) => item.kind === 'group')
    ? css`
        margin: -${BAND_MARGIN_PX}px 0;
      `
    : undefined;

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
    /* No transition on the fill, for the same reason as parentStyle above
       (KAN-100). */
    &:hover {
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

  // A saved group row engaged, by hover or keyboard focus: its fill, and its actions shown over a matching mask.
  const groupRowEngaged = `background-color: ${COLORS.HOVER_COLOR};`;
  const groupActionsShown = `
    background-color: ${COLORS.HOVER_COLOR};
    & > * {
      opacity: 1;
    }
  `;

  // KAN-708. A tab row's strip shows on hover, and while its right-click menu is open.
  const isTabEngaged = (tabId: string) =>
    hoveredTabId === tabId || tabMenu.heldId === tabId;

  const childRightStyle = (tabId: string) => css`
    position: absolute;
    top: 50%;
    right: 0;
    transform: translateY(-50%);
    ${rowEndCorners()}
    /* Mask in one frame, icons ease -- see parentRightStyle (KAN-100). */
    background-color: ${
      isTabEngaged(tabId) ? COLORS.HOVER_COLOR : 'transparent'
    };
    & > * {
      opacity: ${isTabEngaged(tabId) ? 1 : 0};
      transition: opacity ${DURATION.COLOR} ease-out;
    }
    /* The keyboard's equivalent of the hover reveal (KAN-68). Delete tab has
       no alternate path anywhere in the UI, so this row is the only way to
       reach it. Keyboard focus only, as the window row's (KAN-636). */
    ${whileKeyNav('&:has(:focus-visible)')} {
      background-color: ${COLORS.HOVER_COLOR};
      & > * {
        opacity: 1;
      }
    }
  `;

  // A plain string, not css``, because ClickableRow's `style` prop takes a
  // string. The editing branch below therefore has to wrap it as
  // css(parentLinkStyle): Emotion's `css` PROP rejects a bare string outright
  // ("Strings are not allowed as css prop values"), even though the `css`
  // FUNCTION accepts one. One declaration still serves both branches.
  const parentLinkStyle = `
    text-decoration: none;
    color: inherit;
    display: flex;
    align-items: center;
    height: 100%;
    min-width: 0;
    padding-right: 9px;
  `;

  // KAN-723. Measured as pointer or focus enters the row; the row's CSS decides when a marked tag hides.
  const measureTagsUnder =
    (stripSelector: string) => (e: React.SyntheticEvent<HTMLElement>) =>
      markTagsUnderStrip(
        e.currentTarget,
        e.currentTarget.querySelector<HTMLElement>(stripSelector)
      );

  // KAN-720. The tag's 9px clearance from the row's edge lives here, not in RowTag.
  const rowTagSlotStyle = css`
    display: flex;
    flex-shrink: 0;
    padding-right: 9px;
  `;
  // KAN-720. Pulls back the window title's 6px padding, so the gap from its text stays 8px.
  const windowTagSlotStyle = css`
    ${rowTagSlotStyle};
    margin-left: -6px;
  `;

  // Shrunk to its text, so the rest of the row is only a drag handle (R4, D9).
  // The window row and the group band both fill HOVER_COLOR under the pointer.
  const titleButtonStyle =
    `
    flex: 0 1 auto;
    max-width: 100%;
  ` + renameOnClickStyle(COLORS, COLORS.HOVER_COLOR);

  const renameFieldPlaceholder = placeholderStyle(COLORS.PLACEHOLDER_COLOR);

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

  // KAN-824. Text starts where the title's did: 4px margin + 1px border + 3px padding = the label's 4 + 4.
  const tabRenameSlotStyle = css`
    ${childLeftStyle}
    align-self: stretch;
  `;
  const tabRenameFieldStyle = css`
    color: ${COLORS.TEXT_COLOR};
    background-color: ${COLORS.PRIMARY_COLOR};
    border: 1px solid ${COLORS.CONTROL_BORDER_COLOR};
    ${corners(RADIUS.CONTROL)}
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.BODY};
    margin-left: 4px;
    /* The right padding clears the tick, one icon button wide. */
    padding: 0 ${CONTROL.ROW} 0 3px;
    align-self: stretch;
    flex-grow: 1;
    min-width: 0;
    &:focus {
      outline: none;
    }
    ${renameFieldPlaceholder}
  `;
  const tabRenameTickStyle = css`
    position: absolute;
    top: 50%;
    right: 0;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    z-index: 1;
  `;

  // The title truncates first, so the pin always shows (KAN-458).
  const markStyle = css`
    display: flex;
    align-items: center;
  `;

  // Unique per window: legacy data can repeat a tab id across windows.
  const descriptionIdPrefix = useId();
  // KAN-564. Each tab's other half, for the pairs a restore splits.
  const splitPartners = savedSplitPartners(tabs);
  // KAN-942. Each pair's second half: it draws in its head's row, not its own.
  const followers = savedFollowerIds(tabs);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewTitle(e.target.value);
  };

  // `newTitle` is a DRAFT: nothing reads it unless `isEditing` is true, so it is
  // seeded at the moment editing starts rather than kept in step with the prop
  // by an effect. The effect this replaces re-seeded on every change to `title`,
  // so a rename arriving from another device -- a Firestore merge lands
  // replaceState(merged) with no user action -- overwrote what was being typed
  // here. KAN-51.
  const startEditing = () => {
    renameCancelled.current = false;
    setNewTitle(label.named ? title : '');
    setIsEditing(true);
  };

  const handleBlur = () => {
    if (renameCancelled.current) return;
    setIsEditing(false);
    if (title !== newTitle) {
      onUpdateWindowGroupTitle(newTitle);
    }
  };

  const renameGroupLabel = (group: chromeTabGroupData) =>
    formatActionOnItem(t('Rename group'), groupDisplayName(group), t);

  // KAN-885. What a saved group is matched on, and whether its plain click switches.
  const groupContent = (run: GroupRun): SavedGroupContent => ({
    title: run.group.title,
    urls: run.tabs.map((tab) => tab.url),
  });
  const groupSwitches = (run: GroupRun) =>
    hasOpenGroup(groupContent(run), openGroups);

  // KAN-885. Said as the click does it, as a saved tab's name is (KAN-890).
  const openGroupLabel = (run: GroupRun) =>
    formatActionOnItem(
      groupSwitches(run) ? t('Go to group') : t('Open group'),
      groupDisplayName(run.group),
      t
    );
  const openGroupTooltip = (run: GroupRun) => {
    const switches = groupSwitches(run);
    if (isOpenBlocked)
      return switches
        ? t('Switch works after the tour')
        : t('Open works after the tour');
    return switches ? t('Go to group') : t('Open group');
  };

  const groupTitleLabel = (group: chromeTabGroupData) => (
    <NormalLabel
      value={groupDisplayName(group)}
      color={group.title ? COLORS.LABEL_L2_COLOR : COLORS.LABEL_L3_COLOR}
      size={GROUP_TITLE_SIZE}
      style={`padding-left: 4px;${group.title ? '' : ' font-style: italic;'}`}
    />
  );

  // The chrome query happens here rather than in the parent, matching
  // handleTabClick below, which already reaches for chrome.tabs directly.
  // A fresh uuid is minted for the stored tab, exactly as the window-level
  // add does -- the tab is a copy, not a reference to the live one.
  const addCurrentTabToGroup = async (group: chromeTabGroupData) => {
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    // KAN-299. Same rule as the window-level add
    // (TabGroupDetailsContainer): a Tab Keeper page must never be added to
    // a group as if it were a saved tab.
    if (!tab || isTabKeeperPage(tab)) return;
    await prepareAddLanding(bandTitleRow(group.groupId));
    const added = dispatch(
      addCurrTabToChromeGroup({
        tabGroupId,
        windowId,
        groupId: group.groupId,
        // KAN-211. One definition of how a live tab becomes a stored one, so
        // this cannot drift from a window capture the way the two copies of
        // this literal already had.
        tabData: toStoredTab(tab),
      })
    );
    if (!added) cutLayoutGlides();
  };

  // Same DRAFT discipline as the window title above (KAN-51): seeded when
  // editing starts rather than kept in step by an effect, so a rename
  // arriving from another device cannot overwrite what is being typed.
  const startEditingGroup = (group: chromeTabGroupData) => {
    groupRenameCancelled.current = false;
    setGroupDraft(group.title);
    setEditingGroupId(group.groupId);
  };

  // A blank is a legitimate result, as for a window: the group falls back to its placeholder.
  // The reducer owns that; this only skips the dispatch when nothing changed, so
  // opening and closing the editor is not a Firestore write.
  const commitGroupRename = (group: chromeTabGroupData) => {
    if (groupRenameCancelled.current) return;
    setEditingGroupId(null);
    if (group.title !== groupDraft) {
      dispatch(
        updateChromeTabGroupTitle({
          tabGroupId,
          windowId,
          groupId: group.groupId,
          editableTitle: groupDraft,
        })
      );
    }
  };

  // KAN-824. Unchanged writes nothing; the reducer clears a blank or page-title name.
  const commitTabRename = (tab: tabData) => {
    if (tabRenameEnded.current) return;
    tabRenameEnded.current = true;
    setEditingTabId(null);
    if (customTitleFrom(tabDraft, tab.title) !== tab.customTitle) {
      dispatch(
        renameSavedTab({
          tabGroupId,
          windowId,
          tabId: tab.tabId,
          name: tabDraft,
        })
      );
    }
  };

  const cancelTabRename = () => {
    tabRenameEnded.current = true;
    setEditingTabId(null);
  };

  // A rename open on another tab has already saved: the menu took focus, so its field blurred.
  const startEditingTab = (tab: tabData) => {
    tabRenameEnded.current = false;
    setTabDraft(shownTitle(tab));
    setEditingTabId(tab.tabId);
  };

  // A new copy beside the active tab: in front, or behind for a background open (KAN-884).
  const openTabCopy = (url: string, active: boolean) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const currentTabIndex = tabs[0].index;
      chrome.tabs.create({
        url: resolveTabUrl(url),
        active,
        index: currentTabIndex + 1,
      });
    });
  };

  // KAN-942. Either half of a pair opens the pair; the clicked half comes forward.
  const handlePairClick = (
    tab: tabData,
    partner: tabData,
    e: React.MouseEvent
  ) => {
    const [first, second] =
      tabs.indexOf(tab) < tabs.indexOf(partner)
        ? [tab, partner]
        : [partner, tab];
    if (opensInBackground(e, isMac)) {
      void openPairBesideActive(first, second, tab, false);
      return;
    }
    void switchToOpenPair(tab.url, partner.url).then((switched) => {
      if (!switched) void openPairBesideActive(first, second, tab, true);
    });
  };

  // KAN-884. A plain click switches to an open copy, else opens one; ⌘/Ctrl-click opens one behind.
  const handleTabClick = (tab: tabData, e: React.MouseEvent) => {
    const partner = splitPartners.get(tab.tabId);
    if (partner !== undefined) {
      handlePairClick(tab, partner, e);
      return;
    }
    const { url } = tab;
    if (opensInBackground(e, isMac)) {
      openTabCopy(url, false);
      return;
    }
    void switchToOpenCopy(url).then((switched) => {
      if (!switched) openTabCopy(url, true);
    });
  };

  // KAN-708. A tab's items: its opens (unless the tour blocks them), Rename tab (KAN-824; not while searching), Copy link, Delete tab.
  const tabMenu = useRowContextMenu({
    kind: 'savedTab',
    ariaLabel: (tabId) => {
      const tab = tabs.find((candidate) => candidate.tabId === tabId);
      return tab ? shownTitle(tab) : '';
    },
    itemsFor: (tabId) => {
      const tab = tabs.find((candidate) => candidate.tabId === tabId);
      if (!tab) return null;
      return [
        ...(isOpenBlocked
          ? []
          : [
              {
                key: 'open',
                label: t('Open in new tab'),
                icon: 'tab' as const,
                onSelect: () => openTabCopy(tab.url, true),
              },
            ]),
        ...newWindowRow({ kind: 'tab', windowId, tabId }),
        ...(isSearching
          ? []
          : [
              {
                key: 'rename',
                label: t('Rename tab'),
                icon: 'edit' as const,
                onSelect: () => startEditingTab(tab),
              },
            ]),
        copyLinkItem(tab.url, { t, dispatch }),
        // KAN-942. Above the red item, on either half of a marked pair.
        ...(splitPartners.has(tabId)
          ? [
              {
                key: 'endSplit',
                label: t('End split view'),
                icon: 'view_column_2' as const,
                onSelect: () =>
                  void dispatch(endSavedSplit({ tabGroupId, windowId, tabId })),
              },
            ]
          : []),
        {
          key: 'delete',
          label: t('Delete tab'),
          icon: 'delete' as const,
          danger: true,
          onSelect: () => {
            prepareLayoutGlide(panes('detail'), 'delete');
            dispatch(deleteTab({ tabGroupId, windowId, tabId }));
          },
        },
      ];
    },
  });

  // KAN-885. A plain click switches to the group open as saved, else opens a copy; ⌘/Ctrl-click opens one behind.
  const handleGroupOpenClick = (run: GroupRun, e: React.MouseEvent) => {
    if (opensInBackground(e, isMac)) {
      openGroup(run, false);
      return;
    }
    void switchToOpenGroup(groupContent(run)).then((switched) => {
      if (!switched) openGroup(run, true);
    });
  };

  const openGroup = (run: GroupRun, active: boolean) => {
    void openGroupBesideActive(
      run.tabs,
      run.group,
      active,
      skipsTabsAlreadyOpen
    );
  };

  // KAN-942. What one row of the `tabs` list draws: a tab, or both halves of a pair, named by the first.
  const renderRowTabs = (tab: tabData, grouped: boolean) => {
    const partner = splitPartners.get(tab.tabId);
    return (
      <>
        {renderTab(tab, grouped, tab.tabId)}
        {partner && renderTab(partner, grouped, tab.tabId)}
      </>
    );
  };

  function handleAccordionClick() {
    prepareLayoutGlide(panes('detail'), 'fold');
    dispatch(toggleWindowCollapse({ tabGroupId, windowId }));
  }

  const cancelWindowRename = () => {
    renameCancelled.current = true;
    setIsEditing(false);
  };

  const cancelGroupRename = () => {
    groupRenameCancelled.current = true;
    setEditingGroupId(null);
  };

  // Hover is tracked by tabId, not by position (KAN-127). A position-keyed
  // flag points at whichever tab has since moved into that slot, so anything
  // that reorders the list -- a sync adopting the other device's window, or a
  // drag -- reveals the wrong row's actions. It also removes the cross-run
  // index arithmetic this used to need, since a run's local index and the
  // window-wide one no longer have to be reconciled.
  function renderTab(tab: tabData, grouped: boolean, rowId: string) {
    const { tabId, favicon, url, pinned } = tab;
    const shown = shownTitle(tab);
    const isRenaming = editingTabId === tabId;
    // KAN-891. The tour's why names the click's action, as the row's name does.
    const partner = splitPartners.get(tabId);
    const switches =
      partner === undefined
        ? hasOpenCopy(url, openAddresses)
        : pairClickSwitches(url, partner.url, openAddresses);
    const tabBlockedBecause = !isOpenBlocked
      ? null
      : switches
        ? t('Switch works after the tour')
        : t('Open works after the tour');
    const pinnedId = `${descriptionIdPrefix}-pinned-${tabId}`;
    // KAN-564 A. `partner` is the other half of the split this tab restores into.
    const splitId = `${descriptionIdPrefix}-split-${tabId}`;
    const splitText =
      partner === undefined
        ? null
        : t('In a split view with {{title}}', { title: shownTitle(partner) });
    const describedBy = [
      ...(pinned ? [pinnedId] : []),
      ...(splitText === null ? [] : [splitId]),
    ].join(' ');
    return (
      <div
        key={tabId}
        css={
          tabMenu.heldId === tabId
            ? [childrenStyle, heldTabStyle]
            : childrenStyle
        }
        data-drag-handle-row=""
        data-saved-tab-row={tabId}
        onMouseEnter={() => setHoveredTabId(tabId)}
        {...tabMenu.rowProps(tabId)}
      >
        <DragHandle
          scope="tabs"
          rowId={rowId}
          left={grouped ? '-40px' : '-24px'}
          outsideRow
          reachesRow={!grouped}
        />
        {/* The name reuses the string the tooltip already carried, so no new
            hardcoded English enters the app -- the 25 untranslated
            aria-labels of KAN-65 stay one clean sweep. The favicon Icon
            inside is presentational and aria-hidden, so it does not leak
            into the name. */}
        {isRenaming ? (
          // KAN-824. The favicon stays; the field runs from the title's start to the row's end, the tick inside it.
          <div css={tabRenameSlotStyle}>
            <Icon
              faviconUrl={resolveFaviconUrl(favicon, url)}
              type="globe"
              style={`&:hover {background-color: unset;}`}
            />
            <input
              value={tabDraft}
              aria-label={formatActionOnItem(t('Rename tab'), shown, t)}
              placeholder={tab.title}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={() => commitTabRename(tab)}
              onChange={(e) => setTabDraft(e.target.value)}
              onKeyDown={(e) =>
                renameKeyDown(
                  e,
                  () => {
                    titleFocus.ask(`tab:${tabId}`);
                    commitTabRename(tab);
                  },
                  () => {
                    titleFocus.ask(`tab:${tabId}`);
                    cancelTabRename();
                  }
                )
              }
              autoFocus
              css={tabRenameFieldStyle}
            />
          </div>
        ) : (
          <ClickableRow
            // KAN-890. Said as the click does it: a switch to the open copy, or a new tab.
            ariaLabel={formatActionOnItem(
              switches ? t('Switch to tab') : t('Open in new tab'),
              shown,
              t
            )}
            buttonRef={titleFocus.refFor(`tab:${tabId}`)}
            rowStop
            // As Open now says a pinned tab: its own description, no joiner (KAN-307).
            ariaDescribedBy={describedBy === '' ? undefined : describedBy}
            tooltipText={tabBlockedBecause ?? addressTooltip(tab)}
            // The tour's why is said; the address is only seen.
            announceTooltip={isOpenBlocked}
            // KAN-825. A cut-off title goes above the address; never above the tour's why.
            tooltipLead={isOpenBlocked ? undefined : shown}
            disable={isOpenBlocked}
            onClick={(e) => handleTabClick(tab, e)}
            onAuxClick={(e) => {
              if (e.button === 1) handleTabClick(tab, e);
            }}
            style={childLeftStyle}
          >
            <Icon
              faviconUrl={resolveFaviconUrl(favicon, url)}
              type="globe"
              tourAnchor="tab-dot"
              style={`&:hover {background-color: unset;}`}
            />
            <div css={windowChildLinkStyle}>
              <NormalLabel
                value={shown}
                color={COLORS.TEXT_COLOR}
                size={TYPE.BODY}
                style="padding-left: 4px; height: 100%; max-width: 100%;"
              />
            </div>
            {(pinned || splitText !== null) && (
              // At the row's end, as Open now draws them (KAN-566).
              <RowMarkSlot>
                {pinned && (
                  <span data-pin css={markStyle}>
                    <RowMarkIcon type="keep" />
                  </span>
                )}
                {splitText !== null && (
                  <span data-split css={markStyle}>
                    <RowMarkIcon type="view_column_2" tooltipText={splitText} />
                  </span>
                )}
              </RowMarkSlot>
            )}
          </ClickableRow>
        )}
        {pinned && (
          <span id={pinnedId} css={visuallyHiddenStyle}>
            {t('Pinned')}
          </span>
        )}
        {splitText !== null && (
          <span id={splitId} css={visuallyHiddenStyle}>
            {splitText}
          </span>
        )}
        {/* data-row-actions is the stylesheet's hook for hiding this strip
            during a drag (KAN-135). The reveal above is an emotion class keyed
            on React state, which App.css cannot name. */}
        {isRenaming ? (
          // preventDefault keeps focus in the field, so onClick is the one commit path.
          <span
            data-row-actions
            css={tabRenameTickStyle}
            onMouseDown={(e) => e.preventDefault()}
          >
            <Icon
              tooltipText={t('Save changes')}
              ariaLabel={t('Save changes')}
              type="done"
              onClick={(e) => {
                e.stopPropagation();
                titleFocus.ask(`tab:${tabId}`);
                commitTabRename(tab);
              }}
            />
          </span>
        ) : (
          <div data-row-actions css={childRightStyle(tabId)}>
            <Icon
              tooltipText={t('Delete tab')}
              ariaLabel={t('Delete tab')}
              type="delete"
              danger
              onClick={(e) => {
                e.stopPropagation();
                prepareLayoutGlide(panes('detail'), 'delete');
                dispatch(deleteTab({ tabGroupId, windowId, tabId }));
              }}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    // data-drop-window-id marks the WHOLE window block -- header and tabs,
    // rendered whether the window is open or collapsed -- as what
    // windowBlockAt hit-tests (KAN-132). Not the tab-list wrapper below: a drop on
    // this window's header, and a drop anywhere on a collapsed window (which
    // renders no tab-list wrapper at all), both have to answer "this window",
    // and this is the one element that is always there to say so.
    <div
      css={
        isTrailingBlock
          ? [containerStyle, dropBoxStyle(COLORS), trailingBlockStyle]
          : containerStyle
      }
      data-drop-window-id={windowId}
      // KAN-379. What the engine reads to know a block is drawn folded.
      data-window-collapsed={!isTrailingBlock && !isWindowOpen ? '' : undefined}
      // KAN-361/366. Lit by markNewWindowTarget while the landing is in it.
      data-new-window-target={isTrailingBlock ? 'last' : undefined}
      // Only a pointer's drag ever shows it, and it holds no row of its own.
      aria-hidden={isTrailingBlock ? 'true' : undefined}
      // KAN-184. The room a drop into ANOTHER window needs, made here.
      //
      // A preview holds the layout still and moves everything by transform, so
      // a window cannot grow: its rows below the landing used to slide down and
      // spill over the next window's header, and at its end no gap opened at
      // all. Moving the blocks between the source and the destination opens
      // that row of space for real.
      //
      // THIS element and not the DraggableRow above it, whose transform belongs
      // to the WINDOW drag -- two states on one channel is the mistake this
      // file's header warns about, and nesting the two means neither has to
      // know about the other.
      //
      // The shift is published back so windowBlockAt can subtract it: growing
      // the preview must not move what the pointer can hit, the same rule
      // KAN-171 settled for a band's padding.
      data-window-shift={windowShift || undefined}
      // NO TRANSITION, unlike the rows stepping aside inside it. The held row
      // and its landing slot are drawn inside a block that may be moving, and
      // both give that movement back by subtracting the shift -- a number, not
      // an animation. Eased, the block is somewhere in between while they
      // subtract the whole of it, and the ghost drifts by the remainder:
      // measured 27px of a 34px shift, which is what it cost to learn.
      style={{
        transform: windowShift ? `translateY(${windowShift}px)` : undefined,
      }}
    >
      {isTrailingBlock ? (
        // The target's name, over the phantom below it, shown while lit.
        <DropBoxLabel text={t('CarryNewWindowTarget')} hiddenUnlessLit />
      ) : (
        /* The grab handle for the WINDOW drag (KAN-129), read by the area
            above this component through its handleSelector. It has to be the
            header alone: the draggable node wraps this row AND the tab list
            below it, so a handle covering the whole block would start a window
            drag from every tab drag. Marked with an attribute rather than
            plumbed down as a prop, matching data-band-id beside it -- and the
            area checks the handle it finds is CONTAINED by the row, so this
            cannot be satisfied by anything outside the window it belongs to. */
        <div
          ref={headerRow}
          data-window-drag-handle
          data-drag-handle-row=""
          css={parentStyle}
          {...windowMenu.rowProps(windowId)}
          onMouseEnter={() => setIsParentHovered(true)}
          onPointerEnter={measureTagsUnder('[data-row-actions]')}
          onFocus={measureTagsUnder('[data-row-actions]')}
        >
          <div css={parentLeftStyle}>
            <Icon
              tooltipText={isWindowOpen ? t('Collapse') : t('Expand')}
              // Names its window, as Open now's does (KAN-303).
              ariaLabel={formatActionOnItem(
                isWindowOpen ? t('Collapse') : t('Expand'),
                label.text,
                t
              )}
              ariaExpanded={isWindowOpen}
              type={isWindowOpen ? 'expand_less' : 'expand_more'}
              // KAN-757. Turns over on a fold change rather than swapping glyphs.
              renderGlyph={(glyphCss) => (
                <ChevronGlyph open={isWindowOpen} glyphCss={glyphCss} />
              )}
              onClick={handleAccordionClick}
            />
            <DragHandleSwap rowId={windowId}>
              <Icon type="web_asset" style={NON_INTERACTIVE_ICON_STYLE} />
            </DragHandleSwap>
            {/* Two shapes, because an <input> may not live inside a <button>:
                clicking it would activate the button and it could not hold
                focus. Otherwise the title is the rename button, searching or
                not (R1, R7). */}
            {isEditing ? (
              // padding-right: 0 overrides parentLinkStyle's 9px, which exists
              // to keep the RESTING title clear of the action icons. While
              // editing there is no title to keep clear, and the reserved gap
              // left the field stopping 9px short of the row's edge.
              <div
                css={css(
                  parentLinkStyle +
                    'flex-grow: 1; padding-right: 0;' +
                    focusRingOverTickCss(COLORS, '&:has(> input:focus-visible)')
                )}
              >
                <input
                  value={newTitle}
                  placeholder={t('Name this window')}
                  onBlur={handleBlur}
                  onChange={handleChange}
                  onKeyDown={(e) =>
                    renameKeyDown(
                      e,
                      () => {
                        titleFocus.ask('window');
                        handleBlur();
                      },
                      () => {
                        titleFocus.ask('window');
                        cancelWindowRename();
                      }
                    )
                  }
                  autoFocus
                  css={css`
                    color: ${COLORS.TEXT_COLOR};
                    background-color: ${COLORS.PRIMARY_COLOR};
                    border: 1px solid ${COLORS.CONTROL_BORDER_COLOR};
                    ${corners(RADIUS.CONTROL)}
                    display: flex;
                    align-items: center;
                    font-family: ${FONT_FAMILY};
                    font-size: ${TYPE.BODY};
                    padding-left: 8px;
                    height: 100%;
                    width: 100%;
                    min-width: 0;
                    &:focus {
                      outline: none;
                    }
                    ${renameFieldPlaceholder}
                  `}
                />
              </div>
            ) : (
              <>
                <ClickableRow
                  ariaLabel={formatActionOnItem(
                    t('Rename window'),
                    label.text,
                    t
                  )}
                  onClick={startEditing}
                  // KAN-825. Seen when the name is cut off, at its end or under the strip; the name already says it.
                  tooltipText={label.text}
                  announceTooltip={false}
                  buttonRef={titleFocus.refFor('window')}
                  rowStop
                  // KAN-720. 6px keeps the text 2px clear of the inset ring (KAN-685); the tag's slot takes it back.
                  style={
                    parentLinkStyle + 'padding-right: 6px;' + titleButtonStyle
                  }
                >
                  <NormalLabel
                    value={label.text}
                    color={labelColor}
                    size={TYPE.BODY}
                    style="padding-left: 8px; height: 100%; max-width: 100%;"
                  />
                </ClickableRow>
                <span css={windowTagSlotStyle}>
                  <RowTag value={formatTabCount(tabs.length, t)} />
                </span>
              </>
            )}
          </div>
          <div data-row-actions css={parentRightStyle}>
            {isEditing ? (
              // Same shape as the session tick: the wrapper carries the
              // onMouseDown that Icon does not expose, preventDefault keeps focus
              // in the input so onClick is the single commit path, and the
              // wrapper itself is what stops the post-commit click retargeting
              // onto the Open button that replaces this tick.
              <span onMouseDown={(e) => e.preventDefault()}>
                <Icon
                  tooltipText={t('Save changes')}
                  ariaLabel={t('Save changes')}
                  type="done"
                  onClick={(e) => {
                    e.stopPropagation();
                    titleFocus.ask('window');
                    handleBlur();
                  }}
                />
              </span>
            ) : (
              // Hidden while searching, as every whole-item action is (R7).
              !isSearching && (
                <RowOpenButton
                  ariaLabel={formatActionOnItem(openLabel, label.text, t)}
                  tooltipText={openBlockedBecause ?? openLabel}
                  disable={isOpenBlocked}
                  onClick={() => onOpenWindow()}
                />
              )
            )}

            {/* KAN-279 D13 / KAN-823. Hidden where the current tab is a Tab
                Keeper page: the tab view is one, and the add refuses them. */}
            {!isEditing && !isSearching && canAddCurrentTab && (
              <Icon
                tooltipText={t('Add current tab')}
                ariaLabel={t('Add current tab')}
                type="playlist_add"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddCurrTabToWindowClick();
                }}
              />
            )}
            {/* KAN-616 (1A). Delete moved in here so Remove duplicate tabs
                adds no fourth icon over a long title, as on a group band. */}
            {!isEditing && !isSearching && (
              <OverflowMenu
                ariaLabel={t('More actions')}
                onOpenChange={setIsWindowMenuOpen}
                items={savedWindowMenuItems}
              />
            )}
          </div>
        </div>
      )}
      {(isWindowOpen || isTrailingBlock) && (
        // data-window-tabs is the hook App.css uses to fold every window shut
        // while a WINDOW is being dragged (KAN-153). Visual only -- the stored
        // fold state is never touched, which is what makes "and it comes back
        // how it was" require no bookkeeping at all. That still holds now the
        // state lives in globalState rather than here (KAN-206): the drag folds
        // with CSS and dispatches nothing, so the two mechanisms never meet.
        // markRowContainer: this box holds one window's worth of the pane-wide
        // `items` list, so no row's footprint is ever measured on it
        // (KAN-132). Its own list container used to sit here and say the same
        // thing; with one list for the whole session, that container is far
        // above and nothing else tells this box from the single-child wrappers
        // a footprint's climb exists to climb.
        //
        // The trailing block holds the carried item's phantom here instead
        // (KAN-350): its rows, not a window's, so nothing folds it and it
        // takes no indent -- or, with none resting in it, its blank row of
        // room.
        <div
          css={isTrailingBlock ? trailingRowsStyle : childrenContainerStyle}
          data-window-tabs={isTrailingBlock ? undefined : ''}
          ref={markRowContainer}
        >
          {isTrailingBlock && items.length === 0 && (
            <div data-new-window-room="" />
          )}
          {/* KAN-160. The window's items -- loose tabs and whole groups.
                Item rows name scope="items" and tab rows name scope="tabs",
                so each joins its own pane-wide list past the other
                (KAN-132); a window provides neither list itself. */}
          {items.map((item, index) =>
            item.kind === 'tab' ? (
              followers.has(item.tab.tabId) ? null : (
                <DraggableRow
                  key={itemIdOf(item)}
                  scope="items"
                  rowId={itemIdOf(item)}
                >
                  <DraggableRow scope="tabs" rowId={item.tab.tabId}>
                    {renderRowTabs(item.tab, false)}
                    {/* KAN-486. A pair lands as two rows, so its phantom holds the room for the second. */}
                    {isTrailingBlock && carriesPair && (
                      <div css={pairRoomStyle} />
                    )}
                  </DraggableRow>
                </DraggableRow>
              )
            ) : (
              <DraggableRow
                key={itemIdOf(item)}
                scope="items"
                rowId={itemIdOf(item)}
              >
                <div
                  data-band-id={item.group.groupId}
                  data-after-group={
                    index > 0 && items[index - 1].kind === 'group'
                      ? ''
                      : undefined
                  }
                  data-before-group={
                    items[index + 1]?.kind === 'group' ? '' : undefined
                  }
                  role="group"
                  aria-label={item.group.title || t('Unnamed group')}
                  // KAN-822. The stored fold; a search leaves it (D6).
                  data-group-folded={item.group.collapsed ? '' : undefined}
                  css={css`
                    display: flex;
                    align-items: stretch;

                    margin: ${BAND_MARGIN_PX}px 0;

                    /* KAN-179: the ungrouped landing between two adjacent
                       groups is the gap between their bands, and two
                       collapsing margins leave only one of them. Widened
                       here, on the lower band, because a bottom margin is
                       what footprintOf measures. GroupFrameFollower reads
                       this attribute back to know what to restore. */
                    &[data-after-group] {
                      margin-top: ${ADJACENT_GROUP_GAP_PX}px;
                    }

                    /* KAN-186. While this group is the row being dragged, the
                       band paints the row's own hover fill.

                       The strip keeps 16px of horizontal footprint however
                       wide it is drawn -- 7px of colour plus 9px of margin it
                       grows into when the band is a drop target
                       (GroupColorPicker; 3 + 6 before KAN-231) -- and that
                       margin belongs to the BAND, which is transparent. At
                       rest the page shows through it and nobody can tell;
                       held, the row floats over the other rows and those 9px
                       become a window onto whatever it is passing over.
                       Measured before KAN-231: the strip ended at 438.5 and
                       the row's own fill started at 444.5; the gap is the
                       same kind, 3px wider.

                       The held row is hovered by definition -- it tracks the
                       pointer -- so this is the colour already beside it. */
                    [data-drag-held] & {
                      background-color: ${COLORS.HOVER_COLOR};
                    }

                    /* KAN-169. The drop removes this group: its only member
                       is held outside it. The band's box has to stay -- the
                       preview holds the layout still, and the held row is
                       still a child of it -- so the chrome fades instead: the
                       title row and the colour strip, at the pace the rows
                       below glide up over them. */
                    &[data-drag-removed] [data-group-drag-handle],
                    &[data-drag-removed] [data-group-color-strip] {
                      opacity: 0;
                      transition: opacity ${DURATION.MOVE} ease;
                    }

                    /* KAN-164: a tab released here joins this group.
                           Outline rather than border, so marking a band
                           reflows nothing.

                           Drawn OUTSIDE the band (positive offset), which is
                           what makes it legible. Inset, its left segment would
                           cross the group's colour strip -- Chrome's fixed
                           pastels -- where the app's text colour measures
                           1.05:1 against cyan in the dark themes, i.e. gone.
                           Outside, its backdrop is the page in every case.

                           The colour is named once, in
                           dropTargetRingColor, so the 3:1 floor it has to
                           clear is asserted against the same value this
                           draws rather than a copy of it.

                           No backticks in here: this comment sits inside an
                           emotion template literal, and one would end it. */
                    /* KAN-164: a tab released here joins this group, so
                           the group answers in its own colour. A wash rather
                           than a ring, because fills are what every other
                           state in this pane is made of. The strip's widen
                           (GroupColorPicker) is the part that carries the
                           meaning without relying on hue. */
                    /* KAN-164: a tab released here joins this group, so
                           the group answers in its own colour. A wash rather
                           than a ring, because fills are what every other
                           state in this pane is made of. The strip's widen
                           (GroupColorPicker) is the part that carries the
                           meaning without relying on hue. */
                    &[data-drop-target] {
                      ${DROP_TARGET_TINT}
                    }
                  `}
                >
                  <GroupFrameFollower
                    groupId={item.group.groupId}
                    scope="tabs"
                  />
                  {/* The colour is Chrome's own group identity, not app chrome
                    (BINDING CONSTRAINT 1) -- TAB_GROUP_COLOR_HEX is a fixed
                    map, not routed through useThemeColors, so it reads the
                    same in every theme as it does in the browser.

                    This REPLACES the older rule that the band is aria-hidden
                    and decorative (BINDING CONSTRAINT 3). That held while it
                    only painted; it now opens the colour picker, and a control
                    must be named. Its name says what it CHANGES rather than
                    repeating the group name the role="group" boundary above
                    already announces. The band stays a sibling of the header
                    strip so it spans the whole group, as Chrome's does. */}
                  <GroupColorPicker
                    color={item.group.color}
                    ariaLabel={formatActionOnItem(
                      t('Change group color'),
                      groupDisplayName(item.group),
                      t
                    )}
                    onSelect={(color) =>
                      dispatch(
                        updateChromeTabGroupColor({
                          tabGroupId,
                          windowId,
                          groupId: item.group.groupId,
                          color,
                        })
                      )
                    }
                  />
                  <div
                    css={css`
                      flex: 1;
                      min-width: 0;
                    `}
                  >
                    {/* The group's header strip.

                      This REPLACES the older rule that an untitled group
                      renders as the band alone (BINDING CONSTRAINT 2). That
                      held while the title was inert text, but a rename
                      control has to live somewhere, and the only unclaimed
                      space is a strip of exactly this height -- the first tab
                      row's right edge is already taken by its delete Icon.
                      Reserving the strip and leaving it blank costs the same
                      22px while explaining nothing, so an untitled group
                      fills it with a placeholder instead. Measured before
                      choosing; see chromeGroupRename.test.tsx.

                      The placeholder is italic and one label tier dimmer than
                      a real name so it does not read as content -- the group
                      is not called "Unnamed group", it has no name. */}
                    {/* The group drag's handle (KAN-160). The colour bar
                        is its sibling, not inside it, so the picker keeps its
                        press. */}
                    <div
                      data-group-drag-handle
                      data-drag-handle-row=""
                      // KAN-166. This row is DRAWN in the tab list but is
                      // not one of its rows, and the preview has to count
                      // it: a tab dropped on it joins the group without
                      // changing its row index, which in a list of rows
                      // alone is indistinguishable from not moving at all.
                      data-fixed-row-id={item.group.groupId}
                      css={css`
                        position: relative;
                        display: flex;
                        align-items: center;
                        /* KAN-165: the frame travels with its tabs, so it
                               has to glide like they do. Same duration as the
                               rows stepping aside in RowDragArea. */
                        transition: transform ${DURATION.MOVE} ease;
                        /* 32px, the height the window row and every tab row
                         already stand at -- measured, not guessed. At 22px the
                         hover fill read as a short band wedged between
                         full-height ones. It is also exactly the action icons'
                         height, so they now fit the row rather than
                         overflowing a shorter one. */
                        min-height: 32px;
                        /* KAN-721. Indented: the fill starts with the row, in line with the band; its end sits 4px in at 8, and the tag ends where it did. */
                        ${rowHighlightCss({ fillFromRowStart: true })}
                        & > :has(> [data-row-tag]) {
                          ${ROW_PULL_END}
                        }
                        /* Fills like the window row above and the tab rows
                         below, which both paint HOVER_COLOR under the pointer.
                         Without it this row revealed its actions while giving
                         no sign of being hovered at all.

                         Both triggers, because the actions appear on both:
                         reveal and fill are one visual state with one trigger
                         (KAN-100), and filling on only one is how they came
                         apart last time. Keyboard focus only (KAN-636, as
                         KAN-94), each in its own rule beside :hover.

                         No transition on the fill, also KAN-100 -- easing it
                         lets the row reach the colour in two halves with a
                         visible edge between them. */
                        &:hover {
                          ${groupRowEngaged}
                        }
                        ${whileKeyNav('&:has(:focus-visible)')} {
                          ${groupRowEngaged}
                        }
                        /* The mask lands with the fill; only the controls ease (D10, KAN-100). */
                        &:hover .group-actions {
                          ${groupActionsShown}
                        }
                        ${whileKeyNav('&:has(:focus-visible) .group-actions')} {
                          ${groupActionsShown}
                        }
                        /* KAN-723. Each reveal also hides the tags its strip would cover. A search empties the strip. */
                        ${
                          isSearching
                            ? ''
                            : `&:hover { ${HIDE_TAGS_UNDER_STRIP} }
                               ${whileKeyNav('&:has(:focus-visible)')} { ${HIDE_TAGS_UNDER_STRIP} }`
                        }
                        /* KAN-708. Held while its right-click menu is open, as if hovered. */
                        ${
                          groupMenu.heldId === item.group.groupId
                            ? `${groupRowEngaged} .group-actions { ${groupActionsShown} } ${HIDE_TAGS_UNDER_STRIP}`
                            : ''
                        }
                        /* KAN-1072. Held on its body, the row presses, strip and all. After the menu hold, which it outranks anyway. */
                        ${editingGroupId === item.group.groupId ? '' : rowPressCss(COLORS, HEADER_HELD)}
                        /* KAN-1073. Focused on its title, the row rings too. */
                        ${editingGroupId === item.group.groupId ? '' : rowFocusCss(COLORS)}
                      `}
                      {...groupMenu.rowProps(item.group.groupId)}
                      onPointerEnter={measureTagsUnder('.group-actions')}
                      onFocus={measureTagsUnder('.group-actions')}
                    >
                      {/* KAN-822. The window row's chevron, in the tab rows' icon column. */}
                      <Icon
                        tooltipText={
                          item.group.collapsed ? t('Expand') : t('Collapse')
                        }
                        ariaLabel={formatActionOnItem(
                          item.group.collapsed ? t('Expand') : t('Collapse'),
                          groupDisplayName(item.group),
                          t
                        )}
                        ariaExpanded={!item.group.collapsed}
                        style={GROUP_CHEVRON_BOX_STYLE}
                        type={
                          item.group.collapsed ? 'expand_more' : 'expand_less'
                        }
                        renderGlyph={(glyphCss) => (
                          <ChevronGlyph
                            open={!item.group.collapsed}
                            glyphCss={glyphCss}
                          />
                        )}
                        onClick={(e) => {
                          e.stopPropagation();
                          prepareLayoutGlide(panes('detail'), 'fold');
                          dispatch(
                            setChromeTabGroupCollapsed({
                              tabGroupId,
                              windowId,
                              groupId: item.group.groupId,
                              collapsed: !item.group.collapsed,
                            })
                          );
                        }}
                      />
                      <DragHandle
                        scope="items"
                        rowId={itemIdOf(item)}
                        left="-40px"
                        outsideRow
                      />
                      {editingGroupId === item.group.groupId ? (
                        // KAN-822. The ring hugs the field, leaving the chevron outside it, as the window row's does.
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
                            aria-label={renameGroupLabel(item.group)}
                            onBlur={() => commitGroupRename(item.group)}
                            onChange={(e) => setGroupDraft(e.target.value)}
                            placeholder={t('Name this group')}
                            onKeyDown={(e) =>
                              renameKeyDown(
                                e,
                                () => {
                                  titleFocus.ask(item.group.groupId);
                                  commitGroupRename(item.group);
                                },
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
                              border: 1px solid ${COLORS.CONTROL_BORDER_COLOR};
                              ${corners(RADIUS.CONTROL)}
                              /* Same four declarations the window title editor
                               carries. Without height and padding the field
                               collapsed to the intrinsic height of its text and
                               sat 2px short of its own row, with the browser's
                               default 2px padding rather than a chosen one --
                               which read as a thinner, tighter box than the
                               editor one level above it. */
                              display: flex;
                              align-items: center;
                              font-family: ${FONT_FAMILY};
                              /* Matches the label this replaces, or the text
                               visibly jumps size on entering edit mode. */
                              /* Matches groupTitleLabel exactly -- the editor
                                 replaces that label in place, so a different size
                                 makes the text jump on entering edit mode. Both
                                 are the documented off-scale exemption; see
                                 scaleConformance.test.ts. */
                              font-size: ${GROUP_TITLE_SIZE};
                              padding-left: 8px;
                              /* align-self, NOT height: 100%. The strip is a flex
                               container with align-items: center and only a
                               min-height, so it has no definite height for a
                               percentage to resolve against and the child is not
                               stretched -- height: 100% computed, rendered
                               nothing, and left the field 2px short of its row.
                               Stretching the item is what actually fills it. */
                              align-self: stretch;
                              width: 100%;
                              min-width: 0;
                              &:focus {
                                outline: none;
                              }
                              ${renameFieldPlaceholder}
                            `}
                          />
                        </div>
                      ) : (
                        // WCAG 2.5.3, same shape as KAN-77: the accessible name
                        // CONTAINS the visible one, so "click Research" works.
                        // Renames searching or not (R7); the strip masks the title's end, no room reserved (D10).
                        <ClickableRow
                          ariaLabel={renameGroupLabel(item.group)}
                          onClick={() => startEditingGroup(item.group)}
                          // KAN-825. Seen when cut off, as the window title's.
                          tooltipText={groupDisplayName(item.group)}
                          announceTooltip={false}
                          buttonRef={titleFocus.refFor(item.group.groupId)}
                          rowStop
                          // align-self, because the strip centres its children
                          // -- without it the clickable is only as tall as its
                          // text and the row has 8px of dead zone above and
                          // below, while the hover fill paints the full 32px.
                          // The tab rows get this from their parent's
                          // align-items: stretch; this strip has to ask.
                          style={
                            // The ghost reaches 4px past the text, as the label's 4px left; no padding, so a long title still runs to the edge (D10).
                            'display: flex; align-items: center; align-self: stretch; min-width: 0; box-sizing: border-box;' +
                            titleButtonStyle +
                            '&::before { right: -4px; }'
                          }
                        >
                          {groupTitleLabel(item.group)}
                        </ClickableRow>
                      )}
                      {editingGroupId !== item.group.groupId && (
                        <span css={rowTagSlotStyle}>
                          <RowTag value={formatTabCount(item.tabs.length, t)} />
                        </span>
                      )}
                      {editingGroupId === item.group.groupId && (
                        // preventDefault keeps focus in the input, so onClick is the one commit path.
                        <span
                          data-row-actions
                          css={css`
                            position: absolute;
                            top: 50%;
                            /* KAN-721. The field ends with the fill, 4px in; the tick ends it there. */
                            right: 0;
                            transform: translateY(-50%);
                            opacity: 1;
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
                              titleFocus.ask(item.group.groupId);
                              commitGroupRename(item.group);
                            }}
                          />
                        </span>
                      )}
                      {editingGroupId !== item.group.groupId && (
                        // data-row-actions: hidden while any drag is in flight
                        // (KAN-135). The held group's title row stays hovered
                        // for the whole drag.
                        <div
                          data-row-actions
                          className="group-actions"
                          css={css`
                            position: absolute;
                            top: 50%;
                            right: 0;
                            transform: translateY(-50%);
                            ${rowEndCorners()}
                            & > * {
                              opacity: 0;
                              transition: opacity ${DURATION.COLOR} ease-out;
                            }
                            display: flex;
                            align-items: center;
                            /* Load-bearing, and only visible in a real browser.
                             translateY above makes this element a STACKING
                             CONTEXT, which traps the overflow menu's own
                             z-index inside it -- the menu then painted behind
                             the tab rows below, which are later siblings with
                             position: relative. Lifting the context itself is
                             what puts the menu over them. */
                            /* The row owning an open menu outranks its
                             siblings; see openMenuGroupId above. */
                            z-index: ${
                              openMenuGroupId === item.group.groupId ? 3 : 1
                            };
                          `}
                        >
                          {/* Hidden while searching, like every whole-item action (R7). */}
                          {!isSearching && (
                            <RowOpenButton
                              ariaLabel={openGroupLabel(item)}
                              tooltipText={openGroupTooltip(item)}
                              disable={isOpenBlocked}
                              onClick={(e) => handleGroupOpenClick(item, e)}
                              onAuxClick={(e) => {
                                if (e.button === 1) openGroup(item, false);
                              }}
                            />
                          )}
                          {/* KAN-279 D13 / KAN-823. Hidden where the
                                window row's Add current tab is: wherever the
                                current tab is a Tab Keeper page. */}
                          {!isSearching && canAddCurrentTab && (
                            <Icon
                              tooltipText={t('Add current tab to group')}
                              ariaLabel={t('Add current tab to group')}
                              type="playlist_add"
                              onClick={(e) => {
                                e.stopPropagation();
                                addCurrentTabToGroup(item.group);
                              }}
                            />
                          )}
                          {/* Ungroup and delete live behind the overflow rather
                            than as two more icons: four 32px icons overlap a
                            long title from 125% zoom, and "Ungroup" is not a
                            concept named anywhere else in this UI, so it needs
                            a word rather than a glyph. */}
                          {!isSearching && (
                            <OverflowMenu
                              ariaLabel={t('More actions')}
                              // Guarded on identity rather than assigning blindly:
                              // opening a second menu closes the first, and the
                              // close can land after the open, which would
                              // otherwise clear the row that just opened.
                              onOpenChange={(open) =>
                                setOpenMenuGroupId((prev) =>
                                  open
                                    ? item.group.groupId
                                    : prev === item.group.groupId
                                      ? null
                                      : prev
                                )
                              }
                              items={savedGroupMenuItems(item.group.groupId)}
                              colorRow={savedGroupColorRow(item.group.groupId)}
                            />
                          )}
                        </div>
                      )}
                    </div>
                    {/* KAN-822. Folded: no member rows and no tail, not hidden ones (zero rects break the drag index). */}
                    {!item.group.collapsed && (
                      <div data-group-tabs>
                        {item.tabs
                          .filter((tabItem) => !followers.has(tabItem.tabId))
                          .map((tabItem) => (
                            <DraggableRow
                              key={tabItem.tabId}
                              scope="tabs"
                              rowId={tabItem.tabId}
                            >
                              {renderRowTabs(tabItem, true)}
                            </DraggableRow>
                          ))}
                        {/* KAN-175. The group's TAIL, declared the same way
                              its title row declares its head. Zero height, so
                              it changes no layout -- it exists only to hold a
                              place in the drawn list, where previewShifts
                              decides it like any other slot: a tab landing
                              BEFORE it is joining at the tail, so the marker
                              holds still and the frame keeps covering the new
                              member; one landing AFTER it is going outside, so
                              the marker rises with the members and the frame's
                              bottom comes up with it.

                              Before this the frame's bottom was DERIVED from
                              the last member's shift, which assumes the last
                              member stays last -- and it does not when the
                              group is gaining or losing one. */}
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
            )
          )}
        </div>
      )}
      {/* KAN-708. Outside every row that carries a menu's handlers (R1). */}
      {windowMenu.menu}
      {groupMenu.menu}
      {tabMenu.menu}
    </div>
  );
};

export default WindowEntryContainer;
