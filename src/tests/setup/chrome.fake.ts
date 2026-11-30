// Working in-memory fakes for the chrome APIs the app actually calls. A fake
// over a mock on purpose: tests assert on resulting state rather than on the
// fact that a function was invoked.
//
// Covers 31 members production code calls as of 2026-09-24 (plus
// sessions.getRecentlyClosed/restore, modelled ahead of KAN-280 Part D's
// Reopen calling them -- see below) --
// tabs.query/create/update/get/getCurrent/onActivated/group/ungroup/remove,
// windows.getAll/getCurrent/create/remove/update/get, storage.sync.get/set,
// runtime.sendMessage/onMessage/getURL/lastError/getPlatformInfo (the Reopen
// button's ⌘Z or Ctrl+Z hint, KAN-311), tabGroups.query/update/get/
// TAB_GROUP_ID_NONE, permissions.contains/request/remove/onAdded/onRemoved --
// tabs.remove, windows.get and tabGroups.get are reopen.ts's calls (KAN-280
// O8): tabs.remove closes a tab and drops the seed tab a recreated window
// opens with; windows.get checks whether a tab's old window is still open
// before reopening into it; tabGroups.get checks whether an old group still
// exists before rejoining it. Plus storage.sync.remove/clear and
// permissions.getAll, implemented for API fidelity and exercised by this
// fake's own tests, with no production call site today.
// Widen this when the app calls something new.
//
// KAN-280 (Open now pane) adds live event registries, which
// src/hooks/useOpenWindows.ts listens on to keep the pane current --
// tabs.onCreated/onRemoved/onUpdated/onMoved/onAttached/onDetached,
// windows.onCreated/onRemoved, tabGroups.onCreated/onUpdated/onRemoved/
// onMoved -- plus ChromeFakeHandle.browser, which models the
// BROWSER's own hand (open/close/update/mute/move/activate a tab, close a
// window, set a group) by mutating state and firing the matching event, and
// liveEventListenerCount()/windowsGetAllCalls for proving an unmount detached
// everything and a refresh coalesced its reads.
//
// KAN-280 O8 (Reopen): Reopen closes and recreates tabs and windows through
// these same extension calls, and Open now refreshes off the events Chrome
// fires for them -- so an extension's OWN calls have to fire events too,
// not just handle.browser.*'s simulated user actions. tabs.remove fires
// tabs.onRemoved (and windows.onRemoved when a window's last tab goes with
// it), tabs.create and windows.create (per tab) fire tabs.onCreated,
// windows.create also fires windows.onCreated, and tabGroups.update fires
// tabGroups.onUpdated. See the registries comment below for the full split.
//
// KAN-280 Part D (Reopen through chrome.sessions): sessions.getRecentlyClosed/
// restore, present only once `sessions` has been granted, fed by this fake's
// own tabs.remove and windows.remove. Every rule is one Task 1 measured in
// Chromium 151 (docs/superpowers/plans/2026-09-27-open-now-part-d.md, "Task 1
// results"), cited as "Task 1, Qn" where it is modelled. Reopen then undoes
// what a restore did to focus and order, so the fake also keeps one front tab
// per window and one focused window, and adds tabs.move,
// windows.getLastFocused and a runtime.onMessage that sendMessage reaches
// (the page asks the service worker, and reads its answer).
//
// KAN-280 Part E (Open now drag): tabs.move to another window, tabs.group
// into another window's group, and tabGroups.move, each firing the events
// Chrome fires and refusing what Chrome refuses. Every rule is one Part E
// Task 1 measured in Chromium 151
// (docs/superpowers/plans/2026-09-28-open-now-part-e.md, "Task 1 results"),
// cited as "Part E Task 1, Qn". Windows carry `incognito` (default false),
// which is the profile a move may not cross. Part E Task 6a added the G1
// sequence (an array tabs.move, tabs.group making a group in another
// window), tabs.group/ungroup's own moves and events, and a window closing
// when its last tab leaves, cited as "Part E Task 6a, Qn" (same plan,
// "### Task 6a").
//
// KAN-41. Query filters are partial, so a test cannot prove a filter the fake
// drops. tabs.query honours url, active and windowId, and currentWindow for
// window-consistent seeds; every other field (pinned, groupId,
// lastFocusedWindow...) is ignored and matches all tabs. windows.getAll
// honours both its options, windowTypes and populate.

export type ChromeSeed = {
  tabs?: Partial<chrome.tabs.Tab>[];
  // The tab the calling page IS, for tabs.getCurrent(): the id of a seeded
  // tab. Absent means the code is not running in a tab -- the popup, the
  // worker -- which Chrome reports as undefined.
  currentTabId?: number;
  // An inline tab is Partial<Tab> like the top-level `tabs` above, not the
  // full chrome.tabs.Tab that Partial<Window>'s own `tabs` field carries --
  // without this override, a seed literal naming just `{ url }` needs a cast
  // to satisfy chrome.windows.Window['tabs'], which every new call site here
  // is written not to need.
  windows?: (Omit<Partial<chrome.windows.Window>, 'tabs'> & {
    tabs?: Partial<chrome.tabs.Tab>[];
  })[];
  storage?: Record<string, unknown>;
  // chrome.storage.session at start (KAN-458's record of activated tabs).
  sessionArea?: Record<string, unknown>;
  // KAN-861. chrome.storage.local at start (What's new's whatsNewSince).
  localArea?: Record<string, unknown>;
  // KAN-861. What runtime.getManifest() reports as the version. Absent means '1.0.0'.
  manifestVersion?: string;
  tabGroups?: Partial<chrome.tabGroups.TabGroup>[];
  // Optional permissions the profile already holds. Defaults to none, which is
  // what a fresh install looks like. Holding `sessions` here makes
  // chrome.sessions present from the start (Task 1, Q4).
  grantedPermissions?: chrome.runtime.ManifestPermission[];
  // What chrome.commands.getAll() reports (KAN-256). Absent means no
  // commands are declared -- an empty list, as Chrome returns for an
  // extension without a `commands` block.
  commands?: chrome.commands.Command[];
  // Model the measured production behaviour where the popup is destroyed
  // before permissions.request() settles. See the KAN-11 spike.
  requestNeverSettles?: boolean;
  // Permissions whose request Chrome answers `false`, granting nothing: a
  // user's refusal, or a policy that blocks it (KAN-663).
  refusedPermissions?: chrome.runtime.ManifestPermission[];
  // How long Chrome takes to answer permissions.request(). Measured: under
  // 0.3s for `sessions`, often longer than a close's own reads (KAN-663).
  requestAnswerMs?: number;
  // Chrome leaves chrome.tabGroups undefined while the tabGroups permission
  // is ungranted, and the Open now pane (KAN-280) must survive that. True
  // omits the member entirely from the installed fake, so a caller sees
  // exactly what an ungranted profile sees rather than a stub with nothing
  // in it.
  tabGroupsApiAbsent?: boolean;
  // Urls tabs.create and windows.create refuse, as Chrome does for a
  // file:// page without file access or some chrome:// pages -- Reopen
  // (KAN-280 O8) recreates a tab at its real address and has to survive
  // Chrome declining some of them.
  refusedUrls?: string[];
  // KAN-460 Part 3. "Allow in Incognito"; absent means off, as Chrome installs an extension.
  incognitoAllowed?: boolean;
  // KAN-460 Part 4. Chrome 155+: tabs.createSplit exists and every tab reports a splitViewId. Absent is Chromium 151, the e2e browser.
  splitView?: boolean;
  // What runtime.getPlatformInfo() reports as the os (KAN-311: the Reopen
  // button hints ⌘Z on a Mac, Ctrl+Z elsewhere). Absent means 'linux', the
  // non-Mac form, so a test that seeds nothing never sees the Mac one.
  platformOs?: chrome.runtime.PlatformInfo['os'];
  // KAN-563. When set, getPlatformInfo() returns this promise instead, so a test can hold the answer or fail it.
  platformAnswer?: Promise<chrome.runtime.PlatformInfo>;
  // KAN-1025. commands.getAll's answer, e.g. one that never settles for a test whose subject is not the keys.
  commandsAnswer?: Promise<chrome.commands.Command[]>;
  // KAN-7. How chrome.action answers; the namespace is always there, as the
  // manifest declares `action`. setPopupRejects makes setPopup reject, Default
  // view's failure path. isOnToolbar is getUserSettings' answer; absent leaves
  // getUserSettings undefined (before Chrome 91). hasUserSettingsEvent false
  // leaves onUserSettingsChanged undefined (before Chrome 130).
  action?: {
    setPopupRejects?: boolean;
    // KAN-932. setIcon rejects: the toolbar icon's failure path.
    setIconRejects?: boolean;
    isOnToolbar?: boolean;
    getUserSettingsThrows?: boolean;
    // getUserSettings never settles: Chrome has not answered yet.
    getUserSettingsPending?: boolean;
    hasUserSettingsEvent?: boolean;
    // KAN-437. openPopup refuses with "Failed to open popup.", as Chrome 154 does while another openPopup is still opening.
    openPopupRejects?: boolean;
    // KAN-437 R10. false leaves openPopup undefined (before Chrome 127).
    hasOpenPopup?: boolean;
  };
  // KAN-7. chrome.i18n, present only when seeded: name -> message. A name it
  // lacks answers '' as Chrome does.
  i18nMessages?: Record<string, string>;
  // KAN-420. What chrome.i18n.getUILanguage() answers; seeding it adds i18n.
  uiLanguage?: string;
  // KAN-862. What chrome.bookmarks.getTree() answers. Absent is a bar holding one link, so an import has something to show.
  bookmarkTree?: chrome.bookmarks.BookmarkTreeNode[];
};

const ONE_LINK_LIBRARY: chrome.bookmarks.BookmarkTreeNode[] = [
  {
    id: '0',
    title: '',
    syncing: false,
    children: [
      {
        id: '1',
        title: 'Bookmarks Bar',
        syncing: false,
        folderType: 'bookmarks-bar',
        children: [
          {
            id: '2',
            title: 'Example',
            url: 'https://example.com/',
            syncing: false,
          },
        ],
      },
    ],
  },
];

export type ChromeFakeHandle = {
  sentMessages: unknown[];
  // Every chrome.tabs.create() CALL, in order -- including one that goes on
  // to be refused. Pushed before the window/url checks run, so a refused
  // create still shows up here.
  createdTabs: chrome.tabs.CreateProperties[];
  // Every chrome.windows.remove() CALL, in order -- including one that goes
  // on to reject for an unknown id. Pushed before that check runs.
  removedWindowIds: number[];
  // KAN-460 Part 3. Incognito windows a create opened while not allowed: Chrome opens them, but the extension never sees them.
  unseenIncognitoWindows: number;
  // Every tab id chrome.tabs.remove() actually CLOSED, in the order it
  // closed them -- not every id the call was given. tabs.remove below stops
  // at the first unknown id in a batch, so only the ids before it are ever
  // pushed here. Close tab/Close window (KAN-280 O8) prove against this
  // rather than re-deriving it from onRemoved, which a second close of an
  // already-gone tab fires zero times for.
  removedTabIds: number[];
  groupedTabs: { groupId: number; windowId: number; tabIds: number[] }[];
  // Every chrome.tabs.query() call, in order. Exists for tests that have to
  // prove a listener was genuinely DETACHED rather than merely guarded --
  // e.g. a `cancelled` flag can make a leaked visibilitychange listener's
  // state-setting invisible without making the listener itself, or the
  // chrome call it goes on to make, invisible too. Reading THIS is what
  // still catches that leak.
  tabsQueryCalls: chrome.tabs.QueryInfo[];
  // Simulates the BROWSER changing a seeded tab on its own -- `title` and
  // `lastAccessed` change from the user's own navigation and tab-switching,
  // never from an extension call, so real chrome.tabs.update() has no field
  // for either and this is not that method's fake. `patch` is narrowed to
  // exactly those two fields for the same reason: widening it to
  // Partial<chrome.tabs.Tab> would let a test set something only an
  // extension call can change (`pinned`, say) through a seam meant to model
  // the browser's own hand. Tests that need to simulate the window changing
  // while this page was in the background (KAN-299/KAN-300) have no other
  // seam to reach through. Throws on an unknown id so a typo'd tab id fails
  // the test loudly rather than silently doing nothing.
  simulateBrowserTabChange(
    tabId: number,
    patch: Partial<Pick<chrome.tabs.Tab, 'title' | 'lastAccessed'>>
  ): void;
  // Every chrome.windows.getAll() call, in order it happened. The
  // refresh-coalescing test proves a burst of events caused ONE re-read (or
  // two, at the edges of the window) rather than one per event -- a count a
  // fired listener can't show on its own.
  windowsGetAllCalls: number;
  // The BROWSER's own hand -- a real tab, window or group change that was
  // never routed through an extension call (unlike tabs.create/update
  // above). Each method mutates the fake's state, the single source of
  // truth `browser.*` and the extension-facing chrome.* surface both read,
  // then fires the matching event(s), so a listener registered through
  // chrome.tabs.onCreated etc. sees exactly what a real one would.
  browser: {
    openTab(windowId: number, tab: Partial<chrome.tabs.Tab>): chrome.tabs.Tab;
    // Throws on an unknown id, like simulateBrowserTabChange above -- a
    // typo'd tab id should fail the test loudly, not silently no-op.
    closeTab(tabId: number): void;
    updateTab(
      tabId: number,
      patch: Partial<
        Pick<
          chrome.tabs.Tab,
          'title' | 'url' | 'favIconUrl' | 'audible' | 'status' | 'mutedInfo'
        >
      >
    ): void;
    moveTabToWindow(tabId: number, windowId: number): void;
    closeWindow(windowId: number): void;
    // The user switching tabs: `active` moves to this tab within its own
    // window (other windows keep theirs) and onActivated fires. Throws on an
    // unknown id, like closeTab.
    activateTab(tabId: number): void;
    // Chrome swapping a tab's id (prerender): same tab, new id, onReplaced fires.
    replaceTab(removedTabId: number, addedTabId: number): void;
    setGroup(
      groupId: number,
      patch: Partial<
        Pick<chrome.tabGroups.TabGroup, 'title' | 'color' | 'collapsed'>
      >
    ): void;
  };
  // The listeners attached to the live-event registries KAN-280 added
  // (tabs.onCreated/onRemoved/onUpdated/onMoved/onAttached/onDetached/
  // onActivated, windows.onCreated/onRemoved, tabGroups.onCreated/onUpdated/
  // onRemoved/onMoved), and no others. Tests use it to prove an unmount
  // detached everything, not just that the component stopped reacting to
  // one of them.
  liveEventListenerCount(): number;
  // Whether this tab came back through chrome.sessions.restore rather than
  // being made by tabs.create, windows.create or the seed. Chrome's own
  // evidence is the page's history.length (Task 1, Q2: 3 after a restore, 1
  // after a recreate), and the fake has no page to hold one -- this is that
  // evidence, and nothing is added to chrome.tabs.Tab for it. Throws on an id
  // no open tab carries, so a typo'd id fails loudly.
  restoredFromSession(tabId: number): boolean;
  // A group as the browser holds it, readable even while the tabGroups
  // permission is ungranted and chrome.tabGroups is absent -- the extension
  // cannot see groups then, but the user's groups still exist. A copy;
  // undefined for an id no group carries.
  groupState(groupId: number): chrome.tabGroups.TabGroup | undefined;
  // Every chrome.action.setPopup popup, in call order (KAN-7); a tab's own popup is in tabPopupsSet.
  popupsSet: string[];
  // KAN-1043. Every chrome.action.setPopup naming a tab, in call order.
  tabPopupsSet: { tabId: number; popup: string }[];
  // Every chrome.action.setIcon path, in call order (KAN-932).
  iconsSet: unknown[];
  // A log of every chrome.action.openPopup call, rejected calls included: window named, popup set then (KAN-437).
  openPopupCalls: { windowId: number | undefined; popup: string }[];
  // chrome.storage.local as it is now (KAN-7's defaultView mirror).
  localArea(): Record<string, unknown>;
  // chrome.storage.session as it is now (KAN-458).
  sessionArea(): Record<string, unknown>;
  // The user pinning or unpinning in Chrome's puzzle menu: fires
  // onUserSettingsChanged when the seed has it (KAN-7).
  setToolbarPin(isOnToolbar: boolean): void;
  // What Chrome fires at a worker's start after an install or update, and at a browser start (KAN-470).
  fireInstalled(details: chrome.runtime.InstalledDetails): void;
  fireStartup(): void;
  restore(): void;
};

// A tab's group as it was when the tab closed -- what sessions.restore needs
// to bring the group back with the same title and colour (Task 1, Q2).
type ClosedGroup = Pick<
  chrome.tabGroups.TabGroup,
  'id' | 'title' | 'color' | 'collapsed'
>;
// A closed tab as the fake remembers it: the tab exactly as it was (its REAL
// windowId, groupId and index -- the Session view hides them, as Chrome
// does), its group, and the session id Chrome would hand out for it.
type ClosedTab = {
  sessionId: string;
  tab: chrome.tabs.Tab;
  group: ClosedGroup | undefined;
};
// One recently-closed entry. Its kind follows the CALL that closed it, not
// how many tabs went (Task 1, Q1b): tabs.remove makes a 'tab' entry even for
// a window's only tab, windows.remove makes a 'window' entry even for one tab.
type ClosedEntry =
  | { kind: 'tab'; lastModified: number; closed: ClosedTab }
  | {
      kind: 'window';
      lastModified: number;
      sessionId: string;
      window: chrome.windows.Window;
      tabs: ClosedTab[];
    };

// Chrome's cap on the recently-closed list (Task 1, Q3: 30 later closes
// pushed an id out, and the oldest id still listed restored).
const MAX_SESSION_RESULTS = 25;

// Callers pass either a callback or use the returned promise. Supporting both
// is not optional: App.tsx uses the promise form, capture.ts the callback one.
function settle<T>(value: T, callback?: (value: T) => void): Promise<T> {
  if (callback) callback(value);
  return Promise.resolve(value);
}

// A tab seeded without an explicit windowId belongs to this window. Kept at 1
// so a seed of `{ tabs: [...] }` alone behaves as it always has.
const DEFAULT_WINDOW_ID = 1;

// chrome.tabs.SPLIT_VIEW_ID_NONE.
const SPLIT_VIEW_ID_NONE = -1;

// What runtime.getURL prefixes every Tab Keeper page with.
const EXTENSION_ORIGIN = 'chrome-extension://faketestid/';

// KAN-1026. The worker fetches its menu strings from the extension; here they come from public/locales.
const LOCALE_URL =
  /^chrome-extension:\/\/faketestid\/locales\/([\w-]+)\/translation\.json$/;
const LOCALES: Record<string, unknown> = import.meta.glob(
  '/public/locales/*/translation.json',
  { eager: true, import: 'default' }
);
const passThroughFetch = globalThis.fetch;
if (
  passThroughFetch !== undefined &&
  !Reflect.get(passThroughFetch, 'servesLocales')
) {
  const servingLocales = async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1]
  ): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    const language = LOCALE_URL.exec(url)?.[1];
    if (language === undefined) return passThroughFetch(input, init);
    const file = LOCALES[`/public/locales/${language}/translation.json`];
    return file === undefined
      ? new Response('', { status: 404 })
      : new Response(JSON.stringify(file));
  };
  Reflect.set(servingLocales, 'servesLocales', true);
  globalThis.fetch = servingLocales;
}

// One of these per KAN-280 live event. `fire`/`size` are the fake's own
// levers -- production code only ever gets addListener/removeListener/
// hasListener, the same three members the real chrome.events.Event carries.
type Registry<F extends (...args: never[]) => void> = {
  addListener(fn: F): void;
  removeListener(fn: F): void;
  hasListener(fn: F): boolean;
  fire(...args: Parameters<F>): void;
  size(): number;
};
function registry<F extends (...args: never[]) => void>(): Registry<F> {
  const fns = new Set<F>();
  return {
    addListener: (fn) => void fns.add(fn),
    removeListener: (fn) => void fns.delete(fn),
    hasListener: (fn) => fns.has(fn),
    fire: (...args) => fns.forEach((fn) => fn(...args)),
    size: () => fns.size,
  };
}

export function setupChromeFake(seed: ChromeSeed = {}): ChromeFakeHandle {
  const storage = new Map<string, unknown>(Object.entries(seed.storage ?? {}));
  const localArea = new Map<string, unknown>(
    Object.entries(seed.localArea ?? {})
  );
  const sessionArea = new Map<string, unknown>(
    Object.entries(seed.sessionArea ?? {})
  );
  // KAN-475. After a write, the keys whose value changed, as Chrome reports them.
  const sessionOnChanged =
    registry<(changes: Record<string, chrome.storage.StorageChange>) => void>();
  const reportSessionChanges = (
    changes: Record<string, chrome.storage.StorageChange>
  ) => {
    if (Object.keys(changes).length === 0) return;
    void Promise.resolve().then(() => sessionOnChanged.fire(changes));
  };
  // KAN-599. The same, for chrome.storage.sync: Chrome Sync bringing another machine's write lands here too.
  const syncOnChanged =
    registry<(changes: Record<string, chrome.storage.StorageChange>) => void>();
  const reportSyncChanges = (
    changes: Record<string, chrome.storage.StorageChange>
  ) => {
    if (Object.keys(changes).length === 0) return;
    void Promise.resolve().then(() => syncOnChanged.fire(changes));
  };
  // KAN-595. The same, for chrome.storage.local.
  const localOnChanged =
    registry<(changes: Record<string, chrome.storage.StorageChange>) => void>();
  const reportLocalChanges = (
    changes: Record<string, chrome.storage.StorageChange>
  ) => {
    if (Object.keys(changes).length === 0) return;
    void Promise.resolve().then(() => localOnChanged.fire(changes));
  };
  let isOnToolbar = seed.action?.isOnToolbar ?? false;
  const userSettingsListeners = new Set<
    (change: chrome.action.UserSettingsChange) => void
  >();
  const hasUserSettingsEvent = seed.action?.hasUserSettingsEvent !== false;
  let popup = 'index.html';
  // KAN-1043, measured: a tab's own popup wins over the global one, and a reload or navigation clears it.
  const tabPopups = new Map<number, string>();
  let nextId = 1000;

  // Chrome (MV3) never rejects a callback-style call -- a failure is
  // reported through chrome.runtime.lastError instead, and background.ts's
  // `chrome.windows.remove(id, () => { void chrome.runtime.lastError; })`
  // (closing a window the user may already have closed) depends on exactly
  // that: an unhandled rejection there would crash the service worker.
  // `fail` is `settle`'s failure counterpart: with a callback, lastError is
  // set for the callback's duration, the callback fires once with
  // `undefined`, then lastError clears and the call resolves; with no
  // callback, it rejects, as every promise-form failure here already does.
  let lastError: chrome.runtime.LastError | undefined;
  function fail<T>(
    message: string,
    cb?: (value?: T) => void
  ): Promise<T | undefined> {
    if (!cb) return Promise.reject(new Error(message));
    lastError = { message };
    cb(undefined);
    lastError = undefined;
    return Promise.resolve(undefined);
  }

  // Chrome's model is that a window OWNS its tabs and getAll({populate:true})
  // is what reveals them. Holding a flat tab list beside windows that each
  // carry their own `tabs` array is two sources of truth, and they drifted: a
  // tab could exist while no window contained it. capture.ts:74 drops every
  // window whose tabs array is empty, so captureOpenWindows returned null for
  // anything this fake created -- silently, since a fake that models storage
  // shape rather than the query contract still answers every call.
  //
  // So `tabs` below is the single source of truth and windows derive their
  // contents from it by windowId. Seeded windows may still carry inline tabs;
  // those are folded into the flat list rather than stored on the window.
  const windows: chrome.windows.Window[] = [];
  const tabs: chrome.tabs.Tab[] = [];
  // Tabs whose seed literal named its own `index`, tracked by reference --
  // the seed-time reindex below (KAN-280 O8) must not clobber a value the
  // test asked for on purpose (e.g. ReviewCard.test's `index: 3`).
  const explicitIndexTabs = new WeakSet<chrome.tabs.Tab>();

  const makeTab = (
    tab: Partial<chrome.tabs.Tab>,
    windowId: number
  ): chrome.tabs.Tab => {
    // A seed's own `windowId` must agree with the window it is being placed
    // IN. Without this, a seed literal naming its own `windowId` (a typed
    // builder's default, say) would silently win over this parameter via
    // the `...tab` spread below, moving the tab into the wrong window with
    // no error -- a second-window tab built from a default `windowId: 1`
    // would land in window 1 instead of the window it is nested under.
    if (tab.windowId !== undefined && tab.windowId !== windowId) {
      throw new Error(
        `makeTab: seed names windowId ${tab.windowId}, but this tab is being placed in window ${windowId} -- drop the explicit windowId (it is inferred from where the tab is seeded) or make the two agree.`
      );
    }
    const created = {
      id: nextId++,
      index: 0,
      url: '',
      title: '',
      active: false,
      // -1 is chrome.tabGroups.TAB_GROUP_ID_NONE. Defaulting to undefined
      // would let a capture that reads tab.groupId silently treat every tab as
      // grouped-into-nothing rather than ungrouped.
      groupId: -1,
      // No real tab is ever missing these (KAN-280 O10). A seed's own values
      // still win via the `...tab` spread below.
      pinned: false,
      audible: false,
      mutedInfo: { muted: false },
      ...(seed.splitView ? { splitViewId: SPLIT_VIEW_ID_NONE } : {}),
      ...tab,
      windowId,
    } as chrome.tabs.Tab;
    if (tab.index !== undefined) explicitIndexTabs.add(created);
    return created;
  };

  for (const win of seed.windows ?? []) {
    const { tabs: inlineTabs, ...rest } = win;
    const created = {
      id: nextId++,
      focused: false,
      // Chrome never returns a window without a type, and getAll filters on
      // it, so a window that defaulted to undefined would be invisible to
      // every query. Explicit `type` in the seed still wins.
      type: 'normal',
      // `incognito` is a required boolean on chrome.windows.Window, so a
      // seed that omits it must still match what Chrome always reports
      // (KAN-280 O8) rather than leaving the field undefined.
      incognito: false,
      ...rest,
    } as chrome.windows.Window;
    windows.push(created);
    for (const tab of inlineTabs ?? []) {
      tabs.push(makeTab(tab, created.id as number));
    }
  }

  for (const tab of seed.tabs ?? []) {
    tabs.push(makeTab(tab, tab.windowId ?? DEFAULT_WINDOW_ID));
  }

  // Whether `currentWindow` in a tabs.query can be honoured at all.
  //
  // Honouring it needs a seed that places every tab in a window it actually
  // declared. Several seeds do not: they declare `windows: [{id: 7, ...}]` for
  // the capture path AND a separate top-level `tabs: [{active: true}]` for the
  // name pre-fill, and that second tab falls to DEFAULT_WINDOW_ID. Filtering
  // those on currentWindow would erase the active tab and break the seed's
  // own intent, so such seeds keep the historical "currentWindow means any
  // window" behaviour.
  //
  // Inferred from the seed rather than set by a flag, because the inference is
  // exactly the precondition -- a seed that IS window-consistent can only
  // benefit from the higher fidelity, and one that is not could only be broken
  // by it. Snapshotted here rather than recomputed per query so that a later
  // tabs.create() cannot silently flip the semantics mid-test.
  const declaredWindowIds = new Set(windows.map((win) => win.id));
  const currentWindowId = windows[0]?.id;
  const seedPlacesEveryTabInADeclaredWindow =
    windows.length > 0 &&
    tabs.every((tab) => declaredWindowIds.has(tab.windowId));

  // Chrome omits `tabs` entirely unless populate was asked for, so the two
  // cases are deliberately different shapes rather than one with an empty
  // array -- a test that forgets populate should see what production sees.
  const populate = (win: chrome.windows.Window): chrome.windows.Window => ({
    ...win,
    tabs: tabs.filter((tab) => tab.windowId === win.id),
  });

  // Chrome's `index` is the tab's position among its OWN window's tabs, not
  // the flat `tabs` array. Called after every browser.* add, remove or move
  // so it stays truthful, in the order those tabs already sit in `tabs` --
  // which is also why a move re-homes the tab at the END of the array (see
  // browser.moveTabToWindow below) rather than leaving it in place.
  const reindexWindow = (windowId: number): void => {
    tabs
      .filter((tab) => tab.windowId === windowId)
      .forEach((tab, index) => {
        tab.index = index;
      });
  };

  // A seeded tab's `index` defaults to 0 (makeTab above), which is only
  // truthful for the first tab of its window -- so every DECLARED window
  // whose tabs named no explicit index gets reindexed here, once, matching
  // the order they were seeded in (KAN-280 O8's real-index requirement). A
  // window with even one explicit index is left alone entirely: reindexing
  // around it would need to invent a rule for how the named and unnamed
  // tabs interleave, and no seed in this repo asks for that.
  for (const win of windows) {
    if (typeof win.id !== 'number') continue;
    const windowTabs = tabs.filter((tab) => tab.windowId === win.id);
    if (windowTabs.every((tab) => !explicitIndexTabs.has(tab))) {
      reindexWindow(win.id);
    }
  }

  const tabGroups: chrome.tabGroups.TabGroup[] = (seed.tabGroups ?? []).map(
    (group) =>
      ({
        id: group.id ?? nextId++,
        collapsed: false,
        color: 'grey',
        shared: false,
        title: '',
        windowId: DEFAULT_WINDOW_ID,
        ...group,
      }) as chrome.tabGroups.TabGroup
  );
  // A tab seeded with a groupId is in a group Chrome has, whether or not the
  // extension may see it: an ungranted seed naturally leaves `tabGroups`
  // out. So a group the seed does not declare gets a record of its own
  // (untitled, grey, expanded, in the first such tab's window), and
  // tabs.group({groupId}) can join it as Chrome would (Part E Task 6a
  // review, Minor 2).
  for (const tab of tabs) {
    if (tab.groupId === -1 || tabGroups.some((g) => g.id === tab.groupId)) {
      continue;
    }
    tabGroups.push({
      id: tab.groupId,
      collapsed: false,
      color: 'grey',
      shared: false,
      title: '',
      windowId: tab.windowId,
    });
  }

  // KAN-280 live event registries. tabs.remove, tabs.create, windows.create
  // and tabGroups.update (all below) DO fire these back to their own
  // caller, matching real Chrome -- an extension is not exempt from its own
  // events. windows.remove fires tabs.onRemoved per tab then
  // windows.onRemoved. tabs.remove and windows.remove also fire
  // tabGroups.onRemoved for a group whose last tab they closed (KAN-280 Part
  // D). sessions.restore fires what tabs.create/windows.create/
  // tabGroups.update fire for the same change, plus tabGroups.onCreated for
  // a group it brings back. tabs.move, tabs.group and tabGroups.move fire
  // what Chrome fires for a move (Part E Task 1, Q6): onMoved, onUpdated
  // {groupId} or {pinned}, tabGroups.onMoved, and across windows
  // onDetached/onAttached/onActivated with a group's remove and re-create.
  // handle.browser.* below, which models the BROWSER's own hand, fires
  // these too.
  const tabsOnCreated = registry<(tab: chrome.tabs.Tab) => void>();
  const tabsOnRemoved =
    registry<(tabId: number, info: chrome.tabs.OnRemovedInfo) => void>();
  const tabsOnUpdated =
    registry<
      (
        tabId: number,
        changeInfo: chrome.tabs.OnUpdatedInfo,
        tab: chrome.tabs.Tab
      ) => void
    >();
  const tabsOnMoved =
    registry<(tabId: number, moveInfo: chrome.tabs.OnMovedInfo) => void>();
  const tabsOnAttached =
    registry<(tabId: number, info: chrome.tabs.OnAttachedInfo) => void>();
  const tabsOnDetached =
    registry<(tabId: number, info: chrome.tabs.OnDetachedInfo) => void>();
  const tabsOnActivated =
    registry<(info: chrome.tabs.OnActivatedInfo) => void>();
  const tabsOnReplaced =
    registry<(addedTabId: number, removedTabId: number) => void>();
  const windowsOnCreated = registry<(win: chrome.windows.Window) => void>();
  const windowsOnRemoved = registry<(windowId: number) => void>();
  const tabGroupsOnCreated =
    registry<(group: chrome.tabGroups.TabGroup) => void>();
  const tabGroupsOnUpdated =
    registry<(group: chrome.tabGroups.TabGroup) => void>();
  const tabGroupsOnRemoved =
    registry<(group: chrome.tabGroups.TabGroup) => void>();
  const tabGroupsOnMoved =
    registry<(group: chrome.tabGroups.TabGroup) => void>();

  // runtime.onMessage's listeners. Not a Registry: a listener's RETURN
  // value matters here (true keeps the channel open for sendResponse).
  type MessageListener = (
    message: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void
  ) => boolean | void;
  const messageListeners = new Set<MessageListener>();

  const granted = new Set(seed.grantedPermissions ?? []);
  const permissionListeners = {
    added: [] as ((p: chrome.permissions.Permissions) => void)[],
    removed: [] as ((p: chrome.permissions.Permissions) => void)[],
  };

  // A window's tabs in strip order, for working out where a tab lands.
  const windowTabsInOrder = (windowId: number): chrome.tabs.Tab[] =>
    tabs
      .filter((tab) => tab.windowId === windowId)
      .sort((a, b) => a.index - b.index);

  // Chrome's own `index` clamp: the requested slot lands within [0,
  // count], then a pinned tab is pushed back into the pinned run at the
  // front and an unpinned one pushed past it -- a pinned tab can never
  // sit after an unpinned one (KAN-280).
  const clampSlot = (
    own: chrome.tabs.Tab[],
    requested: number | undefined,
    pinned: boolean
  ): number => {
    const pinnedCount = own.filter((tab) => tab.pinned).length;
    const rawWant = Math.min(Math.max(requested ?? own.length, 0), own.length);
    return pinned
      ? Math.min(rawWant, pinnedCount)
      : Math.max(rawWant, pinnedCount);
  };

  // Puts `tab` into the flat `tabs` list so it sits at `slot` among `own`
  // (its window's tabs in order), then reindexes that window.
  const insertAtSlot = (
    tab: chrome.tabs.Tab,
    own: chrome.tabs.Tab[],
    slot: number
  ): void => {
    if (slot < own.length) {
      tabs.splice(tabs.indexOf(own[slot]), 0, tab);
    } else if (own.length === 0) {
      tabs.push(tab);
    } else {
      tabs.splice(tabs.indexOf(own[own.length - 1]) + 1, 0, tab);
    }
    reindexWindow(tab.windowId);
  };

  // Chrome removes a group with its last tab (the reopen.ts tests already
  // rely on tabGroups.get rejecting for it), and sessions.restore brings
  // such a group back under its old id (Task 1, Q2) -- which the fake can
  // only show if the group really went.
  const dropGroupIfEmpty = (groupId: number): void => {
    if (groupId === -1 || tabs.some((tab) => tab.groupId === groupId)) return;
    const index = tabGroups.findIndex((group) => group.id === groupId);
    if (index === -1) return;
    const [gone] = tabGroups.splice(index, 1);
    tabGroupsOnRemoved.fire(gone);
  };

  // The group whose run `slot` is strictly inside -- between two tabs of one
  // group among `own` (a window's tabs in order) -- or undefined.
  const groupRunAt = (
    own: chrome.tabs.Tab[],
    slot: number
  ): number | undefined => {
    const before = own[slot - 1];
    const after = own[slot];
    return before !== undefined &&
      after !== undefined &&
      before.groupId !== -1 &&
      before.groupId === after.groupId
      ? before.groupId
      : undefined;
  };

  // Chrome's refusals for a move, verbatim (Part E Task 1, Q3 and Q4). A
  // refused call moves nothing and fires nothing.
  const DISRUPTS_GROUP =
    'Tab operation is invalid as the specified input would disrupt group continuity in the tab strip.';
  const OTHER_PROFILE =
    'Tabs can only be moved between windows in the same profile.';
  const GROUP_INTO_PINNED =
    'Cannot move the group to an index that is in the middle of pinned tabs.';
  const GROUP_INTO_GROUP =
    'Cannot move the group to an index that is in the middle of another group.';

  // An incognito window and a normal one are different profiles (Part E
  // Task 1, Q4). A tab whose window the seed never declared (a bare `tabs:
  // [...]` seed) counts as normal.
  const sameProfile = (a: number, b: number): boolean =>
    (windows.find((win) => win.id === a)?.incognito ?? false) ===
    (windows.find((win) => win.id === b)?.incognito ?? false);

  // A window whose last tab leaves closes (Part E Task 6a, Q4: tabs.move,
  // an array tabs.move, tabGroups.move and tabs.group, 3/3 each). The call
  // resolves first and the window is already gone -- windows.getAll right
  // after it no longer lists it (Q6) -- while windows.onRemoved arrives
  // 2-5ms AFTER the call resolved, so the fake fires it on the next task,
  // not inside the call. No tabs.onRemoved: no tab closed. Not measured:
  // whether the window enters the recently-closed list, and which window
  // has focus afterwards; the fake records nothing and leaves focus alone.
  // KAN-460 Part 4. Both tabs of the split `tab` is in leave it; a tab in none is untouched.
  const endSplit = (tab: chrome.tabs.Tab): void => {
    const id = tab.splitViewId;
    if (id === undefined || id === SPLIT_VIEW_ID_NONE) return;
    for (const other of tabs) {
      if (other.splitViewId === id) other.splitViewId = SPLIT_VIEW_ID_NONE;
    }
  };

  // KAN-486. The two tabs of `ids`, in strip order, when they are one split.
  const splitPairIn = (
    ids: number[]
  ): [chrome.tabs.Tab, chrome.tabs.Tab] | undefined => {
    const [a, b] = ids.flatMap((id) => tabs.filter((tab) => tab.id === id));
    if (ids.length !== 2 || a === undefined || b === undefined) {
      return undefined;
    }
    const id = a.splitViewId;
    if (id === undefined || id === SPLIT_VIEW_ID_NONE) return undefined;
    if (id !== b.splitViewId) return undefined;
    return a.index < b.index ? [a, b] : [b, a];
  };

  // KAN-486, measured (probe 3 R1, P3c, probe 4 S2): a split leaves its group as one unit,
  // past the run from its middle, in place at the run's head or tail.
  const ungroupPair = ([first, second]: [
    chrome.tabs.Tab,
    chrome.tabs.Tab,
  ]): void => {
    const groupId = first.groupId;
    const run = windowTabsInOrder(first.windowId).filter(
      (tab) => tab.groupId === groupId
    );
    const head = run[0];
    const tail = run[run.length - 1];
    const inMiddle = head !== first && tail !== second;
    for (const tab of [first, second]) {
      tab.groupId = -1;
      tabsOnUpdated.fire(idOf(tab), { groupId: -1 }, tab);
    }
    if (inMiddle && tail !== undefined) {
      const end = tail.index;
      moveWithinWindow(second, end);
      moveWithinWindow(first, end - 1);
    }
    dropGroupIfEmpty(groupId);
  };

  // KAN-486, measured (P3a, probe 2 Q2, probe 4 S3): a split joins a group as one unit, at the run's nearest edge, in order.
  const joinAsPair = (
    [first, second]: [chrome.tabs.Tab, chrome.tabs.Tab],
    groupId: number
  ): void => {
    const run = windowTabsInOrder(first.windowId).filter(
      (tab) => tab.groupId === groupId
    );
    const head = run[0]?.index;
    const tail = run[run.length - 1]?.index;
    if (head !== undefined && second.index < head - 1) {
      moveWithinWindow(second, head - 1);
      moveWithinWindow(first, head - 2);
    } else if (tail !== undefined && first.index > tail + 1) {
      moveWithinWindow(first, tail + 1);
      moveWithinWindow(second, tail + 2);
    }
    for (const tab of [first, second]) {
      if (tab.groupId === groupId) continue;
      tab.groupId = groupId;
      tabsOnUpdated.fire(idOf(tab), { groupId }, tab);
    }
  };

  // KAN-486. Whether `slot` falls between the two halves of one split.
  const splitAt = (own: chrome.tabs.Tab[], slot: number): boolean => {
    const id = own[slot - 1]?.splitViewId;
    return (
      id !== undefined &&
      id !== SPLIT_VIEW_ID_NONE &&
      id === own[slot]?.splitViewId
    );
  };

  // KAN-460 Part 4, measured on Chrome for Testing 155: the schema refuses a
  // count other than 2 at the call; then Chrome refuses a tab already split, a
  // mixed window, pinned state or group, and non-adjacent tabs. Which of those
  // Chrome checks first when several apply is not measured.
  const createSplit = (tabIds: number[]): Promise<number> => {
    if (tabIds.length < 2 || tabIds.length > 2) {
      throw new TypeError(
        `Error in invocation of tabs.createSplit(array tabIds, optional function callback): Error at parameter 'tabIds': Array must have at ${tabIds.length < 2 ? 'least' : 'most'} 2 items; found ${tabIds.length}.`
      );
    }
    const pair = tabIds.map((id) => tabs.find((tab) => tab.id === id));
    const [a, b] = pair;
    if (a === undefined || b === undefined) {
      return Promise.reject(
        new Error(`No tab with id: ${tabIds[pair.indexOf(undefined)]}.`)
      );
    }
    const split = [a, b].find(
      (tab) =>
        tab.splitViewId !== undefined && tab.splitViewId !== SPLIT_VIEW_ID_NONE
    );
    if (split !== undefined) {
      return Promise.reject(
        new Error(`Tab ID ${split.id} is already in a split view.`)
      );
    }
    for (const field of ['windowId', 'pinned', 'groupId'] as const) {
      if (a[field] !== b[field]) {
        return Promise.reject(
          new Error(
            `Cannot create split view with tabs of mismatching '${field}' states.`
          )
        );
      }
    }
    if (Math.abs(a.index - b.index) !== 1) {
      return Promise.reject(
        new Error('Cannot create split view with non-adjacent tabs.')
      );
    }
    const id = nextId++;
    a.splitViewId = id;
    b.splitViewId = id;
    return Promise.resolve(id);
  };

  // KAN-942, measured (ledger probe-unsplit-output.txt): takes one id, ends the split in place, and refuses an id no split has.
  const unsplit = (splitViewId: number): Promise<void> => {
    if (typeof splitViewId !== 'number') {
      throw new TypeError(
        'Error in invocation of tabs.unsplit(integer splitViewId, optional function callback): No matching signature.'
      );
    }
    const half = tabs.find((tab) => tab.splitViewId === splitViewId);
    if (half === undefined || splitViewId === SPLIT_VIEW_ID_NONE) {
      return Promise.reject(
        new Error(`No split view with id: ${splitViewId}.`)
      );
    }
    endSplit(half);
    return Promise.resolve();
  };

  const closeIfEmpty = (windowId: number): void => {
    if (windowTabsInOrder(windowId).length > 0) return;
    const index = windows.findIndex((win) => win.id === windowId);
    if (index === -1) return;
    windows.splice(index, 1);
    setTimeout(() => windowsOnRemoved.fire(windowId), 0);
  };

  // Every tab the fake holds was minted an id by makeTab; chrome.tabs.Tab
  // only types it optional because a Session's tab has none.
  const idOf = (tab: chrome.tabs.Tab): number => {
    if (tab.id === undefined) {
      throw new Error('chrome fake: a tab in the strip has no id');
    }
    return tab.id;
  };

  // Moves `tab` to `finalIndex` in its own window (counted with the tab
  // removed), firing tabs.onMoved unless it ends where it was (Part E Task 1,
  // Q1: a no-op fires nothing). Leaves its group alone. Whether it moved.
  const moveWithinWindow = (
    tab: chrome.tabs.Tab,
    finalIndex: number
  ): boolean => {
    const fromIndex = tab.index;
    const others = windowTabsInOrder(tab.windowId).filter((t) => t !== tab);
    tabs.splice(tabs.indexOf(tab), 1);
    insertAtSlot(tab, others, finalIndex);
    if (tab.index === fromIndex) return false;
    tabsOnMoved.fire(idOf(tab), {
      windowId: tab.windowId,
      fromIndex,
      toIndex: tab.index,
    });
    return true;
  };

  // The tab a window brings to the front when its front tab leaves, by
  // `call` (tabs.move moves one tab; tabGroups.move carries the front tab
  // with its group). `rest` is the window's remaining tabs in order,
  // `position` is where the leaver sat among them, and `formerGroupId` the
  // group it left (-1 for tabGroups.move: every tab of it leaves). In order:
  //  1. A tab of the group it left: the nearest to its right, else to its
  //     left, even over an ungrouped right neighbour (Part E Task 6a, Q1,
  //     Q5#10, Q5#11; fix round 1, C#0/C#1: a mate on each side, the right
  //     one).
  //  2. tabs.move: a tab opened by the leaver's own opener (a sibling),
  //     before the opener itself (fix round 1, E2, E2b: one sibling, to the
  //     left, over the right neighbour and the opener); then the opener (E3,
  //     E3b: to the left, over the right neighbour). A tab the leaver itself
  //     opened does NOT count here (E1, E1b, F1).
  //     tabGroups.move: a tab the carried tab opened (fix round 1, F2, F3;
  //     Task 1 Q5#4 repeated as D#4: one such tab, to the left, over the
  //     left and the right neighbour).
  //  3. The nearest tab to the right that is not in a collapsed group, else
  //     to the left (Q5#9 skips a collapsed group on the right; right:
  //     Part E Task 1, Q1_cross#5, Q5#3; left: fix round 1, F1 CONTROL, E3
  //     CONTROL, B#1, B#3).
  // Not measured, and the fake's choice: several siblings or opened tabs
  // (it takes the nearest, right first), a sibling, an opener or an opened
  // tab on the right or in a collapsed group (it takes it anyway), a
  // group-mate against a sibling or the opener (mates first), siblings and
  // the opener for tabGroups.move (ignored), and a window whose remaining
  // tabs are ALL in collapsed groups (the right neighbour, else the left).
  const nextFrontTab = (
    rest: chrome.tabs.Tab[],
    position: number,
    leaving: chrome.tabs.Tab,
    formerGroupId: number,
    call: 'tabs.move' | 'tabGroups.move'
  ): chrome.tabs.Tab | undefined => {
    const nearest = (
      candidates: chrome.tabs.Tab[]
    ): chrome.tabs.Tab | undefined =>
      candidates.find((tab) => rest.indexOf(tab) >= position) ??
      candidates[candidates.length - 1];
    const mate =
      formerGroupId === -1
        ? undefined
        : nearest(rest.filter((tab) => tab.groupId === formerGroupId));
    if (mate !== undefined) return mate;
    const opener = leaving.openerTabId;
    if (call === 'tabs.move' && opener !== undefined) {
      const related =
        nearest(rest.filter((tab) => tab.openerTabId === opener)) ??
        rest.find((tab) => tab.id === opener);
      if (related !== undefined) return related;
    }
    const leaverId = leaving.id;
    if (call === 'tabGroups.move' && leaverId !== undefined) {
      const opened = nearest(
        rest.filter((tab) => tab.openerTabId === leaverId)
      );
      if (opened !== undefined) return opened;
    }
    const shown = (tab: chrome.tabs.Tab): boolean =>
      !tabGroups.some((group) => group.id === tab.groupId && group.collapsed);
    return (
      rest.slice(position).find(shown) ??
      rest.slice(0, position).reverse().find(shown) ??
      rest[position] ??
      rest[rest.length - 1]
    );
  };

  // Takes `tab` out of its window and fires onDetached. When it was its
  // window's ACTIVE tab, the window then activates nextFrontTab and fires
  // onActivated, and the tab itself goes inactive. `formerGroupId` is the
  // group the tab was in before this move took it out. When that next tab
  // is in a collapsed group, the group expands, and its tabGroups.onUpdated
  // fires BEFORE the onDetached (Part E Task 6a, Q1#1, Q5#10, Q5#11).
  const detachTab = (tab: chrome.tabs.Tab, formerGroupId: number): void => {
    const fromWindowId = tab.windowId;
    const oldPosition = tab.index;
    const next = tab.active
      ? nextFrontTab(
          windowTabsInOrder(fromWindowId).filter((t) => t !== tab),
          oldPosition,
          tab,
          formerGroupId,
          'tabs.move'
        )
      : undefined;
    const reopened = tabGroups.find(
      (group) => group.id === next?.groupId && group.collapsed
    );
    if (reopened) {
      reopened.collapsed = false;
      tabGroupsOnUpdated.fire(reopened);
    }
    tabs.splice(tabs.indexOf(tab), 1);
    reindexWindow(fromWindowId);
    tabsOnDetached.fire(idOf(tab), { oldWindowId: fromWindowId, oldPosition });
    if (tab.active) {
      tab.active = false;
      if (next !== undefined) {
        next.active = true;
        tabsOnActivated.fire({ tabId: idOf(next), windowId: fromWindowId });
      }
    }
  };

  // Puts a detached `tab` at `slot` among `toWindowId`'s tabs as they stand
  // and fires onAttached.
  const attachTab = (
    tab: chrome.tabs.Tab,
    toWindowId: number,
    slot: number
  ): void => {
    const destination = windowTabsInOrder(toWindowId);
    tab.windowId = toWindowId;
    insertAtSlot(tab, destination, slot);
    tabsOnAttached.fire(idOf(tab), {
      newWindowId: toWindowId,
      newPosition: tab.index,
    });
  };

  // Measured 2026-10-07 (KAN-458): a pin or unpin lands the tab on the pinned
  // boundary, onUpdated then onMoved. `tab.pinned` is already the new state.
  const landOnPinnedBoundary = (tab: chrome.tabs.Tab): void => {
    tabsOnUpdated.fire(idOf(tab), { pinned: tab.pinned }, tab);
    const fromIndex = tab.index;
    const others = windowTabsInOrder(tab.windowId).filter((t) => t !== tab);
    tabs.splice(tabs.indexOf(tab), 1);
    insertAtSlot(tab, others, others.filter((t) => t.pinned).length);
    if (tab.index !== fromIndex) {
      tabsOnMoved.fire(idOf(tab), {
        windowId: tab.windowId,
        fromIndex,
        toIndex: tab.index,
      });
    }
  };

  // One tab to another window, as tabs.move does it (Part E Task 1, Q1, Q2,
  // Q3, Q5, Q6): a pinned tab is unpinned first (onUpdated {pinned:false});
  // a grouped one leaves its group (onUpdated {groupId:-1}, then
  // tabGroups.onRemoved if it was the group's last tab); then detachTab and
  // attachTab. The tab arrives inactive, and the destination's own active
  // tab is untouched. No onMoved. The caller has already checked the move
  // is allowed.
  const transferTab = (
    tab: chrome.tabs.Tab,
    toWindowId: number,
    slot: number
  ): void => {
    if (tab.pinned) {
      tab.pinned = false;
      tabsOnUpdated.fire(idOf(tab), { pinned: false }, tab);
    }
    const oldGroupId = tab.groupId;
    if (oldGroupId !== -1) {
      tab.groupId = -1;
      tabsOnUpdated.fire(idOf(tab), { groupId: -1 }, tab);
      dropGroupIfEmpty(oldGroupId);
    }
    detachTab(tab, oldGroupId);
    attachTab(tab, toWindowId, slot);
  };

  // tabs.move of one tab to ANOTHER window: `index` is a slot in the
  // destination as it stands, -1 or past the end meaning last (Part E Task
  // 1, Q1), and the move is transferTab's. Refused, moving nothing: an
  // unknown window, a window in the other profile (Q4), and a slot strictly
  // inside a group's run (Q3 -- a cross-window move never joins a group).
  // Chrome's message for a refusal, or undefined once the tab moved. The
  // caller closes the window it may have emptied.
  const moveAcross = (
    target: chrome.tabs.Tab,
    toWindowId: number,
    index: number
  ): string | undefined => {
    if (!windows.some((win) => win.id === toWindowId)) {
      return `No window with id: ${toWindowId}.`;
    }
    if (!sameProfile(target.windowId, toWindowId)) return OTHER_PROFILE;
    // It arrives unpinned (transferTab), so it is clamped as an unpinned
    // tab: past the destination's pinned run.
    const destination = windowTabsInOrder(toWindowId);
    const slot = clampSlot(
      destination,
      index === -1 ? destination.length : index,
      false
    );
    if (groupRunAt(destination, slot) !== undefined) return DISRUPTS_GROUP;
    transferTab(target, toWindowId, slot);
    return undefined;
  };

  // tabs.move with an ARRAY of tab ids, to another window (Part E Task 6a,
  // Q1#2, Q1#3, Q4#5): one tab at a time, in order, each exactly as the
  // one-tab move (moveAcross) does it, to the slots index, index + 1, ...;
  // the events come tab by tab, the same as two tabs.move calls fire them.
  // It is NOT atomic: an unknown id rejects when its turn comes, after the
  // tabs before it moved (Q5#0, Q5#1), and the fake treats a refusal the
  // same way (not measured for a refusal other than an unknown id). A
  // window it empties closes after the call (Q4#5). Not measured, and
  // thrown before anything changes: an array within one window (no
  // windowId, or the tabs already in it), tabs from more than one window,
  // and -1 as the index.
  const moveTabsAcross = (
    tabIds: number[],
    props: chrome.tabs.MoveProperties,
    cb?: (moved?: chrome.tabs.Tab[]) => void
  ): Promise<chrome.tabs.Tab[] | undefined> => {
    const toWindowId = props.windowId;
    const from = new Set(
      tabs
        .filter((tab) => tab.id !== undefined && tabIds.includes(tab.id))
        .map((tab) => tab.windowId)
    );
    if (
      toWindowId === undefined ||
      from.has(toWindowId) ||
      from.size > 1 ||
      props.index < 0
    ) {
      throw new Error(
        'tabs.move with an array of tabs within one window, from several windows, or to index -1 is not modelled by the chrome fake -- model it before depending on it.'
      );
    }
    const moved: chrome.tabs.Tab[] = [];
    let refused: string | undefined;
    for (const [i, tabId] of tabIds.entries()) {
      const target = tabs.find((tab) => tab.id === tabId);
      refused = target
        ? moveAcross(target, toWindowId, props.index + i)
        : `No tab with id: ${tabId}.`;
      if (refused !== undefined || !target) break;
      // KAN-486, measured: array moves end a split, whichever halves they carry.
      endSplit(target);
      moved.push(target);
    }
    for (const windowId of from) closeIfEmpty(windowId);
    return refused === undefined
      ? settle(moved, cb)
      : fail<chrome.tabs.Tab[]>(refused, cb);
  };

  // Only one window has focus, and the one that has it is what
  // windows.getLastFocused answers. A restore takes it (Task 1, Q2b: the
  // target window became focused and getLastFocused, 16/16 observable), and
  // so does windows.update({focused: true}) -- Reopen's undo refocuses the
  // window that had it before (KAN-280 Part D).
  let lastFocusedWindowId = windows.find((win) => win.focused)?.id;
  // Focus alone does not show a minimized window: it stays minimized (Task
  // 8, M1, headless Chromium 151). A restore into one does show it -- see
  // restoreTabEntry.
  const focusWindow = (windowId: number): void => {
    for (const win of windows) {
      win.focused = win.id === windowId;
    }
    lastFocusedWindowId = windowId;
  };

  // KAN-949, measured (ledger probe 1-2, Chromium 156): windows.create({tabId}) makes a window holding only that
  // tab, active, with no New Tab. On the way the tab is unpinned, leaves its group (a group it empties goes) and
  // ends its split (the other half stays behind); the old window picks its next front tab, and closes if emptied.
  // `focused: true` takes focus (getLastFocused names it). Not modelled: a url alongside the tabId.
  // Probe 3 (incognito allowed): without `incognito: true` an incognito tab is refused, "Tabs can only be moved
  // between windows in the same profile."; with it the window is incognito.
  const createAround = (
    data: chrome.windows.CreateData,
    cb?: (win?: chrome.windows.Window | null) => void
  ) => {
    if (data.url !== undefined) {
      throw new Error(
        'windows.create with both tabId and url is not modelled by the chrome fake -- model it before depending on it.'
      );
    }
    const target = tabs.find((tab) => tab.id === data.tabId);
    if (!target) {
      return fail<chrome.windows.Window>(`No tab with id: ${data.tabId}.`, cb);
    }
    const fromWindowId = target.windowId;
    const incognito = data.incognito ?? false;
    // Probe 3: the window is made in the profile `incognito` names, and a tab of the other one is refused.
    if (
      (windows.find((win) => win.id === fromWindowId)?.incognito ?? false) !==
      incognito
    ) {
      return fail<chrome.windows.Window>(OTHER_PROFILE, cb);
    }
    const created = {
      id: nextId++,
      focused: false,
      type: data.type ?? 'normal',
      state: data.state ?? 'normal',
      incognito,
    } as unknown as chrome.windows.Window;
    const windowId = created.id as number;
    endSplit(target);
    windows.push(created);
    windowsOnCreated.fire(created);
    transferTab(target, windowId, 0);
    target.active = true;
    tabsOnActivated.fire({ tabId: idOf(target), windowId });
    if (data.focused === true) focusWindow(windowId);
    closeIfEmpty(fromWindowId);
    return settle(populate(created), cb);
  };

  // The recently-closed list, newest first. Recorded whatever the grant --
  // Chrome keeps its list regardless of the extension's permission; only
  // the API calls are gated.
  const recentlyClosed: ClosedEntry[] = [];
  let nextSessionId = 1;
  // Tabs sessions.restore made, for handle.restoredFromSession. By
  // reference, so a tab closed and reopened by other means never inherits it.
  const restoredTabs = new WeakSet<chrome.tabs.Tab>();

  // Called with the tab ALREADY out of `tabs` but its group not yet
  // dropped, so the group can still be read (Task 1, Q2 needs its title and
  // colour).
  const rememberClosedTab = (tab: chrome.tabs.Tab): ClosedTab => {
    const group = tabGroups.find((g) => g.id === tab.groupId);
    return {
      sessionId: String(nextSessionId++),
      tab: { ...tab },
      group: group && {
        id: group.id,
        title: group.title,
        color: group.color,
        collapsed: group.collapsed,
      },
    };
  };
  // Task 1, Q1: the entry is there the moment the remove resolves, and at
  // most MAX_SESSION_RESULTS are kept -- the oldest drop off.
  const recordClosed = (entry: ClosedEntry): void => {
    recentlyClosed.unshift(entry);
    recentlyClosed.splice(MAX_SESSION_RESULTS);
  };
  // Task 1, Q1: lastModified is whole seconds.
  const nowInSeconds = (): number => Math.floor(Date.now() / 1000);

  // What getRecentlyClosed hands out (Task 1, Q1): no `id`, and windowId
  // and groupId always 0, grouped or not -- neither identifies anything.
  const sessionTabView = ({ sessionId, tab }: ClosedTab): chrome.tabs.Tab => {
    const view: chrome.tabs.Tab = {
      ...tab,
      windowId: 0,
      groupId: 0,
      sessionId,
    };
    delete view.id;
    return view;
  };
  const sessionView = (entry: ClosedEntry): chrome.sessions.Session => {
    if (entry.kind === 'tab') {
      return {
        lastModified: entry.lastModified,
        tab: sessionTabView(entry.closed),
      };
    }
    const view: chrome.windows.Window = {
      ...entry.window,
      sessionId: entry.sessionId,
      focused: false,
      tabs: entry.tabs.map(sessionTabView),
    };
    delete view.id;
    return { lastModified: entry.lastModified, window: view };
  };

  // Opens a window for a restore and returns its id. Unfocused here; the
  // caller focuses it once its tabs are in.
  const openRestoredWindow = (
    from: Pick<
      chrome.windows.Window,
      | 'left'
      | 'top'
      | 'width'
      | 'height'
      | 'state'
      | 'type'
      | 'incognito'
      | 'alwaysOnTop'
    >
  ): { id: number; window: chrome.windows.Window } => {
    const id = nextId++;
    const win: chrome.windows.Window = { ...from, id, focused: false };
    windows.push(win);
    return { id, window: win };
  };

  // Task 1, Q2 and Q2b. The tab returns to its old window if that is still
  // open, else to a NEW window (Q1b). It keeps its index -- except that when
  // its old group still has other tabs there, it lands at the END of that
  // group (1 -> 2, 5/5) -- its pinned state, and its group id, recreating
  // the group with the same id, title and colour if it had gone (7/7). It
  // is made active, its window takes the focus, and a collapsed group it
  // lands in is expanded (3/3). The other windows' active tabs are untouched
  // (25/25). The ORDER of the events it fires was not measured.
  //
  // A tab that comes back ungrouped never lands inside another group's run:
  // when its old index now falls strictly between two tabs of one group, it
  // lands just AFTER that run, and the group keeps its collapsed state (Task
  // 8, M2 raw). A minimized window it lands in comes back normal (Task 8,
  // M1) -- the restore shows it, where a plain focus does not.
  //
  // A closed tab whose group had no tabGroups record comes back with that
  // groupId and still no record, rather than an invented title or colour.
  // Seeds can no longer make that gap (every seeded groupId gets a record,
  // Part E Task 6a review, Minor 2), so this is a guard, not a modelled case.
  const restoreTabEntry = (
    entry: Extract<ClosedEntry, { kind: 'tab' }>
  ): chrome.sessions.Session => {
    const { tab: was, group } = entry.closed;
    const stillOpen = windows.some((win) => win.id === was.windowId);
    const opened = stillOpen
      ? undefined
      : openRestoredWindow({
          type: 'normal',
          // Chrome reports a state for every window; a new one is normal.
          state: 'normal',
          incognito: was.incognito,
          alwaysOnTop: false,
        });
    const windowId = opened?.id ?? was.windowId;

    const own = windowTabsInOrder(windowId);
    const groupMates =
      was.groupId === -1 ? [] : own.filter((t) => t.groupId === was.groupId);
    const lastMate = groupMates[groupMates.length - 1];
    let slot =
      lastMate === undefined
        ? clampSlot(own, was.index, was.pinned)
        : lastMate.index + 1;
    const runGroupId = own[slot - 1]?.groupId;
    if (
      lastMate === undefined &&
      runGroupId !== undefined &&
      runGroupId !== -1 &&
      own[slot]?.groupId === runGroupId
    ) {
      while (own[slot]?.groupId === runGroupId) slot += 1;
    }
    const created = makeTab(
      {
        url: was.url,
        title: was.title,
        favIconUrl: was.favIconUrl,
        pinned: was.pinned,
        groupId: was.groupId,
        active: true,
      },
      windowId
    );
    insertAtSlot(created, own, slot);
    for (const tab of own) tab.active = false;
    restoredTabs.add(created);
    focusWindow(windowId);
    const target = windows.find((win) => win.id === windowId);
    if (target?.state === 'minimized') target.state = 'normal';

    if (opened) windowsOnCreated.fire(opened.window);
    tabsOnCreated.fire(created);
    if (group) {
      const existing = tabGroups.find((g) => g.id === group.id);
      if (!existing) {
        const recreated: chrome.tabGroups.TabGroup = {
          ...group,
          collapsed: false,
          shared: false,
          windowId,
        };
        tabGroups.push(recreated);
        tabGroupsOnCreated.fire(recreated);
      } else if (existing.collapsed) {
        existing.collapsed = false;
        tabGroupsOnUpdated.fire(existing);
      }
    }
    return { lastModified: entry.lastModified, tab: { ...created } };
  };

  // Task 1, Q2 and Q2b. A NEW window with the entry's bounds and tabs, pinned
  // kept, each group under a NEW id with the same title, colour and
  // collapsed state (9/9), and the focus. Its active tab is the one active at
  // close -- unless that tab was in a group, when tab 0 comes back active
  // instead (2/2). A tab whose group had no record comes back ungrouped: a
  // new id needs a record to copy (a guard; seeds always make one now).
  //
  // Only the tabs that were UNGROUPED come back with their history; a tab
  // that was in a group comes back as if newly created (Task 8, finding A,
  // KAN-317: history.length 3 for an ungrouped tab, 1 for a grouped one).
  const restoreWindowEntry = (
    entry: Extract<ClosedEntry, { kind: 'window' }>
  ): chrome.sessions.Session => {
    // Task 1, Q2: a maximized window came back `normal` (2/2). Only
    // maximized was measured; every state comes back normal here.
    const { left, top, width, height, type, incognito, alwaysOnTop } =
      entry.window;
    const opened = openRestoredWindow({
      left,
      top,
      width,
      height,
      state: 'normal',
      type,
      incognito,
      alwaysOnTop,
    });
    const windowId = opened.id;

    const newGroups = new Map<number, chrome.tabGroups.TabGroup>();
    for (const { group } of entry.tabs) {
      if (group && !newGroups.has(group.id)) {
        newGroups.set(group.id, {
          id: nextId++,
          title: group.title,
          color: group.color,
          collapsed: group.collapsed,
          shared: false,
          windowId,
        });
      }
    }
    const activeAtClose = entry.tabs.find(({ tab }) => tab.active);
    const activeSlot =
      activeAtClose === undefined || activeAtClose.tab.groupId !== -1
        ? 0
        : entry.tabs.indexOf(activeAtClose);
    const created = entry.tabs.map(({ tab: was }, slot) => {
      const tab = makeTab(
        {
          url: was.url,
          title: was.title,
          favIconUrl: was.favIconUrl,
          pinned: was.pinned,
          groupId: newGroups.get(was.groupId)?.id ?? -1,
          active: slot === activeSlot,
        },
        windowId
      );
      tabs.push(tab);
      if (was.groupId === -1) restoredTabs.add(tab);
      return tab;
    });
    reindexWindow(windowId);
    // A front tab is never inside a collapsed group (tabs.update's rule
    // above): the front tab's own group, if collapsed, comes back expanded.
    // Not measured for a restore -- Task 1's tab 0 was pinned.
    const front = created[activeSlot];
    for (const group of newGroups.values()) {
      if (group.id === front?.groupId) group.collapsed = false;
    }
    tabGroups.push(...newGroups.values());
    focusWindow(windowId);

    windowsOnCreated.fire(opened.window);
    for (const tab of created) tabsOnCreated.fire(tab);
    for (const group of newGroups.values()) tabGroupsOnCreated.fire(group);
    return {
      lastModified: entry.lastModified,
      window: populate(opened.window),
    };
  };

  // Task 1, Q4: after a revoke chrome.sessions stays defined, but every call
  // throws SYNCHRONOUSLY with this message -- not a rejected promise.
  const assertSessionsGranted = (method: string): void => {
    if (!granted.has('sessions')) {
      throw new Error(`'sessions.${method}' is not available in this context.`);
    }
  };

  const sessionsApi = {
    MAX_SESSION_RESULTS,
    getRecentlyClosed: (
      filter?: chrome.sessions.Filter,
      cb?: (sessions: chrome.sessions.Session[]) => void
    ) => {
      assertSessionsGranted('getRecentlyClosed');
      return settle(
        recentlyClosed
          .slice(0, filter?.maxResults ?? MAX_SESSION_RESULTS)
          .map(sessionView),
        cb
      );
    },
    restore: (
      sessionId?: string,
      cb?: (session?: chrome.sessions.Session) => void
    ) => {
      assertSessionsGranted('restore');
      // No product code calls either form below. Thrown, not rejected, so a
      // future caller that reaches for one notices at once.
      if (sessionId === undefined) {
        throw new Error(
          'sessions.restore() with no sessionId is not modelled by the chrome fake -- model it before depending on it.'
        );
      }
      if (
        recentlyClosed.some(
          (entry) =>
            entry.kind === 'window' &&
            entry.tabs.some((closed) => closed.sessionId === sessionId)
        )
      ) {
        throw new Error(
          `sessions.restore("${sessionId}") names one tab inside a window entry, which is not modelled by the chrome fake -- model it before depending on it.`
        );
      }
      // Task 1, Q3: an id that never existed, was already restored or was
      // pushed out of the list rejects with exactly this, and changes
      // nothing. Restoring consumes the entry.
      const index = recentlyClosed.findIndex((entry) =>
        entry.kind === 'tab'
          ? entry.closed.sessionId === sessionId
          : entry.sessionId === sessionId
      );
      if (index === -1) {
        return fail<chrome.sessions.Session>(
          `Invalid session id: "${sessionId}".`,
          cb
        );
      }
      const [entry] = recentlyClosed.splice(index, 1);
      return settle(
        entry.kind === 'tab'
          ? restoreTabEntry(entry)
          : restoreWindowEntry(entry),
        cb
      );
    },
  };

  const runtimeOnInstalled =
    registry<(details: chrome.runtime.InstalledDetails) => void>();
  const runtimeOnStartup = registry<() => void>();
  // KAN-1025. background.ts listens for ⌥⇧C / ⌥⇧F at load.
  const commandsOnCommand =
    registry<(command: string, tab?: chrome.tabs.Tab) => void>();
  // KAN-1026. The toolbar menu: items are accepted and forgotten; clicks come only from a test.
  const contextMenusOnClicked =
    registry<
      (info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab) => void
    >();

  const handle: ChromeFakeHandle = {
    fireInstalled: (details) => runtimeOnInstalled.fire(details),
    fireStartup: () => runtimeOnStartup.fire(),
    sentMessages: [],
    popupsSet: [],
    tabPopupsSet: [],
    iconsSet: [],
    openPopupCalls: [],
    localArea: () => Object.fromEntries(localArea),
    sessionArea: () => Object.fromEntries(sessionArea),
    setToolbarPin(next) {
      isOnToolbar = next;
      if (!hasUserSettingsEvent) return;
      userSettingsListeners.forEach((listener) =>
        listener({ isOnToolbar: next })
      );
    },
    createdTabs: [],
    removedWindowIds: [],
    unseenIncognitoWindows: 0,
    removedTabIds: [],
    groupedTabs: [],
    tabsQueryCalls: [],
    windowsGetAllCalls: 0,
    simulateBrowserTabChange(tabId, patch) {
      const target = tabs.find((t) => t.id === tabId);
      if (!target) {
        throw new Error(
          `simulateBrowserTabChange: no seeded tab with id ${tabId}`
        );
      }
      Object.assign(target, patch);
    },
    browser: {
      openTab(windowId, tab) {
        const created = makeTab(tab, windowId);
        tabs.push(created);
        reindexWindow(windowId);
        tabsOnCreated.fire(created);
        return created;
      },
      closeTab(tabId) {
        const index = tabs.findIndex((tab) => tab.id === tabId);
        if (index === -1) {
          throw new Error(`browser.closeTab: no seeded tab with id ${tabId}`);
        }
        const [removed] = tabs.splice(index, 1);
        reindexWindow(removed.windowId);
        tabsOnRemoved.fire(tabId, {
          isWindowClosing: false,
          windowId: removed.windowId,
        });
      },
      updateTab(tabId, patch) {
        const target = tabs.find((tab) => tab.id === tabId);
        if (!target) {
          throw new Error(`browser.updateTab: no seeded tab with id ${tabId}`);
        }
        Object.assign(target, patch);
        tabsOnUpdated.fire(tabId, patch, target);
      },
      moveTabToWindow(tabId, windowId) {
        const index = tabs.findIndex((tab) => tab.id === tabId);
        if (index === -1) {
          throw new Error(
            `browser.moveTabToWindow: no seeded tab with id ${tabId}`
          );
        }
        const [moved] = tabs.splice(index, 1);
        const oldWindowId = moved.windowId;
        tabsOnDetached.fire(tabId, {
          oldWindowId,
          oldPosition: moved.index,
        });
        moved.windowId = windowId;
        tabs.push(moved);
        reindexWindow(oldWindowId);
        reindexWindow(windowId);
        tabsOnAttached.fire(tabId, {
          newWindowId: windowId,
          newPosition: moved.index,
        });
      },
      closeWindow(windowId) {
        const index = windows.findIndex((win) => win.id === windowId);
        if (index !== -1) windows.splice(index, 1);
        for (let i = tabs.length - 1; i >= 0; i -= 1) {
          if (tabs[i].windowId === windowId) tabs.splice(i, 1);
        }
        windowsOnRemoved.fire(windowId);
      },
      replaceTab(removedTabId, addedTabId) {
        const target = tabs.find((tab) => tab.id === removedTabId);
        if (!target) {
          throw new Error(
            `browser.replaceTab: no seeded tab with id ${removedTabId}`
          );
        }
        target.id = addedTabId;
        tabsOnReplaced.fire(addedTabId, removedTabId);
      },
      activateTab(tabId) {
        const target = tabs.find((tab) => tab.id === tabId);
        if (!target) {
          throw new Error(
            `browser.activateTab: no seeded tab with id ${tabId}`
          );
        }
        for (const tab of tabs) {
          if (tab.windowId === target.windowId) tab.active = tab === target;
        }
        tabsOnActivated.fire({ tabId, windowId: target.windowId });
      },
      setGroup(groupId, patch) {
        const target = tabGroups.find((group) => group.id === groupId);
        if (!target) {
          throw new Error(
            `browser.setGroup: no seeded group with id ${groupId}`
          );
        }
        Object.assign(target, patch);
        tabGroupsOnUpdated.fire(target);
      },
    },
    liveEventListenerCount() {
      return [
        tabsOnCreated,
        tabsOnRemoved,
        tabsOnUpdated,
        tabsOnMoved,
        tabsOnAttached,
        tabsOnDetached,
        tabsOnActivated,
        // KAN-886. Add current window's dim listens here too.
        tabsOnReplaced,
        windowsOnCreated,
        windowsOnRemoved,
        tabGroupsOnCreated,
        tabGroupsOnUpdated,
        tabGroupsOnRemoved,
        tabGroupsOnMoved,
      ].reduce((total, r) => total + r.size(), 0);
    },
    restoredFromSession(tabId) {
      const target = tabs.find((tab) => tab.id === tabId);
      if (!target) {
        throw new Error(`restoredFromSession: no tab with id ${tabId}`);
      }
      return restoredTabs.has(target);
    },
    groupState(groupId) {
      const group = tabGroups.find((g) => g.id === groupId);
      return group && { ...group };
    },
    restore() {
      delete (globalThis as { chrome?: unknown }).chrome;
    },
  };

  // `get` accepts an array of keys or an object of defaults. Production code
  // only ever calls the array form (App.tsx:57, :66); the defaults form is
  // implemented for API fidelity and is exercised by this fake's own tests,
  // not by anything production calls today.
  const readStorage = (
    keys?: string[] | Record<string, unknown> | null
  ): Record<string, unknown> => {
    if (keys == null) return Object.fromEntries(storage);
    if (Array.isArray(keys)) {
      const result: Record<string, unknown> = {};
      for (const key of keys) {
        if (storage.has(key)) result[key] = storage.get(key);
      }
      return result;
    }
    const result: Record<string, unknown> = {};
    for (const [key, fallback] of Object.entries(keys)) {
      result[key] = storage.has(key) ? storage.get(key) : fallback;
    }
    return result;
  };

  const tabGroupsApi = {
    TAB_GROUP_ID_NONE: -1 as const,
    query: (
      queryInfo: chrome.tabGroups.QueryInfo,
      cb?: (result: chrome.tabGroups.TabGroup[]) => void
    ) =>
      settle(
        tabGroups.filter(
          (group) =>
            queryInfo.windowId === undefined ||
            group.windowId === queryInfo.windowId
        ),
        cb
      ),
    get: (
      groupId: number,
      cb?: (group?: chrome.tabGroups.TabGroup) => void
    ) => {
      const target = tabGroups.find((group) => group.id === groupId);
      if (!target) {
        return fail<chrome.tabGroups.TabGroup>(
          `No group with id: ${groupId}.`,
          cb
        );
      }
      return settle(target, cb);
    },
    update: (
      groupId: number,
      props: chrome.tabGroups.UpdateProperties,
      cb?: (group?: chrome.tabGroups.TabGroup) => void
    ) => {
      const target = tabGroups.find((group) => group.id === groupId);
      if (!target) {
        return fail<chrome.tabGroups.TabGroup>(
          `No group with id: ${groupId}.`,
          cb
        );
      }
      Object.assign(target, props);
      tabGroupsOnUpdated.fire(target);
      return settle(target, cb);
    },
    // Part E Task 1, Q3, Q4, Q5, Q6. In its own window the index is the
    // group's first tab's final index, counted with the group removed; each
    // tab moves in turn (leftward first tab first, rightward last tab first,
    // one tabs.onMoved each), then tabGroups.onMoved. To another window the
    // index is a slot in the destination as it stands, and Chrome reports a
    // remove and re-create under the SAME id with collapsed kept:
    // tabGroups.onRemoved; last tab to first, onUpdated {groupId:-1} and
    // detachTab; first to last, attachTab and onUpdated {groupId}; then
    // tabGroups.onCreated and onUpdated -- no tabGroups.onMoved. A group
    // holding its window's active tab carries it: it becomes the
    // destination's active tab (Q5#4). The source picks its new front tab
    // (nextFrontTab) only once ALL the group's tabs left, and the destination
    // activates the carried tab only once all arrived, before
    // tabGroups.onCreated (Part E Task 6a, Q4#2, Q5#12, Q5#13: two-tab
    // groups, either tab in front). -1 or past the end means last.
    // Refused, moving nothing: a slot inside the pinned run or strictly
    // inside another group's run, and a window in the other profile.
    // Nothing fires for a move that changes nothing (the no-op rule tabs.move
    // measured, Q1; not measured for a group).
    move: (
      groupId: number,
      props: chrome.tabGroups.MoveProperties,
      cb?: (group?: chrome.tabGroups.TabGroup) => void
    ) => {
      const group = tabGroups.find((g) => g.id === groupId);
      if (!group) {
        return fail<chrome.tabGroups.TabGroup>(
          `No group with id: ${groupId}.`,
          cb
        );
      }
      const fromWindowId = group.windowId;
      const toWindowId = props.windowId ?? fromWindowId;
      if (!windows.some((win) => win.id === toWindowId)) {
        return fail<chrome.tabGroups.TabGroup>(
          `No window with id: ${toWindowId}.`,
          cb
        );
      }
      if (!sameProfile(fromWindowId, toWindowId)) {
        return fail<chrome.tabGroups.TabGroup>(OTHER_PROFILE, cb);
      }
      const members = windowTabsInOrder(fromWindowId).filter(
        (tab) => tab.groupId === groupId
      );
      const others = windowTabsInOrder(toWindowId).filter(
        (tab) => tab.groupId !== groupId
      );
      const slot =
        props.index === -1
          ? others.length
          : Math.min(props.index, others.length);
      if (slot < others.filter((tab) => tab.pinned).length) {
        return fail<chrome.tabGroups.TabGroup>(GROUP_INTO_PINNED, cb);
      }
      if (groupRunAt(others, slot) !== undefined) {
        return fail<chrome.tabGroups.TabGroup>(GROUP_INTO_GROUP, cb);
      }

      if (toWindowId === fromWindowId) {
        const leftward = slot < (members[0]?.index ?? slot);
        const order = leftward ? members : [...members].reverse();
        let moved = false;
        for (const tab of order) {
          if (moveWithinWindow(tab, slot + members.indexOf(tab))) moved = true;
        }
        if (moved) tabGroupsOnMoved.fire(group);
        return settle(group, cb);
      }

      tabGroups.splice(tabGroups.indexOf(group), 1);
      tabGroupsOnRemoved.fire({ ...group });
      const carried = members.find((tab) => tab.active);
      const position = members[0]?.index ?? 0;
      // Inactive while it leaves, so detachTab picks no front tab per tab.
      if (carried) carried.active = false;
      for (const tab of [...members].reverse()) {
        tab.groupId = -1;
        tabsOnUpdated.fire(idOf(tab), { groupId: -1 }, tab);
        detachTab(tab, groupId);
      }
      const sourceFront =
        carried &&
        nextFrontTab(
          windowTabsInOrder(fromWindowId),
          position,
          carried,
          -1,
          'tabGroups.move'
        );
      if (sourceFront) {
        sourceFront.active = true;
        tabsOnActivated.fire({
          tabId: idOf(sourceFront),
          windowId: fromWindowId,
        });
      }
      members.forEach((tab, i) => {
        attachTab(tab, toWindowId, slot + i);
        tab.groupId = groupId;
        tabsOnUpdated.fire(idOf(tab), { groupId }, tab);
      });
      if (carried) {
        for (const other of windowTabsInOrder(toWindowId)) {
          other.active = other === carried;
        }
        tabsOnActivated.fire({ tabId: idOf(carried), windowId: toWindowId });
      }
      group.windowId = toWindowId;
      tabGroups.push(group);
      tabGroupsOnCreated.fire(group);
      tabGroupsOnUpdated.fire(group);
      closeIfEmpty(fromWindowId);
      return settle(group, cb);
    },
    onCreated: tabGroupsOnCreated,
    onUpdated: tabGroupsOnUpdated,
    onRemoved: tabGroupsOnRemoved,
    onMoved: tabGroupsOnMoved,
  };

  // KAN-7. onClicked: the worker registers it at load; nothing in the fake fires it.
  const unfiredEvent = {
    addListener: () => undefined,
    removeListener: () => undefined,
    hasListener: () => false,
  };
  // The popup Chrome shows over a window: its front tab's own, else the global one.
  const popupOver = (windowId: number | undefined): string => {
    const front = tabs.find(
      (tab) => tab.windowId === (windowId ?? lastFocusedWindowId) && tab.active
    );
    return (
      (front?.id === undefined ? undefined : tabPopups.get(front.id)) ?? popup
    );
  };
  // KAN-437, measured: a gone window rejects; popup '' rejects; no window means the last-focused one.
  const openPopup = (
    options?: chrome.action.OpenPopupOptions
  ): Promise<void> => {
    const windowId = options?.windowId;
    const shown = popupOver(windowId);
    handle.openPopupCalls.push({ windowId, popup: shown });
    if (seed.action?.openPopupRejects) {
      return Promise.reject(new Error('Failed to open popup.'));
    }
    if (windowId !== undefined && !windows.some((w) => w.id === windowId)) {
      return Promise.reject(new Error(`No window with id: ${windowId}.`));
    }
    if (shown === '') {
      return Promise.reject(
        new Error('Extension does not have a popup on the active tab.')
      );
    }
    return Promise.resolve();
  };
  // getPopup answers as Chrome does: a full URL, or '' for none.
  const actionApi = {
    onClicked: unfiredEvent,
    setPopup: (details: chrome.action.PopupDetails): Promise<void> => {
      const { tabId } = details;
      if (tabId === undefined) handle.popupsSet.push(details.popup);
      else handle.tabPopupsSet.push({ tabId, popup: details.popup });
      if (seed.action?.setPopupRejects) {
        return Promise.reject(new Error('setPopup refused'));
      }
      if (tabId === undefined) popup = details.popup;
      else tabPopups.set(tabId, details.popup);
      return Promise.resolve();
    },
    setIcon: (details: chrome.action.TabIconDetails): Promise<void> => {
      handle.iconsSet.push(details.path);
      return seed.action?.setIconRejects
        ? Promise.reject(new Error('setIcon refused'))
        : Promise.resolve();
    },
    getPopup: (details?: chrome.action.TabDetails): Promise<string> => {
      const shown =
        (details?.tabId === undefined
          ? undefined
          : tabPopups.get(details.tabId)) ?? popup;
      return Promise.resolve(
        shown === '' ? '' : `chrome-extension://faketestid/${shown}`
      );
    },
    ...(seed.action?.hasOpenPopup === false ? {} : { openPopup }),
    ...(seed.action?.isOnToolbar === undefined
      ? {}
      : {
          getUserSettings: (): Promise<chrome.action.UserSettings> =>
            seed.action?.getUserSettingsThrows
              ? Promise.reject(new Error('getUserSettings failed'))
              : seed.action?.getUserSettingsPending
                ? new Promise(() => undefined)
                : Promise.resolve({ isOnToolbar }),
        }),
    ...(hasUserSettingsEvent
      ? {
          onUserSettingsChanged: {
            addListener: (
              l: (change: chrome.action.UserSettingsChange) => void
            ) => void userSettingsListeners.add(l),
            removeListener: (
              l: (change: chrome.action.UserSettingsChange) => void
            ) => void userSettingsListeners.delete(l),
            hasListener: (
              l: (change: chrome.action.UserSettingsChange) => void
            ) => userSettingsListeners.has(l),
          },
        }
      : {}),
  };

  const chromeFake = {
    storage: {
      sync: {
        get: (
          keys?: string[] | Record<string, unknown> | null,
          cb?: (items: Record<string, unknown>) => void
        ) => settle(readStorage(keys), cb),
        set: (items: Record<string, unknown>, cb?: () => void) => {
          const changes: Record<string, chrome.storage.StorageChange> = {};
          for (const [key, value] of Object.entries(items)) {
            const had = storage.has(key);
            const old = storage.get(key);
            storage.set(key, value);
            if (had && JSON.stringify(old) === JSON.stringify(value)) continue;
            changes[key] = had
              ? { oldValue: old, newValue: value }
              : { newValue: value };
          }
          reportSyncChanges(changes);
          return settle(undefined as void, cb);
        },
        remove: (keys: string | string[], cb?: () => void) => {
          const changes: Record<string, chrome.storage.StorageChange> = {};
          for (const key of Array.isArray(keys) ? keys : [keys]) {
            if (storage.has(key)) changes[key] = { oldValue: storage.get(key) };
            storage.delete(key);
          }
          reportSyncChanges(changes);
          return settle(undefined as void, cb);
        },
        clear: (cb?: () => void) => {
          const changes = Object.fromEntries(
            [...storage].map(([key, oldValue]) => [key, { oldValue }])
          );
          storage.clear();
          reportSyncChanges(changes);
          return settle(undefined as void, cb);
        },
        onChanged: syncOnChanged,
      },
      // KAN-7. Its own area, like Chrome's: sync's keys never show here.
      local: {
        get: (keys?: string | string[] | null) => {
          const wanted =
            keys == null
              ? [...localArea.keys()]
              : Array.isArray(keys)
                ? keys
                : [keys];
          return Promise.resolve(
            Object.fromEntries(
              wanted
                .filter((key) => localArea.has(key))
                .map((key) => [key, localArea.get(key)])
            )
          );
        },
        set: (items: Record<string, unknown>) => {
          const changes: Record<string, chrome.storage.StorageChange> = {};
          for (const [key, value] of Object.entries(items)) {
            const had = localArea.has(key);
            const old = localArea.get(key);
            localArea.set(key, value);
            if (had && JSON.stringify(old) === JSON.stringify(value)) continue;
            changes[key] = had
              ? { oldValue: old, newValue: value }
              : { newValue: value };
          }
          reportLocalChanges(changes);
          return Promise.resolve();
        },
        remove: (keys: string | string[]) => {
          const changes: Record<string, chrome.storage.StorageChange> = {};
          for (const key of Array.isArray(keys) ? keys : [keys]) {
            if (!localArea.has(key)) continue;
            changes[key] = { oldValue: localArea.get(key) };
            localArea.delete(key);
          }
          reportLocalChanges(changes);
          return Promise.resolve();
        },
        onChanged: localOnChanged,
      },
      // KAN-458. Its own area too; Chrome clears it when the browser closes.
      session: {
        get: (keys?: string | string[] | null) => {
          const wanted =
            keys == null
              ? [...sessionArea.keys()]
              : Array.isArray(keys)
                ? keys
                : [keys];
          return Promise.resolve(
            Object.fromEntries(
              wanted
                .filter((key) => sessionArea.has(key))
                .map((key) => [key, sessionArea.get(key)])
            )
          );
        },
        set: (items: Record<string, unknown>) => {
          const changes: Record<string, chrome.storage.StorageChange> = {};
          for (const [key, value] of Object.entries(items)) {
            const had = sessionArea.has(key);
            const old = sessionArea.get(key);
            sessionArea.set(key, value);
            if (had && JSON.stringify(old) === JSON.stringify(value)) continue;
            changes[key] = had
              ? { oldValue: old, newValue: value }
              : { newValue: value };
          }
          reportSessionChanges(changes);
          return Promise.resolve();
        },
        remove: (keys: string | string[]) => {
          const changes: Record<string, chrome.storage.StorageChange> = {};
          for (const key of Array.isArray(keys) ? keys : [keys]) {
            if (!sessionArea.has(key)) continue;
            changes[key] = { oldValue: sessionArea.get(key) };
            sessionArea.delete(key);
          }
          reportSessionChanges(changes);
          return Promise.resolve();
        },
        onChanged: sessionOnChanged,
      },
    },

    tabs: {
      // `active` and `windowId` are always honoured. `currentWindow` is
      // honoured only for window-consistent seeds (see
      // `seedPlacesEveryTabInADeclaredWindow` above); `lastFocusedWindow` is
      // still deliberately NOT honoured at all.
      //
      // Widened for KAN-74. countOpenTabGroups() must count across ALL
      // windows, and while `currentWindow` was ignored outright the fake
      // answered query({}) and query({currentWindow:true}) identically -- so
      // the multi-window test asserting all-windows behaviour passed against a
      // deliberately broken implementation that asked for the current window
      // only. The mutation survived; this is what kills it.
      query: (
        queryInfo: chrome.tabs.QueryInfo,
        cb?: (result: chrome.tabs.Tab[]) => void
      ) => {
        handle.tabsQueryCalls.push(queryInfo);
        // KAN-507. `url` is a match pattern: `*` is any run, all else literal, checked against url or pendingUrl.
        const patterns =
          queryInfo.url === undefined
            ? undefined
            : (Array.isArray(queryInfo.url)
                ? queryInfo.url
                : [queryInfo.url]
              ).map(
                (pattern) =>
                  new RegExp(
                    `^${pattern
                      .split('*')
                      .map((part) =>
                        part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                      )
                      .join('.*')}$`
                  )
              );
        const matched = tabs.filter(
          (tab) =>
            (patterns === undefined ||
              patterns.some((re) =>
                re.test(tab.url || tab.pendingUrl || '')
              )) &&
            (queryInfo.active === undefined ||
              tab.active === queryInfo.active) &&
            (queryInfo.windowId === undefined ||
              tab.windowId === queryInfo.windowId) &&
            (queryInfo.currentWindow === undefined ||
              !seedPlacesEveryTabInADeclaredWindow ||
              (queryInfo.currentWindow
                ? tab.windowId === currentWindowId
                : tab.windowId !== currentWindowId))
        );
        return settle(matched, cb);
      },
      // What Chrome answers when the caller is itself a tab -- the export page
      // (KAN-208) asks so it can leave itself out of a capture. Undefined from
      // a context that is not a tab, as in Chrome, and undefined for an id no
      // seeded tab carries: minting one here would hide a seed that names the
      // wrong tab.
      //
      // A copy, as Chrome's answer is (it crosses a process boundary). The
      // live object would follow a later moveTabToWindow, so a caller that
      // read getCurrent once and kept the answer would still see the move,
      // and a test of "re-read every refresh" (KAN-280) could not fail.
      getCurrent: (cb?: (tab?: chrome.tabs.Tab) => void) => {
        const current =
          seed.currentTabId === undefined
            ? undefined
            : tabs.find((tab) => tab.id === seed.currentTabId);
        return settle(current && { ...current }, cb);
      },
      // Chrome's own `index` clamp (clampSlot above).
      create: (
        props: chrome.tabs.CreateProperties,
        cb?: (tab?: chrome.tabs.Tab) => void
      ) => {
        handle.createdTabs.push(props);
        // No windowId names the CURRENT window, as Chrome does -- the first
        // window this seed declared, matching `currentWindowId` above.
        // Falls to DEFAULT_WINDOW_ID only when the seed declares no window
        // at all.
        const asked = props.windowId ?? currentWindowId ?? DEFAULT_WINDOW_ID;
        if (!windows.some((win) => win.id === asked)) {
          return fail<chrome.tabs.Tab>(`No window with id: ${asked}.`, cb);
        }
        const url = props.url ?? '';
        // KAN-460 Part 3, measured: an extension page cannot live in an incognito tab, so Chrome opens it in a normal window, no error.
        const windowId =
          url.startsWith(EXTENSION_ORIGIN) &&
          windows.find((win) => win.id === asked)?.incognito === true
            ? windows.find((win) => win.incognito !== true)?.id
            : asked;
        if (windowId === undefined) {
          return fail<chrome.tabs.Tab>(
            'chrome fake: unmeasured -- a Tab Keeper page with no normal window to land in',
            cb
          );
        }
        if ((seed.refusedUrls ?? []).includes(url)) {
          return fail<chrome.tabs.Tab>(
            `Cannot create a tab with url: ${url}`,
            cb
          );
        }
        const active = props.active ?? true;
        const pinned = props.pinned ?? false;
        const created = makeTab({ url, active, pinned }, windowId);

        const own = windowTabsInOrder(windowId);
        const slot = clampSlot(own, props.index, pinned);
        // KAN-486, measured: an index between a split's halves lands after the pair.
        const want = splitAt(own, slot) ? slot + 1 : slot;

        // Chrome's rule for a tab inserted inside a group's run: strictly
        // between two tabs of one group, it joins that group (Chromium's
        // TabStripModel keeps a group contiguous). Measured 2026-09-24 in
        // the real browser: inside a run it joins; at the run's first slot
        // or one past its last it does not. Reopen (KAN-280, KAN-309) has to
        // undo this for a tab that was ungrouped.
        const before = own[want - 1];
        const after = own[want];
        if (
          before !== undefined &&
          after !== undefined &&
          before.groupId !== -1 &&
          before.groupId === after.groupId
        ) {
          created.groupId = before.groupId;
        }

        insertAtSlot(created, own, want);

        if (active) {
          for (const tab of tabs) {
            if (tab.windowId === windowId && tab !== created) {
              tab.active = false;
            }
          }
        }

        tabsOnCreated.fire(created);
        return settle(created, cb);
      },
      // Normalised to an array so the single-id and multi-id overloads share
      // one path. Matches Chromium's TabsRemoveFunction::Run
      // (chrome/browser/extensions/api/tabs/tabs_api.cc): each id closes in
      // order, and the FIRST unknown id stops the loop right there and
      // reports it -- ids before it are already closed, ids after it are
      // untouched. A second close of an already-gone tab (KAN-280 O8's
      // double-click guard) hits exactly that id and stops, without
      // touching a sibling it was never asked about.
      remove: (ids: number | number[], cb?: () => void) => {
        const idList = Array.isArray(ids) ? ids : [ids];
        for (const id of idList) {
          const index = tabs.findIndex((tab) => tab.id === id);
          if (index === -1) {
            return fail<void>(`No tab with id: ${id}.`, cb);
          }
          const [removed] = tabs.splice(index, 1);
          handle.removedTabIds.push(id);
          tabPopups.delete(id);
          // Task 1, Q1b: a tabs.remove always leaves a TAB entry, even for
          // a window's only tab.
          recordClosed({
            kind: 'tab',
            lastModified: nowInSeconds(),
            closed: rememberClosedTab(removed),
          });
          reindexWindow(removed.windowId);
          const windowStillHasTabs = tabs.some(
            (tab) => tab.windowId === removed.windowId
          );
          tabsOnRemoved.fire(id, {
            windowId: removed.windowId,
            isWindowClosing: !windowStillHasTabs,
          });
          dropGroupIfEmpty(removed.groupId);
          if (!windowStillHasTabs) {
            const windowIndex = windows.findIndex(
              (win) => win.id === removed.windowId
            );
            // Only a window the seed actually declared closes with its
            // last tab -- the implicit DEFAULT_WINDOW_ID a bare `tabs:
            // [...]` seed falls back to was never a real window, so
            // nothing here reports one removed.
            if (windowIndex !== -1) {
              windows.splice(windowIndex, 1);
              windowsOnRemoved.fire(removed.windowId);
            }
          }
        }
        return settle(undefined, cb);
      },
      update: (
        tabId: number,
        props: chrome.tabs.UpdateProperties,
        cb?: (tab?: chrome.tabs.Tab) => void
      ) => {
        const target = tabs.find((tab) => tab.id === tabId);
        if (!target)
          return fail<chrome.tabs.Tab>(`No tab with id: ${tabId}.`, cb);
        const { muted, ...rest } = props;
        const wasPinned = target.pinned;
        Object.assign(target, rest);
        if (rest.url !== undefined) tabPopups.delete(tabId);
        if (rest.pinned !== undefined && rest.pinned !== wasPinned) {
          // KAN-486, measured: pinning or unpinning one half ends the split.
          endSplit(target);
          landOnPinnedBoundary(target);
        }
        // A window has one front tab: activating one takes the front from
        // the rest of its window, and from no other window (Task 1, Q2b:
        // other windows' front tabs were untouched, 25/25). A tab in a
        // collapsed group expands that group to show it, as reopen.ts's
        // recreateTab relies on (KAN-310; measured 2026-09-24 for a tab
        // CREATED active, not measured for tabs.update).
        if (rest.active === true) {
          for (const tab of tabs) {
            if (tab.windowId === target.windowId && tab !== target) {
              tab.active = false;
            }
          }
          const group = tabGroups.find((g) => g.id === target.groupId);
          if (group?.collapsed) {
            group.collapsed = false;
            tabGroupsOnUpdated.fire(group);
          }
        }
        if (
          muted !== undefined &&
          muted !== (target.mutedInfo?.muted ?? false)
        ) {
          // Measured (KAN-280 O10): Chrome reports an extension's mute this way,
          // and a mute that changes nothing fires nothing.
          target.mutedInfo = {
            muted,
            reason: 'extension',
            extensionId: 'faketestid',
          };
          tabsOnUpdated.fire(tabId, { mutedInfo: target.mutedInfo }, target);
        }
        return settle(target, cb);
      },
      get: (tabId: number, cb?: (tab: chrome.tabs.Tab) => void) =>
        settle(tabs.find((tab) => tab.id === tabId) as chrome.tabs.Tab, cb),
      // One tab. Within its own window the index is the tab's FINAL index,
      // clamped the way tabs.create clamps it (clampSlot), with -1 meaning
      // the end (Part E Task 1, Q1, Q2). Afterwards the tab's group follows
      // Chromium's contiguity rule, the one tabs.create above follows
      // (measured for a move too, Part E Task 1, Q3): strictly inside
      // another group's run it joins that group; cut off from the rest of
      // its own group it leaves it, even to a slot right beside the run. A
      // join or leave fires tabs.onUpdated {groupId} BEFORE tabs.onMoved. An
      // ACTIVE tab joining a collapsed group expands it, and that
      // tabGroups.onUpdated comes after onMoved; an inactive one joins and
      // leaves it collapsed (Task 8, M2 cause; Part E Task 1, Q3, Q6).
      //
      // To another window, see moveAcross; a window it empties closes after
      // the call (closeIfEmpty). An array of tab ids: moveTabsAcross.
      move: (
        tabIds: number | number[],
        props: chrome.tabs.MoveProperties,
        cb?: (moved?: chrome.tabs.Tab | chrome.tabs.Tab[]) => void
      ) => {
        if (Array.isArray(tabIds)) return moveTabsAcross(tabIds, props, cb);
        const tabId = tabIds;
        const target = tabs.find((tab) => tab.id === tabId);
        if (!target)
          return fail<chrome.tabs.Tab>(`No tab with id: ${tabId}.`, cb);
        if (
          props.windowId !== undefined &&
          props.windowId !== target.windowId
        ) {
          const fromWindowId = target.windowId;
          const refused = moveAcross(target, props.windowId, props.index);
          if (refused !== undefined) {
            return fail<chrome.tabs.Tab>(refused, cb);
          }
          // KAN-486, measured (P5, P7): leaving the window ends the split.
          endSplit(target);
          closeIfEmpty(fromWindowId);
          return settle(target, cb);
        }
        const windowId = target.windowId;
        const fromIndex = target.index;
        const others = windowTabsInOrder(windowId).filter((t) => t !== target);
        const slot = clampSlot(
          others,
          props.index === -1 ? others.length : props.index,
          target.pinned
        );
        // KAN-460 Part 4, measured (M13): moving one tab of a split ends it. KAN-486, measured (R5): a move to where it stands does not.
        if (slot !== fromIndex) endSplit(target);
        tabs.splice(tabs.indexOf(target), 1);
        insertAtSlot(target, others, slot);

        const left = others[slot - 1];
        const right = others[slot];
        const own = target.groupId;
        let expanded: chrome.tabGroups.TabGroup | undefined;
        if (own !== left?.groupId && own !== right?.groupId) {
          if (
            left !== undefined &&
            right !== undefined &&
            left.groupId !== -1 &&
            left.groupId === right.groupId
          ) {
            target.groupId = left.groupId;
            tabsOnUpdated.fire(tabId, { groupId: target.groupId }, target);
            dropGroupIfEmpty(own);
            const joined = tabGroups.find((g) => g.id === target.groupId);
            if (target.active && joined?.collapsed) {
              joined.collapsed = false;
              expanded = joined;
            }
          } else if (own !== -1 && others.some((t) => t.groupId === own)) {
            target.groupId = -1;
            tabsOnUpdated.fire(tabId, { groupId: -1 }, target);
          }
        }

        if (target.index !== fromIndex) {
          tabsOnMoved.fire(tabId, {
            windowId,
            fromIndex,
            toIndex: target.index,
          });
        }
        if (expanded) tabGroupsOnUpdated.fire(expanded);
        return settle(target, cb);
      },
      ...(seed.splitView ? { createSplit, unsplit } : {}),
      onCreated: tabsOnCreated,
      onRemoved: tabsOnRemoved,
      onUpdated: tabsOnUpdated,
      onMoved: tabsOnMoved,
      onAttached: tabsOnAttached,
      onDetached: tabsOnDetached,
      // Was a no-op stub; background.ts:20 registers a real listener here on
      // every tab switch, so a real registry must keep that working exactly
      // as it did.
      onActivated: tabsOnActivated,
      onReplaced: tabsOnReplaced,
      // Into an EXISTING group (Part E Task 1, Q3; Part E Task 6a, Q3): a tab
      // in the group's own window next to the run joins in place, firing
      // tabs.onUpdated {groupId} only (Q3_group#2, 6a Q5#5); one further
      // off moves to the run's NEAR end -- after its tail from the right,
      // before its head from the left -- firing onUpdated {groupId} then
      // onMoved (6a Q3b#3 both fixtures, Q5#4). A tab from ANOTHER window
      // is moved into the group's window at the END of the group's run,
      // collapsed state kept: transferTab puts it at that window's end
      // (onDetached, onAttached), then onUpdated {groupId}, then onMoved
      // into the run (Q3_group#0, #1; 6a Q3b#4 without the grant too). Only
      // an ungrouped, unpinned, INACTIVE arriving tab was measured; for a
      // pinned, grouped or active one the fake assumes tabs.move's
      // cross-window rules (transferTab: unpinned first, leaves its old
      // group, arrives inactive while its old window activates a
      // neighbour) -- not measured. A group Chrome no longer has rejects
      // "No group with id: N." and nothing changes (6a Q3b#7, with and
      // without the grant).
      //
      // A NEW group (6a Q1, Q3b#2, Q5#3): tabs outside
      // createProperties.windowId first move to that window's END, in order
      // (onDetached, onAttached each), then every tab fires onUpdated
      // {groupId}, then tabGroups.onCreated and tabGroups.onUpdated (title
      // "", grey, expanded). Only plain tabs were measured moving in. Not
      // modelled: with no createProperties Chrome uses the CURRENT window
      // (from the worker, the last-focused one, 6a Q3b#0) and moves the
      // tabs there; the fake records DEFAULT_WINDOW_ID and moves nothing.
      // Not measured: several tabs joining in one call (the fake applies the
      // one-tab rules in order), and a new group's tabs from another
      // profile (the fake rejects as it does for an existing group).
      //
      // A tab from the other profile rejects with Chrome's message and
      // nothing changes (Q4). A window emptied by the call closes after it
      // (6a Q5#2).
      group: (
        options: chrome.tabs.GroupOptions,
        cb?: (groupId?: number) => void
      ) => {
        const tabIds = Array.isArray(options.tabIds)
          ? options.tabIds
          : [options.tabIds as number];
        const windowId =
          options.createProperties?.windowId ?? DEFAULT_WINDOW_ID;
        const targets = tabIds.flatMap((tabId) => {
          const target = tabs.find((tab) => tab.id === tabId);
          return target ? [target] : [];
        });
        const existing = tabGroups.find(
          (group) => group.id === options.groupId
        );
        if (options.groupId !== undefined && !existing) {
          return fail<number>(`No group with id: ${options.groupId}.`, cb);
        }
        const home = existing
          ? existing.windowId
          : options.createProperties?.windowId;
        const arriving =
          home === undefined
            ? []
            : targets.filter((tab) => tab.windowId !== home);
        if (
          home !== undefined &&
          arriving.some((tab) => !sameProfile(tab.windowId, home))
        ) {
          return fail<number>(OTHER_PROFILE, cb);
        }
        const sources = new Set(arriving.map((tab) => tab.windowId));
        // KAN-486, measured: a split carried into another window's group ends.
        arriving.forEach(endSplit);
        const samePair = splitPairIn(tabIds);
        const groupId = options.groupId ?? nextId++;
        // Measured 2026-10-26 (KAN-814, e2e 5e2): a group holds no pinned
        // tab, so a pinned one is unpinned as it joins. Measured only for the
        // run's last tab beside the group's head; it stays there.
        for (const target of targets) {
          if (target.pinned && !arriving.includes(target)) {
            target.pinned = false;
            landOnPinnedBoundary(target);
          }
        }

        if (!existing) {
          for (const target of arriving) {
            transferTab(target, windowId, windowTabsInOrder(windowId).length);
          }
          const created: chrome.tabGroups.TabGroup = {
            id: groupId,
            collapsed: false,
            color: 'grey',
            shared: false,
            title: '',
            windowId,
          };
          tabGroups.push(created);
          for (const target of targets) {
            if (target.groupId === groupId) continue;
            target.groupId = groupId;
            tabsOnUpdated.fire(idOf(target), { groupId }, target);
          }
          tabGroupsOnCreated.fire(created);
          tabGroupsOnUpdated.fire(created);
        } else if (samePair !== undefined && arriving.length === 0) {
          joinAsPair(samePair, groupId);
        } else {
          for (const target of targets) {
            if (arriving.includes(target)) {
              const into = existing.windowId;
              transferTab(target, into, windowTabsInOrder(into).length);
              target.groupId = groupId;
              tabsOnUpdated.fire(idOf(target), { groupId }, target);
              const run = windowTabsInOrder(into).filter(
                (tab) => tab.groupId === groupId && tab !== target
              );
              const tail = run[run.length - 1];
              if (tail !== undefined) moveWithinWindow(target, tail.index + 1);
            } else if (target.groupId !== groupId) {
              const run = windowTabsInOrder(target.windowId).filter(
                (tab) => tab.groupId === groupId
              );
              target.groupId = groupId;
              tabsOnUpdated.fire(idOf(target), { groupId }, target);
              const head = run[0];
              const tail = run[run.length - 1];
              if (tail !== undefined && target.index > tail.index + 1) {
                moveWithinWindow(target, tail.index + 1);
              } else if (head !== undefined && target.index < head.index - 1) {
                moveWithinWindow(target, head.index - 1);
              }
            }
          }
        }
        handle.groupedTabs.push({ groupId, windowId, tabIds });
        for (const from of sources) closeIfEmpty(from);
        return settle(groupId, cb);
      },
      // Every id is checked before any tab changes; an unknown one rejects
      // (or, with a callback, sets lastError) and leaves every tab as it
      // was. Then tab by tab, in the order given (Part E Task 6a, Q3#3 both
      // fixtures, Q3b#5, Q3b#6, Q5#6-#8; also measured 2026-09-24, KAN-309):
      // tabs.onUpdated {groupId:-1}; a tab from the MIDDLE of its run then
      // moves to just after the run (onMoved), while the run's head or tail
      // stays where it is; a group left with no tabs is removed
      // (tabGroups.onRemoved, after that tab's onUpdated). Not measured: a
      // tab that is in no group -- the fake fires nothing for it.
      ungroup: (tabIds: number | number[], cb?: () => void) => {
        const idList = Array.isArray(tabIds) ? tabIds : [tabIds];
        const unknown = idList.find((id) => !tabs.some((tab) => tab.id === id));
        if (unknown !== undefined) {
          return fail<void>(`No tab with id: ${unknown}.`, cb);
        }
        const pair = splitPairIn(idList);
        if (pair !== undefined && pair[0].groupId !== -1) {
          ungroupPair(pair);
          return settle(undefined, cb);
        }
        for (const id of idList) {
          const tab = tabs.find((t) => t.id === id);
          if (tab === undefined || tab.groupId === -1) continue;
          const groupId = tab.groupId;
          const run = windowTabsInOrder(tab.windowId).filter(
            (t) => t.groupId === groupId
          );
          const head = run[0];
          const tail = run[run.length - 1];
          tab.groupId = -1;
          tabsOnUpdated.fire(id, { groupId: -1 }, tab);
          if (tail !== undefined && tab !== head && tab !== tail) {
            moveWithinWindow(tab, tail.index);
          }
          dropGroupIfEmpty(groupId);
        }
        return settle(undefined, cb);
      },
    },

    windows: {
      // `windowTypes` is part of the query contract, not decoration: capture
      // passes ['normal'] to keep popup windows out of a saved session
      // (KAN-50), and background.ts passes it to pick what focus mode closes.
      // A fake that ignored it would hand those callers popups anyway and
      // report the bug fixed while it was not. Chrome's documented default
      // when the caller omits it is ['normal', 'popup'].
      getAll: (
        info: chrome.windows.QueryOptions,
        cb?: (result: chrome.windows.Window[]) => void
      ) => {
        handle.windowsGetAllCalls += 1;
        // `${WindowType}` and not WindowType: the enum's string form is what
        // the API surface actually uses, and what a caller can pass literally.
        const wanted: `${chrome.windows.WindowType}`[] = info?.windowTypes ?? [
          'normal',
          'popup',
        ];
        return settle(
          windows
            .filter(
              (win) => win.type !== undefined && wanted.includes(win.type)
            )
            .map((win) => (info?.populate ? populate(win) : { ...win })),
          cb
        );
      },
      getCurrent: (
        info: chrome.windows.QueryOptions,
        cb?: (result: chrome.windows.Window) => void
      ) => {
        const current = windows[0];
        if (!current) return settle(current, cb);
        return settle(info?.populate ? populate(current) : { ...current }, cb);
      },
      // A `url` opens as the window's first tab, matching Chrome. The restore
      // path depends on exactly this: windows.ts:67 creates the window with
      // tabs[0].url and then tabs.create()s the rest against its windowId, so
      // a fake that dropped the initial tab would make a restored window come
      // back one tab short.
      //
      // No `url` at all opens a single chrome://newtab/ tab, as Chrome does
      // (KAN-280 O8). Only the FIRST tab is made active, matching a real
      // multi-url window.create().
      // The callback and promise carry null for an incognito window opened while not allowed (measured); @types/chrome says undefined.
      create: (
        data: chrome.windows.CreateData,
        cb?: (win?: chrome.windows.Window | null) => void
      ) => {
        // KAN-460, measured: Chrome refuses a maximized or full-screen create with bounds or unfocused.
        if (
          (data.state === 'maximized' || data.state === 'fullscreen') &&
          (data.focused === false ||
            [data.left, data.top, data.width, data.height].some(
              (v) => v !== undefined
            ))
        ) {
          return fail<chrome.windows.Window>('Invalid value for state', cb);
        }
        // KAN-460 Part 3, measured: not allowed, Chrome still opens the window, then hands back null with no lastError and never lists it.
        if (data.incognito === true && seed.incognitoAllowed !== true) {
          handle.unseenIncognitoWindows += 1;
          return settle(null, cb);
        }
        if (data.tabId !== undefined) return createAround(data, cb);
        const urls =
          typeof data.url === 'string'
            ? [data.url]
            : (data.url ?? ['chrome://newtab/']);
        const refused = urls.find((url) =>
          (seed.refusedUrls ?? []).includes(url)
        );
        if (refused !== undefined) {
          return fail<chrome.windows.Window>(
            `Cannot create a tab with url: ${refused}`,
            cb
          );
        }
        const created = {
          id: nextId++,
          focused: data.focused ?? false,
          type: data.type ?? 'normal',
          left: data.left,
          top: data.top,
          width: data.width,
          height: data.height,
          // Chrome reports a state for every window; with none asked for,
          // a new window is normal.
          state: data.state ?? 'normal',
          incognito: data.incognito ?? false,
        } as unknown as chrome.windows.Window;
        const windowId = created.id as number;
        windows.push(created);
        urls.forEach((url, i) => {
          tabs.push(makeTab({ url, active: i === 0 }, windowId));
        });
        reindexWindow(windowId);
        windowsOnCreated.fire(created);
        for (const tab of tabs) {
          if (tab.windowId === windowId) tabsOnCreated.fire(tab);
        }
        return settle(populate(created), cb);
      },
      // Rejects on an unknown id -- but only after removedWindowIds sees the
      // attempt, since existing tests read that list regardless of outcome.
      // Each closing tab fires tabs.onRemoved with isWindowClosing: true
      // BEFORE windows.onRemoved, matching real Chrome (KAN-280 O8).
      remove: (windowId: number, cb?: () => void) => {
        handle.removedWindowIds.push(windowId);
        const index = windows.findIndex((win) => win.id === windowId);
        if (index === -1) {
          return fail<void>(`No window with id: ${windowId}.`, cb);
        }
        const [closing] = windows.splice(index, 1);
        const closingTabs = windowTabsInOrder(windowId);
        for (const tab of closingTabs) {
          const tabIndex = tabs.indexOf(tab);
          if (tabIndex !== -1) tabs.splice(tabIndex, 1);
        }
        // Task 1, Q1b: a windows.remove always leaves a WINDOW entry, even
        // for a one-tab window, and each tab in it gets its own sessionId.
        // Read before dropGroupIfEmpty below, while the groups still exist.
        recordClosed({
          kind: 'window',
          lastModified: nowInSeconds(),
          sessionId: String(nextSessionId++),
          window: { ...closing },
          tabs: closingTabs.map(rememberClosedTab),
        });
        for (const tab of closingTabs) {
          if (tab.id !== undefined) {
            tabsOnRemoved.fire(tab.id, { windowId, isWindowClosing: true });
          }
        }
        for (const tab of closingTabs) dropGroupIfEmpty(tab.groupId);
        windowsOnRemoved.fire(windowId);
        return settle(undefined, cb);
      },
      get: (
        windowId: number,
        info?: chrome.windows.QueryOptions,
        cb?: (win?: chrome.windows.Window) => void
      ) => {
        const target = windows.find((win) => win.id === windowId);
        if (!target) {
          return fail<chrome.windows.Window>(
            `No window with id: ${windowId}.`,
            cb
          );
        }
        return settle(info?.populate ? populate(target) : { ...target }, cb);
      },
      // Callers send focus alone (focusOpenWindow, KAN-331), bounds
      // (placeWindow in reopen.ts) and `{ state }` alone (reopen.ts's state
      // restore). Every UpdateInfo field is applied -- narrowing to just
      // `focused` would silently drop whatever a caller sends alongside it.
      update: (
        windowId: number,
        props: chrome.windows.UpdateInfo,
        cb?: (win?: chrome.windows.Window) => void
      ) => {
        const target = windows.find((win) => win.id === windowId);
        if (!target) {
          return fail<chrome.windows.Window>(
            `No window with id: ${windowId}.`,
            cb
          );
        }
        const { focused, ...rest } = props;
        Object.assign(target, rest);
        // Focusing one window unfocuses every other (focusWindow above).
        // `focused: false` is only recorded: Chrome would hand the focus to
        // another window, and no product code sends it.
        if (focused === true) focusWindow(windowId);
        else if (focused === false) target.focused = false;
        return settle(target, cb);
      },
      // The window focusWindow last focused; if that one has closed, the
      // first window still open (Chrome picks the next most recent, which
      // the fake does not track).
      getLastFocused: (
        info?: chrome.windows.QueryOptions,
        cb?: (win?: chrome.windows.Window) => void
      ) => {
        const target =
          windows.find((win) => win.id === lastFocusedWindowId) ?? windows[0];
        if (!target) {
          return fail<chrome.windows.Window>('No last-focused window', cb);
        }
        return settle(info?.populate ? populate(target) : { ...target }, cb);
      },
      onCreated: windowsOnCreated,
      onRemoved: windowsOnRemoved,
    },

    bookmarks: {
      getTree: async () => seed.bookmarkTree ?? ONE_LINK_LIBRARY,
    },
    extension: {
      isAllowedIncognitoAccess: (cb?: (allowed: boolean) => void) =>
        settle(seed.incognitoAllowed === true, cb),
    },
    runtime: {
      // The id an extension mute stamps onto mutedInfo.extensionId
      // (KAN-280 O10), and what getURL already builds its path on.
      id: 'faketestid',
      // Delivered to every onMessage listener, as the service worker's are
      // (KAN-280 Part D: Reopen asks the worker and reads its answer). A
      // listener that answers with sendResponse settles the call with that
      // answer; one that returns true keeps it open until it does. When no
      // listener does either, it settles undefined (the fake's choice:
      // Chrome's answer there was not measured, and no product code relies on
      // it). With no listener at all it resolves undefined, as this fake
      // always has --
      // Chrome would reject ("Could not establish connection. Receiving end
      // does not exist."), but the existing callers send without a listener
      // and without catching, and a rejection there would fail their tests
      // for a reason that is not theirs. A test of the rejection stubs it.
      sendMessage: (message: unknown, cb?: (response: unknown) => void) => {
        handle.sentMessages.push(message);
        if (messageListeners.size === 0) return settle(undefined, cb);
        return new Promise<unknown>((resolve) => {
          let answered = false;
          const sendResponse = (response?: unknown) => {
            if (answered) return;
            answered = true;
            cb?.(response);
            resolve(response);
          };
          let keptOpen = false;
          for (const listener of [...messageListeners]) {
            if (
              listener(message, { id: 'faketestid' }, sendResponse) === true
            ) {
              keptOpen = true;
            }
          }
          if (!keptOpen) sendResponse(undefined);
        });
      },
      onStartup: runtimeOnStartup,
      onInstalled: runtimeOnInstalled,
      onMessage: {
        addListener: (listener: MessageListener) =>
          void messageListeners.add(listener),
        removeListener: (listener: MessageListener) =>
          void messageListeners.delete(listener),
        hasListener: (listener: MessageListener) =>
          messageListeners.has(listener),
      },
      getURL: (path: string) => `${EXTENSION_ORIGIN}${path}`,
      getManifest: (): chrome.runtime.ManifestV3 => ({
        manifest_version: 3,
        name: 'Tab Keeper',
        version: seed.manifestVersion ?? '1.0.0',
      }),
      getPlatformInfo: (cb?: (info: chrome.runtime.PlatformInfo) => void) =>
        seed.platformAnswer ??
        settle<chrome.runtime.PlatformInfo>(
          { os: seed.platformOs ?? 'linux', arch: 'x86-64' },
          cb
        ),
      // A live read of `fail`'s own state above, not a static field -- a
      // caller reading this mid-callback has to see what `fail` just set.
      get lastError(): chrome.runtime.LastError | undefined {
        return lastError;
      },
    },

    // Absent entirely (not present-but-undefined) when the seed says the
    // permission is ungranted, matching what Chrome hands an ungranted
    // profile: the member is missing from the namespace, not a stub with
    // nothing in it, and code that reaches for it without checking first
    // must fail the same way it would in a real browser.
    ...(seed.tabGroupsApiAbsent ? {} : { tabGroups: tabGroupsApi }),

    action: actionApi,
    ...(seed.i18nMessages || seed.uiLanguage
      ? {
          i18n: {
            getMessage: (name: string): string =>
              seed.i18nMessages?.[name] ?? '',
            getUILanguage: (): string => seed.uiLanguage ?? 'en',
          },
        }
      : {}),

    // Task 1, Q4: undefined until `sessions` is first granted -- the member
    // is missing, like tabGroups above. A grant later in the test adds it to
    // this same object (see permissions.request); a revoke never takes it
    // away (assertSessionsGranted above).
    ...(granted.has('sessions') ? { sessions: sessionsApi } : {}),

    commands: {
      getAll: (cb?: (commands: chrome.commands.Command[]) => void) =>
        seed.commandsAnswer ?? settle(seed.commands ?? [], cb),
      onCommand: commandsOnCommand,
    },
    contextMenus: {
      removeAll: async () => {},
      create: (
        _props: chrome.contextMenus.CreateProperties,
        done?: () => void
      ) => {
        done?.();
        return '';
      },
      onClicked: contextMenusOnClicked,
    },
    permissions: {
      contains: (
        permissions: chrome.permissions.Permissions,
        cb?: (result: boolean) => void
      ) =>
        settle(
          (permissions.permissions ?? []).every((name) => granted.has(name)),
          cb
        ),
      request: (
        permissions: chrome.permissions.Permissions,
        cb?: (granted: boolean) => void
      ) => {
        // Production measurement: the popup can be destroyed before this
        // settles, so a caller must never depend on the result. Seeding
        // requestNeverSettles lets a test reproduce that shape exactly.
        if (seed.requestNeverSettles) return new Promise<boolean>(() => {});
        const asked = permissions.permissions ?? [];
        if (asked.some((name) => seed.refusedPermissions?.includes(name))) {
          return settle(false, cb);
        }
        const grant = (): boolean => {
          const newlySessions =
            asked.includes('sessions') && !granted.has('sessions');
          for (const name of asked) granted.add(name);
          // Task 1, Q4: a grant makes chrome.sessions usable in the SAME page
          // with no reload. Added before onAdded fires, so a listener can use
          // it (that ordering is this fake's choice; Task 1 did not measure
          // it). Only a NEW grant adds it: asking again for one already held
          // changes nothing (KAN-663 asks on every close).
          if (newlySessions) {
            Object.assign(chromeFake, { sessions: sessionsApi });
          }
          permissionListeners.added.forEach((listener) =>
            listener(permissions)
          );
          return true;
        };
        if (seed.requestAnswerMs !== undefined) {
          const answerMs = seed.requestAnswerMs;
          return new Promise<boolean>((resolve) =>
            setTimeout(() => resolve(grant()), answerMs)
          ).then((answer) => {
            cb?.(answer);
            return answer;
          });
        }
        return settle(grant(), cb);
      },
      remove: (
        permissions: chrome.permissions.Permissions,
        cb?: (removed: boolean) => void
      ) => {
        for (const name of permissions.permissions ?? []) granted.delete(name);
        permissionListeners.removed.forEach((listener) =>
          listener(permissions)
        );
        return settle(true, cb);
      },
      getAll: (cb?: (p: chrome.permissions.Permissions) => void) =>
        settle({ permissions: [...granted], origins: [] }, cb),
      onAdded: {
        addListener: (fn: (p: chrome.permissions.Permissions) => void) => {
          permissionListeners.added.push(fn);
        },
        removeListener: () => undefined,
      },
      onRemoved: {
        addListener: (fn: (p: chrome.permissions.Permissions) => void) => {
          permissionListeners.removed.push(fn);
        },
        removeListener: () => undefined,
      },
    },
  };

  (globalThis as { chrome?: unknown }).chrome = chromeFake;
  return handle;
}
