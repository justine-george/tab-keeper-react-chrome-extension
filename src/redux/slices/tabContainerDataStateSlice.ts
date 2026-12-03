import {
  createAsyncThunk,
  createSlice,
  current,
  PayloadAction,
  type ThunkAction,
  type UnknownAction,
} from '@reduxjs/toolkit';
import { v4 as uuidv4, v5 as uuidv5 } from 'uuid';

// `import type`, and it is load-bearing rather than tidiness. A value import
// here completes a cycle -- this slice -> store -> storeConfig -> this slice --
// which leaves the module partially initialised depending on who imports whom
// first. It was harmless only because nothing outside the redux folder imported
// this slice early; the first component to do so (MenuContainer, KAN-136) broke
// nine unrelated keyboard tests with "Cannot read properties of undefined
// (reading 'tabGroups')". RootState is used solely in `as RootState` casts, so
// `import type` is emitted as nothing and the cycle disappears. Same technique,
// same reason, as the header comment in mergeTabData.ts.
import type { RootState } from '../store';
import {
  countDuplicateTabs,
  duplicateTabsIn,
  keptCopiesIn,
  namesKeptCopiesTake,
  type DuplicateScope,
} from '../../utils/functions/duplicateTabs';
import {
  closeFocusModal,
  noteFirstSave,
  noteSessionSaved,
  openFocusModal,
  showToast,
} from './globalStateSlice';
import { initialState } from './tabContainerInitialState';
import {
  getStringDate,
  isBlankTitle,
  normalizeTitle,
  stripEmbeddedFavicons,
} from '../../utils/functions/local';
import { customTitleFrom } from '../../utils/functions/tabTitle';
import { saveLocalSessions } from '../../utils/functions/localSessions';
import {
  newSessionTitleOf,
  titleOfPick,
} from '../../utils/functions/newSessionTitle';
import { landsAsTab, savedItem, type CarriedPick } from '../carriedItem';
import {
  copiesAnything,
  tabsToCopy,
  windowToCopy,
} from '../../utils/functions/liveCopy';
import {
  captureOpenWindows,
  isAlreadySaved,
  savedIncognito,
  type CaptureScope,
} from '../../utils/functions/capture';
import {
  RESTORE_SESSION_MESSAGE,
  RestoreSessionRequest,
  WindowSpec,
} from '../../utils/functions/windows';
import {
  OPEN_INTO_WINDOW_MESSAGE,
  type OpenIntoWindowRequest,
} from '../../utils/functions/openIntoWindow';
import {
  selectSkipsDuplicateTabs,
  selectSkipsTabsAlreadyOpen,
  type OpenSavedWindowsIn,
} from './settingsDataStateSlice';
import {
  bySessionRank,
  createdInstant,
  contentInstant,
} from '../../utils/functions/mergeTabData';
import {
  DEFAULT_WINDOW_HEIGHT,
  DEFAULT_WINDOW_OFFSET_LEFT,
  DEFAULT_WINDOW_OFFSET_TOP,
  DEFAULT_WINDOW_WIDTH,
  TOAST_MESSAGES,
} from '../../utils/constants/common';
import { withASelection } from '../../utils/functions/withOwnSelection';
import { isSampleSession } from '../../utils/functions/sampleSession';
import { TAB_CONTAINER_SLICE_NAME } from '../../utils/constants/actionTypes';
import {
  isSavedGroupSortedBySite,
  isSavedWindowSortedBySite,
  savedSortable,
  sortBySite,
  sortWithinGroup,
} from '../../utils/functions/sortBySite';
import { nameCollator } from '../../utils/functions/nameCollator';
import {
  isSavedWindowGroupsSortedByName,
  savedGroupTitles,
  sortGroupsByName,
} from '../../utils/functions/sortGroupsByName';
import { noteReviewMoment } from '../reviewAsk';
import {
  leaveOutDuplicates,
  urlsIn,
  withoutRepeats,
} from '../../utils/functions/skipDuplicates';
import {
  TAB_GROUP_COLORS,
  isCarriedStillThere,
  partitionTabsIntoItems,
  type TabGroupColor,
} from '../../utils/functions/tabGroups';
import { noteStep } from '../stepGlides';
import { panes, prepareLayoutGlide } from '../../components/common/layoutGlide';
import type { chromeTabGroupData } from '../../utils/functions/tabGroups';
import {
  forgetMissingActiveTab,
  landTab,
  pinnedRunLength,
  tabsAsRestored,
} from '../../utils/functions/pinnedRun';
import {
  isSavedPair,
  itemSlotOutsidePairs,
  savedFollowerIds,
  slotOutsidePairs,
  splitPairs,
} from '../../utils/functions/savedPairs';

export type { chromeTabGroupData };

export interface tabData {
  tabId: string;
  favicon: string;
  title: string;
  url: string;
  // The group this tab belonged to, as windowGroupData.chromeTabGroups[].groupId.
  // Absent means the tab was ungrouped, which is most tabs for most users --
  // which is also why this is an absent field rather than a nullable one: it
  // costs nothing on disk for the common case.
  chromeGroupId?: string;
  // KAN-458. Present only when the tab was pinned; restore pins it again. Never false: absent is unpinned.
  pinned?: true;
  // KAN-460 Part 4. Shared by the two tabs of a Chrome split view; minted per capture, as chromeGroupId is.
  splitId?: string;
  // KAN-824. The user's own name for the tab; title stays the page's. Never empty: absent is unnamed.
  customTitle?: string;
}

// KAN-460 D2. The window states a restore brings back; normal, minimized and locked-fullscreen store nothing.
export type SavedWindowState = 'maximized' | 'fullscreen';

export interface windowGroupData {
  windowId: string;
  windowHeight: number;
  windowWidth: number;
  windowOffsetTop: number;
  windowOffsetLeft: number;
  tabCount: number;
  title: string;
  tabs: tabData[];
  // Optional because every session saved before this change lacks it, and
  // because capture writes nothing here unless the tabGroups permission has
  // been granted. Absent = restore does no grouping.
  chromeTabGroups?: chromeTabGroupData[];
  // KAN-458. The saved tabId restore opens on; absent, or naming no tab, falls back to the first unpinned tab.
  activeTabId?: string;
  // KAN-460. Present only for a maximized or full-screen window; restore applies it last.
  state?: SavedWindowState;
  // KAN-460 Part 3. Present only for an incognito window; restore makes it incognito when Tab Keeper is allowed there.
  incognito?: true;
}

export interface tabContainerData {
  tabGroupId: string;
  // Local wall clock at save time, with no offset recorded, so it cannot be
  // compared across timezones. Kept for display of rows written before
  // createdAt existed; createdAt is the field to order and reason on.
  createdTime: string;
  // The instant the session was saved. Optional because every session stored
  // before this change lacks it; readers fall back to reading createdTime as
  // UTC. See createdInstant in mergeTabData.ts.
  createdAt?: number;
  title: string;
  windowCount: number;
  tabCount: number;
  // KAN-91. No feature reads it. Written only because older versions require it.
  isAutoSave?: boolean;
  isSelected: boolean;
  windows: windowGroupData[];
  // Optional because every document written before this change lacks it.
  // Readers fall back to the container's lastModified; see mergeTabData.ts.
  lastModified?: number;
  // When this session's CONTENTS last changed (KAN-138).
  //
  // Distinct from lastModified, which means "differs from the cloud's copy" and
  // must be bumped by anything that has to sync -- REORDERING INCLUDED, or the
  // reorder is reverted by the next merge (KAN-80, KAN-83, KAN-125). A
  // whole-list sort therefore flattens every lastModified to the same instant,
  // which makes it useless as a "recently changed" ordering.
  //
  // This one is bumped only by edits to what the session HOLDS, never by where
  // it sits in the list. Optional, like createdAt and rank: absent on every
  // session written before it existed, and readers fall back.
  contentModified?: number;

  // Where the user put this session, if they have moved it (KAN-130).
  //
  // IN THE SAME NUMERIC SPACE AS createdInstant -- epoch milliseconds -- which
  // is the decision the whole feature rests on. It lets ranks be SPARSE: only
  // sessions actually dragged carry one, and they still compare correctly
  // against sessions that do not. So a drag writes ONE session rather than
  // renumbering the list, and a list with no ranks sorts exactly as it did
  // before this field existed.
  //
  // The list is in custom order iff any session carries this. That is why there
  // is no stored sort mode: a container-level field would need its own merge
  // rule, and this merge has none for one.
  rank?: number;
  // KAN-862. Set only by an import; absent on every session a save makes.
  importedFrom?: 'bookmarks';
}

// A deleted session has to leave a trace. Merging by tabGroupId alone would
// let the device that still holds a session re-add it on every sync, so the
// user could never delete it from either device.
export interface deletedTabGroup {
  tabGroupId: string;
  deletedAt: number;
}

export interface TabMasterContainer {
  // metadata
  lastModified: number;
  selectedTabGroupId: string | null;

  // data
  tabGroups: tabContainerData[];
  deletedTabGroups?: deletedTabGroup[];
}

export interface addCurrWindowToTabGroupParams {
  tabGroupId: string;
  window: windowGroupData;
}

export interface replaceSessionContentParams {
  tabGroupId: string;
  windows: windowGroupData[];
  now: number;
}

export interface removeDuplicateTabsParams {
  tabGroupId: string;
  // KAN-616. One window or one group in it; absent, the whole session.
  within?: DuplicateScope;
  now: number;
}

export interface sortTabsBySiteParams {
  tabGroupId: string;
  windowId: string;
  now: number;
}

export interface sortGroupTabsBySiteParams extends sortTabsBySiteParams {
  // The saved group's uuid, as chromeTabGroupData.groupId.
  groupId: string;
}

// KAN-746 Part 2. `locale` is the UI language, as sortSessionsParams.
export interface sortWindowGroupsByNameParams extends sortTabsBySiteParams {
  locale: string;
}

export interface addCurrTabToWindowParams {
  tabGroupId: string;
  windowId: string;
  tabData: tabData;
}

export interface updateTabGroupTitleParams {
  tabGroupId: string;
  editableTitle: string;
}

export interface updateWindowGroupTitleParams {
  tabGroupId: string;
  windowId: string;
  editableTitle: string;
}

export interface renameSavedTabParams {
  tabGroupId: string;
  windowId: string;
  tabId: string;
  name: string;
}

export interface updateChromeTabGroupTitleParams {
  tabGroupId: string;
  windowId: string;
  // The uuid minted at capture, as chromeTabGroupData.groupId -- never
  // Chrome's numeric group id. See tabGroups.ts.
  groupId: string;
  editableTitle: string;
}

export interface chromeTabGroupTargetParams {
  tabGroupId: string;
  windowId: string;
  groupId: string;
}

export interface updateChromeTabGroupColorParams extends chromeTabGroupTargetParams {
  color: string;
  // KAN-936. Picks that share one are a single undo step; each still syncs.
  colorPickRun?: number;
}

export interface setChromeTabGroupCollapsedParams extends chromeTabGroupTargetParams {
  collapsed: boolean;
}

export interface addCurrTabToChromeGroupParams extends chromeTabGroupTargetParams {
  tabData: tabData;
}

export interface deleteWindowParams {
  tabGroupId: string;
  windowId: string;
}

export interface deleteTabParams {
  tabGroupId: string;
  windowId: string;
  tabId: string;
}

export interface openWindowParams {
  tabGroupId: string;
  windowId: string;
}

// Move a tab to a position within its own window, and to whatever Chrome group
// owns that position.
//
// Position and membership travel together because grouping is a property on the
// tab rather than a nested collection: a group is a run of the flat array, so
// "where it sits" and "what it belongs to" are one answer, not two.
//
// toChromeGroupId is RESOLVED BY THE CALLER, never inferred here. The drop knows
// which band the pointer was over; recovering that from an index would mean
// reconstructing band geometry inside a reducer.
export interface moveTabParams {
  tabGroupId: string;
  windowId: string;
  // Identity, not a position: the source index is looked up, so a stale index
  // from a list that moved under the caller cannot move the wrong tab.
  tabId: string;
  toIndex: number;
  // Absent means ungrouped.
  toChromeGroupId?: string;
}

// Two windows, which is the whole difference from moveTabParams -- and the
// reason this is a sibling reducer rather than a widened one. moveTabInternal's
// no-op guard and its prune ORDERING both rest on the tab never leaving the
// array it was spliced from (KAN-132).
export interface moveTabAcrossWindowsParams {
  tabGroupId: string;
  fromWindowId: string;
  toWindowId: string;
  // Identity, not a position: the source index is looked up, so a stale index
  // from a list that moved under the caller cannot move the wrong tab.
  tabId: string;
  // Indexes the DESTINATION window with the tab not yet in it.
  toIndex: number;
  // Absent means ungrouped.
  toChromeGroupId?: string;
}

// KAN-942. A saved pair's two tabs, head then follower. `toIndex` indexes the
// destination with both halves lifted out.
export interface moveSavedPairParams {
  tabGroupId: string;
  fromWindowId: string;
  toWindowId: string;
  tabId: string;
  partnerTabId: string;
  toIndex: number;
  // Absent means ungrouped.
  toChromeGroupId?: string;
}

// KAN-942. Either half of the pair to end.
export interface endSavedSplitParams {
  tabGroupId: string;
  windowId: string;
  tabId: string;
}

// Where a window sits inside its session (KAN-129).
//
// No membership axis, which is the whole difference from moveTabParams: a tab
// belongs to a Chrome group, a window belongs to nothing. So the drop rule
// really is just an index, and there is one axis to compare when deciding
// whether a drop changed anything.
// Where a session sits in the left pane (KAN-130).
//
// toIndex indexes the RENDERED list, which is the stored array order -- these
// are the same thing while no search is active, and dragging is disabled while
// one is (KAN-131).
export interface moveSessionParams {
  tabGroupId: string;
  toIndex: number;
}

// Rearrange the session list by a key (KAN-136, closing KAN-106).
//
// A one-shot ACTION, not a mode. It assigns ranks once and stops, which is what
// lets sorting and dragging coexist -- both write the same stored order rather
// than being two rival answers to "what order is this list in". The visible
// consequence is deliberate: a session saved afterwards has no rank, falls back
// to contentInstant, and lands on top rather than in its sorted position.
//
// `locale` is passed in rather than read here: title comparison must be
// locale-aware (Intl.Collator, not `<`), the app ships ten locales, and the
// reducer has no access to the active one. Same shape as getPrettyDate (KAN-85).
//
// Sorting by DATE MODIFIED is not here -- that is clearSessionOrder, because
// returning to the default means REMOVING ranks rather than assigning them.
// Two genuinely different operations, kept as two.
//
// KAN-141 swapped which key gets that treatment. It used to be date SAVED,
// back when the no-rank fallback was createdInstant; now the default order is
// "recently changed first", so date-saved became an ordinary assigning sort
// and date-modified became the free one.
export interface sortSessionsParams {
  by: 'name' | 'tabCount' | 'createdAt';
  locale: string;
}

export interface moveWindowParams {
  tabGroupId: string;
  // Identity, not a position, for the same reason as moveTabParams: the source
  // index is looked up, so a stale index from a list that moved under the
  // caller cannot move the wrong window.
  windowId: string;
  toIndex: number;
}

export interface moveChromeGroupParams {
  tabGroupId: string;
  windowId: string;
  // Identity, not a position, for the same reason as moveTabParams.
  groupId: string;
  // Where the group lands among the window's items (partitionTabsIntoItems),
  // counted with the group itself lifted out -- the drag engine's contract.
  toIndex: number;
}

export interface moveChromeGroupAcrossWindowsParams {
  tabGroupId: string;
  fromWindowId: string;
  toWindowId: string;
  // Identity, not a position, for the same reason as moveChromeGroupParams.
  groupId: string;
  // Index into the DESTINATION's items, with the group not yet among them --
  // see moveChromeGroupAcrossWindowsInternal for why that makes the last
  // valid slot `items.length`, not `length - 1`.
  toIndex: number;
}

// KAN-350. What a drag carries out of a saved session: a tab, a split pair
// (KAN-942, head then follower), a whole Chrome group or a whole window, by id.
export type CarriedRef =
  | { kind: 'tab'; tabGroupId: string; windowId: string; tabId: string }
  | {
      kind: 'pair';
      tabGroupId: string;
      windowId: string;
      tabId: string;
      partnerTabId: string;
    }
  | { kind: 'group'; tabGroupId: string; windowId: string; groupId: string }
  | { kind: 'window'; tabGroupId: string; windowId: string };

// Where a new window goes in its session: before every window, or after.
export type NewWindowPlace = 'first' | 'last';

// KAN-350. Where a carried item goes: an exact spot in another session, or a
// new first or last window (a tab or group only). A tab's toIndex counts the
// destination window's tabs, with the tab not in it; a group's counts that
// window's items (partitionTabsIntoItems); a window's counts the session's
// windows. newWindowId is minted by the caller (intoNewWindow in dropSpecs),
// never here.
export type SessionMove =
  | {
      carried: Extract<CarriedRef, { kind: 'tab' | 'pair' }>;
      to:
        | {
            tabGroupId: string;
            windowId: string;
            toIndex: number;
            toChromeGroupId?: string;
          }
        | { tabGroupId: string; newWindowId: string; at: NewWindowPlace };
    }
  | {
      carried: Extract<CarriedRef, { kind: 'group' }>;
      to:
        | { tabGroupId: string; windowId: string; toIndex: number }
        | { tabGroupId: string; newWindowId: string; at: NewWindowPlace };
    }
  | {
      carried: Extract<CarriedRef, { kind: 'window' }>;
      to: { tabGroupId: string; toIndex: number };
    };

// The three shapes of SessionMove, split by what is carried. TypeScript does
// not narrow `move.to` on the nested `move.carried.kind`, so these guards do
// it; each reads the discriminant and nothing else, so the narrowing is
// exactly what the check proves.
export type TabMove = Extract<
  SessionMove,
  { carried: { kind: 'tab' | 'pair' } }
>;
export type GroupMove = Extract<SessionMove, { carried: { kind: 'group' } }>;
export type WindowMove = Extract<SessionMove, { carried: { kind: 'window' } }>;

export function isTabMove(move: SessionMove): move is TabMove {
  return move.carried.kind === 'tab' || move.carried.kind === 'pair';
}

export function isWindowMove(move: SessionMove): move is WindowMove {
  return move.carried.kind === 'window';
}

// KAN-280 Part F. Where a copy of a live item lands: the places a move goes (SessionMove's `to`), from a pick in a snapshot.
export type SessionCopy =
  | { pick: Extract<CarriedPick, { kind: 'tab' | 'pair' }>; to: TabMove['to'] }
  | { pick: Extract<CarriedPick, { kind: 'group' }>; to: GroupMove['to'] }
  | { pick: Extract<CarriedPick, { kind: 'window' }>; to: WindowMove['to'] };

export type TabCopy = Extract<SessionCopy, { pick: { kind: 'tab' | 'pair' } }>;
export type WindowCopy = Extract<SessionCopy, { pick: { kind: 'window' } }>;

export function isTabCopy(copy: SessionCopy): copy is TabCopy {
  return landsAsTab(copy.pick);
}

export function isWindowCopy(copy: SessionCopy): copy is WindowCopy {
  return copy.pick.kind === 'window';
}

// KAN-1062. Where a copy's window came from: a live one as converted at pick-up, or a saved one as stored (Option/Ctrl held).
export type CopyFrom = 'live' | 'saved';

export interface copyToSessionParams {
  copy: SessionCopy;
  // The live window as converted at pick-up (Q1 A), its place as read at carry start (P6); or the saved window the item is in.
  snapshot: windowGroupData;
  remintNamespace: string;
  now: number;
  // A saved copy lands where its move would: anywhere (no Q2 A), a new window unmarked.
  from: CopyFrom;
}

export interface moveToSessionParams {
  move: SessionMove;
  // The UUID namespace a carried id that collides in the destination is
  // re-minted in: uuidv5(oldId, remintNamespace). Minted by the action
  // creator, so the reducer stays pure and a test can pin every new id.
  remintNamespace: string;
  // The instant the move is stamped at: the source at `now`, the target at
  // `now + 1`. Minted by the action creator, like the namespace.
  now: number;
  // KAN-914. Skip duplicates when saving as it was at the drop, so undo, redo and replay leave out the same tabs; absent is off.
  skipDuplicates?: boolean;
}

// KAN-394 P3. A carried item moved into a session made for it.
export interface moveToNewSessionParams {
  carried: CarriedRef;
  // The new session's id and its one window's id, minted by the action
  // creator so the reducer stays pure and the thunk can read the id.
  tabGroupId: string;
  newWindowId: string;
  now: number;
  // The name when the item and the field give none.
  fallbackTitle: string;
  // A name typed in the session name field; blank when none was.
  typedTitle: string;
  remintNamespace: string;
  // KAN-914. As moveToSessionParams': the new session keeps one copy of each page.
  skipDuplicates?: boolean;
}

// KAN-280 Part F (N1 A). A live item copied into a session made for it.
export interface copyToNewSessionParams {
  pick: CarriedPick;
  // The live window as converted at pick-up (Q1 A).
  snapshot: windowGroupData;
  tabGroupId: string;
  newWindowId: string;
  remintNamespace: string;
  now: number;
  fallbackTitle: string;
  typedTitle: string;
  from: CopyFrom;
}

// Bounds are resolved here rather than inside createWindowWithRetries because
// the defaults come from `window.screen`, which the service worker that shares
// that helper does not have.
export function toWindowSpec(
  windowGroup: windowGroupData,
  focused: boolean
): WindowSpec {
  return {
    tabs: tabsAsRestored(windowGroup.tabs),
    focused,
    bounds: {
      height: windowGroup.windowHeight || DEFAULT_WINDOW_HEIGHT,
      width: windowGroup.windowWidth || DEFAULT_WINDOW_WIDTH,
      top: windowGroup.windowOffsetTop || DEFAULT_WINDOW_OFFSET_TOP,
      left: windowGroup.windowOffsetLeft || DEFAULT_WINDOW_OFFSET_LEFT,
    },
    ...(windowGroup.chromeTabGroups && windowGroup.chromeTabGroups.length > 0
      ? { groups: windowGroup.chromeTabGroups }
      : {}),
    ...(windowGroup.activeTabId === undefined
      ? {}
      : { activeTabId: windowGroup.activeTabId }),
    ...(windowGroup.state === undefined ? {} : { state: windowGroup.state }),
    ...(windowGroup.incognito === true ? { incognito: true } : {}),
  };
}

interface openTabsInAWindowParams {
  tabGroupId: string;
  windowId: string;
  goToURLText: string;
  // KAN-892. The ⋮ menu's other way; absent, Open saved windows decides.
  where?: OpenSavedWindowsIn;
}

// KAN-892. The window the page is in (the popup's is the window it opened over), asked at the press; null when Chrome names none.
async function currentWindowId(): Promise<number | null> {
  try {
    const current: chrome.windows.Window | undefined =
      await chrome.windows.getCurrent();
    return current?.id ?? null;
  } catch {
    return null;
  }
}

// KAN-892. Open's message: into the current window for This window, else (or with no current window) new windows as before.
async function openRequest(
  specs: WindowSpec[],
  where: OpenSavedWindowsIn,
  goToURLText: string,
  pinTabKeeper: boolean,
  skipTabsAlreadyOpen: boolean
): Promise<RestoreSessionRequest | OpenIntoWindowRequest> {
  const windowId = where === 'this-window' ? await currentWindowId() : null;
  return windowId === null
    ? {
        type: RESTORE_SESSION_MESSAGE,
        specs,
        goToURLText,
        closeOtherWindows: false,
        pinTabKeeper,
      }
    : {
        type: OPEN_INTO_WINDOW_MESSAGE,
        windowId,
        specs,
        goToURLText,
        activate: true,
        pinTabKeeper,
        skipTabsAlreadyOpen,
      };
}

// open all tabs under this section in a single window
export const openTabsInAWindow = createAsyncThunk(
  'global/openTabsInAWindow',
  async (params: openTabsInAWindowParams, thunkAPI) => {
    const rootState = thunkAPI.getState() as RootState;
    const state: TabMasterContainer = rootState.tabContainerDataState;

    const tabGroup = state.tabGroups.find(
      (group) => group.tabGroupId === params.tabGroupId
    );

    const windowGroup = tabGroup?.windows.find(
      (window) => window.windowId === params.windowId
    );

    if (!windowGroup) return;

    const request = await openRequest(
      [toWindowSpec(windowGroup, true)],
      params.where ?? rootState.settingsDataState.openSavedWindowsIn,
      params.goToURLText,
      rootState.settingsDataState.pinTabKeeperInNewWindows,
      selectSkipsTabsAlreadyOpen(rootState)
    );
    // KAN-149. The last instant the popup can record anything: sendMessage
    // hands the restore to the worker, which focuses a new window or (This
    // window) activates a tab in this one, either of which closes this popup.
    // Recording the INTENT rather than the confirmed restore is therefore not
    // a shortcut -- there is no later moment, and the worker has no
    // localStorage to write to.
    if (!isSampleSession(params.tabGroupId)) {
      thunkAPI.dispatch(noteReviewMoment({ kind: 'restored' }));
    }
    chrome.runtime.sendMessage(request);
  }
);

interface openAllTabContainerParams {
  tabGroupId: string;
  goToURLText: string;
  // KAN-892. As openTabsInAWindowParams.where.
  where?: OpenSavedWindowsIn;
}

// open all windows under this tab group in separate windows, with corresponding tabs inside
export const openAllTabContainer = createAsyncThunk(
  'global/openAllTabContainer',
  async (params: openAllTabContainerParams, thunkAPI) => {
    const rootState = thunkAPI.getState() as RootState;
    const state: TabMasterContainer = rootState.tabContainerDataState;
    const tabGroup = state.tabGroups.find(
      (group) => group.tabGroupId === params.tabGroupId
    );

    if (!tabGroup) return;

    const request = await openRequest(
      tabGroup.windows.map((windowGroup, index) =>
        toWindowSpec(windowGroup, index === 0)
      ),
      params.where ?? rootState.settingsDataState.openSavedWindowsIn,
      params.goToURLText,
      rootState.settingsDataState.pinTabKeeperInNewWindows,
      selectSkipsTabsAlreadyOpen(rootState)
    );
    // KAN-149. Recorded here for the reason spelled out in openTabsInAWindow:
    // this is the last instant the popup exists. Not for the sample (KAN-7).
    if (!isSampleSession(params.tabGroupId)) {
      thunkAPI.dispatch(noteReviewMoment({ kind: 'restored' }));
    }
    chrome.runtime.sendMessage(request);
  }
);

// KAN-906. What focus mode saves, or null when the open windows are already saved: as they are, or, when repeats are left out, as they would be saved.
function focusSave(
  captured: tabContainerData,
  sessions: tabContainerData[],
  skips: boolean
): tabContainerData | null {
  if (isAlreadySaved(captured, sessions)) return null;
  if (!skips) return captured;
  const { container } = withoutRepeats(captured);
  return isAlreadySaved(container, sessions) ? null : container;
}

interface focusTabContainerParams {
  tabGroupId: string;
  goToURLText: string;
  saveTitle: string;
}

// Ask to switch to a session. Opens the confirmation unless there is nothing
// to close, in which case switching is indistinguishable from restoring and
// the prompt would be asking about windows that do not exist.
export const requestFocusTabContainer = createAsyncThunk(
  'global/requestFocusTabContainer',
  async (params: focusTabContainerParams, thunkAPI) => {
    const state: TabMasterContainer = (thunkAPI.getState() as RootState)
      .tabContainerDataState;

    const openWindows = await new Promise<chrome.windows.Window[]>((resolve) =>
      chrome.windows.getAll({ windowTypes: ['normal'] }, (result) =>
        resolve(result)
      )
    );

    if (openWindows.length === 0) {
      thunkAPI.dispatch(focusTabContainer(params));
      return;
    }

    // Worked out here as well as at the moment of switching, because the
    // dialog must not promise a save that will not happen.
    //
    // 'all-windows' is not a default inherited from anywhere: focus mode
    // closes every normal window (background.ts), so it must save every normal
    // window. The save-row scope must never reach this call (KAN-5).
    const captured = await captureOpenWindows(params.saveTitle, 'all-windows');

    // Nothing to capture is a third case, not a kind of "already saved"
    // (KAN-42). Folding it into `willSave === false` made the dialog say "Your
    // open window is already saved. It will be closed." when nothing was ever
    // saved -- a false claim about the user's data from the one dialog whose
    // whole job is telling them what happens to their tabs.
    //
    // Handled before `willSave` exists rather than by widening it to a
    // tri-state: the boolean is then only ever computed when there is
    // something to save, so it cannot mean two things again. Skipping the
    // prompt is the same call the early return above makes -- there is nothing
    // to warn about losing, since every window being closed is empty, and
    // focusTabContainer already no-ops its own save on a null capture.
    if (captured === null) {
      thunkAPI.dispatch(focusTabContainer(params));
      return;
    }

    const willSave =
      focusSave(
        captured,
        state.tabGroups,
        selectSkipsDuplicateTabs(thunkAPI.getState() as RootState)
      ) !== null;

    thunkAPI.dispatch(
      openFocusModal({
        tabGroupId: params.tabGroupId,
        windowCount: openWindows.length,
        willSave,
      })
    );
  }
);

// Switch to a session: save what is open now, restore the session, then close
// the windows that were open before.
//
// Only the saving half can happen here. chrome.windows.create({focused: true})
// destroys the popup, so anything sequenced after the restore -- above all the
// closing -- would be racing a JS context Chrome has already torn down. The
// worker outlives the popup, so it owns everything from the restore onward.
// Nothing is toasted for the same reason: there would be no popup left to
// show it.
export const focusTabContainer = createAsyncThunk(
  'global/focusTabContainer',
  async (params: focusTabContainerParams, thunkAPI) => {
    const state: TabMasterContainer = (thunkAPI.getState() as RootState)
      .tabContainerDataState;
    const tabGroup = state.tabGroups.find(
      (group) => group.tabGroupId === params.tabGroupId
    );

    thunkAPI.dispatch(closeFocusModal());

    if (!tabGroup) return;

    // Saving comes first, and entirely before the handoff: it is the only
    // thing making this reversible, and it is the last moment the popup is
    // guaranteed to be alive to do it.
    //
    // Unless there is nothing to save. Switching back and forth between two
    // sessions would otherwise mint a near-duplicate on every switch, because
    // the windows being closed are the ones the last switch restored. Saving
    // only genuinely unsaved work keeps the round trip free.
    // 'all-windows' for the same reason as in requestFocusTabContainer above:
    // this is the save that makes closing every window reversible (KAN-5).
    const captured = await captureOpenWindows(params.saveTitle, 'all-windows');
    if (captured) {
      const toSave = focusSave(
        captured,
        state.tabGroups,
        selectSkipsDuplicateTabs(thunkAPI.getState() as RootState)
      );
      if (toSave !== null)
        thunkAPI.dispatch(saveToTabContainerInternal(toSave));
    }

    // Unconditional, and after the save rather than inside it: saving selects
    // what it just saved, so the selection has to be handed back -- but the
    // session switched to is the selected one either way, whether or not
    // anything needed saving.
    thunkAPI.dispatch(selectTabContainer(params.tabGroupId));

    const request: RestoreSessionRequest = {
      type: RESTORE_SESSION_MESSAGE,
      specs: tabGroup.windows.map((windowGroup, index) =>
        toWindowSpec(windowGroup, index === 0)
      ),
      goToURLText: params.goToURLText,
      closeOtherWindows: true,
      pinTabKeeper: (thunkAPI.getState() as RootState).settingsDataState
        .pinTabKeeperInNewWindows,
    };

    // KAN-149. Recorded here for the reason spelled out in openTabsInAWindow:
    // this is the last instant the popup exists. Not for the sample (KAN-7).
    if (!isSampleSession(params.tabGroupId)) {
      thunkAPI.dispatch(noteReviewMoment({ kind: 'restored' }));
    }
    chrome.runtime.sendMessage(request);
  }
);

// What a save covered, for its toast: a capture's scope, or one window the
// Open now pane saved (KAN-280 O13), which is not the current window, or one
// group from it (KAN-696).
export type SavedScope = CaptureScope | 'one-window' | 'one-group';

export interface saveToTabContainerParams {
  container: tabContainerData;
  scope: SavedScope;
}

// KAN-151. The two ways the session list gets rearranged, each wrapping its
// reducer to announce what happened -- the same Internal-reducer-plus-toasting-
// thunk shape saveToTabContainer uses.
//
// The toast fires ONLY when the visible order actually moved. Both reducers
// return early when there is nothing to do (an already-sorted and already-
// pinned list; an order with no ranks to clear), and announcing a change that
// did not happen -- while telling the user to undo it -- is worse than silence.
//
// Compared on the rendered id sequence rather than on ranks: a sort can pin an
// order that already looked right, which writes ranks but moves nothing on
// screen. Nothing was lost in that case, so there is nothing to offer back.
const sessionOrder = (state: RootState): string =>
  state.tabContainerDataState.tabGroups.map((g) => g.tabGroupId).join('\u0000');

function announceIfReordered(
  thunkAPI: { getState: () => unknown; dispatch: (action: unknown) => unknown },
  before: string,
  step: number | null
): void {
  if (sessionOrder(thunkAPI.getState() as RootState) === before) return;

  thunkAPI.dispatch(
    showToast({
      toastText: TOAST_MESSAGES.SESSION_ORDER_CHANGED,
      announcesSavedChange: true,
      announcesStep: step,
    })
  );
}

export const sortSessions = createAsyncThunk(
  'global/sortSessions',
  async (params: sortSessionsParams, thunkAPI) => {
    const getState = thunkAPI.getState as () => RootState;
    const before = sessionOrder(getState());
    // KAN-996 (pick 1-B). Every row glides to its place, and back on undo.
    prepareLayoutGlide(panes('sessions'), 'reorder');
    const step = recordedStep(getState, () =>
      thunkAPI.dispatch(sortSessionsInternal(params))
    );
    noteStep(step, 'sessions', 'reorder');
    announceIfReordered(thunkAPI, before, step);
  }
);

export const resetSessionOrder = createAsyncThunk(
  'global/resetSessionOrder',
  async (_: void, thunkAPI) => {
    const getState = thunkAPI.getState as () => RootState;
    const before = sessionOrder(getState());
    prepareLayoutGlide(panes('sessions'), 'reorder');
    const step = recordedStep(getState, () =>
      thunkAPI.dispatch(clearSessionOrder())
    );
    noteStep(step, 'sessions', 'reorder');
    announceIfReordered(thunkAPI, before, step);
  }
);

// save to tab container and display a toast message
//
/**
 * Whether a save is big enough to be worth being asked about (KAN-149), sized
 * against THIS user rather than against a number (KAN-150).
 *
 * It shipped as `tabCount >= 10`, which was a guess, and measuring it showed
 * why that is not good enough: across a real library the median save was 8, so
 * the constant sat above the middle and counted only the top quarter. Nor can
 * the number be tuned honestly -- the extension carries no analytics by design,
 * so nobody will ever have the data to justify one.
 *
 * "Substantial" only ever meant substantial FOR YOU. Someone whose sessions run
 * to three tabs feels a nine-tab save; someone who banks forty at a time does
 * not. Comparing against their own median says exactly that and needs no
 * constant at all.
 *
 * The first save has no history to be larger than, and returns false. That is
 * right rather than merely convenient: nothing has been demonstrated yet on an
 * install with one session in it.
 *
 * That guard is redundant TODAY and is kept anyway: with no sessions the median
 * works out to NaN, and every comparison against NaN is false, so the answer
 * happens to come out the same (verified -- removing it fails nothing). Leaving
 * it to NaN would make the empty case an accident of IEEE semantics that the
 * next reader has to derive, rather than a decision this function states.
 */
export function isSubstantialSave(
  tabCount: number,
  allExisting: readonly tabContainerData[]
): boolean {
  // KAN-7: a sample is no history, so a list of only samples is an empty one.
  const existing = allExisting.filter((g) => !isSampleSession(g.tabGroupId));
  if (existing.length === 0) return false;

  const counts = existing.map((group) => group.tabCount).sort((a, b) => a - b);
  const middle = Math.floor(counts.length / 2);
  const median =
    counts.length % 2 === 0
      ? (counts[middle - 1] + counts[middle]) / 2
      : counts[middle];

  return tabCount > median;
}

const SAVED_TOAST: Record<SavedScope, string> = {
  'all-windows': TOAST_MESSAGES.SAVE_ALL_WINDOWS_SUCCESS,
  'current-window': TOAST_MESSAGES.SAVE_CURRENT_WINDOW_SUCCESS,
  'one-window': TOAST_MESSAGES.SAVE_WINDOW_SUCCESS,
  'one-group': TOAST_MESSAGES.SAVE_GROUP_SUCCESS,
};

// The scope is carried here only to name the action in the toast. It is not
// re-derived from the captured data: a one-window 'all-windows' save is a real
// case (the user has one window open), and reporting it as "current window
// saved" would describe the browser rather than the button they pressed.
export const saveToTabContainer = createAsyncThunk(
  'global/saveToTabContainer',
  async (params: saveToTabContainerParams, thunkAPI) => {
    const before = thunkAPI.getState() as RootState;
    // KAN-862 R14. An import is no save: its sessions are left out of every first and substantial check.
    const imported = before.settingsDataState.importedSessionIds;
    const existing = before.tabContainerDataState.tabGroups.filter(
      (g) => !imported.includes(g.tabGroupId)
    );
    const { hasHadSavedSession, hasHadOnlyImportedSessions } =
      before.settingsDataState;

    // KAN-906. A new session keeps one copy of each address.
    const { container, leftOut } = selectSkipsDuplicateTabs(before)
      ? withoutRepeats(params.container)
      : { container: params.container, leftOut: 0 };

    const step = recordedStep(thunkAPI.getState as () => RootState, () =>
      thunkAPI.dispatch(saveToTabContainerInternal(container))
    );
    noteStep(step, 'sessions', 'add');

    // KAN-653. The first session kept is a payoff of its own, whatever its
    // size. The sample is no session of the user's (KAN-7), so it neither
    // counts as one already kept nor, saved itself, as a first.
    const isSample = isSampleSession(container.tabGroupId);
    const isFirst = !existing.some((g) => !isSampleSession(g.tabGroupId));
    //
    // KAN-149. Otherwise a SUBSTANTIAL save only -- banking one stray tab is
    // not a moment the extension has visibly earned anything, and counting it
    // would put the ask on ordinary housekeeping.
    //
    // Measured against the sessions ALREADY saved, so read the state before
    // this save was added: comparing the new session against a list that
    // includes itself drags the median toward it, and a save can never be
    // larger than a set it is a member of by the amount it should be.
    //
    // Counted on tabs rather than windows: one window of thirty tabs is the
    // case the product is for, and would score 1 on any window count.
    if (!isSample && isFirst) {
      thunkAPI.dispatch(noteReviewMoment({ kind: 'firstSave' }));
    } else if (!isSample && isSubstantialSave(container.tabCount, existing)) {
      thunkAPI.dispatch(noteReviewMoment({ kind: 'bigSave' }));
    }

    // KAN-875. The pop is for the save itself: synced sessions held end it as a save does, imports alone don't (R14).
    const hadSessionNotImported =
      hasHadSavedSession && !hasHadOnlyImportedSessions;
    const isFirstOnThisDevice = !isSample && isFirst && !hadSessionNotImported;
    if (isFirstOnThisDevice) thunkAPI.dispatch(noteFirstSave());
    // KAN-388. The header mark's shutter, for every session the user saves.
    if (!isSample) thunkAPI.dispatch(noteSessionSaved());

    thunkAPI.dispatch(
      showToast({
        // KAN-1044. With the pop: someone who has saved here before knows what saving is for.
        toastText: isFirstOnThisDevice
          ? TOAST_MESSAGES.FIRST_SAVE_SUCCESS
          : SAVED_TOAST[params.scope],
        announcesSavedChange: true,
        announcesStep: step,
        leftOut,
      })
    );
  }
);

// add current window to the specified tabgroup and display a toast message
export const addCurrWindowToTabGroup = createAsyncThunk(
  // Named for what it does. It shared 'global/saveToTabContainer' with the
  // thunk above until KAN-24: harmless, because createAsyncThunk is a factory
  // with no registry and nothing consumed the string, but it showed two
  // different operations under one name in DevTools and would have made the
  // first `addCase(saveToTabContainer.fulfilled, ...)` match this one too.
  'global/addCurrWindowToTabGroup',
  async (params: addCurrWindowToTabGroupParams, thunkAPI) => {
    const state = thunkAPI.getState() as RootState;
    const target = state.tabContainerDataState.tabGroups.find(
      (g) => g.tabGroupId === params.tabGroupId
    );
    // KAN-906. Only arriving tabs are compared: repeats the session already holds stay.
    const { windows, leftOut } =
      selectSkipsDuplicateTabs(state) && target !== undefined
        ? leaveOutDuplicates([params.window], urlsIn(target))
        : { windows: [params.window], leftOut: 0 };
    const [window] = windows;
    if (window === undefined) {
      thunkAPI.dispatch(
        showToast({ toastText: TOAST_MESSAGES.ADD_WINDOW_ALL_ALREADY_THERE })
      );
      return;
    }

    const step = recordedStep(thunkAPI.getState as () => RootState, () =>
      thunkAPI.dispatch(addCurrWindowToTabGroupInternal({ ...params, window }))
    );
    noteStep(step, 'detail', 'add');

    thunkAPI.dispatch(
      showToast({
        toastText: TOAST_MESSAGES.ADD_CURR_WINDOW_TO_TABGROUP_SUCCESS,
        announcesSavedChange: true,
        announcesStep: step,
        leftOut,
      })
    );
  }
);

// KAN-583, KAN-981. Makes a change and returns the undo step customMiddleware
// recorded for it, or null when it recorded none: a toast offers Undo only when
// one undo takes back this change, and closes when that undo is taken.
// A step pushes the old `present` onto `past`; a selection moves `present` only.
export function recordedStep(
  getState: () => RootState,
  change: () => void
): number | null {
  const before = getState().undoRedo.present;
  change();
  return stepSince(getState, before);
}

// The newest undo step when it takes the state back to `present`, read before a change; else null.
export function stepSince(
  getState: () => RootState,
  present: RootState['undoRedo']['present']
): number | null {
  const { past, present: now } = getState().undoRedo;
  return past[past.length - 1] === present ? (now.savedStepId ?? null) : null;
}

// KAN-468. Every open window, captured as Save does, replaces the session's; the session keeps its name.
export const replaceSessionWithOpenWindows = createAsyncThunk<
  boolean,
  string,
  { state: RootState }
>('global/replaceSessionWithOpenWindows', async (tabGroupId, thunkAPI) => {
  const sessionOf = () =>
    thunkAPI
      .getState()
      .tabContainerDataState.tabGroups.find((g) => g.tabGroupId === tabGroupId);
  const group = sessionOf();
  if (!group) return false;
  const captured = await captureOpenWindows(group.title, 'all-windows');
  // Gone while capturing (deleted, or synced away): nothing to replace.
  if (!captured || !sessionOf()) return false;
  const step = recordedStep(thunkAPI.getState, () =>
    thunkAPI.dispatch(
      replaceSessionContentInternal({
        tabGroupId,
        windows: captured.windows,
        now: Date.now(),
      })
    )
  );
  thunkAPI.dispatch(
    showToast({
      toastText: TOAST_MESSAGES.SESSION_REPLACED,
      announcesSavedChange: true,
      announcesStep: step,
      offersUndo: step !== null,
    })
  );
  return true;
});

// KAN-866. The current window, captured as Save current window does, replaces one saved window; it keeps its id, name and place.
export const replaceWindowWithCurrentWindow = createAsyncThunk<
  boolean,
  { tabGroupId: string; windowId: string },
  { state: RootState }
>(
  'global/replaceWindowWithCurrentWindow',
  async ({ tabGroupId, windowId }, thunkAPI) => {
    const sessionOf = () =>
      thunkAPI
        .getState()
        .tabContainerDataState.tabGroups.find(
          (g) => g.tabGroupId === tabGroupId
        );
    const holdsWindow = () =>
      sessionOf()?.windows.some((w) => w.windowId === windowId) ?? false;
    if (!holdsWindow()) return false;
    const captured = await captureOpenWindows('', 'current-window');
    if (!captured) {
      // The menu hid the item, but the window changed since it last asked.
      thunkAPI.dispatch(
        showToast({ toastText: TOAST_MESSAGES.NOTHING_TO_SAVE_IN_WINDOW })
      );
      return false;
    }
    // Gone while capturing (deleted, or synced away): nothing to replace.
    const session = sessionOf();
    if (!session || !holdsWindow()) return false;
    const windows = session.windows.map((w) =>
      w.windowId === windowId
        ? { ...captured.windows[0], windowId, title: w.title }
        : w
    );
    const step = recordedStep(thunkAPI.getState, () =>
      thunkAPI.dispatch(
        replaceSessionContentInternal({ tabGroupId, windows, now: Date.now() })
      )
    );
    thunkAPI.dispatch(
      showToast({
        toastText: TOAST_MESSAGES.WINDOW_REPLACED,
        announcesSavedChange: true,
        announcesStep: step,
        offersUndo: step !== null,
      })
    );
    return true;
  }
);

// KAN-609, KAN-616. The session, window and group menus' action. Says how many went, with Undo; says nothing when there were none.
export const removeDuplicateTabs = createAsyncThunk<
  void,
  Omit<removeDuplicateTabsParams, 'now'>,
  { state: RootState }
>('global/removeDuplicateTabs', async ({ tabGroupId, within }, thunkAPI) => {
  const session = thunkAPI
    .getState()
    .tabContainerDataState.tabGroups.find((g) => g.tabGroupId === tabGroupId);
  const count = session ? countDuplicateTabs(session, within) : 0;
  if (count === 0 || !session) return;
  // KAN-996 (pick G). The copies leave as a delete does, and the tabs they copied light up.
  const kept = keptCopiesIn(session, within).map((tab) => tab.tabId);
  prepareLayoutGlide(panes('detail'), 'delete', 'this page', { light: kept });
  const step = recordedStep(thunkAPI.getState, () =>
    thunkAPI.dispatch(
      removeDuplicateTabsInternal({ tabGroupId, within, now: Date.now() })
    )
  );
  noteStep(step, 'detail', 'dedupe', kept);
  thunkAPI.dispatch(
    showToast({
      toastText: TOAST_MESSAGES.DUPLICATE_TABS_REMOVED,
      toastParams: { count },
      announcesSavedChange: true,
      announcesStep: step,
      offersUndo: step !== null,
    })
  );
});

// KAN-694. The saved window menu's action. Says so, with Undo; says nothing when the window is already in order.
export const sortTabsBySite = createAsyncThunk<
  void,
  Omit<sortTabsBySiteParams, 'now'>,
  { state: RootState }
>('global/sortTabsBySite', async ({ tabGroupId, windowId }, thunkAPI) => {
  const window = thunkAPI
    .getState()
    .tabContainerDataState.tabGroups.find((g) => g.tabGroupId === tabGroupId)
    ?.windows.find((w) => w.windowId === windowId);
  if (!window || isSavedWindowSortedBySite(window)) return;
  // KAN-996 (pick 2-B). Every row glides to its place, and back on undo.
  prepareLayoutGlide(panes('detail'), 'reorder');
  const step = recordedStep(thunkAPI.getState, () =>
    thunkAPI.dispatch(
      sortTabsBySiteInternal({ tabGroupId, windowId, now: Date.now() })
    )
  );
  noteStep(step, 'detail', 'reorder');
  thunkAPI.dispatch(
    showToast({
      toastText: TOAST_MESSAGES.TABS_SORTED_BY_SITE,
      announcesSavedChange: true,
      announcesStep: step,
      offersUndo: step !== null,
    })
  );
});

// KAN-746. As sortTabsBySite, for one group's tabs.
export const sortGroupTabsBySite = createAsyncThunk<
  void,
  Omit<sortGroupTabsBySiteParams, 'now'>,
  { state: RootState }
>(
  'global/sortGroupTabsBySite',
  async ({ tabGroupId, windowId, groupId }, thunkAPI) => {
    const window = thunkAPI
      .getState()
      .tabContainerDataState.tabGroups.find((g) => g.tabGroupId === tabGroupId)
      ?.windows.find((w) => w.windowId === windowId);
    if (!window || isSavedGroupSortedBySite(window, groupId)) return;
    prepareLayoutGlide(panes('detail'), 'reorder');
    const step = recordedStep(thunkAPI.getState, () =>
      thunkAPI.dispatch(
        sortGroupTabsBySiteInternal({
          tabGroupId,
          windowId,
          groupId,
          now: Date.now(),
        })
      )
    );
    noteStep(step, 'detail', 'reorder');
    thunkAPI.dispatch(
      showToast({
        toastText: TOAST_MESSAGES.TABS_SORTED_BY_SITE,
        announcesSavedChange: true,
        announcesStep: step,
        offersUndo: step !== null,
      })
    );
  }
);

// KAN-746 Part 2. The saved window menu's Sort groups by name, as sortTabsBySite.
export const sortWindowGroupsByName = createAsyncThunk<
  void,
  Omit<sortWindowGroupsByNameParams, 'now'>,
  { state: RootState }
>(
  'global/sortWindowGroupsByName',
  async ({ tabGroupId, windowId, locale }, thunkAPI) => {
    const window = thunkAPI
      .getState()
      .tabContainerDataState.tabGroups.find((g) => g.tabGroupId === tabGroupId)
      ?.windows.find((w) => w.windowId === windowId);
    if (!window || isSavedWindowGroupsSortedByName(window, locale)) return;
    // KAN-996 (pick 3-B). Each group glides to its place as one.
    prepareLayoutGlide(panes('detail'), 'reorder');
    const step = recordedStep(thunkAPI.getState, () =>
      thunkAPI.dispatch(
        sortWindowGroupsByNameInternal({
          tabGroupId,
          windowId,
          locale,
          now: Date.now(),
        })
      )
    );
    noteStep(step, 'detail', 'reorder');
    thunkAPI.dispatch(
      showToast({
        toastText: TOAST_MESSAGES.GROUPS_SORTED_BY_NAME,
        announcesSavedChange: true,
        announcesStep: step,
        offersUndo: step !== null,
      })
    );
  }
);

// KAN-996 (pick 5-B). The saved group menu's Ungroup: the header and strip
// fade, the tabs glide out to their place in the window; undo and redo glide.
export const ungroupSavedGroup = createAsyncThunk<
  void,
  chromeTabGroupTargetParams,
  { state: RootState }
>('global/ungroupSavedGroup', async (params, thunkAPI) => {
  prepareLayoutGlide(panes('detail'), 'reorder');
  const step = recordedStep(thunkAPI.getState, () =>
    thunkAPI.dispatch(ungroupChromeTabGroup(params))
  );
  noteStep(step, 'detail', 'reorder');
});

// KAN-996 (pick 6-B). A saved tab's End split view: the split marks fade; undo and redo fade them too.
export const endSavedSplit = createAsyncThunk<
  void,
  endSavedSplitParams,
  { state: RootState }
>('global/endSavedSplit', async (params, thunkAPI) => {
  prepareLayoutGlide(panes('detail'), 'reorder');
  const step = recordedStep(thunkAPI.getState, () =>
    thunkAPI.dispatch(endSavedSplitInternal(params))
  );
  noteStep(step, 'detail', 'reorder');
});

// KAN-906. Whether Skip duplicates when saving leaves this tab out: the session already has its address.
function leavesOutTab(
  state: RootState,
  tabGroupId: string,
  tab: tabData
): boolean {
  const target = state.tabContainerDataState.tabGroups.find(
    (g) => g.tabGroupId === tabGroupId
  );
  // A tab with no address is never an address to match.
  return (
    selectSkipsDuplicateTabs(state) &&
    target !== undefined &&
    urlsIn(target).has(tab.url)
  );
}

type Added = ThunkAction<boolean, RootState, unknown, UnknownAction>;

// add current tab to the specified window container and display a toast message; returns whether the session changed
export const addCurrTabToWindow =
  (params: addCurrTabToWindowParams): Added =>
  (dispatch, getState) => {
    if (leavesOutTab(getState(), params.tabGroupId, params.tabData)) {
      dispatch(
        showToast({
          toastText: TOAST_MESSAGES.THIS_SESSION_ALREADY_HAS_THIS_TAB,
        })
      );
      return false;
    }
    const before = getState().tabContainerDataState;
    const step = recordedStep(getState, () =>
      dispatch(addCurrTabToWindowInternal(params))
    );
    noteStep(step, 'detail', 'add');

    dispatch(
      showToast({
        toastText: TOAST_MESSAGES.ADD_CURR_TAB_TO_WINDOW_SUCCESS,
        announcesSavedChange: true,
        announcesStep: step,
      })
    );
    return getState().tabContainerDataState !== before;
  };

// The current tab into a Chrome group of a saved window, with no toast; returns whether the session changed.
export const addCurrTabToChromeGroup =
  (params: addCurrTabToChromeGroupParams): Added =>
  (dispatch, getState) => {
    if (leavesOutTab(getState(), params.tabGroupId, params.tabData)) {
      dispatch(
        showToast({
          toastText: TOAST_MESSAGES.THIS_SESSION_ALREADY_HAS_THIS_TAB,
        })
      );
      return false;
    }
    const before = getState().tabContainerDataState;
    const step = recordedStep(getState, () =>
      dispatch(addCurrTabToChromeGroupInternal(params))
    );
    noteStep(step, 'detail', 'add');
    return getState().tabContainerDataState !== before;
  };

// delete tab group by tabGroupId
export const deleteTabContainer = createAsyncThunk<
  void,
  string,
  { state: RootState }
>('global/deleteTabContainer', async (toBeDeletedTabGroupId, thunkAPI) => {
  const step = recordedStep(thunkAPI.getState, () =>
    thunkAPI.dispatch(deleteTabContainerInternal(toBeDeletedTabGroupId))
  );
  noteStep(step, 'sessions', 'delete');

  thunkAPI.dispatch(
    showToast({
      toastText: TOAST_MESSAGES.DELETE_TAB_CONTAINER_SUCCESS,
      announcesSavedChange: true,
      announcesStep: step,
      offersUndo: step !== null,
    })
  );
});

// KAN-595. Back from Recently deleted.
export const restoreDeletedSession = createAsyncThunk<
  void,
  tabContainerData,
  { state: RootState }
>('global/restoreDeletedSession', async (session, thunkAPI) => {
  const step = recordedStep(thunkAPI.getState, () =>
    thunkAPI.dispatch(restoreDeletedSessionInternal(session))
  );
  thunkAPI.dispatch(
    showToast({
      toastText: TOAST_MESSAGES.SESSION_RESTORED,
      announcesSavedChange: true,
      announcesStep: step,
    })
  );
});

// delete window by (tabGroupId, windowId); its toast offers Undo (KAN-641)
export const deleteWindow = createAsyncThunk<
  void,
  deleteWindowParams,
  { state: RootState }
>('global/deleteWindow', async (params, thunkAPI) => {
  const step = recordedStep(thunkAPI.getState, () =>
    thunkAPI.dispatch(deleteWindowInternal(params))
  );
  noteStep(step, 'detail', 'delete');

  thunkAPI.dispatch(
    showToast({
      toastText: TOAST_MESSAGES.DELETE_WINDOW_SUCCESS,
      announcesSavedChange: true,
      announcesStep: step,
      offersUndo: step !== null,
    })
  );
});

// delete tab by (tabGroupId, windowId, tabId); its toast offers Undo (KAN-641)
export const deleteTab = createAsyncThunk<
  void,
  deleteTabParams,
  { state: RootState }
>('global/deleteTab', async (params, thunkAPI) => {
  const step = recordedStep(thunkAPI.getState, () =>
    thunkAPI.dispatch(deleteTabInternal(params))
  );
  noteStep(step, 'detail', 'delete');

  thunkAPI.dispatch(
    showToast({
      toastText: TOAST_MESSAGES.DELETE_TAB_SUCCESS,
      announcesSavedChange: true,
      announcesStep: step,
      offersUndo: step !== null,
    })
  );
});

// KAN-640. A Chrome group and its tabs, said in a toast that offers Undo (KAN-641).
export const deleteChromeTabGroup = createAsyncThunk<
  void,
  chromeTabGroupTargetParams,
  { state: RootState }
>('global/deleteChromeTabGroup', async (params, thunkAPI) => {
  const step = recordedStep(thunkAPI.getState, () =>
    thunkAPI.dispatch(deleteChromeTabGroupInternal(params))
  );
  noteStep(step, 'detail', 'delete');

  thunkAPI.dispatch(
    showToast({
      toastText: TOAST_MESSAGES.DELETE_CHROME_GROUP_SUCCESS,
      announcesSavedChange: true,
      announcesStep: step,
      offersUndo: step !== null,
    })
  );
});

// Only content changes advance a session's timestamp, because a timestamp is
// what the merge ranks copies by: letting browsing move one would make this
// device's stale copy outrank a real edit on another.
//
// Selection now stamps nothing at all -- neither here nor the container-wide
// timestamp (KAN-58). It used to move the container one, which reached these
// sessions anyway through sessionTimestamp's fallback for any session lacking
// its own; keeping selection out of `touch` only ever confined that to legacy
// data rather than preventing it.
//
// `at` is for the reducers that stamp sessions in a set order
// (moveToSessionInternal, saveImportedSessionsInternal); every other caller stamps now.
function touch(group: tabContainerData, at: number = Date.now()): void {
  group.lastModified = at;
}

// The session's CONTENTS changed (KAN-138) -- as opposed to merely its place in
// the list.
//
// THE LINE: did the SESSION change, or did the session's PLACE IN THE LIST
// change? Everything in the first group calls this; only the second calls
// plain `touch`.
//
//   this        adding or removing a window, a tab or a Chrome group; renaming
//               the session, a window or a group; recolouring or ungrouping;
//               and dragging tabs within a window or windows within a session
//   plain touch moveSessionInternal, sortSessionsInternal, clearSessionOrder,
//               and an import's new sessions (KAN-862: created, not edited)
//
// Dragging a tab or a window rearranges what the session HOLDS, so it counts.
// Dragging the session rearranges the LIST, so it does not -- and it must not,
// or reordering the list would rewrite the very key the list is ordered by and
// the drag would fight itself.
//
// Stated as a question about the session rather than as a list of reducers,
// because a list of reducers is not a rule and the next person adding one
// would have nothing to check their case against.
//
// A narrower line was tried first -- structural edits only, matching the set
// that used to call `stampCreated` before KAN-139 -- and rejected in review:
// it made a window drag a modification that did not update the modified date,
// which is a field that needs a footnote to explain. The old set was never a
// designed boundary anyway, just wherever those calls happened to sit.
//
// The cost is accepted and real: an edit resurfaces its session, so renaming
// one moves it to the top of the list. That is what every recently-edited list
// does, and it is what asking for "date edited" means.
//
// An undo restores contentModified from its snapshot rather than setting it to
// now, which is why applyUndoSnapshot must NOT use this.
// Takes the whole state, not just the group, because bumping contentModified
// is only half the job now (KAN-141). That field is the list's ordering key,
// and THE STORED ARRAY IS THE DISPLAY ORDER -- nothing sorts at render. Bump
// the key without moving the row and the edited session keeps its old place
// until the next merge re-derives the array, so the visible dates read out of
// order in the default view. That is precisely the scramble this ticket set
// out to remove, arriving through the back door.
//
// Passing state is what makes forgetting impossible: the old one-argument form
// no longer compiles, so a new content reducer cannot bump the key and leave
// the array behind.
function touchContent(
  state: TabMasterContainer,
  group: tabContainerData,
  at: number = Date.now()
): void {
  touch(group, at);
  group.contentModified = at;
  resortSessions(state);
}

// Put the array back in the order sessionRank defines. Re-sorts rather than
// splicing the one group to the front, because "front" is only right when
// nothing carries a rank: after an explicit sort every session has one, ranks
// win over contentInstant, and a pinned list must stay pinned through an edit.
// Sorting by the same key the merge uses gets both cases without a branch.
function resortSessions(state: TabMasterContainer): void {
  state.tabGroups.sort(
    (a, b) => rankOf(b) - rankOf(a) || compareIds(a.tabGroupId, b.tabGroupId)
  );
}

// The key the session list is ordered by, newest/highest first (KAN-130).
//
// Imported rather than reimplemented: the merge sorts on exactly this, and two
// implementations of "where does this session go" drifting apart is how a drag
// gets silently undone by the next sync. One direction only -- mergeTabData
// imports nothing from here as a value, deliberately, so it stays DOM-free.
function rankOf(group: tabContainerData): number {
  return group.rank ?? contentInstant(group);
}

// The tiebreak every session ordering here uses, matching the merge's own
// (`compareAsc` in mergeTabData). Its job is to make the result TOTAL: without
// it, two sessions with equal keys could come out in either order, and two
// devices sorting the same data would not converge.
function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

// Ranks are sparse and live in createdInstant's space, so a session dropped
// between two others takes the midpoint of its new neighbours.
//
// Returns null when there is no value strictly between them -- two sessions
// saved in the same millisecond, or a gap already halved past a double's
// precision. The caller renormalises rather than writing an ambiguous rank,
// because an ambiguous rank lets two devices sort the same data differently,
// which is the one thing the merge must never allow.
const END_GAP = 60_000;

function rankBetween(
  above: number | null,
  below: number | null
): number | null {
  if (above === null && below === null) return null;
  // Dropped at the top or the bottom: step clear of the only neighbour.
  if (above === null) return below! + END_GAP;
  if (below === null) return above - END_GAP;

  const mid = above + (below - above) / 2;
  return mid > below && mid < above ? mid : null;
}

// Give every session an explicit, evenly spaced rank in the array's current
// order. The escape hatch for the two cases rankBetween cannot answer; it
// touches every session, which is why it is a fallback and not the mechanism.
function renormalise(groups: tabContainerData[], now: number): void {
  groups.forEach((group, index) => {
    group.rank = now - index * END_GAP;
    touch(group);
  });
}

// The session / window / group walk the three Chrome-group reducers share.
//
// Returns null rather than throwing when any level is missing, which is the
// same shape the sibling reducers use: an id that does not resolve means the
// action arrived for data that is no longer there, and doing nothing is the
// correct outcome. Written once so a missed guard cannot differ between them.
function locateChromeTabGroup(
  state: TabMasterContainer,
  tabGroupId: string,
  windowId: string,
  groupId: string
): {
  container: tabContainerData;
  containerIndex: number;
  window: windowGroupData;
  windowIndex: number;
} | null {
  const containerIndex = state.tabGroups.findIndex(
    (tabGroup) => tabGroup.tabGroupId === tabGroupId
  );
  if (containerIndex === -1) return null;

  const container = state.tabGroups[containerIndex];
  const windowIndex = container.windows.findIndex(
    (window) => window.windowId === windowId
  );
  if (windowIndex === -1) return null;

  const window = container.windows[windowIndex];
  const exists = window.chromeTabGroups?.some(
    (group) => group.groupId === groupId
  );
  if (!exists) return null;

  return { container, containerIndex, window, windowIndex };
}

// Do two copies of a session carry the same content?
//
// Used by restoreContainer to tell the sessions a restore is reverting from
// the ones it is merely carrying along unchanged (KAN-55).
//
// Written out rather than JSON.stringify-compared because key order is not
// guaranteed to match: an imported container has been through JSON.parse,
// while the live one was built by these reducers. Two equal sessions with
// different key order would compare unequal, and every import would then
// assert every session it contains.
//
// `lastModified` is deliberately excluded. It is the thing the caller is
// deciding whether to rewrite, so including it would make every session that
// had ever been touched look changed.
function sameSessionContent(a: tabContainerData, b: tabContainerData): boolean {
  return (
    a.title === b.title &&
    a.createdTime === b.createdTime &&
    a.createdAt === b.createdAt &&
    // Where the user put this session (KAN-130). A new field is a new hole in
    // this comparator until it is read here: a session whose only change is its
    // rank would compare EQUAL, be handed back with its snapshot timestamp, and
    // lose the next merge to the cloud copy that still holds the drag -- the
    // undo applying and then silently reverting. That is KAN-80, KAN-83 and
    // KAN-125, three times over.
    //
    // `undefined === undefined` is the common case and is correct: a session
    // that has never been dragged compares equal to itself.
    a.rank === b.rank &&
    // `contentModified` (KAN-138) is deliberately NOT compared, which is the
    // opposite call from `rank` above, so the reasoning is recorded here
    // rather than left to be re-derived.
    //
    // It is synced, so by the rule stated above it looks like a hole. It is
    // not reachable as one: `touchContent` is the only writer, and every call
    // site sits beside a change this comparator already sees -- a title, a
    // tab, a window, a Chrome group. No reducer can move it alone, so adding
    // it here would never change an answer.
    //
    // What it WOULD change is the reverse case. A session edited and then
    // manually edited back -- rename A->B->A -- has identical content and two
    // advanced timestamps; comparing them would report it changed and stamp a
    // session that is byte-identical to its snapshot. That is the direction
    // the control in undoWindowReorderSurvivesSync.test.ts exists to catch.
    //
    // So: add it the moment a reducer touches `contentModified` without
    // touching anything else, and not before (KAN-139).
    a.windowCount === b.windowCount &&
    a.tabCount === b.tabCount &&
    a.windows.length === b.windows.length &&
    a.windows.every((window, i) => sameWindowContent(window, b.windows[i]))
  );
}

// isSelected is not compared: it is per-device view state, not content, and
// the merge already ignores it for the same reason.
//
// Chrome tab groups ARE content (KAN-125). They are synced, and applyTabGroups
// writes them straight back to Chrome on the next restore, so a group's name
// and colour are exactly as much the user's data as a window's title is.
// Leaving them out meant a session whose only change was a group edit compared
// EQUAL here, so reconcileAssertedContainer stamped nothing, handed the
// reverted session back with its snapshot timestamp, and the cloud copy
// holding the edit won the next merge -- the undo applied and sync put the
// edit straight back. Recolour, rename and ungroup all landed in that hole;
// delete-group and add-tab-to-group did not, only because they happen to
// change tabs.length as well.
function sameWindowContent(a: windowGroupData, b: windowGroupData): boolean {
  return (
    a.windowId === b.windowId &&
    a.title === b.title &&
    a.windowHeight === b.windowHeight &&
    a.windowWidth === b.windowWidth &&
    a.windowOffsetTop === b.windowOffsetTop &&
    a.windowOffsetLeft === b.windowOffsetLeft &&
    a.tabCount === b.tabCount &&
    // KAN-458. Content: a backup Replace or Merge that changes only the active tab must outrank the cloud.
    a.activeTabId === b.activeTabId &&
    // KAN-460. Content: a backup or undo that changes only a window's state must outrank the cloud.
    a.state === b.state &&
    // KAN-460 Part 3. Content, as state is.
    a.incognito === b.incognito &&
    a.tabs.length === b.tabs.length &&
    a.tabs.every(
      (tab, i) =>
        tab.tabId === b.tabs[i].tabId &&
        tab.title === b.tabs[i].title &&
        tab.url === b.tabs[i].url &&
        tab.favicon === b.tabs[i].favicon &&
        tab.pinned === b.tabs[i].pinned &&
        tab.splitId === b.tabs[i].splitId &&
        // KAN-824. Content: an undone rename must outrank the cloud's renamed copy.
        tab.customTitle === b.tabs[i].customTitle &&
        // The join key to chromeTabGroups. Ungrouping already shows up in the
        // group list below, but this is the field that says WHICH group a tab
        // belongs to, and a comparator that ignores it is one refactor away
        // from missing a move between groups.
        tab.chromeGroupId === b.tabs[i].chromeGroupId
    ) &&
    sameChromeTabGroups(a.chromeTabGroups, b.chromeTabGroups)
  );
}

// Absent and empty are the same state: a window saved before KAN-11, or by a
// device without the tabGroups permission, carries no array at all, and that
// must not read as a difference from a window whose last group was ungrouped.
function sameChromeTabGroups(
  a: chromeTabGroupData[] | undefined,
  b: chromeTabGroupData[] | undefined
): boolean {
  const left = a ?? [];
  const right = b ?? [];
  return (
    left.length === right.length &&
    left.every(
      (group, i) =>
        group.groupId === right[i].groupId &&
        group.title === right[i].title &&
        group.color === right[i].color &&
        group.collapsed === right[i].collapsed
    )
  );
}

// `stampCreated` used to live here, rewriting createdTime and createdAt to now
// from the six structural-edit reducers -- add window, add tab, add tab to a
// Chrome group, delete Chrome group, delete window, delete tab (KAN-139).
//
// It was not a stray bug. Those six are exactly the edits that change what a
// session HOLDS, and re-stamping them made the left pane resurface a session
// you had just added tabs to. That is "recently changed first" ordering,
// implemented by overwriting the creation date because until KAN-136 there was
// no other way to ask for recency. KAN-136 shipped a sort by edit date (now "Date edited")
// on KAN-138's `contentModified`, so the impersonation is redundant -- and it was
// actively lying: a session saved in July claimed today's date because one tab
// was deleted from it.
//
// createdTime/createdAt are now written exactly once, at capture
// (capture.ts:255-261, one `now` for both so the string and the instant cannot
// disagree). Nothing rewrites them afterwards.
// A removed session has to leave a trace, or the device that still holds it
// re-adds it on the next merge and the user can never delete it anywhere.
// Re-deleting an id refreshes its timestamp rather than appending a duplicate.
function bury(
  state: TabMasterContainer,
  tabGroupId: string,
  at: number = Date.now()
): void {
  const graves = (state.deletedTabGroups ??= []);
  const existing = graves.find((g) => g.tabGroupId === tabGroupId);
  if (existing) {
    existing.deletedAt = at;
  } else {
    graves.push({ tabGroupId, deletedAt: at });
  }
}

// The ids a session already uses, by kind. A carried id found here is
// re-minted before it lands (Review Focus 4): two tabs sharing an id share a
// row key, and two groups sharing one in a window draw as one band.
interface SessionIds {
  tabs: Set<string>;
  groups: Set<string>;
  windows: Set<string>;
}

function idsIn(session: tabContainerData): SessionIds {
  const ids: SessionIds = {
    tabs: new Set(),
    groups: new Set(),
    windows: new Set(),
  };
  for (const window of session.windows) {
    ids.windows.add(window.windowId);
    for (const tab of window.tabs) ids.tabs.add(tab.tabId);
    for (const group of window.chromeTabGroups ?? []) {
      ids.groups.add(group.groupId);
    }
  }
  return ids;
}

// Re-mints, in place, every id of these tabs and this group that `taken`
// already holds. A re-minted group id is rewritten on its tabs, which is
// what keeps them its members.
function remintTabsAndGroups(
  tabs: tabData[],
  groups: chromeTabGroupData[],
  taken: SessionIds,
  remint: (id: string) => string
): void {
  for (const tab of tabs) {
    if (taken.tabs.has(tab.tabId)) tab.tabId = remint(tab.tabId);
  }
  for (const group of groups) {
    if (!taken.groups.has(group.groupId)) continue;
    const old = group.groupId;
    group.groupId = remint(old);
    for (const tab of tabs) {
      if (tab.chromeGroupId === old) tab.chromeGroupId = group.groupId;
    }
  }
}

// Where a carried tab or group lands: a new window, first or last, or a spot in a
// window the destination already has. Resolved before anything changes, so
// a destination that is gone moves nothing.
type TabsLanding =
  | { kind: 'new-window'; newWindowId: string; at: NewWindowPlace }
  | {
      kind: 'in-window';
      window: windowGroupData;
      toIndex: number;
      toChromeGroupId: string | undefined;
    };

function tabsLandingIn(
  target: tabContainerData,
  to: (TabMove | GroupMove)['to']
): TabsLanding | null {
  if ('newWindowId' in to) {
    return { kind: 'new-window', newWindowId: to.newWindowId, at: to.at };
  }
  const window = target.windows.find((w) => w.windowId === to.windowId);
  if (!window) return null;
  const toChromeGroupId =
    'toChromeGroupId' in to ? to.toChromeGroupId : undefined;
  // A band the drop joins must still be there, or there is nothing to join
  // (the same rule tabDrop's targetIds applies).
  if (
    toChromeGroupId !== undefined &&
    !(window.chromeTabGroups ?? []).some((g) => g.groupId === toChromeGroupId)
  ) {
    return null;
  }
  return { kind: 'in-window', window, toIndex: to.toIndex, toChromeGroupId };
}

// Whether a carried tab, pair or group is ALL its window holds, so moving it
// into a new window would make the same window again. A tab or pair must be
// loose: a grouped one leaves its group as it moves, which is a change.
function isAllOfWindow(
  w: windowGroupData,
  carried: (TabMove | GroupMove)['carried']
): boolean {
  if (carried.kind === 'pair') {
    return (
      w.tabs.length === 2 &&
      isSavedPair(w.tabs, carried.tabId, carried.partnerTabId) &&
      w.tabs[0].chromeGroupId === undefined
    );
  }
  if (carried.kind === 'tab') {
    const [only, ...rest] = w.tabs;
    return (
      rest.length === 0 &&
      only?.tabId === carried.tabId &&
      only.chromeGroupId === undefined
    );
  }
  const [only, ...rest] = partitionTabsIntoItems(w.tabs, w.chromeTabGroups);
  return (
    rest.length === 0 &&
    only?.kind === 'group' &&
    only.group.groupId === carried.groupId
  );
}

// A tab or pair out of `from`, loose: a group it leaves empty loses its entry
// (the moveTabAcrossWindowsInternal rule). Null when it isn't there to lift.
function liftLoose(
  from: windowGroupData,
  carried: Extract<CarriedRef, { kind: 'tab' | 'pair' }>
): tabData[] | null {
  if (
    carried.kind === 'pair' &&
    !isSavedPair(from.tabs, carried.tabId, carried.partnerTabId)
  ) {
    return null;
  }
  const index = from.tabs.findIndex((t) => t.tabId === carried.tabId);
  if (index === -1) return null;
  const lifted = from.tabs.splice(index, carried.kind === 'pair' ? 2 : 1);
  const leftGroupId = lifted[0].chromeGroupId;
  for (const tab of lifted) delete tab.chromeGroupId;
  if (
    leftGroupId !== undefined &&
    !from.tabs.some((t) => t.chromeGroupId === leftGroupId)
  ) {
    from.chromeTabGroups = (from.chromeTabGroups ?? []).filter(
      (g) => g.groupId !== leftGroupId
    );
  }
  return lifted;
}

// KAN-942. A splitId the window holds would make four tabs share it, and no pair: one re-mint gives both halves the same new id.
function remintSplits(
  tabs: tabData[],
  landingIn: readonly tabData[],
  remint: (id: string) => string
): void {
  const taken = new Set(landingIn.map((t) => t.splitId));
  for (const tab of tabs) {
    if (tab.splitId !== undefined && taken.has(tab.splitId)) {
      tab.splitId = remint(tab.splitId);
    }
  }
}

// The bounds a new window takes, and a copy's incognito mark (a move's new window stays unmarked, as before).
type NewWindowLook = Pick<
  windowGroupData,
  | 'windowHeight'
  | 'windowWidth'
  | 'windowOffsetTop'
  | 'windowOffsetLeft'
  | 'incognito'
>;

const boundsOf = (w: windowGroupData): NewWindowLook => ({
  windowHeight: w.windowHeight,
  windowWidth: w.windowWidth,
  windowOffsetTop: w.windowOffsetTop,
  windowOffsetLeft: w.windowOffsetLeft,
});

// KAN-350, KAN-280 Part F. Lands tabs (one, or a group's run with its entry) where `landing` says, ids re-minted against `target` as it now is.
function landTabsIn(
  target: tabContainerData,
  landing: TabsLanding,
  tabs: tabData[],
  group: chromeTabGroupData | undefined,
  look: NewWindowLook,
  remint: (id: string) => string
): void {
  const taken = idsIn(target);
  remintTabsAndGroups(tabs, group === undefined ? [] : [group], taken, remint);
  if (landing.kind === 'in-window') {
    remintSplits(tabs, landing.window.tabs, remint);
  }

  if (landing.kind === 'new-window') {
    // Unnamed as a captured window is (KAN-394 L4). First or last, as the drop
    // target said (S2 A, S3 A; KAN-361, KAN-366).
    const newWindow: windowGroupData = {
      windowId: taken.windows.has(landing.newWindowId)
        ? remint(landing.newWindowId)
        : landing.newWindowId,
      ...look,
      tabCount: tabs.length,
      title: '',
      tabs,
      ...(group === undefined ? {} : { chromeTabGroups: [group] }),
    };
    if (landing.at === 'first') target.windows.unshift(newWindow);
    else target.windows.push(newWindow);
    target.windowCount += 1;
  } else if (group === undefined) {
    const slot = slotOutsidePairs(
      landing.window.tabs,
      new Set(),
      clampIndex(landing.toIndex, landing.window.tabs.length)
    );
    // KAN-458. Its group, and its pin by where it landed. A pair's two tabs (KAN-486) land as one.
    for (const tab of tabs) {
      landTab(tab, landing.window.tabs, slot, landing.toChromeGroupId);
    }
    landing.window.tabs.splice(slot, 0, ...tabs);
    landing.window.tabCount += tabs.length;
  } else {
    const items = partitionTabsIntoItems(
      landing.window.tabs,
      landing.window.chromeTabGroups
    );
    // KAN-458. Never inside the pinned run (groupLandingRange offers no such slot).
    const slot = itemSlotOutsidePairs(
      items,
      savedFollowerIds(landing.window.tabs),
      Math.max(
        clampIndex(landing.toIndex, items.length),
        pinnedRunLength(landing.window.tabs)
      )
    );
    items.splice(slot, 0, { kind: 'group', group, tabs });
    landing.window.tabs = items.flatMap((item) =>
      item.kind === 'tab' ? [item.tab] : item.tabs
    );
    landing.window.chromeTabGroups = [
      ...(landing.window.chromeTabGroups ?? []),
      group,
    ];
    landing.window.tabCount += tabs.length;
  }
  target.tabCount += tabs.length;
}

// KAN-350, KAN-280 Part F. Lands a whole window at `toIndex`, ids re-minted against `target`; its active tab follows by position (KAN-458 R3).
function landWindowIn(
  target: tabContainerData,
  w: windowGroupData,
  toIndex: number,
  remint: (id: string) => string
): void {
  const taken = idsIn(target);
  if (taken.windows.has(w.windowId)) w.windowId = remint(w.windowId);
  const activeIndex = w.tabs.findIndex((t) => t.tabId === w.activeTabId);
  remintTabsAndGroups(w.tabs, w.chromeTabGroups ?? [], taken, remint);
  if (activeIndex !== -1) w.activeTabId = w.tabs[activeIndex].tabId;
  target.windows.splice(clampIndex(toIndex, target.windows.length), 0, w);
  target.windowCount += 1;
  target.tabCount += w.tabCount;
}

// Buries the session at `index`; if selected, the one now at that index (or the new last) is.
function removeSession(state: TabMasterContainer, index: number): void {
  const removed = state.tabGroups[index];
  bury(state, removed.tabGroupId);
  state.tabGroups.splice(index, 1);
  if (state.selectedTabGroupId !== removed.tabGroupId) return;
  const next = state.tabGroups[Math.min(index, state.tabGroups.length - 1)];
  state.selectedTabGroupId = next?.tabGroupId ?? null;
  for (const g of state.tabGroups) {
    g.isSelected = g.tabGroupId === state.selectedTabGroupId;
  }
}

// One delete for both reducers; the middleware gives them different histories.
function deleteSessionById(
  state: TabMasterContainer,
  tabGroupId: string
): void {
  const index = state.tabGroups.findIndex((g) => g.tabGroupId === tabGroupId);
  if (index !== -1) removeSession(state, index);
  state.lastModified = Date.now();
  saveLocalSessions(state);
}

const clampIndex = (index: number, length: number): number =>
  Math.min(Math.max(0, index), length);

// customMiddleware dispatches this action as a plain object, not through the
// creator, so it types its payload with this to keep it checked (KAN-551).
export interface ApplyUndoSnapshotPayload {
  snapshot: TabMasterContainer;
  withdrawTabGroupIds: string[];
}

export const tabContainerDataStateSlice = createSlice({
  name: TAB_CONTAINER_SLICE_NAME,
  initialState,
  reducers: {
    saveToTabContainerInternal: (
      state,
      action: PayloadAction<tabContainerData>
    ) => {
      const newTabGroupId = action.payload.tabGroupId;
      state.tabGroups.unshift(action.payload);
      touchContent(state, state.tabGroups[0]);
      state.lastModified = Date.now();

      // update localstorage
      saveLocalSessions(state);

      // select this tabGroup
      tabContainerDataStateSlice.caseReducers.selectTabContainer(state, {
        payload: newTabGroupId,
      } as PayloadAction<string>);
    },

    // KAN-862. An import's sessions, the first newest. Each is stamped a millisecond apart: the list is
    // ordered by that stamp, and equal ones fall back to the random ids, so the first could land anywhere.
    // The stamp is their creation, not an edit: their date line says Imported from bookmarks until one (11-16).
    saveImportedSessionsInternal: (
      state,
      action: PayloadAction<tabContainerData[]>
    ) => {
      const sessions = action.payload;
      if (sessions.length === 0) return;
      const base = Date.now();
      sessions.forEach((session, index) => {
        const at = base + (sessions.length - 1 - index);
        state.tabGroups.unshift({
          ...session,
          createdTime: getStringDate(new Date(at)),
          createdAt: at,
        });
        touch(state.tabGroups[0], at);
      });
      resortSessions(state);
      state.lastModified = base + sessions.length;
      tabContainerDataStateSlice.caseReducers.selectTabContainer(state, {
        type: selectTabContainer.type,
        payload: sessions[0].tabGroupId,
      });
    },

    // select tab group by tabGroupId
    //
    // Deliberately does NOT stamp `state.lastModified` (KAN-58). Selection is
    // view state, and the container timestamp is the merge's fallback for any
    // session carrying none of its own (sessionTimestamp, mergeTabData.ts) --
    // so advancing it here made this device's stale copies of those sessions
    // outrank another device's real edits, and fed `signature()` a difference
    // that forced a write. Still persisted to localStorage: the selection has
    // to survive a reload, it just must not look like an edit.
    selectTabContainer: (state, action: PayloadAction<string>) => {
      state.selectedTabGroupId = action.payload;
      state.tabGroups.forEach((tabGroup) => {
        if (tabGroup.tabGroupId === state.selectedTabGroupId) {
          tabGroup.isSelected = true;
        } else {
          tabGroup.isSelected = false;
        }
      });

      // update localstorage
      saveLocalSessions(state);
    },

    addCurrWindowToTabGroupInternal: (
      state,
      action: PayloadAction<addCurrWindowToTabGroupParams>
    ) => {
      const { tabGroupId, window } = action.payload;

      const tabGroupIndex = state.tabGroups.findIndex(
        (tabGroup) => tabGroup.tabGroupId === tabGroupId
      );

      if (tabGroupIndex !== -1) {
        state.tabGroups[tabGroupIndex].windowCount += 1;
        state.tabGroups[tabGroupIndex].tabCount += window.tabCount;
        state.tabGroups[tabGroupIndex].windows.unshift(window);
        touchContent(state, state.tabGroups[tabGroupIndex]);
      }
      state.lastModified = Date.now();

      // update localstorage
      saveLocalSessions(state);
    },

    // KAN-468. A content edit: the windows are what is open now; id, name, created date and rank stay.
    replaceSessionContentInternal: (
      state,
      action: PayloadAction<replaceSessionContentParams>
    ) => {
      const { tabGroupId, windows, now } = action.payload;
      const group = state.tabGroups.find((g) => g.tabGroupId === tabGroupId);
      if (!group) return;
      group.windows = windows;
      group.windowCount = windows.length;
      group.tabCount = windows.reduce((n, w) => n + w.tabs.length, 0);
      touchContent(state, group, now);
      state.lastModified = now;
      saveLocalSessions(state);
    },

    // KAN-609. Every later copy of an address goes; the first, in reading
    // order, stays with its own group and pin. A group or window it empties
    // goes too. No duplicates: no change, so nothing is stamped.
    removeDuplicateTabsInternal: (
      state,
      action: PayloadAction<removeDuplicateTabsParams>
    ) => {
      const { tabGroupId, within, now } = action.payload;
      const group = state.tabGroups.find((g) => g.tabGroupId === tabGroupId);
      if (!group) return;
      const doomed = new Set(duplicateTabsIn(group, within));
      if (doomed.size === 0) return;
      for (const [tab, name] of namesKeptCopiesTake(group, within))
        tab.customTitle = name;
      for (const window of group.windows) {
        const kept = window.tabs.filter((t) => !doomed.has(t));
        if (kept.length === window.tabs.length) continue;
        window.tabs = kept;
        window.tabCount = kept.length;
        window.chromeTabGroups = window.chromeTabGroups?.filter((g) =>
          kept.some((t) => t.chromeGroupId === g.groupId)
        );
        forgetMissingActiveTab(window);
      }
      group.windows = group.windows.filter((w) => w.tabs.length > 0);
      group.windowCount = group.windows.length;
      group.tabCount = group.windows.reduce((n, w) => n + w.tabs.length, 0);
      touchContent(state, group, now);
      state.lastModified = now;
      saveLocalSessions(state);
    },

    // KAN-694. Only the order changes: the saved tabs themselves are moved, not copies. Already in order: no change, nothing stamped.
    sortTabsBySiteInternal: (
      state,
      action: PayloadAction<sortTabsBySiteParams>
    ) => {
      const { tabGroupId, windowId, now } = action.payload;
      const container = state.tabGroups.find(
        (g) => g.tabGroupId === tabGroupId
      );
      const window = container?.windows.find((w) => w.windowId === windowId);
      if (!container || !window || isSavedWindowSortedBySite(window)) return;
      const views = window.tabs.map(savedSortable);
      // Map back by object, not tabId: two saved tabs can share an id.
      const own = new Map(views.map((v, i) => [v, window.tabs[i]]));
      window.tabs = sortBySite(views).flatMap((v) => {
        const tab = own.get(v);
        return tab ? [tab] : [];
      });
      touchContent(state, container, now);
      state.lastModified = now;
      saveLocalSessions(state);
    },

    // KAN-746. As sortTabsBySiteInternal, for one group's tabs; the rest of the window stays.
    sortGroupTabsBySiteInternal: (
      state,
      action: PayloadAction<sortGroupTabsBySiteParams>
    ) => {
      const { tabGroupId, windowId, groupId, now } = action.payload;
      const container = state.tabGroups.find(
        (g) => g.tabGroupId === tabGroupId
      );
      const window = container?.windows.find((w) => w.windowId === windowId);
      if (!container || !window || isSavedGroupSortedBySite(window, groupId)) {
        return;
      }
      const views = window.tabs.map(savedSortable);
      // Map back by object, not tabId: two saved tabs can share an id.
      const own = new Map(views.map((v, i) => [v, window.tabs[i]]));
      window.tabs = sortWithinGroup(views, groupId).flatMap((v) => {
        const tab = own.get(v);
        return tab ? [tab] : [];
      });
      touchContent(state, container, now);
      state.lastModified = now;
      saveLocalSessions(state);
    },

    // KAN-746 Part 2. Only the groups move, into the slots groups held; loose and pinned tabs stay.
    sortWindowGroupsByNameInternal: (
      state,
      action: PayloadAction<sortWindowGroupsByNameParams>
    ) => {
      const { tabGroupId, windowId, locale, now } = action.payload;
      const container = state.tabGroups.find(
        (g) => g.tabGroupId === tabGroupId
      );
      const window = container?.windows.find((w) => w.windowId === windowId);
      if (
        !container ||
        !window ||
        isSavedWindowGroupsSortedByName(window, locale)
      ) {
        return;
      }
      // Map back by object, not tabId: two saved tabs can share an id.
      const views = window.tabs.map((tab) => ({
        key: tab.tabId,
        groupKey: tab.chromeGroupId ?? null,
        tab,
      }));
      window.tabs = sortGroupsByName(
        views,
        savedGroupTitles(window),
        locale
      ).map((v) => v.tab);
      touchContent(state, container, now);
      state.lastModified = now;
      saveLocalSessions(state);
    },

    addCurrTabToWindowInternal: (
      state,
      action: PayloadAction<addCurrTabToWindowParams>
    ) => {
      const { tabGroupId, windowId, tabData: currentTabData } = action.payload;

      const tabGroupIndex = state.tabGroups.findIndex(
        (tabGroup) => tabGroup.tabGroupId === tabGroupId
      );

      if (tabGroupIndex !== -1) {
        const windowIndex = state.tabGroups[tabGroupIndex].windows.findIndex(
          (window) => window.windowId === windowId
        );
        if (windowIndex !== -1) {
          // increment tab count of tabGroup and windowGroup
          state.tabGroups[tabGroupIndex].tabCount += 1;
          state.tabGroups[tabGroupIndex].windows[windowIndex].tabCount += 1;
          // The front, but never above a pinned tab; a pinned one ends the pinned run (KAN-458 R8).
          const windowTabs =
            state.tabGroups[tabGroupIndex].windows[windowIndex].tabs;
          windowTabs.splice(pinnedRunLength(windowTabs), 0, currentTabData);
          touchContent(state, state.tabGroups[tabGroupIndex]);
        }
      }
      state.lastModified = Date.now();

      // update localstorage
      saveLocalSessions(state);
    },

    // update tabGroup title
    updateTabGroupTitle: (
      state,
      action: PayloadAction<updateTabGroupTitleParams>
    ) => {
      const { tabGroupId, editableTitle: newTitle } = action.payload;

      // KAN-84. A blank rename is refused outright rather than stored: the
      // session already has a name, and replacing it with nothing leaves a row
      // identifiable only by its counts and date, with no accessible name.
      //
      // The guard lives in the reducer, not in the component, because this is
      // the ONE choke point -- HeroContainerRight is its only dispatcher, and
      // no sync, merge or import path reaches it. A component-level check
      // would be bypassable by the next caller; this cannot be. Conversely it
      // must NOT go anywhere the merge writes titles, or a legitimately blank
      // title arriving from another device would be silently rewritten.
      //
      // Returning early leaves lastModified untouched on purpose. Bumping it
      // would mark the container dirty and push a no-op write to Firestore for
      // an edit that did not happen.
      if (isBlankTitle(newTitle)) return;

      const tabGroupIndex = state.tabGroups.findIndex(
        (tabGroup) => tabGroup.tabGroupId === tabGroupId
      );
      if (tabGroupIndex !== -1) {
        state.tabGroups[tabGroupIndex].title = normalizeTitle(newTitle);
        touchContent(state, state.tabGroups[tabGroupIndex]);
      }
      state.lastModified = Date.now();
      // update localstorage
      saveLocalSessions(state);
    },

    // update window group title
    updateWindowGroupTitle: (
      state,
      action: PayloadAction<updateWindowGroupTitleParams>
    ) => {
      const { tabGroupId, windowId, editableTitle } = action.payload;

      // Blank means unnamed (KAN-394); the merge never dispatches this reducer.
      const newTitle = normalizeTitle(editableTitle);

      const tabGroup = state.tabGroups.find((g) => g.tabGroupId === tabGroupId);
      const win = tabGroup?.windows.find((w) => w.windowId === windowId);
      if (tabGroup === undefined || win === undefined) return;

      // After normalizeTitle, so ' Name ' over 'Name' writes nothing.
      if (win.title === newTitle) return;

      win.title = newTitle;
      touchContent(state, tabGroup);
      state.lastModified = Date.now();
      // update localstorage
      saveLocalSessions(state);
    },

    // KAN-824. Empty, or the page title itself, removes the tab's own name.
    renameSavedTab: (state, action: PayloadAction<renameSavedTabParams>) => {
      const { tabGroupId, windowId, tabId, name } = action.payload;

      const tabGroup = state.tabGroups.find((g) => g.tabGroupId === tabGroupId);
      const tab = tabGroup?.windows
        .find((w) => w.windowId === windowId)
        ?.tabs.find((t) => t.tabId === tabId);
      if (tabGroup === undefined || tab === undefined) return;

      const customTitle = customTitleFrom(name, tab.title);
      if (tab.customTitle === customTitle) return;

      if (customTitle === undefined) delete tab.customTitle;
      else tab.customTitle = customTitle;
      touchContent(state, tabGroup);
      state.lastModified = Date.now();
      saveLocalSessions(state);
    },

    // update the title of a Chrome tab group inside a saved window
    updateChromeTabGroupTitle: (
      state,
      action: PayloadAction<updateChromeTabGroupTitleParams>
    ) => {
      const { tabGroupId, windowId, groupId, editableTitle } = action.payload;

      // Not isBlankTitle: Chrome allows an unnamed group, so blanking must work.
      // normalizeTitle trims, so whitespace clears the name.
      const newTitle = normalizeTitle(editableTitle);

      const tabGroupIndex = state.tabGroups.findIndex(
        (tabGroup) => tabGroup.tabGroupId === tabGroupId
      );
      if (tabGroupIndex === -1) return;

      const windowIndex = state.tabGroups[tabGroupIndex].windows.findIndex(
        (window) => window.windowId === windowId
      );
      if (windowIndex === -1) return;

      const chromeTabGroups =
        state.tabGroups[tabGroupIndex].windows[windowIndex].chromeTabGroups;
      const group = chromeTabGroups?.find((g) => g.groupId === groupId);
      if (!group) return;

      // Same reasoning as updateTabGroupTitle's early return: touching
      // lastModified marks the container dirty and pushes a write to
      // Firestore. An edit that changed nothing must not pay for one. This
      // has to sit AFTER normalizeTitle so that retyping the same name with
      // stray spaces still counts as unchanged.
      if (group.title === newTitle) return;

      group.title = newTitle;
      touchContent(state, state.tabGroups[tabGroupIndex]);
      state.lastModified = Date.now();
      // update localstorage
      saveLocalSessions(state);
    },

    // add the current tab to a Chrome tab group inside a saved window
    addCurrTabToChromeGroupInternal: (
      state,
      action: PayloadAction<addCurrTabToChromeGroupParams>
    ) => {
      const {
        tabGroupId,
        windowId,
        groupId,
        tabData: currentTabData,
      } = action.payload;

      const located = locateChromeTabGroup(
        state,
        tabGroupId,
        windowId,
        groupId
      );
      if (!located) return;
      const { container, window } = located;

      // At the front of the GROUP, which is where the window-level add puts a
      // tab too -- addCurrTabToWindowInternal unshifts.
      //
      // NOT the front of the window, which is the distinction that matters. A
      // group renders at the position of its FIRST member
      // (partitionTabsIntoRuns), so unshifting a grouped tab to index 0 would
      // drag the whole group up there with it. Inserting at the group's own
      // start does not: the new tab becomes the first member at the index the
      // group already began on, so the runs come out in the same order. It
      // also keeps the members contiguous, which is what applyTabGroups needs
      // to hand chrome.tabs.group a single block of ids on restore.
      const firstMemberIndex = window.tabs.findIndex(
        (tab) => tab.chromeGroupId === groupId
      );
      // The deliberate exception to KAN-11's rule that a tab added from
      // another window is stored ungrouped: the user named this group. A band unpins (A6).
      const added: tabData = { ...currentTabData };
      landTab(added, window.tabs, firstMemberIndex, groupId);
      window.tabs.splice(firstMemberIndex, 0, added);

      container.tabCount += 1;
      window.tabCount += 1;
      touchContent(state, container);
      state.lastModified = Date.now();
      saveLocalSessions(state);
    },

    // KAN-822. Fold or unfold a saved group; unfolded is the field absent.
    setChromeTabGroupCollapsed: (
      state,
      action: PayloadAction<setChromeTabGroupCollapsedParams>
    ) => {
      const { tabGroupId, windowId, groupId, collapsed } = action.payload;

      const located = locateChromeTabGroup(
        state,
        tabGroupId,
        windowId,
        groupId
      );
      if (!located) return;
      const { container, window } = located;

      const group = window.chromeTabGroups?.find((g) => g.groupId === groupId);
      if (!group) return;

      // No-op must not dirty the container (same as the recolour).
      if ((group.collapsed === true) === collapsed) return;

      // Never store false: the sync validator accepts only true or absent.
      if (collapsed) group.collapsed = true;
      else delete group.collapsed;
      touchContent(state, container);
      state.lastModified = Date.now();
      saveLocalSessions(state);
    },

    // recolour a Chrome tab group
    updateChromeTabGroupColor: (
      state,
      action: PayloadAction<updateChromeTabGroupColorParams>
    ) => {
      const { tabGroupId, windowId, groupId, color } = action.payload;

      const located = locateChromeTabGroup(
        state,
        tabGroupId,
        windowId,
        groupId
      );
      if (!located) return;
      const { container, window } = located;

      const group = window.chromeTabGroups?.find((g) => g.groupId === groupId);
      if (!group) return;

      // A colour Chrome does not have would render as grey through
      // sanitizeTabGroupColor and be rejected outright by chrome.tabGroups
      // .update on restore. That sanitiser exists so a bad value costs one
      // group its colour instead of failing a whole session; a value the user
      // picked has no business entering that state at all, so it is refused
      // here rather than stored and degraded later.
      if (!TAB_GROUP_COLORS.includes(color as TabGroupColor)) return;

      // Same reasoning as the rename: an edit that changed nothing must not
      // mark the container dirty and pay for a Firestore write.
      if (group.color === color) return;

      group.color = color;
      touchContent(state, container);
      state.lastModified = Date.now();
      saveLocalSessions(state);
    },

    // remove the grouping, keep the tabs
    ungroupChromeTabGroup: (
      state,
      action: PayloadAction<chromeTabGroupTargetParams>
    ) => {
      const { tabGroupId, windowId, groupId } = action.payload;

      const located = locateChromeTabGroup(
        state,
        tabGroupId,
        windowId,
        groupId
      );
      if (!located) return;
      const { container, window } = located;

      window.chromeTabGroups = (window.chromeTabGroups ?? []).filter(
        (group) => group.groupId !== groupId
      );
      // Dropping the entry alone would already render as ungrouped -- an
      // unmatched id is treated as ungrouped on purpose. The ids are cleared
      // anyway, because leaving them is data pointing at nothing.
      for (const tab of window.tabs) {
        if (tab.chromeGroupId === groupId) delete tab.chromeGroupId;
      }

      touchContent(state, container);
      state.lastModified = Date.now();
      saveLocalSessions(state);
    },

    // delete a Chrome tab group and the tabs in it
    deleteChromeTabGroupInternal: (
      state,
      action: PayloadAction<chromeTabGroupTargetParams>
    ) => {
      const { tabGroupId, windowId, groupId } = action.payload;

      const located = locateChromeTabGroup(
        state,
        tabGroupId,
        windowId,
        groupId
      );
      if (!located) return;
      const { container, containerIndex, window, windowIndex } = located;

      const removed = window.tabs.filter(
        (tab) => tab.chromeGroupId === groupId
      ).length;
      window.tabs = window.tabs.filter((tab) => tab.chromeGroupId !== groupId);
      forgetMissingActiveTab(window);
      // Unlike deleteTabInternal, the group entry goes too. Deleting a group's
      // tabs one at a time leaves an orphaned entry behind today; it renders
      // as nothing and applyTabGroups skips it, but it is not worth inheriting.
      window.chromeTabGroups = (window.chromeTabGroups ?? []).filter(
        (group) => group.groupId !== groupId
      );

      window.tabCount -= removed;
      container.tabCount -= removed;

      // The same cascade deleteTabInternal runs, for the same reason: an empty
      // window is not a thing, and an empty session needs a tombstone rather
      // than a timestamp or the next merge resurrects it.
      if (window.tabCount === 0) {
        container.windowCount -= 1;
        container.windows.splice(windowIndex, 1);
      }
      if (container.windowCount === 0) {
        removeSession(state, containerIndex);
      } else {
        touchContent(state, container);
      }

      state.lastModified = Date.now();
      saveLocalSessions(state);
    },

    // delete tab group by tabGroupId
    deleteTabContainerInternal: (state, action: PayloadAction<string>) => {
      deleteSessionById(state, action.payload);
    },

    // delete window by (tabGroupId, windowId)
    deleteWindowInternal: (
      state,
      action: PayloadAction<deleteWindowParams>
    ) => {
      const { tabGroupId, windowId } = action.payload;
      const tabGroupIndex = state.tabGroups.findIndex(
        (tabGroup) => tabGroup.tabGroupId === tabGroupId
      );
      if (tabGroupIndex !== -1) {
        const windowIndex = state.tabGroups[tabGroupIndex].windows.findIndex(
          (window) => window.windowId === windowId
        );
        if (windowIndex !== -1) {
          // decrement tabGroup's window count by 1
          state.tabGroups[tabGroupIndex].windowCount -= 1;
          // decrement tabGroup's tab count by tab count of the window that's been deleted
          state.tabGroups[tabGroupIndex].tabCount -=
            state.tabGroups[tabGroupIndex].windows[windowIndex].tabCount;

          state.tabGroups[tabGroupIndex].windows.splice(windowIndex, 1);
        }
        // if this was the last window in the tabGroup, delete this tabGroup
        if (state.tabGroups[tabGroupIndex].windowCount === 0) {
          // Emptying a group removes it just as surely as deleting it.
          removeSession(state, tabGroupIndex);
        } else {
          touchContent(state, state.tabGroups[tabGroupIndex]);
        }
      }
      state.lastModified = Date.now();

      // update localstorage
      saveLocalSessions(state);
    },

    // delete tab by (tabGroupId, windowId, tabId)
    deleteTabInternal: (state, action: PayloadAction<deleteTabParams>) => {
      const { tabGroupId, windowId, tabId } = action.payload;
      const tabGroupIndex = state.tabGroups.findIndex(
        (tabGroup) => tabGroup.tabGroupId === tabGroupId
      );
      if (tabGroupIndex !== -1) {
        const windowIndex = state.tabGroups[tabGroupIndex].windows.findIndex(
          (window) => window.windowId === windowId
        );
        if (windowIndex !== -1) {
          const tabIndex = state.tabGroups[tabGroupIndex].windows[
            windowIndex
          ].tabs.findIndex((tab) => tab.tabId === tabId);
          if (tabIndex !== -1) {
            // decrement window's and tabGroup's tab count by 1
            state.tabGroups[tabGroupIndex].windows[windowIndex].tabCount -= 1;
            state.tabGroups[tabGroupIndex].tabCount -= 1;

            state.tabGroups[tabGroupIndex].windows[windowIndex].tabs.splice(
              tabIndex,
              1
            );
            forgetMissingActiveTab(
              state.tabGroups[tabGroupIndex].windows[windowIndex]
            );
          }
          // if this was the last tab in the window, delete this window
          if (
            state.tabGroups[tabGroupIndex].windows[windowIndex].tabCount === 0
          ) {
            // decrement tabGroup's window count by 1
            state.tabGroups[tabGroupIndex].windowCount -= 1;
            // decrement tabGroup's tab count by tab count of the window that's been deleted
            state.tabGroups[tabGroupIndex].tabCount -=
              state.tabGroups[tabGroupIndex].windows[windowIndex].tabCount;

            state.tabGroups[tabGroupIndex].windows.splice(windowIndex, 1);
          }
        }
        // if this was the last window in the tabGroup, delete this tabGroup
        if (state.tabGroups[tabGroupIndex].windowCount === 0) {
          // Same cascade as deleteWindowInternal.
          removeSession(state, tabGroupIndex);
        } else {
          touchContent(state, state.tabGroups[tabGroupIndex]);
        }
      }
      state.lastModified = Date.now();

      // update localstorage
      saveLocalSessions(state);
    },

    // move a tab within its window, and into whatever Chrome group owns the
    // destination
    moveTabInternal: (state, action: PayloadAction<moveTabParams>) => {
      const { tabGroupId, windowId, tabId, toIndex, toChromeGroupId } =
        action.payload;

      const container = state.tabGroups.find(
        (group) => group.tabGroupId === tabGroupId
      );
      if (!container) return;
      const windowGroup = container.windows.find(
        (w) => w.windowId === windowId
      );
      if (!windowGroup) return;
      const fromIndex = windowGroup.tabs.findIndex((t) => t.tabId === tabId);
      // Same shape as the sibling reducers: an id that does not resolve means
      // the action arrived for data that is no longer there, and doing nothing
      // is the correct outcome.
      if (fromIndex === -1) return;

      // toIndex is where the tab ends up in the RESULT, so it indexes the array
      // with the tab lifted out -- whose last valid index is length - 1 here,
      // before the removal below.
      //
      // Both bounds are resolved rather than left to splice, because this value
      // is also compared against fromIndex just below, and a raw out-of-range
      // toIndex would not equal the index it is going to land on.
      const target = slotOutsidePairs(
        windowGroup.tabs,
        new Set([tabId]),
        Math.min(Math.max(0, toIndex), windowGroup.tabs.length - 1)
      );

      // A drop that lands the tab where it started, in the group it was already
      // in, is not an edit. Without this it would stamp the session, write
      // localStorage, dirty the container for a cloud write and push an undo
      // step -- for something the user cannot see. Picking a tab up and putting
      // it back is ordinary. BOTH axes have to match: dropping in place but
      // inside a band is a real membership change.
      const current = windowGroup.tabs[fromIndex];
      if (target === fromIndex && current.chromeGroupId === toChromeGroupId) {
        return;
      }

      const [moved] = windowGroup.tabs.splice(fromIndex, 1);
      const fromChromeGroupId = moved.chromeGroupId;
      windowGroup.tabs.splice(target, 0, moved);

      // KAN-458. Its group, and its pin by where it landed.
      landTab(
        moved,
        windowGroup.tabs.filter((_, i) => i !== target),
        target,
        toChromeGroupId
      );

      // Only the group the tab LEFT can have emptied.
      //
      // ORDER IS LOAD-BEARING: this runs after the tab is back in the array
      // carrying its NEW membership, so a tab reordered inside its own group
      // still answers `some` and the group is never a prune candidate. That is
      // what removes the need for an explicit "source is not the destination"
      // case. Run this while the tab is spliced out and a single-member group
      // deletes itself on every reorder.
      if (
        fromChromeGroupId !== undefined &&
        !windowGroup.tabs.some((t) => t.chromeGroupId === fromChromeGroupId)
      ) {
        windowGroup.chromeTabGroups = (
          windowGroup.chromeTabGroups ?? []
        ).filter((group) => group.groupId !== fromChromeGroupId);
      }

      // touch, not stampCreated: a reorder is an edit, and stampCreated would
      // reset createdAt, which is what the merge orders the session list by.
      // Nudging a tab must not send its session to the top of the left pane.
      touchContent(state, container);
      state.lastModified = Date.now();

      // update localstorage
      saveLocalSessions(state);
    },

    // Move a tab from one saved window into another (KAN-132).
    moveTabAcrossWindowsInternal: (
      state,
      action: PayloadAction<moveTabAcrossWindowsParams>
    ) => {
      const {
        tabGroupId,
        fromWindowId,
        toWindowId,
        tabId,
        toIndex,
        toChromeGroupId,
      } = action.payload;

      // One window is moveTabInternal's job, and letting both reducers answer
      // the same gesture is how their two no-op guards would start
      // disagreeing.
      if (fromWindowId === toWindowId) return;

      const container = state.tabGroups.find(
        (group) => group.tabGroupId === tabGroupId
      );
      if (!container) return;
      const from = container.windows.find((w) => w.windowId === fromWindowId);
      const to = container.windows.find((w) => w.windowId === toWindowId);
      if (!from || !to) return;
      const fromIndex = from.tabs.findIndex((t) => t.tabId === tabId);
      // Same shape as the sibling reducers: an id that does not resolve means
      // the action arrived for data that is no longer there, and doing
      // nothing is the correct outcome.
      if (fromIndex === -1) return;

      const [moved] = from.tabs.splice(fromIndex, 1);
      const fromChromeGroupId = moved.chromeGroupId;

      // toIndex indexes the destination with the tab not yet in it, so the
      // last valid insertion point is length -- not length - 1 as within one
      // window.
      const target = slotOutsidePairs(
        to.tabs,
        new Set(),
        Math.min(Math.max(0, toIndex), to.tabs.length)
      );
      to.tabs.splice(target, 0, moved);

      // KAN-458. Its group, and its pin by where it landed (the destination without it).
      landTab(
        moved,
        to.tabs.filter((_, i) => i !== target),
        target,
        toChromeGroupId
      );

      // Unlike both reorder reducers this one moves COUNTS. The session's
      // total is deliberately untouched: the tab is still in the session.
      from.tabCount -= 1;
      to.tabCount += 1;
      forgetMissingActiveTab(from);

      // Only the group the tab LEFT can have emptied, and only in the
      // source.
      if (
        fromChromeGroupId !== undefined &&
        !from.tabs.some((t) => t.chromeGroupId === fromChromeGroupId)
      ) {
        from.chromeTabGroups = (from.chromeTabGroups ?? []).filter(
          (group) => group.groupId !== fromChromeGroupId
        );
      }

      // "An empty window is not a thing" -- the same cascade deleteTabInternal
      // runs. The session can never reach zero windows here, because the
      // destination just gained a tab, so there is no tombstone path.
      if (from.tabs.length === 0) {
        container.windowCount -= 1;
        container.windows.splice(container.windows.indexOf(from), 1);
      }

      // touch, not stampCreated: createdAt is what the merge orders the
      // session list by, and moving a tab must not send its session to the
      // top.
      touchContent(state, container);
      state.lastModified = Date.now();

      // update localstorage
      saveLocalSessions(state);
    },

    // KAN-942. A saved pair, in one window or into another: one reducer, as
    // both halves are lifted before anything is compared.
    moveSavedPairInternal: (
      state,
      action: PayloadAction<moveSavedPairParams>
    ) => {
      const {
        tabGroupId,
        fromWindowId,
        toWindowId,
        tabId,
        partnerTabId,
        toIndex,
        toChromeGroupId,
      } = action.payload;

      const container = state.tabGroups.find(
        (group) => group.tabGroupId === tabGroupId
      );
      if (!container) return;
      const from = container.windows.find((w) => w.windowId === fromWindowId);
      const to = container.windows.find((w) => w.windowId === toWindowId);
      if (!from || !to || !isSavedPair(from.tabs, tabId, partnerTabId)) return;

      const sameWindow = from === to;
      const held = new Set(sameWindow ? [tabId, partnerTabId] : []);
      const others = to.tabs.filter((tab) => !held.has(tab.tabId));
      const fromIndex = from.tabs.findIndex((tab) => tab.tabId === tabId);
      const slot = slotOutsidePairs(
        to.tabs,
        held,
        clampIndex(toIndex, others.length)
      );

      // Put back where it was, in the group it was in: not an edit.
      if (
        sameWindow &&
        slot === fromIndex &&
        from.tabs[fromIndex].chromeGroupId === toChromeGroupId
      ) {
        return;
      }

      const halves = from.tabs.splice(fromIndex, 2);
      const fromChromeGroupId = halves[0].chromeGroupId;
      // KAN-458. The two share a pin and a group, so one rule lands both.
      for (const half of halves) {
        landTab(half, others, slot, toChromeGroupId);
      }
      to.tabs.splice(slot, 0, ...halves);

      // After landing, as moveTabInternal: a pair reordered in its group keeps it.
      if (
        fromChromeGroupId !== undefined &&
        !from.tabs.some((t) => t.chromeGroupId === fromChromeGroupId)
      ) {
        from.chromeTabGroups = (from.chromeTabGroups ?? []).filter(
          (group) => group.groupId !== fromChromeGroupId
        );
      }

      if (!sameWindow) {
        from.tabCount -= halves.length;
        to.tabCount += halves.length;
        forgetMissingActiveTab(from);
        if (from.tabs.length === 0) {
          container.windowCount -= 1;
          container.windows.splice(container.windows.indexOf(from), 1);
        }
      }

      touchContent(state, container);
      state.lastModified = Date.now();
      saveLocalSessions(state);
    },

    // KAN-942. End split view: both halves go back to plain tabs, side by side.
    endSavedSplitInternal: (
      state,
      action: PayloadAction<endSavedSplitParams>
    ) => {
      const { tabGroupId, windowId, tabId } = action.payload;
      const container = state.tabGroups.find(
        (group) => group.tabGroupId === tabGroupId
      );
      const window = container?.windows.find((w) => w.windowId === windowId);
      if (!container || !window) return;
      const pair = splitPairs(window.tabs).find((indexes) =>
        indexes.some((i) => window.tabs[i].tabId === tabId)
      );
      if (pair === undefined) return;
      for (const i of pair) delete window.tabs[i].splitId;

      touchContent(state, container);
      state.lastModified = Date.now();
      saveLocalSessions(state);
    },

    // move a session within the left pane (KAN-130)
    //
    // WRITES BOTH THE ARRAY AND A RANK, and both are load-bearing. The stored
    // array order IS the display order -- selectVisibleTabGroups filters but
    // never sorts -- so splicing is what makes the drag visible at all. The
    // merge re-derives order from rankOf on every sync, so the rank is what
    // makes it survive. Setting only one of the two gives a drag that either
    // does nothing until a sync, or is undone by one.
    //
    // The invariant tying them together: sorting the resulting array by rankOf
    // must reproduce that same array.
    moveSessionInternal: (state, action: PayloadAction<moveSessionParams>) => {
      const { tabGroupId, toIndex } = action.payload;

      const fromIndex = state.tabGroups.findIndex(
        (group) => group.tabGroupId === tabGroupId
      );
      // Same shape as the sibling reducers: an id that does not resolve means
      // the action arrived for data that is no longer there.
      if (fromIndex === -1) return;

      const target = Math.min(Math.max(0, toIndex), state.tabGroups.length - 1);
      // A drop where it started is not an edit. Without this it would stamp the
      // session, dirty it for a cloud write and push an undo step for something
      // the user cannot see.
      if (target === fromIndex) return;

      const [moved] = state.tabGroups.splice(fromIndex, 1);
      state.tabGroups.splice(target, 0, moved);

      // The neighbours it now sits between, in the array it now sits in.
      // Highest rank first, so "above" is the larger value.
      const above = target > 0 ? rankOf(state.tabGroups[target - 1]) : null;
      const below =
        target < state.tabGroups.length - 1
          ? rankOf(state.tabGroups[target + 1])
          : null;

      const rank = rankBetween(above, below);
      if (rank === null) {
        // No value fits between the neighbours -- same-millisecond saves, or a
        // gap halved past a double's precision. Rebuild every rank rather than
        // write one that sorts ambiguously.
        renormalise(state.tabGroups, Date.now());
      } else {
        moved.rank = rank;
        // touch, not stampCreated: createdAt is what rankOf falls back to, so
        // restamping would move this session inside the list being reordered.
        touch(moved);
      }

      state.lastModified = Date.now();

      // update localstorage
      saveLocalSessions(state);
    },

    // Rearrange the whole list by a key (KAN-136).
    //
    // Unlike a drag, this necessarily touches EVERY session: an explicit order
    // needs an explicit rank on each one. That is the cost of the operation,
    // not an oversight -- and it is why "sort by date created" is a separate
    // reducer that removes ranks instead.
    sortSessionsInternal: (
      state,
      action: PayloadAction<sortSessionsParams>
    ) => {
      const { by, locale } = action.payload;
      if (state.tabGroups.length === 0) return;

      // Intl.Collator, never `<`. A codepoint compare puts every capital ahead
      // of every lowercase -- "Banana, Cherry, apple" -- and is wrong outright
      // in most of the ten locales we ship. KAN-85 was this same mistake for
      // dates.
      const collator = nameCollator(locale);

      const compare = (a: tabContainerData, b: tabContainerData): number => {
        if (by === 'name') return collator.compare(a.title, b.title);
        // Newest SAVE first. Not free the way it used to be: with the default
        // order now on contentInstant (KAN-141), clearing ranks no longer
        // produces this, so date-saved has to assign ranks like any other
        // explicit sort.
        //
        // There is deliberately no 'contentModified' key. That order is what
        // the list does with no ranks at all, and the menu reaches it through
        // clearSessionOrder -- one action per outcome, rather than two ways to
        // ask for the same thing that could drift apart.
        if (by === 'createdAt') {
          return createdInstant(b) - createdInstant(a);
        }
        // Largest first, which is the only reading of "sort by tab count" that
        // puts the interesting sessions where the eye starts.
        return b.tabCount - a.tabCount;
      };

      const sorted = [...state.tabGroups].sort(
        // tabGroupId breaks ties so the result is total and stable, matching
        // what the merge does -- otherwise two devices could order equal keys
        // differently and never converge.
        (a, b) => compare(a, b) || compareIds(a.tabGroupId, b.tabGroupId)
      );

      // Already in this order AND already pinned: nothing to do. Both halves
      // matter -- a list that merely happens to be in the right order is still
      // unpinned, and the user asking for this order means they want it to
      // stay, so ranks still get written.
      const unchanged =
        sorted.every((g, i) => g === state.tabGroups[i]) &&
        state.tabGroups.every((g) => g.rank !== undefined);
      if (unchanged) return;

      state.tabGroups = sorted;
      renormalise(state.tabGroups, Date.now());

      state.lastModified = Date.now();

      // update localstorage
      saveLocalSessions(state);
    },

    // Drop every manual rank and return the list to newest-first (KAN-130).
    //
    // Cheap by construction: it REMOVES ranks rather than assigning them, so it
    // touches only the sessions that were actually moved. Sorting by title
    // would be the opposite -- a rank on every session -- which is why that is
    // a separate decision (KAN-106).
    clearSessionOrder: (state) => {
      const ranked = state.tabGroups.filter((g) => g.rank !== undefined);
      // Nothing to clear is not an edit, or the control would stamp every
      // session and queue a cloud write every time it was pressed.
      if (ranked.length === 0) return;

      for (const group of ranked) {
        delete group.rank;
        touch(group);
      }

      // The array is the display order, so it has to be put back too -- the
      // same pairing moveSessionInternal maintains.
      //
      // contentInstant, matching sessionRank's fallback exactly (KAN-141).
      // These two must agree: this decides what the user sees now, that
      // decides what survives the next merge, and if they disagree the list
      // silently rearranges itself on the next sync.
      state.tabGroups.sort(
        (a, b) =>
          contentInstant(b) - contentInstant(a) ||
          compareIds(a.tabGroupId, b.tabGroupId)
      );

      state.lastModified = Date.now();

      // update localstorage
      saveLocalSessions(state);
    },

    // move a window within its session
    //
    // The counts are deliberately untouched: a reorder changes neither how many
    // windows the session holds nor how many tabs they hold between them, and
    // recomputing either would only be a chance to get it wrong.
    moveWindowInternal: (state, action: PayloadAction<moveWindowParams>) => {
      const { tabGroupId, windowId, toIndex } = action.payload;

      const container = state.tabGroups.find(
        (group) => group.tabGroupId === tabGroupId
      );
      if (!container) return;
      const fromIndex = container.windows.findIndex(
        (w) => w.windowId === windowId
      );
      // Same shape as the sibling reducers: an id that does not resolve means
      // the action arrived for data that is no longer there, and doing nothing
      // is the correct outcome.
      if (fromIndex === -1) return;

      // toIndex is where the window ends up in the RESULT, so it indexes the
      // array with the window lifted out -- whose last valid index is
      // length - 1 here, before the removal below.
      //
      // Both bounds are resolved rather than left to splice, because this value
      // is also compared against fromIndex just below, and a raw out-of-range
      // toIndex would not equal the index it is going to land on.
      const target = Math.min(
        Math.max(0, toIndex),
        container.windows.length - 1
      );

      // A drop that lands the window where it started is not an edit. Without
      // this it would stamp the session, write localStorage, dirty the
      // container for a cloud write and push an undo step -- for something the
      // user cannot see. Picking a window up and putting it back is ordinary.
      //
      // One axis, unlike moveTabInternal: a window has no group membership, so
      // there is no second way for a drop in place to still mean something.
      if (target === fromIndex) return;

      const [moved] = container.windows.splice(fromIndex, 1);
      container.windows.splice(target, 0, moved);

      // touch, not stampCreated: a reorder is an edit, and stampCreated would
      // reset createdAt, which is what the merge orders the session list by.
      // Nudging a window must not send its session to the top of the left pane.
      touchContent(state, container);
      state.lastModified = Date.now();

      // update localstorage
      saveLocalSessions(state);
    },

    // KAN-160. A group moves as one item among its window's top-level rows,
    // carrying its tabs in order; no membership changes. The items are
    // rebuilt with partitionTabsIntoItems, the function the screen draws
    // from, so toIndex means here what it meant on screen (KAN-131).
    moveChromeGroupInternal: (
      state,
      action: PayloadAction<moveChromeGroupParams>
    ) => {
      const { tabGroupId, windowId, groupId, toIndex } = action.payload;

      const container = state.tabGroups.find(
        (group) => group.tabGroupId === tabGroupId
      );
      if (!container) return;
      const windowGroup = container.windows.find(
        (w) => w.windowId === windowId
      );
      if (!windowGroup) return;

      const items = partitionTabsIntoItems(
        windowGroup.tabs,
        windowGroup.chromeTabGroups
      );
      const fromIndex = items.findIndex(
        (item) => item.kind === 'group' && item.group.groupId === groupId
      );
      // Unknown, or listed with no tabs: there is no row, so nothing to move.
      if (fromIndex === -1) return;

      // Resolved before the comparison below, as in moveWindowInternal: a raw
      // out-of-range value would not equal the slot it actually lands in.
      // KAN-458. The drag list never offers a slot in the pinned run (groupLandingRange); this guards other dispatchers.
      const target = itemSlotOutsidePairs(
        items.filter((_, i) => i !== fromIndex),
        savedFollowerIds(windowGroup.tabs),
        Math.max(
          Math.min(Math.max(0, toIndex), items.length - 1),
          pinnedRunLength(windowGroup.tabs)
        )
      );

      // Put back where it was: not an edit. No stamp, no save, no undo step,
      // no sync.
      if (target === fromIndex) return;

      const [moved] = items.splice(fromIndex, 1);
      items.splice(target, 0, moved);
      windowGroup.tabs = items.flatMap((item) =>
        item.kind === 'tab' ? [item.tab] : item.tabs
      );

      // touch, not stampCreated -- see moveWindowInternal.
      touchContent(state, container);
      state.lastModified = Date.now();

      saveLocalSessions(state);
    },

    // Move a whole Chrome tab group from one saved window into another,
    // keeping its identity -- title, colour, its tabs, in order (KAN-132
    // §11.4). A SIBLING of moveChromeGroupInternal, not a widened one: that
    // reducer's no-op guard compares one window's item indices, and it
    // rebuilds windowGroup.tabs by flattening the items of a single window.
    moveChromeGroupAcrossWindowsInternal: (
      state,
      action: PayloadAction<moveChromeGroupAcrossWindowsParams>
    ) => {
      const { tabGroupId, fromWindowId, toWindowId, groupId, toIndex } =
        action.payload;

      // One window is moveChromeGroupInternal's gesture.
      if (fromWindowId === toWindowId) return;

      const container = state.tabGroups.find(
        (g) => g.tabGroupId === tabGroupId
      );
      if (!container) return;
      const from = container.windows.find((w) => w.windowId === fromWindowId);
      const to = container.windows.find((w) => w.windowId === toWindowId);
      if (!from || !to) return;

      // The SAME partition the screen draws, so an index cannot mean two
      // things (KAN-131).
      const fromItems = partitionTabsIntoItems(from.tabs, from.chromeTabGroups);
      const runIndex = fromItems.findIndex(
        (item) => item.kind === 'group' && item.group.groupId === groupId
      );
      // Unknown, or listed with no tabs: there is no row, so nothing to move.
      if (runIndex === -1) return;

      const [run] = fromItems.splice(runIndex, 1);
      if (run.kind !== 'group') return;
      from.tabs = fromItems.flatMap((item) =>
        item.kind === 'tab' ? [item.tab] : item.tabs
      );

      const toItems = partitionTabsIntoItems(to.tabs, to.chromeTabGroups);
      // toIndex indexes the destination's items with the group not yet among
      // them, so the last valid slot is length -- not length - 1 as within
      // one window.
      // KAN-458. As within one window: never inside the pinned run; a window drawn with no rows relies on it.
      const target = itemSlotOutsidePairs(
        toItems,
        savedFollowerIds(to.tabs),
        Math.max(
          Math.min(Math.max(0, toIndex), toItems.length),
          pinnedRunLength(to.tabs)
        )
      );
      toItems.splice(target, 0, run);
      to.tabs = toItems.flatMap((item) =>
        item.kind === 'tab' ? [item.tab] : item.tabs
      );

      // The group's identity travels with its tabs: title and colour are the
      // user's data (KAN-125), and applyTabGroups writes them back to Chrome.
      from.chromeTabGroups = (from.chromeTabGroups ?? []).filter(
        (group) => group.groupId !== groupId
      );
      to.chromeTabGroups = [...(to.chromeTabGroups ?? []), run.group];

      // Unlike the reorder reducer this one moves COUNTS. The session's total
      // is deliberately untouched: the tabs are still in the session.
      from.tabCount -= run.tabs.length;
      to.tabCount += run.tabs.length;
      forgetMissingActiveTab(from);

      // "An empty window is not a thing" -- the same cascade deleteTabInternal
      // runs. No tombstone path: the destination just gained tabs, so the
      // session can never reach zero windows.
      if (from.tabs.length === 0) {
        container.windowCount -= 1;
        container.windows.splice(container.windows.indexOf(from), 1);
      }

      // touch, not stampCreated: moving a group must not send its session to
      // the top of the left pane.
      touchContent(state, container);
      state.lastModified = Date.now();

      saveLocalSessions(state);
    },

    // KAN-350. Move a tab, a whole Chrome group or a whole window out of one
    // saved session and into another, or into a new first window (S2 A,
    // S3 A). The one reducer for a move between sessions, so ⌘Z takes back
    // both sessions in one step: undo snapshots the whole container.
    //
    // Nothing changes, and nothing is stamped, for an item or a destination
    // that is not there, or for a move to an exact spot inside the item's own
    // session: that is tabDrop / groupDrop / windowDrop's, with their own
    // no-op guards. A new window inside the own session is this reducer's.
    //
    // The order below is load-bearing:
    //  1. everything is resolved before anything changes;
    //  2. the item is lifted out of its source;
    //  3. its ids are re-minted against the destination AS IT NOW IS, so a
    //     move inside one session does not re-mint ids that only collided
    //     with the item itself;
    //  4. it lands -- with skipDuplicates, only the pages the target lacks
    //     (KAN-914), and a target that gains none is not stamped;
    //  5. an emptied source window goes, then an emptied source session is
    //     buried (S4 B) -- after the landing, because inside one session the
    //     new window is what keeps the session alive;
    //  6. the source is stamped, then the target 1ms later, so the target
    //     sorts above the source rather than leaving it to the ids' tiebreak.
    moveToSessionInternal: {
      reducer: (state, action: PayloadAction<moveToSessionParams>) => {
        const { move, remintNamespace, now } = action.payload;
        const sameSession = move.carried.tabGroupId === move.to.tabGroupId;
        if (sameSession && !('newWindowId' in move.to)) return;
        // KAN-914. Inside one session nothing new arrives, so nothing is left out.
        const skipDuplicates =
          action.payload.skipDuplicates === true && !sameSession;

        const source = state.tabGroups.find(
          (g) => g.tabGroupId === move.carried.tabGroupId
        );
        const target = state.tabGroups.find(
          (g) => g.tabGroupId === move.to.tabGroupId
        );
        if (!source || !target) return;
        const from = source.windows.find(
          (w) => w.windowId === move.carried.windowId
        );
        if (!from) return;
        // A new window in the item's own session, out of the window it would
        // take the place of (the first for a new first window, the last for a
        // new last one) when that window holds the item and nothing else, would
        // rebuild that same window: a fresh id, its own title lost, the
        // session stamped and sorted to the top. Nothing the user asked for
        // changes, so nothing does (final review, finding 1).
        if (
          sameSession &&
          'newWindowId' in move.to &&
          source.windows[
            move.to.at === 'first' ? 0 : source.windows.length - 1
          ] === from &&
          !isWindowMove(move) &&
          isAllOfWindow(from, move.carried)
        ) {
          return;
        }

        const remint = (id: string) => uuidv5(id, remintNamespace);
        // KAN-914. Read before anything lands: a page the target already has, or that came earlier in the item.
        const targetUrls = skipDuplicates ? urlsIn(target) : null;
        let landed = true;

        if (isWindowMove(move)) {
          // Lifted whole: its title, bounds, tabs and groups travel as they are.
          source.windows.splice(source.windows.indexOf(from), 1);
          source.windowCount -= 1;
          source.tabCount -= from.tabCount;

          const arriving =
            targetUrls === null
              ? from
              : leaveOutDuplicates([from], targetUrls).windows[0];
          if (arriving === undefined) {
            landed = false;
          } else {
            // Only a leave-out can strip the active tab; Off keeps the window as it was.
            if (targetUrls !== null) forgetMissingActiveTab(arriving);
            landWindowIn(target, arriving, move.to.toIndex, remint);
          }
        } else {
          const landing = tabsLandingIn(target, move.to);
          if (!landing) return;

          // Lift. A tab or pair leaves its group, and lands loose unless it
          // joins a band. A group takes its entry.
          let tabs: tabData[];
          let group: chromeTabGroupData | undefined;
          const carried = move.carried;
          if (carried.kind === 'tab' || carried.kind === 'pair') {
            const lifted = liftLoose(from, carried);
            if (lifted === null) return;
            tabs = lifted;
            group = undefined;
          } else {
            // The SAME partition the screen draws (KAN-131).
            const items = partitionTabsIntoItems(
              from.tabs,
              from.chromeTabGroups
            );
            const index = items.findIndex(
              (item) =>
                item.kind === 'group' && item.group.groupId === carried.groupId
            );
            // Unknown, or listed with no tabs: there is no row to move.
            if (index === -1) return;
            const [run] = items.splice(index, 1);
            if (run.kind !== 'group') return;
            from.tabs = items.flatMap((item) =>
              item.kind === 'tab' ? [item.tab] : item.tabs
            );
            from.chromeTabGroups = (from.chromeTabGroups ?? []).filter(
              (g) => g.groupId !== carried.groupId
            );
            tabs = run.tabs;
            group = run.group;
          }
          from.tabCount -= tabs.length;
          source.tabCount -= tabs.length;
          forgetMissingActiveTab(from);

          // A group keeps its entry while any of its tabs arrives.
          const arriving =
            targetUrls === null
              ? tabs
              : (leaveOutDuplicates([{ ...from, tabs }], targetUrls).windows[0]
                  ?.tabs ?? []);
          if (arriving.length === 0) {
            landed = false;
          } else {
            landTabsIn(
              target,
              landing,
              arriving,
              group,
              boundsOf(from),
              remint
            );
          }

          // "An empty window is not a thing" -- the deleteTabInternal cascade.
          if (from.tabs.length === 0) {
            source.windows.splice(source.windows.indexOf(from), 1);
            source.windowCount -= 1;
          }
        }

        const sourceEmptied = source.windows.length === 0;
        if (sourceEmptied) {
          // Tombstoned as every delete is, or the next merge brings it back.
          bury(state, source.tabGroupId, now);
          state.tabGroups.splice(state.tabGroups.indexOf(source), 1);
          // Q4 A: the shown source is gone, so the target is shown instead
          // of a blank detail.
          if (state.selectedTabGroupId === source.tabGroupId) {
            state.selectedTabGroupId = target.tabGroupId;
            for (const g of state.tabGroups) {
              g.isSelected = g.tabGroupId === target.tabGroupId;
            }
          }
        } else if (!sameSession) {
          touchContent(state, source, now);
        }
        // KAN-914. A target that gained nothing is left as it was, stamp and place included.
        const targetAt = sameSession ? now : now + 1;
        if (landed) touchContent(state, target, targetAt);
        state.lastModified = landed ? targetAt : now;

        saveLocalSessions(state);
      },
      prepare: (
        move: SessionMove,
        remintNamespace: string = uuidv4(),
        now: number = Date.now(),
        skipDuplicates: boolean = false
      ) => ({
        payload: { move, remintNamespace, now, skipDuplicates },
      }),
    },
    // KAN-280 Part F (spec O12c). A copy of a live item into a saved session: the move's landing, nothing removed, one ⌘Z.
    // Declines, stamping nothing, when the target is gone, the kinds clash (Q2 A) or the pick copies nothing. Duplicates land (KAN-608) unless Skip duplicates when saving is on: copyToSession leaves them out of the snapshot.
    copyToSessionInternal: {
      reducer: (state, action: PayloadAction<copyToSessionParams>) => {
        const { copy, snapshot, remintNamespace, now, from } = action.payload;
        const target = state.tabGroups.find(
          (g) => g.tabGroupId === copy.to.tabGroupId
        );
        if (!target) return;
        const remint = (id: string) => uuidv5(id, remintNamespace);

        if (isWindowCopy(copy)) {
          const w = windowToCopy(snapshot);
          if (w === null) return;
          landWindowIn(target, w, copy.to.toIndex, remint);
        } else {
          const landing = tabsLandingIn(target, copy.to);
          if (!landing) return;
          // Q2 A. A live copy only into a window of its own kind; its new window takes its mark.
          if (
            from === 'live' &&
            landing.kind === 'in-window' &&
            (landing.window.incognito === true) !==
              (snapshot.incognito === true)
          ) {
            return;
          }
          const planned = tabsToCopy(snapshot, copy.pick);
          if (planned === null) return;
          landTabsIn(
            target,
            landing,
            planned.tabs,
            planned.group,
            from === 'live'
              ? {
                  ...boundsOf(snapshot),
                  ...savedIncognito(snapshot.incognito === true),
                }
              : boundsOf(snapshot),
            remint
          );
        }

        touchContent(state, target, now);
        state.lastModified = now;
        saveLocalSessions(state);
      },
      prepare: (
        copy: SessionCopy,
        snapshot: windowGroupData,
        remintNamespace: string = uuidv4(),
        now: number = Date.now(),
        from: CopyFrom = 'live'
      ) => ({ payload: { copy, snapshot, remintNamespace, now, from } }),
    },

    moveToNewSessionInternal: {
      reducer: (state, action: PayloadAction<moveToNewSessionParams>) => {
        const {
          carried,
          tabGroupId,
          newWindowId,
          now,
          fallbackTitle,
          typedTitle,
          remintNamespace,
          skipDuplicates,
        } = action.payload;
        // The item is gone (or never listed): there is nothing to lift, and
        // the session made for it would be left empty (D20).
        if (!isCarriedStillThere(state.tabGroups, carried)) return;

        state.tabGroups.unshift({
          tabGroupId,
          title:
            normalizeTitle(typedTitle) ||
            newSessionTitleOf(state.tabGroups, savedItem(carried)) ||
            fallbackTitle,
          createdTime: getStringDate(new Date(now)),
          createdAt: now,
          windowCount: 0,
          tabCount: 0,
          isAutoSave: false,
          isSelected: false,
          windows: [],
        });

        // The tab and group branches repeat `to` so each narrows its own carried.
        const move: SessionMove =
          carried.kind === 'window'
            ? { carried, to: { tabGroupId, toIndex: 0 } }
            : carried.kind === 'tab' || carried.kind === 'pair'
              ? {
                  carried,
                  to: { tabGroupId, newWindowId, at: 'first' },
                }
              : {
                  carried,
                  to: { tabGroupId, newWindowId, at: 'first' },
                };
        tabContainerDataStateSlice.caseReducers.moveToSessionInternal(state, {
          type: moveToSessionInternal.type,
          payload: { move, remintNamespace, now, skipDuplicates },
        });
        tabContainerDataStateSlice.caseReducers.selectTabContainer(state, {
          type: selectTabContainer.type,
          payload: tabGroupId,
        });
      },
      prepare: (
        carried: CarriedRef,
        fallbackTitle: string,
        typedTitle: string = '',
        minted: Partial<
          Pick<
            moveToNewSessionParams,
            'tabGroupId' | 'newWindowId' | 'remintNamespace' | 'now'
          >
        > = {},
        skipDuplicates: boolean = false
      ) => ({
        payload: {
          carried,
          fallbackTitle,
          typedTitle,
          tabGroupId: minted.tabGroupId ?? uuidv4(),
          newWindowId: minted.newWindowId ?? uuidv4(),
          remintNamespace: minted.remintNamespace ?? uuidv4(),
          now: minted.now ?? Date.now(),
          skipDuplicates,
        },
      }),
    },

    // KAN-280 Part F (N1 A). A live item let go on the save row: KAN-394's new session, holding a copy.
    copyToNewSessionInternal: {
      reducer: (state, action: PayloadAction<copyToNewSessionParams>) => {
        const {
          pick,
          snapshot,
          tabGroupId,
          newWindowId,
          remintNamespace,
          now,
          fallbackTitle,
          typedTitle,
          from,
        } = action.payload;
        // Nothing to copy: no empty session (D20).
        if (!copiesAnything(snapshot, pick)) return;

        state.tabGroups.unshift({
          tabGroupId,
          title:
            normalizeTitle(typedTitle) ||
            titleOfPick(snapshot, pick) ||
            fallbackTitle,
          createdTime: getStringDate(new Date(now)),
          createdAt: now,
          windowCount: 0,
          tabCount: 0,
          isAutoSave: false,
          isSelected: false,
          windows: [],
        });

        // The tab and group branches repeat `to` so each narrows its own pick.
        const copy: SessionCopy =
          pick.kind === 'window'
            ? { pick, to: { tabGroupId, toIndex: 0 } }
            : landsAsTab(pick)
              ? { pick, to: { tabGroupId, newWindowId, at: 'first' } }
              : { pick, to: { tabGroupId, newWindowId, at: 'first' } };
        tabContainerDataStateSlice.caseReducers.copyToSessionInternal(state, {
          type: copyToSessionInternal.type,
          payload: { copy, snapshot, remintNamespace, now, from },
        });
        tabContainerDataStateSlice.caseReducers.selectTabContainer(state, {
          type: selectTabContainer.type,
          payload: tabGroupId,
        });
      },
      prepare: (
        pick: CarriedPick,
        snapshot: windowGroupData,
        fallbackTitle: string,
        typedTitle: string = '',
        minted: Partial<
          Pick<
            copyToNewSessionParams,
            'tabGroupId' | 'newWindowId' | 'remintNamespace' | 'now'
          >
        > = {},
        from: CopyFrom = 'live'
      ) => ({
        payload: {
          pick,
          snapshot,
          fallbackTitle,
          typedTitle,
          tabGroupId: minted.tabGroupId ?? uuidv4(),
          newWindowId: minted.newWindowId ?? uuidv4(),
          remintNamespace: minted.remintNamespace ?? uuidv4(),
          now: minted.now ?? Date.now(),
          from,
        },
      }),
    },

    // KAN-594. Stripped, and written back: the first load after an update rewrites what is stored.
    replaceState: (_state, action: PayloadAction<TabMasterContainer>) => {
      const next = withASelection(stripEmbeddedFavicons(action.payload));
      saveLocalSessions(next);
      return next;
    },

    // KAN-279 D9. Another page wrote this; localStorage already holds it.
    // Unlike replaceState it never writes back -- a write here would fire a
    // storage event in the other page and the two would echo forever.
    hydrateFromOtherPage: (_state, action: PayloadAction<TabMasterContainer>) =>
      withASelection(action.payload),

    // Replace the container with a backup file the user is explicitly
    // asserting ("Load a backup" → Replace sessions). Kept
    // separate from replaceState, which the sync uses for merged results and
    // must not touch timestamps. Undo no longer comes through here
    // (applyUndoSnapshot).
    //
    // A backup can bring back a session that has since been deleted, and
    // carries no tombstone for it - but the cloud may still hold the one that
    // delete pushed up, and it is newer than the restored session's untouched
    // timestamp. Without help the next merge simply re-applies the delete: the
    // import appears to work and then silently reverses itself, with no way
    // to recover the session.
    //
    // Stamping the restored session now is not a workaround: bringing it back
    // IS a change to that session, made on this device at this moment, which is
    // exactly what the per-session timestamp records. Only sessions whose
    // tombstone is being withdrawn are stamped - anything else in the payload
    // keeps its own history.
    //
    // KAN-262. The other direction has the same shape. A session here that
    // the file does not carry is dropped, and dropping it without a tombstone
    // is no signal to the merge -- absence never deletes -- so the next sync
    // brought every dropped session straight back from the cloud. Replace
    // means "these and only these", and the dialog has just said so, so each
    // one is buried, strictly after its live copy for the same tie reason
    // the restore direction stamps strictly after the grave it withdraws.
    restoreContainer: (state, action: PayloadAction<typeof state>) => {
      // KAN-594. Stripped before the reconcile, or a backup's embedded icon reads as a change.
      const restored = reconcileAssertedContainer(
        state,
        stripEmbeddedFavicons(action.payload)
      );

      const surviving = new Set(
        restored.tabGroups.map((tabGroup) => tabGroup.tabGroupId)
      );
      const graves = restored.deletedTabGroups ?? [];
      for (const tabGroup of state.tabGroups) {
        if (surviving.has(tabGroup.tabGroupId)) continue;
        buryAfter(
          graves,
          tabGroup.tabGroupId,
          tabGroup.lastModified ?? state.lastModified
        );
      }
      restored.deletedTabGroups = graves;

      // update localstorage
      saveLocalSessions(restored);
      return restored;
    },

    // Merge, the additive answer to "Load a backup" (KAN-261).
    // The promise is "nothing here changes": every session saved here stays
    // exactly as it is -- same object, same timestamp -- and the file's
    // sessions that are not here yet go on top, where a freshly saved one
    // would. A session in both keeps the copy saved here.
    //
    // Not a new merge rule. The payload handed to reconcileAssertedContainer
    // is everything here plus the file-only sessions, with THIS container's
    // tombstones rather than the file's: a grave in the file is a fact about
    // the file, not an instruction to delete here. The reconcile then does
    // the one hard part -- a file session the user deleted here is stamped
    // past its tombstone and the grave is dropped, so the next sync does not
    // quietly delete it again. A local session is unchanged in content, so
    // the reconcile leaves it and its timestamp alone.
    //
    // Captured for undo, unlike restoreContainer: undoing a merge withdraws
    // exactly the sessions it added (customMiddleware records them), which is
    // what undoing an additive step should mean.
    mergeSessionsFromBackupInternal: (
      state,
      action: PayloadAction<TabMasterContainer>
    ) => {
      const here = new Set(state.tabGroups.map((g) => g.tabGroupId));
      const added = stripEmbeddedFavicons(action.payload)
        .tabGroups.filter((g) => !here.has(g.tabGroupId))
        .map((g) => ({ ...g, isSelected: false }));
      if (added.length === 0) return;

      const merged = reconcileAssertedContainer(state, {
        ...current(state),
        lastModified: Date.now(),
        tabGroups: [...added, ...current(state).tabGroups],
      });

      saveLocalSessions(merged);
      return merged;
    },

    // KAN-595. Back from Recently deleted. Stamped strictly after its grave, which is
    // dropped, so the next merge keeps it on every device: the cloud wins exact ties.
    // On top (his pick, P2): its date reads today; in custom order it takes a rank
    // above the top, as a drop there does, and in default order a stale rank goes.
    restoreDeletedSessionInternal: (
      state,
      action: PayloadAction<tabContainerData>
    ) => {
      const session = action.payload;
      if (state.tabGroups.some((g) => g.tabGroupId === session.tabGroupId)) {
        return;
      }
      const grave = state.deletedTabGroups?.find(
        (g) => g.tabGroupId === session.tabGroupId
      );
      const now = Date.now();
      const top = state.tabGroups[0];
      const custom = state.tabGroups.some((g) => g.rank !== undefined);
      const restored: tabContainerData = {
        ...session,
        contentModified: now,
        isSelected: true,
        lastModified: Math.max(now, (grave?.deletedAt ?? 0) + 1),
      };
      // Deleted, not set to undefined: Firestore rejects an undefined field (KAN-48).
      if (custom && top !== undefined) restored.rank = rankOf(top) + END_GAP;
      else delete restored.rank;
      state.deletedTabGroups = (state.deletedTabGroups ?? []).filter(
        (g) => g.tabGroupId !== session.tabGroupId
      );
      const at = state.tabGroups.findIndex(
        (g) => bySessionRank(restored, g) < 0
      );
      state.tabGroups.splice(
        at === -1 ? state.tabGroups.length : at,
        0,
        restored
      );
      state.selectedTabGroupId = restored.tabGroupId;
      for (const g of state.tabGroups) {
        g.isSelected = g.tabGroupId === restored.tabGroupId;
      }
      state.lastModified = now;
      saveLocalSessions(state);
    },

    // Undo and redo. Reconciles exactly as restoreContainer does, then
    // withdraws the sessions the step being undone had created (KAN-80).
    //
    // The ids arrive in the payload; they are never worked out here. That is
    // the whole point of the split. A reducer can only see the container and
    // the snapshot, and those two have drifted by the time it runs, so any rule
    // of the form "missing from the snapshot means retracted" also catches
    // sessions that merely arrived from another device -- which is precisely
    // how KAN-83 deleted them. undoRedoSlice records what each step added at
    // the moment it happens, and this reducer is handed the answer.
    //
    // Import deliberately does NOT come through here. Both bury what they
    // drop, but they decide WHICH differently: an undo buries only the ids
    // it is handed, because "missing from the snapshot" also describes a
    // session that merely arrived from another device (KAN-83); Replace
    // (restoreContainer) buries everything absent from the file, because the
    // user has just confirmed "these and only these" (KAN-262). Two reducers
    // rather than one with a flag, so neither contract can be read as the
    // other.
    applyUndoSnapshot: (
      state,
      action: PayloadAction<ApplyUndoSnapshotPayload>
    ) => {
      const { snapshot, withdrawTabGroupIds } = action.payload;

      const liveAt = new Map(
        state.tabGroups.map((tabGroup) => [
          tabGroup.tabGroupId,
          tabGroup.lastModified ?? state.lastModified,
        ])
      );

      const restored = reconcileAssertedContainer(state, snapshot);

      const surviving = new Set(
        restored.tabGroups.map((tabGroup) => tabGroup.tabGroupId)
      );
      const graves = restored.deletedTabGroups ?? [];

      for (const tabGroupId of withdrawTabGroupIds) {
        // The snapshot still has it, so this step did not actually create it.
        // Burying it would delete a session the user can still see.
        if (surviving.has(tabGroupId)) continue;
        buryAfter(graves, tabGroupId, liveAt.get(tabGroupId) ?? 0);
      }
      restored.deletedTabGroups = graves;

      // update localstorage
      saveLocalSessions(restored);
      return restored;
    },
  },
});

// Write, or re-stamp, the grave for a session a restore or an undo is
// dropping. Unlike `bury` above, which the plain delete reducers use on the
// draft, this works on the detached ledger reconcileAssertedContainer built
// and takes the instant the live copy carried.
//
// Strictly after the copy it buries, not merely Date.now(), for the same
// reason the restore direction stamps strictly after the tombstone it
// withdraws: the merge gives exact ties to the cloud, and undoing (or
// replacing) promptly enough lands in the same millisecond as the save. An
// existing grave is re-stamped rather than kept: it can only be one the
// payload carried for a session that is live here, and its original time has
// already lost to that copy.
function buryAfter(
  graves: deletedTabGroup[],
  tabGroupId: string,
  aliveAt: number
): void {
  const buriedAt = Math.max(Date.now(), aliveAt + 1);
  const existing = graves.find((g) => g.tabGroupId === tabGroupId);
  if (existing) {
    existing.deletedAt = buriedAt;
  } else {
    graves.push({ tabGroupId, deletedAt: buriedAt });
  }
}

// The tombstone ledger a restore should end up with (KAN-81).
//
// This used to be rebuilt wholly from the payload. An undo snapshot is a
// photograph of the container taken BEFORE any later tombstone was written, so
// it carries none of them -- and each undo therefore discarded every tombstone
// accumulated since that snapshot. On `main` that was merely noisy: the lost
// tombstone came back from the cloud on the same sync, and the only symptom
// was a false "Synced changes from another device" on every undo after the
// first.
//
// It stops being cosmetic once undo writes tombstones of its own (KAN-80),
// because then the tombstone IS the retraction. Undoing two creates in a row
// discarded the first withdrawal and the session came back.
//
// So live tombstones are carried across, and one thing drops them: the payload
// asserting that session is alive again, which is exactly undoing a delete.
// That case is already safe without the drop -- the restored session is
// stamped to outrank its own tombstone -- but keeping graves for plainly live
// sessions would grow the document forever.
function carryTombstonesForward(
  state: TabMasterContainer,
  payload: TabMasterContainer,
  liveAt: Map<string, number>
): deletedTabGroup[] {
  const assertedAlive = new Set(payload.tabGroups.map((g) => g.tabGroupId));
  const ledger = new Map<string, deletedTabGroup>();

  for (const grave of state.deletedTabGroups ?? []) {
    if (assertedAlive.has(grave.tabGroupId)) continue;
    ledger.set(grave.tabGroupId, { ...grave });
  }

  // `?? []` before the loop, not `?.`. The optional call yields undefined for a
  // payload with no tombstones - a backup exported before they existed - but
  // the key is still written, and an explicit `deletedTabGroups: undefined` is
  // not the same as an absent key. JSON.stringify erases that difference;
  // Firestore does not. setDoc walks own enumerable properties and rejects
  // undefined values, so the next cloud write failed with "Unsupported field
  // value: undefined" (KAN-48).
  for (const grave of payload.deletedTabGroups ?? []) {
    if (assertedAlive.has(grave.tabGroupId)) continue;
    const aliveAt = liveAt.get(grave.tabGroupId);
    // A payload can re-introduce a tombstone for a session that is currently
    // live - redoing a delete after undoing it. The restored tombstone carries
    // the original delete time, which the undo has already stamped the session
    // past, so without this the redo silently fails to delete anything.
    ledger.set(
      grave.tabGroupId,
      aliveAt === undefined
        ? { ...grave }
        : { ...grave, deletedAt: Math.max(Date.now(), aliveAt + 1) }
    );
  }

  return Array.from(ledger.values());
}

// The shared body of the two reducers above. Everything about outranking a
// tombstone or a superseded edit is identical for undo and for import; they
// differ only in what a session missing from the payload means, which is the
// caller's business rather than this function's.
function reconcileAssertedContainer(
  state: TabMasterContainer,
  payload: TabMasterContainer
): TabMasterContainer {
  const withdrawnAt = new Map(
    (state.deletedTabGroups ?? []).map((grave) => [
      grave.tabGroupId,
      grave.deletedAt,
    ])
  );
  // The mirror direction: a payload can also re-introduce a tombstone for a
  // session that is currently live - redoing a delete after undoing it. The
  // restored tombstone carries the original delete time, which the undo
  // above has already stamped the session past, so without this the redo
  // silently fails to delete anything.
  const liveAt = new Map(
    state.tabGroups.map((tabGroup) => [
      tabGroup.tabGroupId,
      tabGroup.lastModified ?? state.lastModified,
    ])
  );
  // KAN-55. The live copy of each session, to tell the sessions this
  // restore actually changes from the ones it is merely carrying along.
  const liveGroup = new Map(
    state.tabGroups.map((tabGroup) => [tabGroup.tabGroupId, tabGroup])
  );

  const restored: TabMasterContainer = {
    ...payload,
    tabGroups: payload.tabGroups.map((tabGroup) => {
      const current = liveGroup.get(tabGroup.tabGroupId);

      // KAN-55. The second thing a restore may have to outrank, alongside
      // a tombstone: a live session whose content this restore is
      // reverting. The merge resolves each session by its own
      // `lastModified` with cloud winning ties, so handing a reverted
      // session back with its snapshot timestamp let the cloud copy --
      // which still holds the edit -- win the next merge. The undo applied
      // locally and sync silently put the edit back.
      //
      // Compared by content, not by timestamp. `touch()` does advance a
      // session's timestamp on every content change, but two edits inside
      // the same millisecond are indistinguishable by it, which is not
      // hypothetical: saving and renaming in quick succession produces
      // exactly that, and the timestamp version of this check passed or
      // failed depending on where a millisecond boundary happened to fall.
      //
      // Only sessions that actually differ are stamped. Bumping every
      // restored session would make an undo assert the whole container,
      // overwriting edits made on another device to sessions the user
      // never touched here.
      const supersededAt =
        current !== undefined && !sameSessionContent(current, tabGroup)
          ? liveAt.get(tabGroup.tabGroupId)
          : undefined;

      const mustOutrank = [
        withdrawnAt.get(tabGroup.tabGroupId),
        supersededAt,
      ].filter((at): at is number => at !== undefined);

      // Neither buried nor superseded: this restore is not changing this
      // session, so leave its timestamp exactly as it was. As it is LIVE, not
      // as the snapshot has it (KAN-1016): a redo since may have stamped it
      // newer, the cloud holds that stamp, and an older one loses the merge.
      if (mustOutrank.length === 0) {
        const liveStamp = current?.lastModified;
        return liveStamp === undefined || liveStamp === tabGroup.lastModified
          ? tabGroup
          : { ...tabGroup, lastModified: liveStamp };
      }

      return {
        ...tabGroup,
        // Strictly after whatever it must beat, not merely Date.now().
        // Undoing promptly enough lands in the same millisecond, and the
        // merge gives exact ties to cloud - so an equal timestamp loses to
        // the very tombstone or edit this is superseding. The undo
        // happened after the thing it undoes by definition; encode that
        // rather than trusting clock granularity.
        lastModified: Math.max(Date.now(), Math.max(...mustOutrank) + 1),
      };
    }),
    // `?? []` before the map, not `?.map`. The optional call yields
    // undefined for a payload with no tombstones - a backup exported before
    // they existed - but the key is still written, and an explicit
    // `deletedTabGroups: undefined` is not the same as an absent key.
    // JSON.stringify erases that difference; Firestore does not. setDoc
    // walks own enumerable properties and rejects undefined values, so the
    // next cloud write failed with "Unsupported field value: undefined"
    // (KAN-48).
    deletedTabGroups: carryTombstonesForward(state, payload, liveAt),
  };

  return withASelection(restored);
}

export const {
  saveToTabContainerInternal,
  saveImportedSessionsInternal,
  selectTabContainer,
  addCurrWindowToTabGroupInternal,
  replaceSessionContentInternal,
  removeDuplicateTabsInternal,
  sortTabsBySiteInternal,
  sortGroupTabsBySiteInternal,
  sortWindowGroupsByNameInternal,
  addCurrTabToWindowInternal,
  updateTabGroupTitle,
  updateWindowGroupTitle,
  renameSavedTab,
  updateChromeTabGroupTitle,
  addCurrTabToChromeGroupInternal,
  ungroupChromeTabGroup,
  updateChromeTabGroupColor,
  setChromeTabGroupCollapsed,
  deleteChromeTabGroupInternal,
  deleteTabContainerInternal,
  deleteWindowInternal,
  deleteTabInternal,
  moveTabInternal,
  moveTabAcrossWindowsInternal,
  moveSavedPairInternal,
  endSavedSplitInternal,
  moveWindowInternal,
  moveChromeGroupInternal,
  moveChromeGroupAcrossWindowsInternal,
  moveSessionInternal,
  moveToSessionInternal,
  copyToSessionInternal,
  copyToNewSessionInternal,
  moveToNewSessionInternal,
  sortSessionsInternal,
  clearSessionOrder,
  replaceState,
  hydrateFromOtherPage,
  restoreContainer,
  mergeSessionsFromBackupInternal,
  applyUndoSnapshot,
  restoreDeletedSessionInternal,
} = tabContainerDataStateSlice.actions;

export default tabContainerDataStateSlice.reducer;
