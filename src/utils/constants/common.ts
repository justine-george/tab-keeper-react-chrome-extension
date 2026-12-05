import manifest from '../../../public/manifest.json';

// Constants related to colors moved to hook/useThemeColors

// for plain icons with no interactivity
export const NON_INTERACTIVE_ICON_STYLE =
  'cursor: unset; &:hover {background-color: unset;}';

// app container dimensions
export const APP_HEIGHT = '550px';
// The Settings page's category column: a share of the popup; in the full view 238px at 16px text, growing with Chrome's text size (KAN-754). Toasts on that page stay inside it (KAN-574).
export const SETTINGS_COLUMN = { POPUP_PERCENT: 30, TAB_REM: 14.875 } as const;
// The app's scrollbar width (App.css ::-webkit-scrollbar). KAN-802: the Settings column is this much wider, so a scrolling list's labels keep their width.
export const SCROLLBAR_PX = 10;
export const APP_WIDTH = '790px';

// default dimensions for a new window
export const DEFAULT_WINDOW_HEIGHT: number = Math.round(
  window.screen.height * 0.9
);
export const DEFAULT_WINDOW_WIDTH: number = Math.round(
  window.screen.width * 0.8
);
export const DEFAULT_WINDOW_OFFSET_TOP: number = Math.round(
  (window.screen.height - DEFAULT_WINDOW_HEIGHT) / 2
);
export const DEFAULT_WINDOW_OFFSET_LEFT: number = Math.round(
  (window.screen.width - DEFAULT_WINDOW_WIDTH) / 2
);

// max undo stack size
export const STACK_LEVEL = 15;

// debounce window
export const DEBOUNCE_TIME_WINDOW = 500;

// app version
export const APP_VERSION = manifest.version;

// developer details
// The Web Store listing, tagged so an install arriving from an exported file
// can be told apart from one arriving from the README (KAN-190). The README
// links use ?ref=github for the same reason.
export const EXPORT_STORE_URL =
  'https://chromewebstore.google.com/detail/tab-keeper-chrome-tab-man/gpibgniomobngodpnikhheifblbpbbah?ref=export';

// developer email
export { DEV_EMAIL } from '../functions/feedbackMail';

// KAN-259. The policy lives in the repository (KAN-257), so the link is to
// the file on main and its history is the change log.
export const PRIVACY_POLICY_LINK =
  'https://github.com/justine-george/tab-keeper-react-chrome-extension/blob/main/PRIVACY.md';

export const APP_CHROME_WEBSTORE_LINK =
  'https://chromewebstore.google.com/detail/tab-keeper-chrome-tab-man/gpibgniomobngodpnikhheifblbpbbah';

// X share intent.
//
// x.com/intent/POST, not twitter.com/intent/tweet: the old host answers 301 to
// exactly this URL, so every share cost a redirect, and `tweet` is the endpoint
// name X itself has retired. Both still resolve today; neither is worth
// depending on once the button says X.

// error messages
//
// Every entry here SHIPS, whether or not anything displays it: this is one
// object literal imported by live code, and tree-shaking drops unreferenced
// bindings, not object properties. That is why the credential-screen messages
// were bytes in every user's bundle long after the screens became unreachable,
// and why they were deleted with those screens rather than left "harmlessly"
// in place (KAN-69).
export const TOAST_MESSAGES = {
  // Two messages rather than one "Session saved.", because the two save
  // buttons sit next to each other and look alike: the toast is the only
  // thing that tells the user which of them ran (KAN-5).
  //
  // Neither may be "Current window saved." -- that is
  // ADD_CURR_WINDOW_TO_TABGROUP_SUCCESS below, a different operation (it adds
  // a window to the already-selected session rather than creating one).
  SAVE_ALL_WINDOWS_SUCCESS: 'All open windows saved as a session.',
  SAVE_CURRENT_WINDOW_SUCCESS: 'Current window saved as a session.',
  // KAN-1044. The first save, whichever button: what saving is for.
  FIRST_SAVE_SUCCESS:
    'Saved. You can close these tabs now; Open brings them back.',
  // KAN-1075. Help's Run setup again, ended with Done, back on Tour & setup.
  SETUP_REPLAY_DONE:
    "Setup's done. Your theme, language and sync choices are all in Settings.",
  // KAN-1075. Run setup again skipped after a pick: each pick applied at once.
  SETUP_REPLAY_KEPT: 'Setup closed. Your changes are kept.',
  // KAN-1075. Help's Show me around, its last card closed, back on Tour & setup.
  TOUR_REPLAY_DONE:
    "That's the tour. Every shortcut and gesture is in Shortcuts & gestures.",
  // KAN-280 O13, rule 2. Save window in the Open now pane saves any listed
  // window, most often not the one the tab view is in, so "Current window…"
  // would name the wrong one.
  SAVE_WINDOW_SUCCESS: 'Window saved as a session.',
  // KAN-696. Save group on a group strip in the Open now pane.
  SAVE_GROUP_SUCCESS: 'Group saved as a session.',
  // KAN-522. Nothing open but Tab Keeper: the save row says why it did nothing.
  NOTHING_TO_SAVE: 'No tabs to save. Only Tab Keeper is open.',
  NOTHING_TO_SAVE_IN_WINDOW:
    'No tabs to save in this window. Only Tab Keeper is open here.',
  // KAN-209. The export page's inline note uses this key too: one wording for
  // one outcome. KAN-401: plural, with the count of links copied.
  COPY_LINKS_SUCCESS: 'LinksCopied',
  // KAN-1051. An edited copy with no links left in it.
  TEXT_COPIED: 'TextCopied',
  // KAN-909. A click on a link in the export preview.
  PREVIEW_LINKS_OPEN_FROM_PDF: 'PreviewLinksOpenFromPdf',
  // "added", not "saved". These two report putting something into a session
  // that already exists, which is a different operation from the two above --
  // and the right pane's button now says "Add to this session", so a toast
  // saying "saved" would contradict the control the user just pressed.
  ADD_CURR_WINDOW_TO_TABGROUP_SUCCESS: 'Current window added to this session.',
  ADD_CURR_TAB_TO_WINDOW_SUCCESS: 'Current tab added to this window.',
  // KAN-906. Skip duplicates when saving is on and there is nothing new to add.
  ADD_WINDOW_ALL_ALREADY_THERE: 'AddWindowAllAlreadyThere',
  THIS_SESSION_ALREADY_HAS_THIS_TAB: 'ThisSessionAlreadyHasThisTab',
  // KAN-910. Skip duplicates when opening is on and a saved drop into an open window leaves pages out.
  DUPLICATE_TABS_LEFT_OUT: 'DuplicateTabsLeftOut',
  THIS_WINDOW_ALREADY_HAS_THIS_TAB: 'This window already has this tab.',
  THIS_WINDOW_ALREADY_HAS_THESE_TABS: 'This window already has these tabs.',
  // KAN-151. Applying a sort overwrites every rank, so a hand-arranged list is
  // gone in one click. Undo restores it -- sorting goes on the undo stack like
  // any other data change -- but nothing said so, and "my arrangement is gone"
  // is not a thought that leads anyone to press undo.
  //
  // The instruction is only worth printing because it is TRUE: a test asserts
  // the dragged order really does come back with one undo, so this cannot decay
  // into a false promise without something going red.
  SESSION_ORDER_CHANGED:
    'Sessions reordered. Undo to restore the previous order.',
  DELETE_TAB_CONTAINER_SUCCESS: 'Session deleted.',
  SESSION_RESTORED: 'Session restored.',
  SESSION_REPLACED: 'Session replaced with all open windows.',
  // KAN-866. One saved window took the current window's tabs.
  WINDOW_REPLACED: 'Window replaced.',
  // KAN-609. Plural, with the count removed.
  DUPLICATE_TABS_REMOVED: 'DuplicateTabsRemoved',
  // KAN-867. Open now's copies closed, with Reopen; plural, with the count.
  DUPLICATE_TABS_CLOSED: 'ClosedDuplicateTabs',
  // KAN-694.
  TABS_SORTED_BY_SITE: 'TabsSortedBySite',
  // KAN-1010. A saved tab, group or window opened by a drop into Currently open.
  OPENED_IN_WINDOW: 'OpenedInWindow',
  NEW_WINDOW_OPENED: 'NewWindowOpened',
  GROUPS_SORTED_BY_NAME: 'GroupsSortedByName',
  // KAN-744 R10. A live step ⌘Z or ⌘⇧Z can't run because the tabs changed since.
  UNDO_REFUSED_SORT: 'UndoRefusedSort',
  UNDO_REFUSED_MOVE: 'UndoRefusedMove',
  REDO_REFUSED_SORT: 'RedoRefusedSort',
  REDO_REFUSED_MOVE: 'RedoRefusedMove',
  UNDO_REFUSED_WINDOW_CLOSED: 'UndoRefusedWindowClosed',
  REDO_REFUSED_WINDOW_CLOSED: 'RedoRefusedWindowClosed',
  // KAN-893. A drop into Currently open.
  UNDO_REFUSED_DROP: 'UndoRefusedDrop',
  REDO_REFUSED_DROP_WINDOW_CLOSED: 'RedoRefusedDropWindowClosed',
  // KAN-811. A drop that changed a saved tab's pin.
  TAB_PINNED: 'TabPinned',
  TAB_UNPINNED: 'TabUnpinned',
  DELETE_WINDOW_SUCCESS: 'Session window deleted.',
  DELETE_TAB_SUCCESS: 'Session tab deleted.',
  DELETE_CHROME_GROUP_SUCCESS: 'Session tab group deleted.',
  UNREADABLE_ACCOUNT_TOKEN:
    'Sync unavailable: your saved account token could not be read.',
  // The refusal it reports is deliberate: an unparseable cloud document may be
  // a NEWER FORMAT rather than corruption, so the sync stops instead of
  // overwriting it. Without a toast the only signals are the header glyph and
  // a console.warn, and the glyph cannot answer the question a user actually
  // has - whether their sessions are at risk. They are not, so say so (KAN-72).
  //
  // No "try again" instruction, unlike the over-limit message: retrying is not
  // the remedy and there may be no user-side remedy at all. A false
  // instruction would be worse than none.
  UNREADABLE_CLOUD_DOCUMENT:
    'Sync unavailable: your cloud data could not be read. Sessions on this device are safe.',
  // Shown only when a merge actually brought something new to this device.
  // Divergence between devices used to be visible as a blocking prompt; this
  // replaces it with a notification, and stays silent when the merge is a
  // no-op, which is the common case.
  SYNC_MERGED: 'Synced changes from another device.',
  // KAN-254. Both halves matter: the document is gone, and this device will
  // not write it back -- the user is told the second so they do not wonder
  // why a setting changed under them. KAN-632: sync, not Auto Sync -- the yes goes too.
  CLOUD_DATA_DELETED: 'Cloud data deleted. Sync is off on this device.',
  CLOUD_DATA_DELETE_FAILED:
    "Couldn't delete cloud data. Check your connection and try again.",
  // KAN-719. Said instead of a delete when the cloud holds nothing, or this device has no id to hold anything under.
  NO_CLOUD_DATA_TO_DELETE: 'No cloud data to delete.',
  // KAN-593. The remedy is true: a deleted session leaves only a tombstone in
  // localStorage (Recently deleted keeps it in chrome.storage.local), and the
  // next save that fits writes every change the full storage refused.
  STORAGE_FULL:
    'Not saved: storage is full. Delete some sessions to make room.',
  // KAN-618. Shaped like TAB_CLOSED, ending in a stop rather than "!".
  IMPORT_SUCCESS: 'Tabs restored.',
  // KAN-961. A load that applied the backup's settings too.
  IMPORT_SETTINGS_SUCCESS: 'Sessions and settings restored.',
  // Deliberately not "Error restoring tabs": by the time the cloud write is
  // attempted the restore has already succeeded on this device, so telling the
  // user it failed would be as wrong as the success toast this replaces
  // (KAN-43). isDirty stays set, so the next sync retries the write.
  IMPORT_SYNC_FAILED: 'Restored on this device, but syncing failed.',
  // KAN-280 O8a. The toast after Close tab in the Open now pane, with Reopen
  // beside it; a closed window says WINDOW_CLOSED_FRAME below instead.
  TAB_CLOSED: 'Tab closed.',
  // KAN-280 rule 10: Chrome refused every tab Reopen tried to bring back.
  REOPEN_FAILED: "Couldn't reopen.",
  // KAN-350. After a drag moves a tab, group or window into another saved
  // session, with that session's title as {{title}}; the Show chip beside it
  // puts the session on screen. Opaque keys, like IMPORT_ERROR_FRAME: both
  // interpolate, and every locale places the title and its quotation marks
  // its own way. Unlike that frame they live here because they are toasts a
  // thunk sends, and toastCoverage checks what lives here. Never send one
  // without its {{title}}.
  MOVED_TO_SESSION: 'MovedToSession',
  // KAN-350 S4 B. The same move emptied its source session, which is then
  // removed, with the source's title as {{title}}.
  SESSION_EMPTIED_REMOVED: 'SessionEmptiedRemoved',
  // KAN-280 Part F (D4 A), KAN-608. A tab from Open now copied into {{title}}; a window or group, {{count}} tabs (plural).
  COPIED_TO_SESSION: 'CopiedToSession',
  COPIED_TABS_TO_SESSION: 'CopiedTabsToSession',
  // KAN-906. Skip duplicates when saving left out every tab of the copy: a tab, or a window's or group's tabs, with {{title}}.
  SESSION_ALREADY_HAS_THIS_TAB: 'SessionAlreadyHasThisTab',
  SESSION_ALREADY_HAS_THESE_TABS: 'SessionAlreadyHasTheseTabs',
  // KAN-862. chrome.bookmarks.getTree failed as the import dialog opened or imported; the dialog has closed.
  BOOKMARKS_UNREADABLE: 'BookmarksUnreadable',
  // KAN-862 R23. A press on Import from bookmarks found nothing left to import, so no dialog opened.
  BOOKMARKS_ALL_IMPORTED: 'Everything in your bookmarks is already imported.',
  NO_BOOKMARKS_TO_IMPORT: 'There are no bookmarks to import.',
};

// The frame an import failure is reported in, with the reason as {{detail}}
// (KAN-86). An opaque key rather than an English sentence, matching the
// convention every other interpolating string here follows.
//
// It is not part of TOAST_MESSAGES because every entry there is a complete
// message that Toast can render on its own; this one is incomplete without
// its parameter, and putting it in that object would invite it being
// dispatched bare.
export const IMPORT_ERROR_FRAME = 'ImportErrorFrame';

// The toast after Close window in the Open now pane, with the window's tab
// count as {{count}} (KAN-280 O8a) -- a plural key, WindowClosed_one/_other
// and each locale's own forms.
//
// It is not part of TOAST_MESSAGES for the reason IMPORT_ERROR_FRAME is not:
// it is incomplete without its parameter, and putting it in that object would
// invite it being dispatched bare.
export const WINDOW_CLOSED_FRAME = 'WindowClosed';

// The toast after Close group in the Open now pane, with the group's tab
// count as {{count}} (KAN-696) -- a plural key, GroupClosed_one/_other and
// each locale's own forms.
//
// It is not part of TOAST_MESSAGES for the reason WINDOW_CLOSED_FRAME is not:
// it is incomplete without its parameter.
export const GROUP_CLOSED_FRAME = 'GroupClosed';

// The toast after an import from bookmarks, with the session count as {{count}} (KAN-862) -- a plural
// key, BookmarksImported_one/_other and each locale's own forms.
//
// It is not part of TOAST_MESSAGES for the reason GROUP_CLOSED_FRAME is not: it is incomplete without its parameter.
export const BOOKMARKS_IMPORTED_FRAME = 'BookmarksImported';
