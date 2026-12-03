import {
  KeyboardEvent,
  Ref,
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { css } from '@emotion/react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import Button from '../../common/Button';
import ClosesThisTab from '../../common/ClosesThisTab';
import { ShortcutPress } from '../../common/shortcutPresses';
import Icon from '../../common/Icon';
import type { OverflowMenuItem } from '../../common/MenuPanel';
import { useRowContextMenu } from '../../common/rowMenu/useRowContextMenu';
import { SAVE_OF } from '../leftpane/saveScopes';
import { exportOpenWindows } from '../exportOpenWindows';
import FoldAllGlyph from '../../common/FoldAllGlyph';
import { NormalLabel } from '../../common/Label';
import EmptyListLine from '../../common/EmptyListLine';
import NoMatchState from '../../common/NoMatchState';
import type { IconName } from '../../common/iconNames';
import { useBackPlan } from '../../../hooks/useBackPlan';
import { useCommandShortcuts } from '../../../hooks/useCommandShortcuts';
import { tooltipWithKeys } from '../../../utils/functions/tooltipWithKeys';
import { useSearchShortcut } from '../../../hooks/useSearchShortcut';
import { useFontFamily } from '../../../hooks/useFontFamily';
import { useSavedSearch } from '../../../hooks/useSavedSearch';
import { useRecentTabs } from '../../../hooks/useRecentTabs';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { useScrollbarWidthVar } from '../../../hooks/useScrollbarWidthVar';
import {
  backMayClose,
  requestReturn,
} from '../../../utils/functions/backFromFullView';
import {
  formatActionOnItem,
  formatOpenNowCounts,
} from '../../../utils/functions/local';
import {
  lastUsedTabId,
  thisWindowFirst,
} from '../../../utils/functions/openNow';
import type { OpenTab, OpenWindow } from '../../../utils/functions/openNow';
import {
  openGroupToSession,
  openWindowsToSession,
  suggestTitleForWindow,
} from '../../../utils/functions/openWindowsToSession';
import { ungroupLiveGroup } from '../../../utils/functions/liveTabGroups';
import { copySessionLinks } from '../../../utils/functions/copySessionLinks';
import { tidySessionForExport } from '../../../utils/functions/sessionExportHtml';
import { copyAllLinksItem } from '../../common/rowMenu/copyAllLinksItem';
import { readRecentTabs } from '../../../utils/functions/recentTabs';
import {
  countMatchedTabs,
  matchOpenWindows,
  groupIsDrawn,
  searchTermOf,
} from '../../../utils/functions/openNowSearch';
import {
  closeDuplicateTabs,
  closeOpenGroup,
  closeOpenTab,
  closeOpenWindow,
  withCurrentGroupVisuals,
  withCurrentPlacement,
} from '../../../utils/functions/reopen';
import { offerReopen } from '../../../redux/reopenOffer';
import {
  countLiveDuplicates,
  liveKeptCopies,
} from '../../../utils/functions/liveDuplicates';
import {
  clearReopenFocus,
  pendingReopenFocus,
  subscribeReopenFocus,
} from '../../../redux/reopenFocus';
import {
  pendingNewWindow,
  subscribeNewWindowFollow,
} from '../../../redux/newWindowFollow';
import { unfoldForNewSession } from '../../../redux/unfoldForNewSession';
import { saveToTabContainer } from '../../../redux/slices/tabContainerDataStateSlice';
import { showToast } from '../../../redux/slices/globalStateSlice';
import { TOAST_MESSAGES } from '../../../utils/constants/common';
import type { AppDispatch, RootState } from '../../../redux/store';
import { corners, flushIn, trackClearOfCorners } from '../../../styles/corners';
import { ICON, RADIUS, TYPE } from '../../../styles/scale';
import { paneInsetCss } from '../../../styles/paneInset';

import { RowDragArea } from '../rightpane/rowDrag/RowDragArea';
import OpenNowSearchRow from './OpenNowSearchRow';
import { searchScrollAfter } from './searchScroll';
import OpenNowWindow from './OpenNowWindow';
import {
  OPEN_ITEMS_SCOPE,
  OPEN_TABS_SCOPE,
  OPEN_WINDOWS_SCOPE,
  useOpenNowDrop,
} from './useOpenNowDrop';
import {
  liveGroupCarryOut,
  liveTabCarryOut,
  liveWindowCarryOut,
} from './liveCarryOut';
import {
  carryCopiesIntoOpenNow,
  currentCarry,
  setCarryOpens,
  subscribeCarry,
  useCarried,
  useCarryCopiesIntoOpenNow,
  useCarryCrossedIntoOpenNow,
} from '../../../redux/carry';
import {
  isItemStillThere,
  pickOf,
  sourceWindowOf,
} from '../../../redux/carriedItem';
import { effectiveIncognito } from '../../../utils/functions/openIntoWindow';
import { isIncognitoAllowed } from '../../../utils/functions/restoreSession';
import { readLivePlacement } from '../../../redux/livePlacement';
import { useIsOpenBlockedByTour } from '../../../hooks/useIsOpenBlockedByTour';
import { selectIsDragStepHere } from '../../../redux/firstRun';
import { dropBoxStyle } from '../../common/dropBoxStyle';
import { DropBoxLabel } from '../../common/dropBox';
import {
  OPEN_NOW_FIRST_TARGET,
  OPEN_NOW_LAST_TARGET,
} from '../rightpane/newWindowTarget';
import {
  OPEN_NOW_HEADER_NEW_WINDOW,
  OPEN_NOW_NEW_WINDOW,
  carriedIntoOpenNow,
} from './carriedIntoOpenNow';
import OpenNowNewWindowBlock from './OpenNowNewWindowBlock';
import { useOpenNowCarryReceiver } from './useOpenNowCarryReceiver';
import { useArrival } from './useArrival';
import { onFirstClickOnly } from '../../common/firstClickOnly';
import { panes, prepareLayoutGlide } from '../../common/layoutGlide';

export type OpenNowHeaderAction = {
  icon: IconName;
  // Already translated; it is the control's accessible name and its tooltip.
  label: string;
  onClick: () => void;
  // The run's coach mark finds this action by it.
  tourAnchor?: string;
};

interface OpenNowPaneProps {
  // null while the first read is in flight; [] when it found nothing to list.
  windows: OpenWindow[] | null;
  // KAN-794 (his pick F). Drawn on the heading's line, before the drawer's
  // close, in order: they change the layout, not the tabs.
  titleActions: OpenNowHeaderAction[];
  // KAN-784. The drawer's close, drawn in the header's top-right corner on the
  // heading's line, as a dialog's close is. The wide pane has none.
  close?: OpenNowHeaderAction;
  // The "Open now" heading's id. The pane is a region named by its heading,
  // so its controls are told apart from the saved pane's same-named ones, and
  // the drawer names itself by the same heading (KAN-280 O2).
  headingId: string;
  // The "Open now" heading, for a caller that moves focus to it (the
  // drawer, KAN-280 O2).
  headingRef?: Ref<HTMLHeadingElement>;
  // The search field's text (KAN-330 O14). Held by OpenNowColumn, above the
  // pane ↔ drawer swap, so a resize or a drawer close keeps it.
  searchText: string;
  onSearchTextChange: (text: string) => void;
  // The field. The caller holds it so the drawer can focus it on open (R1).
  searchInputRef: RefObject<HTMLInputElement>;
  // KAN-928. Left out in the drawer, which hands focus back itself.
  onGoneWithFocus?: () => void;
}

// Stands in for `windows` while the first read is in flight, the same array
// every time, so the drag tables built from it are not rebuilt per render.
const NO_WINDOWS: OpenWindow[] = [];
// KAN-280 Part F (D3 A). The windows area only carries out: a window never lands in Open now.
const NOTHING_LANDS = () => {};

// The first control inside a window's block: its collapse chevron (an Icon,
// so role="button" on a div).
function firstControlIn(
  element: Element | null | undefined
): HTMLElement | null {
  const control = element?.querySelector('button, [role="button"]');
  return control instanceof HTMLElement ? control : null;
}

// The Switch buttons of the tab rows drawn, top to bottom (KAN-330 O14b).
// Read from the DOM, like rule 8's neighbours: what is drawn is the truth,
// search, folds and all.
function drawnSwitchButtons(pane: HTMLElement | null): HTMLButtonElement[] {
  return [
    ...(pane?.querySelectorAll<HTMLButtonElement>(
      '[data-open-tab-id] > button'
    ) ?? []),
  ];
}

// A tab row's ×, found by its strip's mark rather than by its place in the
// row (KAN-280 O7b).
function closeControlIn(row: Element | null | undefined): HTMLElement | null {
  const control = row?.querySelector('[data-close-tab] [role="button"]');
  return control instanceof HTMLElement ? control : null;
}

// Rule 8's neighbour: the element after `index`, else the one before. None
// when `index` is -1, i.e. the element is not in the list at all.
function neighbourAt(list: Element[], index: number): Element | undefined {
  if (index === -1) return undefined;
  return list[index + 1] ?? list[index - 1];
}

// KAN-774. The header's one id for its right-click menu.
const OPEN_NOW_HEADER_MENU_ID = 'open-now-header';

// The Open now pane (KAN-280): the browser's live windows, drawn the way the
// saved-session detail draws a saved one. The caller reads Chrome and hands
// the result in as `windows`; the pane closes tabs and windows itself (O7a)
// and saves them (O13).
export default function OpenNowPane({
  windows,
  titleActions,
  close,
  headingId,
  headingRef,
  searchText,
  onSearchTextChange,
  searchInputRef,
  onGoneWithFocus,
}: OpenNowPaneProps) {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t, i18n } = useTranslation();
  // KAN-577 (pick A). The left header's Back (KAN-509), in both Default views; Open now lives only in the full view.
  const backPlan = useBackPlan(true);
  const canGoBack = backPlan !== null && backPlan.kind !== 'none';
  // KAN-886. Dimmed with nowhere to go, its tooltip says why; not while the plan is still being read.
  // KAN-1025. The enabled tip names ⌥⇧F, as Chrome has it bound.
  const fullViewKey = useCommandShortcuts()?.['open-full-view'] ?? '';
  const backTip =
    backPlan?.kind === 'none'
      ? t('BackNowhereToGo')
      : tooltipWithKeys(t, t('Back to your tab'), fullViewKey);
  const dispatch: AppDispatch = useDispatch();
  const paneRef = useRef<HTMLDivElement>(null);
  // Before the DOM goes, so focus can still be read inside it.
  useLayoutEffect(() => {
    const pane = paneRef.current;
    return () => {
      if (pane?.contains(document.activeElement)) onGoneWithFocus?.();
    };
  }, [onGoneWithFocus]);
  const scrollerRef = useRef<HTMLDivElement>(null);
  // KAN-336. The search row sits outside the scroller; this gives it the bar's width.
  const listBoxRef = useRef<HTMLDivElement>(null);
  useScrollbarWidthVar(scrollerRef, listBoxRef);

  // Folded windows, by Chrome window id. Local and unsaved: a live window has
  // no identity worth keeping past this page, and an id Chrome has since
  // closed only means one stale entry nothing reads.
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<number>>(
    () => new Set()
  );

  const inChromeOrder = windows ?? NO_WINDOWS;
  const listEmpty = windows !== null && windows.length === 0;
  // KAN-472. Drawn, searched, dragged and saved in this order; numbered in
  // Chrome's. Memoized: the drop tables are rebuilt when it changes.
  const listed = useMemo(() => thisWindowFirst(inChromeOrder), [inChromeOrder]);
  const tabCount = listed.reduce((sum, w) => sum + w.tabs.length, 0);
  // KAN-475. This window's active tab is this page, which is not listed; the
  // tab it came from wears the active mark instead.
  const thisWindow = listed.find((w) => w.isThisWindow);
  const thisWindowRecent = useRecentTabs(thisWindow?.id ?? null);
  const thisWindowLastUsed = thisWindow
    ? lastUsedTabId(thisWindow, thisWindowRecent)
    : null;

  // KAN-280 Part F. What a row hands the carry (spec O12c): converted as Save window converts it, This window's active tab by its record.
  const recentTabsOf = useCallback(
    (id: number | undefined) =>
      id !== undefined && id === thisWindow?.id ? thisWindowRecent : [],
    [thisWindow, thisWindowRecent]
  );
  const carryTabOut = useCallback(
    (rowId: string) => liveTabCarryOut(listed, rowId, recentTabsOf),
    [listed, recentTabsOf]
  );
  const carryGroupOut = useCallback(
    (rowId: string) => liveGroupCarryOut(listed, rowId, recentTabsOf),
    [listed, recentTabsOf]
  );
  // Round 2 (KAN-1023). The tour's drag step carries tabs and groups only.
  const isDragStep = useSelector(selectIsDragStepHere);
  const carryWindowOut = useCallback(
    (rowId: string) =>
      isDragStep
        ? null
        : liveWindowCarryOut(
            listed,
            rowId,
            (w) => inChromeOrder.indexOf(w) + 1,
            recentTabsOf
          ),
    [isDragStep, listed, inChromeOrder, recentTabsOf]
  );
  const windowRowIds = useMemo(() => listed.map((w) => String(w.id)), [listed]);

  // P1. Open now's own box: the line a drag crosses to become a copy, and the one its receiver fades the card inside.
  const openNowRegion = useCallback(() => paneRef.current, []);

  // P6. A carry from here reads its window's place as Chrome has it now.
  useEffect(() => {
    let last = currentCarry()?.item ?? null;
    return subscribeCarry(() => {
      const now = currentCarry()?.item ?? null;
      if (now === last) return;
      last = now;
      if (now?.source === 'live') void readLivePlacement(now.live);
    });
  }, []);

  const searchTerm = searchTermOf(searchText);
  // A save lands in the saved list, so it waits for that list's search.
  const { isSearching: isSavedSearching } = useSavedSearch();
  // KAN-330 O14a. Computed once per render; null when no search is held.
  const matches =
    searchTerm === null ? null : matchOpenWindows(listed, searchTerm);

  // KAN-330 F1. Folds made during a search, kept apart from the ones before
  // it, so a search shows every match and clearing it puts the user's own
  // folds back. Each search starts from an empty set.
  const [searchCollapsedIds, setSearchCollapsedIds] = useState<
    ReadonlySet<number>
  >(() => new Set());
  const foldedIds = searchTerm === null ? collapsedIds : searchCollapsedIds;
  const setFoldedIds =
    searchTerm === null ? setCollapsedIds : setSearchCollapsedIds;

  // KAN-822 D6. Groups folded during a search, drawing only, beside the windows' set: each search starts with none.
  const [searchFoldedGroupIds, setSearchFoldedGroupIds] = useState<
    ReadonlySet<string>
  >(() => new Set());
  const toggleSearchGroupFold = useCallback((groupId: string) => {
    setSearchFoldedGroupIds((before) => {
      const next = new Set(before);
      if (!next.delete(groupId)) next.add(groupId);
      return next;
    });
  }, []);
  // KAN-822. The groups drawn folded, for the windows' bands and the drop geometry alike: Chrome's collapse outside a search.
  const chromeFoldedGroupIds = useMemo(
    () =>
      new Set(
        listed.flatMap((w) =>
          w.groups.filter((g) => g.collapsed).map((g) => String(g.id))
        )
      ),
    [listed]
  );
  const foldedGroupIds =
    searchTerm === null ? chromeFoldedGroupIds : searchFoldedGroupIds;

  // A search starting (no term -> a term) starts its own folds afresh. Every
  // way the text changes -- typing, the clear ×, Esc -- comes through here.
  const scrollBeforeSearch = useRef<number | null>(null);
  const scrollAfterSearch = useRef<number | null>(null);
  const handleSearchTextChange = (text: string) => {
    if (searchTerm === null && searchTermOf(text) !== null) {
      setSearchCollapsedIds(new Set());
      setSearchFoldedGroupIds(new Set());
    }
    const scroll = searchScrollAfter(
      searchTerm,
      searchTermOf(text),
      scrollerRef.current?.scrollTop ?? 0,
      scrollBeforeSearch.current
    );
    scrollBeforeSearch.current = scroll.before;
    scrollAfterSearch.current = scroll.scrollTo;
    onSearchTextChange(text);
  };
  // KAN-339 B. Applied once the list for the new text is drawn.
  useLayoutEffect(() => {
    const to = scrollAfterSearch.current;
    scrollAfterSearch.current = null;
    if (to !== null && scrollerRef.current !== null) {
      scrollerRef.current.scrollTop = to;
    }
  }, [searchText]);

  // What Collapse all acts on: the windows drawn, so during a search it
  // leaves the folds from before alone.
  const drawnWindows =
    matches === null ? listed : listed.filter((w) => matches.has(w.id));

  // Majority rules, as the saved header's toggle (KAN-206): it asks whether
  // any window on screen is open, so unfolding one by hand never leaves it
  // offering the opposite of what the pane needs.
  const anyWindowOpen = drawnWindows.some((w) => !foldedIds.has(w.id));

  // KAN-280 Part E (O11). Tabs and whole groups are dragged here as in a
  // saved session, and a drop moves the real tabs. Groups are shown only
  // with the grant, so without it there is no group to hold (O11e).
  const hasTabGroupsPermission = useSelector(
    (state: RootState) => state.globalState.hasTabGroupsPermission
  );
  const copyLinksLayout = useSelector(
    (state: RootState) => state.settingsDataState.copyLinksLayout
  );
  // The whole list, not only what a search draws: safe because under a search
  // a tab drag only carries out (O14c amended), which lands nowhere here, and
  // a search that starts mid-drag ends an in-pane drag (KAN-335).
  // KAN-815. A saved carry Open now can open: not under its own search
  // (O14c), not the tour's sample while the tour runs (KAN-413), and still
  // stored. A tab or group is adopted by the lists; a window by the pane.
  const carried = useCarried();
  const savedTabGroups = useSelector(
    (state: RootState) => state.tabContainerDataState.tabGroups
  );
  // Round 2 (KAN-1023). The tour's drag step opens a tab or group dropped
  // here; a window would open in front of the tour.
  const tourBlocked =
    useIsOpenBlockedByTour(
      carried?.source === 'saved' ? carried.ref.tabGroupId : undefined
    ) &&
    !(
      isDragStep &&
      carried?.source === 'saved' &&
      carried.ref.kind !== 'window'
    );
  // KAN-1064. An open tab, group or window carried over Currently open with Option/Ctrl held: a copy, as a saved one.
  const copiesLive = useCarryCopiesIntoOpenNow();
  const takesCarry =
    searchTerm === null &&
    ((carried?.source === 'saved' &&
      !tourBlocked &&
      isItemStillThere(savedTabGroups, carried)) ||
      (carried?.source === 'live' && copiesLive));
  // Drawn -- the boxes, the phantom its lists adopt -- only once the carry
  // has been over Currently open (demo D6): carried onto the session list it
  // is not headed here. A live copy only while it is over it.
  const crossed = useCarryCrossedIntoOpenNow();
  const drawsCarry = takesCarry && (crossed || copiesLive);
  const carriedIn = useMemo(
    () =>
      drawsCarry
        ? carriedIntoOpenNow(savedTabGroups, carried, hasTabGroupsPermission)
        : null,
    [drawsCarry, savedTabGroups, carried, hasTabGroupsPermission]
  );
  const drawsWindowBlock =
    drawsCarry && carried !== null && pickOf(carried).kind === 'window';
  // KAN-892 D. Read once: a saved window lands only in an open window of the kind it opens as.
  const [incognitoAllowed, setIncognitoAllowed] = useState(false);
  useEffect(() => {
    let live = true;
    void isIncognitoAllowed().then((allowed) => {
      if (live) setIncognitoAllowed(allowed);
    });
    return () => {
      live = false;
    };
  }, []);
  const carriedIncognito = useCallback(
    () =>
      carried !== null &&
      effectiveIncognito(
        sourceWindowOf(savedTabGroups, carried)?.incognito,
        incognitoAllowed
      ),
    [carried, savedTabGroups, incognitoAllowed]
  );
  useOpenNowCarryReceiver({
    paneRef,
    scrollerRef,
    takes: takesCarry,
    goToURLText: t('Go to URL'),
    carriedIncognito,
  });
  // While an Open now list drives the adopted carry: the block below lights
  // while the landing is in it, and the + shows wherever a release lands.
  // KAN-949: a live row's drag lights them too; only a saved carry, or a live one copied (KAN-1064), opens a copy.
  const onCarriedLanding = useCallback((windowId: string | undefined) => {
    const light = (target: string, on: boolean) =>
      paneRef.current
        ?.querySelector(`[data-new-window-target="${target}"]`)
        ?.toggleAttribute('data-landing', on);
    light(OPEN_NOW_LAST_TARGET, windowId === OPEN_NOW_NEW_WINDOW);
    light(OPEN_NOW_FIRST_TARGET, windowId === OPEN_NOW_HEADER_NEW_WINDOW);
    if (currentCarry()?.item.source === 'saved' || carryCopiesIntoOpenNow()) {
      setCarryOpens(windowId !== undefined);
    }
  }, []);
  // The header's New window box as drawn: where any row lands as a new window
  // (KAN-949 live, KAN-1005 adopted), never the title, counts or search row
  // around it. A release over the search row, just above the list, moves
  // nothing (KAN-472).
  const measureHeaderBox = useCallback(() => {
    const box = paneRef.current
      ?.querySelector(`[data-new-window-target="${OPEN_NOW_FIRST_TARGET}"]`)
      ?.getBoundingClientRect();
    if (box === undefined) return null;
    return (x: number, y: number) =>
      x >= box.left && x < box.right && y >= box.top && y < box.bottom;
  }, []);
  // An adopted carry lands there as a new window, and the list keeps the drag
  // over the header, as the saved list does over its own.
  const headerLanding = useMemo(
    () => ({ windowId: OPEN_NOW_HEADER_NEW_WINDOW, measure: measureHeaderBox }),
    [measureHeaderBox]
  );

  // KAN-949. Whether an Open now list's drag holds a live row that may go to a
  // new window. Set in the drag's own task, before the engine measures
  // (onHeldChange), so the New window boxes drawn for it are laid out in the
  // frame it measures.
  const [heldOffersNewWindow, setHeldOffersNewWindow] = useState(false);

  const drop = useOpenNowDrop({
    windows: listed,
    hasTabGroups: hasTabGroupsPermission,
    collapsedIds: foldedIds,
    foldedGroupIds,
    carriedIn,
    liveNewWindow: carriedIn === null && heldOffersNewWindow,
  });
  const { offersNewWindow } = drop;
  const onHeldChange = useCallback(
    (rowId: string | undefined) => {
      if (rowId === undefined) setHeldOffersNewWindow(false);
      else if (offersNewWindow(rowId))
        flushSync(() => setHeldOffersNewWindow(true));
    },
    [offersNewWindow]
  );
  // A live row that may go to a new window gets both boxes, as a saved carry
  // does; a saved window too (KAN-1012, his pick A).
  const showsNewWindow =
    carriedIn !== null || heldOffersNewWindow || drawsWindowBlock;
  const drawsNewWindowBlock =
    carriedIn !== null || drawsWindowBlock || heldOffersNewWindow;
  // KAN-949. A live row lands as New window on the drawn header box too.
  const liveNewWindowLandings = useMemo(
    () => ({
      header: {
        windowId: OPEN_NOW_HEADER_NEW_WINDOW,
        measure: measureHeaderBox,
      },
      endWindowId: OPEN_NOW_NEW_WINDOW,
      offers: offersNewWindow,
    }),
    [offersNewWindow, measureHeaderBox]
  );

  const toggleWindow = (id: number) => {
    prepareLayoutGlide(panes('open-now'), 'fold');
    setFoldedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // KAN-280 rule 8. Focus moves BEFORE the close, read from the rows on
  // screen: the closed row is about to go, and the re-read that drops it can
  // land before Chrome answers, taking the row this would have been measured
  // from with it. A later refresh never moves focus.
  const focusAfterWindowCloses = (windowId: number) => {
    const blocks = [
      ...(paneRef.current?.querySelectorAll('[data-open-window-id]') ?? []),
    ];
    const index = blocks.findIndex(
      (block) => block.getAttribute('data-open-window-id') === String(windowId)
    );
    (
      firstControlIn(neighbourAt(blocks, index)) ??
      document.getElementById(headingId)
    )?.focus();
  };

  // KAN-280 O7b: the neighbour's ×, not its Switch button, so a second Enter
  // closes that tab too instead of switching Chrome away from Tab Keeper. A
  // window with no tab left to list is not listed (toOpenWindows), so a row
  // with no neighbour takes its window row with it: focus goes where closing
  // the window would send it, not to a chevron about to vanish.
  const focusAfterTabCloses = (openWindow: OpenWindow, tab: OpenTab) => {
    const block = paneRef.current?.querySelector(
      `[data-open-window-id="${openWindow.id}"]`
    );
    const rows = [...(block?.querySelectorAll('[data-open-tab-id]') ?? [])];
    const index = rows.findIndex(
      (row) => row.getAttribute('data-open-tab-id') === String(tab.id)
    );
    const next = closeControlIn(neighbourAt(rows, index));
    if (next) next.focus();
    else focusAfterWindowCloses(openWindow.id);
  };

  // KAN-311 (O8c). After Reopen, focus goes to the reopened tab's × or the
  // reopened window's chevron, as soon as a re-read lists it -- or at once,
  // if one already has. A row still missing after REOPEN_FOCUS_MS leaves
  // focus where it is.
  const reopenedRow = useSyncExternalStore(
    subscribeReopenFocus,
    pendingReopenFocus
  );
  useEffect(() => {
    if (reopenedRow === null) return;
    const pane = paneRef.current;
    const control =
      reopenedRow.kind === 'tab'
        ? closeControlIn(
            pane?.querySelector(`[data-open-tab-id="${reopenedRow.tabId}"]`)
          )
        : firstControlIn(
            pane?.querySelector(
              `[data-open-window-id="${reopenedRow.windowId}"]`
            )
          );
    if (control === null) return;
    control.focus();
    clearReopenFocus();
  }, [reopenedRow, windows]);

  // KAN-852. A copy opened as a new window: the first window listed that was
  // not listed when it was asked for is scrolled into view, before it paints,
  // and again each time it grows -- a restore adds its tabs after the first,
  // then its groups' bands -- until the ask runs out.
  const newWindowAsk = useSyncExternalStore(
    subscribeNewWindowFollow,
    pendingNewWindow
  );
  const following = useRef<{
    ask: number;
    listed: Set<number>;
    window: { id: number; rows: number } | null;
  } | null>(null);
  useLayoutEffect(() => {
    if (newWindowAsk === null || windows === null) return;
    const f = following.current;
    if (f?.ask !== newWindowAsk) {
      following.current = {
        ask: newWindowAsk,
        listed: new Set(windows.map((w) => w.id)),
        window: null,
      };
      return;
    }
    const shown =
      f.window === null
        ? windows.find((w) => !f.listed.has(w.id))
        : windows.find((w) => w.id === f.window?.id);
    if (shown === undefined) return;
    const rows = shown.tabs.length + shown.groups.length;
    if (f.window !== null && rows <= f.window.rows) return;
    f.window = { id: shown.id, rows };
    paneRef.current
      ?.querySelector(`[data-open-window-id="${shown.id}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [newWindowAsk, windows]);

  // KAN-892 D. A saved window dropped on an open window: its tabs scrolled to, and filled.
  useArrival(paneRef, scrollerRef, windows);

  // A null close means the tab or window was already gone -- a second press
  // before the re-read, say -- so there is nothing to offer (O8a). Each close
  // closes up as a saved delete does (KAN-987) once Chrome's change is read.
  const handleCloseTab = async (openWindow: OpenWindow, tab: OpenTab) => {
    prepareLayoutGlide(panes('open-now'), 'delete');
    focusAfterTabCloses(openWindow, tab);
    const item = await closeOpenTab(openWindow, tab);
    if (item) void dispatch(offerReopen(item));
  };

  const handleCloseWindow = async (openWindow: OpenWindow) => {
    prepareLayoutGlide(panes('open-now'), 'delete');
    focusAfterWindowCloses(openWindow.id);
    const item = await closeOpenWindow(openWindow);
    if (item) void dispatch(offerReopen(item));
  };

  // KAN-867. Each window's extra copies close; one toast offers Reopen for all.
  const handleRemoveDuplicates = async (windows: readonly OpenWindow[]) => {
    // KAN-996 (pick G). The tabs the copies copied light up.
    prepareLayoutGlide(panes('open-now'), 'delete', 'this page', {
      light: windows.flatMap(liveKeptCopies).map((tab) => String(tab.id)),
    });
    const item = await closeDuplicateTabs(windows);
    if (item) void dispatch(offerReopen(item));
  };

  // KAN-696. Moves focus first, as a window's close does: to the window's chevron,
  // or, when the group is every listed tab, the window goes with it, so to where a window close sends it.
  const handleCloseGroup = async (openWindow: OpenWindow, groupId: number) => {
    prepareLayoutGlide(panes('open-now'), 'delete');
    if (openWindow.tabs.every((tab) => tab.groupId === groupId)) {
      focusAfterWindowCloses(openWindow.id);
    } else {
      firstControlIn(
        paneRef.current?.querySelector(
          `[data-open-window-id="${openWindow.id}"]`
        )
      )?.focus();
    }
    const item = await closeOpenGroup(openWindow, groupId);
    if (item) void dispatch(offerReopen(item));
  };

  // KAN-696. The group's tabs as listed, in the group's title as Chrome has it now. Nothing closes.
  const handleSaveGroup = async (openWindow: OpenWindow, groupId: number) => {
    const current = await withCurrentGroupVisuals(
      await withCurrentPlacement(openWindow)
    );
    const container = openGroupToSession(
      current,
      groupId,
      new Date(),
      await readRecentTabs([openWindow.id]),
      t('New Tab Group')
    );
    if (container !== null) {
      prepareLayoutGlide(panes('sessions'), 'arrive');
      void dispatch(saveToTabContainer({ container, scope: 'one-group' })).then(
        () => dispatch(unfoldForNewSession())
      );
    }
  };

  // KAN-696. The tabs stay where they are; a group Chrome no longer has changes nothing.
  // Focus moves to the window's chevron first: the ⋮ goes with the strip on the re-read.
  const handleUngroup = (openWindow: OpenWindow, groupId: number) => {
    // KAN-996 (pick 5-B). The header and strip fade, the tabs glide out.
    prepareLayoutGlide(panes('open-now'), 'reorder');
    firstControlIn(
      paneRef.current?.querySelector(`[data-open-window-id="${openWindow.id}"]`)
    )?.focus();
    void ungroupLiveGroup(
      openWindow.tabs
        .filter((tab) => tab.groupId === groupId)
        .map((tab) => tab.id)
    );
  };

  // KAN-280 O13. The window's tabs as listed are saved, named by rule 1 and
  // announced by rule 2. KAN-774: This window from the header's menu is
  // announced as the current window, as the save row's is.
  const handleSaveWindow = async (
    openWindow: OpenWindow,
    scope: 'one-window' | 'current-window' = 'one-window'
  ) => {
    const title = await suggestTitleForWindow(
      openWindow.id,
      t('New Tab Group')
    );
    const recentTabsOf = await readRecentTabs([openWindow.id]);
    // KAN-988. The new session arrives as every new session does.
    prepareLayoutGlide(panes('sessions'), 'arrive');
    void dispatch(
      saveToTabContainer({
        container: openWindowsToSession(
          // KAN-476. Place and state as Chrome has them now.
          [await withCurrentPlacement(openWindow)],
          title,
          new Date(),
          recentTabsOf
        ),
        scope,
      })
    ).then(() => dispatch(unfoldForNewSession()));
  };

  // Named from This window alone, which is exactly the name box's
  // suggestion; a This window holding only Tab Keeper is not listed, and
  // falls back. Save all and its Copy all links (KAN-783) both read it.
  const suggestSaveAllTitle = async () => {
    const thisWindow = listed.find((w) => w.isThisWindow);
    return thisWindow
      ? await suggestTitleForWindow(thisWindow.id, t('New Tab Group'))
      : t('New Tab Group');
  };

  // In `listed`'s order, This window first, as a capture orders them
  // (windowsInScope), so a restore brings the user back where they were.
  const handleSaveAll = async () => {
    const title = await suggestSaveAllTitle();
    const recentTabsOf = await readRecentTabs(listed.map((w) => w.id));
    // KAN-476. Place and state as Chrome has them now.
    const current = await Promise.all(listed.map(withCurrentPlacement));
    prepareLayoutGlide(panes('sessions'), 'arrive');
    void dispatch(
      saveToTabContainer({
        container: openWindowsToSession(
          current,
          title,
          new Date(),
          recentTabsOf
        ),
        scope: 'all-windows',
      })
    ).then(() => dispatch(unfoldForNewSession()));
  };

  // KAN-774. A This window holding only Tab Keeper is not listed: say so, as the save row does.
  const handleSaveCurrent = () => {
    const thisWindow = listed.find((w) => w.isThisWindow);
    if (thisWindow === undefined) {
      void dispatch(
        showToast({ toastText: TOAST_MESSAGES.NOTHING_TO_SAVE_IN_WINDOW })
      );
      return;
    }
    void handleSaveWindow(thisWindow, 'current-window');
  };

  // With nothing listed there is nothing to save; N1, none while the saved search holds text.
  const canSave = listed.length > 0 && !isSavedSearching;
  const headerDuplicateCount = countLiveDuplicates(listed);
  // KAN-783. Every open window, as Save all would save it, in the session
  // copy's shape. Null while Open now's search holds text (O14e): the copy
  // would carry tabs the search hides. The menu item and the icon (KAN-792).
  const copyAllLinks: OverflowMenuItem | null =
    searchTerm === null
      ? copyAllLinksItem(
          async () =>
            copySessionLinks(
              tidySessionForExport(
                openWindowsToSession(
                  listed,
                  await suggestSaveAllTitle(),
                  new Date(),
                  () => []
                )
              ),
              t,
              i18n.language,
              copyLinksLayout
            ),
          { t, dispatch }
        )
      : null;
  // KAN-774 (his pick A). The header's right-click menu: all three saves, in words. KAN-780 dropped its ⋮.
  // KAN-799 (his pick B). The two saves lead in a row, as a window's Save does; Copy and PDF stay listed.
  const saveItems: OverflowMenuItem[] = [
    {
      key: 'save-all-windows',
      actionRowLabel: t('SaveAllShort'),
      label: t(SAVE_OF['all-windows'].labelKey),
      icon: SAVE_OF['all-windows'].icon,
      onSelect: () => void handleSaveAll(),
    },
    {
      key: 'save-current-window',
      actionRowLabel: t('SaveCurrentShort'),
      label: t(SAVE_OF['current-window'].labelKey),
      icon: SAVE_OF['current-window'].icon,
      onSelect: handleSaveCurrent,
    },
    ...(copyAllLinks === null ? [] : [copyAllLinks]),
    {
      key: 'export-open-windows',
      label: t('Save open windows as PDF'),
      icon: 'ios_share',
      onSelect: () => void exportOpenWindows(dispatch),
    },
    // KAN-867. Last, right-click only; left out while a search hides tabs (O14e).
    ...(searchTerm === null && headerDuplicateCount > 0
      ? [
          {
            key: 'duplicates',
            label: t('RemoveDuplicateTabs', { count: headerDuplicateCount }),
            icon: 'stack_off' as const,
            onSelect: () => void handleRemoveDuplicates(listed),
          },
        ]
      : []),
  ];
  const headerMenu = useRowContextMenu({
    kind: 'openNowHeader',
    ariaLabel: () => formatActionOnItem(t('More actions'), t('Open now'), t),
    itemsFor: () => (canSave ? saveItems : null),
  });

  // Copied from RightPane's containerStyle, so the pane sits in its column the
  // way the saved detail does.
  const paneStyle = css`
    display: flex;
    flex-direction: column;
    padding: 8px 8px;
    ${paneInsetCss}
    height: 100%;
  `;

  // Copied from HeroContainerRight's containerStyle and topStyle, fill
  // included (KAN-686, undoing O1b's step-down).
  const headerStyle = css`
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: space-between;
    background-color: ${COLORS.SECONDARY_COLOR};
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    ${corners(RADIUS.PANEL)}
    font-family: ${FONT_FAMILY};
    user-select: none;
    width: 100%;
  `;

  const topStyle = css`
    display: flex;
    flex-direction: column;
    width: 100%;
  `;

  // A real heading, drawn as the NormalLabel it replaced (KAN-280 O2): the
  // label's declarations on the h2 itself, since an h2 may hold only phrasing
  // content and NormalLabel renders a div. The h2's own margin and bold are
  // reset, and the label's margin-right is padding here, so the h2 keeps the
  // header's full width and the text the same room.
  //
  // KAN-576 undoes O1b's step-down: a session title's
  // TYPE.SECTION/TEXT_COLOR, inside the same 32px line, so nothing moves.
  const headingStyle = css`
    display: flex;
    /* KAN-784. Fills the title line, so the heading keeps the header's width beside no close. */
    flex: 1 1 auto;
    align-items: center;
    height: 32px;
    max-width: 100%;
    min-width: 0;
    margin: 0;
    padding: 0 8px;
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.SECTION};
    font-weight: inherit;
    color: ${COLORS.TEXT_COLOR};
    overflow: hidden;
    white-space: nowrap;
  `;

  // KAN-784. The heading, then the drawer's close at the far end of its line.
  const titleLineStyle = css`
    display: flex;
    align-items: center;
    min-width: 0;
  `;

  // KAN-794. No height of its own, so the line stays the heading's: at a larger
  // root the icon outgrows the heading and would push the list out of line
  // with the saved pane's (searchRowAlignment.spec). Centred, it overflows evenly.
  const titleActionsStyle = css`
    display: flex;
    align-items: center;
    height: 0;
  `;

  // NormalLabel's inner box: text-overflow does not apply to a flex
  // container, so the ellipsis lives on the text's own span.
  const headingTextStyle = css`
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  `;

  // The list box: the search row, then the scroller (KAN-330 P2a). The row
  // is pinned by sitting outside the scroller, as the Saved sessions caption
  // is (O3a): a row laid over the top rows would put hidden rows under the
  // pointer during a drag. The box is copied from TabGroupDetailsContainer's
  // containerStyle, less the overflow, which the scroller now holds.
  const listBoxStyle = css`
    display: flex;
    flex-direction: column;
    flex-grow: 1;
    min-height: 0;
    margin-top: 8px;
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    ${corners(RADIUS.PANEL)}
    user-select: none;
  `;

  const scrollerStyle = css`
    display: flex;
    flex-direction: column;
    flex: 1 1 0;
    min-height: 0;
    overflow: auto;
    /* KAN-888. The bar ends in the panel's bottom corner; the search row sits above its top. */
    ${trackClearOfCorners(RADIUS.PANEL, ['bottom'])}
  `;

  // KAN-330 O14b. The pane is mounted only in the tab view, and only one is
  // mounted at a time (side by side, folded, or in the drawer). Focus and
  // select only: the text changes through the row's onTextChange alone.
  const focusSearchField = () => {
    const input = searchInputRef.current;
    if (input === null) return;
    input.focus();
    input.select();
  };
  useSearchShortcut('openNow', focusSearchField);

  // KAN-739. A rename can take its group out of the search. The title goes on
  // the next read, not with the rename, so this waits for that read.
  const renamedInSearch = useRef<number | null>(null);
  useEffect(() => {
    const groupId = renamedInSearch.current;
    if (groupId === null) return;
    if (matches !== null && groupIsDrawn(listed, matches, groupId)) return;
    renamedInSearch.current = null;
    if (matches !== null && document.activeElement === document.body) {
      focusSearchField();
    }
  });

  // KAN-330 K1. ↓/↑ on a drawn tab's Switch button move to the next or
  // previous one; ↑ on the first goes back to the field. Other targets (a
  // ×, a chevron) keep the keys.
  const handleListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const buttons = drawnSwitchButtons(paneRef.current);
    const index = buttons.findIndex((button) => button === event.target);
    if (index === -1) return;
    event.preventDefault();
    if (event.key === 'ArrowDown') buttons[index + 1]?.focus();
    else if (index === 0) searchInputRef.current?.focus();
    else buttons[index - 1]?.focus();
  };

  const focusFirstDrawnTab = () =>
    drawnSwitchButtons(paneRef.current)[0]?.focus();

  // O14b: only while a search is held. An empty field must never switch
  // Chrome away from Tab Keeper.
  const switchToFirstDrawnTab = () => {
    if (searchTerm === null) return;
    drawnSwitchButtons(paneRef.current)[0]?.click();
  };

  const reservedLineStyle = css`
    visibility: hidden;
  `;

  return (
    <div
      ref={paneRef}
      css={paneStyle}
      role="region"
      aria-labelledby={headingId}
    >
      <div
        css={headerStyle}
        data-open-now-header
        {...headerMenu.rowProps(OPEN_NOW_HEADER_MENU_ID)}
      >
        <div css={topStyle}>
          {/* tabIndex -1: focusable from script (the drawer moves focus here
              on open), never a Tab stop. */}
          <div css={titleLineStyle}>
            <h2
              id={headingId}
              ref={headingRef}
              tabIndex={-1}
              css={headingStyle}
            >
              <span css={headingTextStyle}>{t('Open now')}</span>
            </h2>
            <span css={titleActionsStyle}>
              {titleActions.map((action, index) => (
                // KAN-810. The fold button rides Currently open's edge as the
                // saved session folds: its own box, since this row is 0px tall.
                <span
                  // By position: the caller's list is fixed, and two actions may
                  // share a label.
                  key={index}
                  data-pane-layer={
                    action.tourAnchor === 'fold' ? 'open-now-fold' : undefined
                  }
                  css={css`
                    display: inline-flex;
                  `}
                >
                  <Icon
                    tooltipText={action.label}
                    ariaLabel={action.label}
                    type={action.icon}
                    tourAnchor={action.tourAnchor}
                    onClick={action.onClick}
                    style={
                      !close && index === titleActions.length - 1
                        ? flushIn(['top-right'])
                        : undefined
                    }
                  />
                </span>
              ))}
            </span>
            {close && (
              // KAN-810. Its own layer: it fades as the drawer widens into a column with no close button.
              <span
                data-pane-layer="open-now-close"
                css={css`
                  display: inline-flex;
                `}
              >
                <Icon
                  tooltipText={close.label}
                  ariaLabel={close.label}
                  type={close.icon}
                  onClick={close.onClick}
                  style={flushIn(['top-right'])}
                />
              </span>
            )}
          </div>
          {/* No counts while loading, and none for an empty list: "0 Windows"
              says less than the body's own message does. */}
          {listed.length > 0 && (
            <NormalLabel
              value={formatOpenNowCounts(
                listed.length,
                tabCount,
                matches === null ? null : countMatchedTabs(matches),
                t
              )}
              size={TYPE.META}
              color={COLORS.LABEL_L1_COLOR}
              style="padding-top: 2px; padding-left: 8px;"
            />
          )}
          {/* Words, not a dot: every theme's POSITIVE_COLOR measured under
              3:1 against this header (Justine, 2026-09-24). */}
          <NormalLabel
            value={t('Updates as you browse')}
            size={TYPE.META}
            color={COLORS.LABEL_L2_COLOR}
            style="padding-top: 2px; padding-left: 8px;"
          />
          {/* KAN-491 (D). The count line's room, kept below the text when it
              is left out, so the buttons and the search do not move. */}
          {listed.length === 0 && (
            <span aria-hidden="true" css={reservedLineStyle}>
              <NormalLabel
                value={'\u00a0'}
                size={TYPE.META}
                color={COLORS.LABEL_L1_COLOR}
                style="padding-top: 2px; padding-left: 8px;"
              />
            </span>
          )}
        </div>
        <div
          data-shows-new-window={showsNewWindow ? '' : undefined}
          css={css`
            position: relative;
            display: flex;
            align-items: flex-end;
            padding-top: 8px;
            width: 100%;
            /* KAN-815. The New window box takes the toolbar's place, as the saved header's does (KAN-361). */
            &[data-shows-new-window] > :not([data-new-window-target]) {
              visibility: hidden;
            }
            /* KAN-794. The 8px above, then an icon's box (4px around the glyph;
               border-box), so with nothing listed, and so no icon here, the row
               keeps its height (KAN-491). */
            min-height: calc(8px + ${ICON.DEFAULT} + 8px);
          `}
        >
          {/* Only with something to fold; with no windows it would offer
              "Expand all" over an empty list. */}
          {listed.length > 0 && (
            <Icon
              tooltipText={
                anyWindowOpen
                  ? t('Collapse all windows')
                  : t('Expand all windows')
              }
              ariaLabel={
                anyWindowOpen
                  ? t('Collapse all windows')
                  : t('Expand all windows')
              }
              type={anyWindowOpen ? 'unfold_less' : 'unfold_more'}
              style={flushIn(['bottom-left'])}
              renderGlyph={(glyphCss) => (
                <FoldAllGlyph folds={anyWindowOpen} glyphCss={glyphCss} />
              )}
              onClick={() => {
                prepareLayoutGlide(panes('open-now'), 'fold');
                setFoldedIds(
                  anyWindowOpen
                    ? new Set(drawnWindows.map((w) => w.id))
                    : new Set()
                );
              }}
            />
          )}
          {canSave && (
            <>
              <Icon
                tooltipText={t(SAVE_OF['all-windows'].labelKey)}
                ariaLabel={t(SAVE_OF['all-windows'].labelKey)}
                type={SAVE_OF['all-windows'].icon}
                // KAN-698. A double-click saves once.
                onClick={onFirstClickOnly(() => void handleSaveAll())}
              />
              {/* KAN-780. Beside Save all: one window and two, the same plus, so the pair reads as one family. */}
              <Icon
                tooltipText={t(SAVE_OF['current-window'].labelKey)}
                ariaLabel={t(SAVE_OF['current-window'].labelKey)}
                type={SAVE_OF['current-window'].icon}
                onClick={onFirstClickOnly(handleSaveCurrent)}
              />
              {copyAllLinks !== null && (
                <Icon
                  tooltipText={copyAllLinks.label}
                  ariaLabel={copyAllLinks.label}
                  type={copyAllLinks.icon}
                  onClick={copyAllLinks.onSelect}
                />
              )}
              <Icon
                tooltipText={t('Save open windows as PDF')}
                ariaLabel={t('Save open windows as PDF')}
                type="ios_share"
                onClick={() => void exportOpenWindows(dispatch)}
              />
            </>
          )}
          {/* KAN-577. Add window's chip and corner (HeroContainerRight); dimmed like the left header's Back with nowhere to go.
              margin-top -8px: its 32px outgrew the icons at a 12px root and pushed the list 6px down (searchRowAlignment.spec).
              Shrinks to the room left, label cut with an ellipsis (his pick): ru is 321px, the drawer leaves ~220. */}
          {/* At least 8px between the icons and a shrunk chip. */}
          <span
            aria-hidden="true"
            css={css`
              flex: 1 0 8px;
            `}
          />
          {/* KAN-578. The card lines up with the chip's right edge, its notch under the arrow. */}
          <ClosesThisTab
            wouldClose={() => backMayClose(backPlan)}
            onGo={requestReturn}
            text={t('Going back closes this tab. Pin it to keep it open.')}
            goLabel={t('Go back')}
            pinLabel={t('Pin and go back')}
            align="right"
            notchInset="40px"
            shrinks
            layer="open-now-back"
          >
            {(press) => (
              <>
                {/* KAN-1025 (1-B). ⌥⇧F from the full view presses this first. */}
                <ShortcutPress
                  command="open-full-view"
                  rank={1}
                  press={press}
                />
                <Button
                  text={t('Back to your tab')}
                  iconSize={ICON.SMALL}
                  tooltipText={backTip}
                  ariaLabel={t('Back to your tab')}
                  iconType="arrow_back"
                  onClick={press}
                  ariaDisabled={!canGoBack}
                  iconStyle="padding: 4px 4px 2px 4px;"
                  variant="chip"
                  style={`
                  margin-top: -8px;
                  min-width: 0;
                  height: 32px;
                  & > :first-child {
                    flex-shrink: 0;
                  }
                  & > span {
                    min-width: 0;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                  }
                  font-size: ${TYPE.SECONDARY};
                  padding: 5px 6px 3px 3px;
                  ${flushIn(['bottom-right'])}
                  ${canGoBack ? '' : 'opacity: 0.3;'}
                `}
                />
              </>
            )}
          </ClosesThisTab>
          {showsNewWindow && (
            <div
              data-new-window-target={OPEN_NOW_FIRST_TARGET}
              aria-hidden="true"
              css={[
                dropBoxStyle(COLORS),
                css`
                  position: absolute;
                  inset: 6px 0 0;
                  pointer-events: none;
                `,
              ]}
            >
              <DropBoxLabel text={t('CarryNewWindowTarget')} />
            </div>
          )}
        </div>
      </div>
      {headerMenu.menu}
      <div ref={listBoxRef} data-panel="open-now-list" css={listBoxStyle}>
        <OpenNowSearchRow
          text={searchText}
          onTextChange={handleSearchTextChange}
          inputRef={searchInputRef}
          onArrowDown={focusFirstDrawnTab}
          onEnter={switchToFirstDrawnTab}
        />
        <div
          ref={scrollerRef}
          css={scrollerStyle}
          onKeyDown={handleListKeyDown}
          data-open-now-scroller=""
        >
          {listEmpty && (
            <EmptyListLine
              list="open-now"
              text={t('No other tabs are open.')}
            />
          )}
          {/* KAN-856. An empty list still takes a saved carry: the lists, with no windows, hold just the block. */}
          {listEmpty && !drawsNewWindowBlock ? null : windows !== null &&
            matches !== null &&
            matches.size === 0 ? (
            <NoMatchState query={searchText.trim()} inset={24} scope="open" />
          ) : (
            // The saved pane's two lists over every window (TabDragArea,
            // GroupDragArea), under Open now's own scopes: a tab at a time,
            // and a whole group by its title row. No clampDropToEnds: a
            // window's tab list is nested, and a release outside every window
            // must be refused (isInsideList, KAN-132). Around them, a windows
            // list that only carries out (KAN-280 Part F, D3 A).
            <RowDragArea
              scope={OPEN_WINDOWS_SCOPE}
              rowIds={windowRowIds}
              onMove={NOTHING_LANDS}
              dragKind="window"
              handleSelector="[data-open-window-drag-handle]"
              carryOut={carryWindowOut}
              carryOnly
              // Q3 A: under a search only tab rows pick up; under the saved search nothing goes to the saved side (KAN-610).
              disabled={searchTerm !== null || isSavedSearching}
            >
              <RowDragArea
                scope={OPEN_TABS_SCOPE}
                rowIds={drop.tabs.rowIds}
                onMove={drop.tabs.onMove}
                dragKind="tab"
                dropsAcrossWindows
                resolveDrop={drop.tabs.resolveDrop}
                onDropTargetChange={drop.tabs.onDropTargetChange}
                landsBesideFixedRow={drop.tabs.landsBesideFixedRow}
                fixedRowsRemovedBy={drop.tabs.fixedRowsRemovedBy}
                gapChangesBy={drop.tabs.gapChangesBy}
                fixedRowSelector="[data-fixed-row-id]"
                landingRange={drop.tabs.landingRange}
                acceptsWindow={drop.tabs.acceptsWindow}
                adoptRowId={
                  carriedIn?.kind === 'tab' ? carriedIn.rowId : undefined
                }
                onLandingWindowChange={onCarriedLanding}
                adoptedHeaderLanding={headerLanding}
                liveNewWindowLandings={liveNewWindowLandings}
                onHeldChange={onHeldChange}
                // KAN-280 Part F. Copied out to the saved side, beside the pane (P1); a card from pick-up (KAN-611).
                // KAN-610: under the saved search nothing goes to the saved side; the drag stays in Open now.
                carryOut={isSavedSearching ? undefined : carryTabOut}
                handsOffOutside={openNowRegion}
                // O14c amended (B): under a search a tab row is carried out only.
                carryOnly={searchTerm !== null}
                // Both searches: nothing to carry out, and no in-pane drop under Open now's own search (O14c).
                disabled={searchTerm !== null && isSavedSearching}
              >
                <RowDragArea
                  scope={OPEN_ITEMS_SCOPE}
                  rowIds={drop.items.rowIds}
                  onMove={drop.items.onMove}
                  dragKind="group"
                  dropsAcrossWindows
                  handleSelector="[data-group-drag-handle]"
                  restoreScrollIfNoDrop
                  landingRange={drop.items.landingRange}
                  acceptsWindow={drop.items.acceptsWindow}
                  adoptRowId={
                    carriedIn?.kind === 'group' ? carriedIn.rowId : undefined
                  }
                  onLandingWindowChange={onCarriedLanding}
                  adoptedHeaderLanding={headerLanding}
                  liveNewWindowLandings={liveNewWindowLandings}
                  onHeldChange={onHeldChange}
                  carryOut={isSavedSearching ? undefined : carryGroupOut}
                  handsOffOutside={openNowRegion}
                  disabled={searchTerm !== null}
                >
                  {listed.map((openWindow) => {
                    // Hidden by the search. Numbered by its place in Chrome's
                    // WHOLE list, so "Window 3" stays Window 3 under a search
                    // (O14a) and drawn first (KAN-472).
                    const matchedTabIds =
                      matches === null
                        ? null
                        : (matches.get(openWindow.id) ?? null);
                    if (matches !== null && matchedTabIds === null) return null;
                    return (
                      <OpenNowWindow
                        key={openWindow.id}
                        openWindow={openWindow}
                        number={inChromeOrder.indexOf(openWindow) + 1}
                        lastUsedTabId={
                          openWindow.isThisWindow ? thisWindowLastUsed : null
                        }
                        matchedTabIds={matchedTabIds}
                        searchFoldedGroupIds={
                          searchTerm === null ? null : searchFoldedGroupIds
                        }
                        onSearchGroupFoldToggle={toggleSearchGroupFold}
                        onGroupRenameCommitted={(groupId) => {
                          renamedInSearch.current =
                            matches === null ? null : groupId;
                        }}
                        isOpen={!foldedIds.has(openWindow.id)}
                        onToggle={() => toggleWindow(openWindow.id)}
                        onCloseTab={(tab) =>
                          void handleCloseTab(openWindow, tab)
                        }
                        // Whole-window handlers. The row offers them only while
                        // no search is held (O14e), so they never act on tabs
                        // the search hides.
                        onSaveWindow={() => void handleSaveWindow(openWindow)}
                        onSaveGroup={(groupId) =>
                          void handleSaveGroup(openWindow, groupId)
                        }
                        onUngroup={(groupId) =>
                          handleUngroup(openWindow, groupId)
                        }
                        onCloseGroup={(groupId) =>
                          void handleCloseGroup(openWindow, groupId)
                        }
                        onCloseWindow={
                          openWindow.isThisWindow
                            ? undefined
                            : () => void handleCloseWindow(openWindow)
                        }
                        onRemoveDuplicates={() =>
                          void handleRemoveDuplicates([openWindow])
                        }
                      />
                    );
                  })}
                  {drawsNewWindowBlock && (
                    <OpenNowNewWindowBlock
                      forLiveRow={carriedIn === null && heldOffersNewWindow}
                      phantom={
                        carriedIn === null
                          ? null
                          : {
                              rowId: carriedIn.rowId,
                              kind: carriedIn.kind,
                              pair: carriedIn.pair,
                            }
                      }
                    />
                  )}
                </RowDragArea>
              </RowDragArea>
            </RowDragArea>
          )}
        </div>
      </div>
    </div>
  );
}
