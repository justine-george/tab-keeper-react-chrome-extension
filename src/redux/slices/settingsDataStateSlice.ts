import { createSlice, PayloadAction } from '@reduxjs/toolkit';

import {
  asDefaultView,
  type DefaultView,
} from '../../utils/functions/defaultView';
import {
  asToolbarIcon,
  type ToolbarIcon,
} from '../../utils/functions/toolbarIcon';
import {
  asFirstRun,
  asRunStep,
  nextWelcomeShows,
  type FirstRun,
  type RunEnding,
  type RunStep,
  type RunView,
} from '../../utils/functions/firstRun';
import {
  asPartialSettings,
  loadFromLocalStorage,
  saveToLocalStorage,
} from '../../utils/functions/local';
import {
  noteStoredSettingsSeen,
  saveLocalSettings,
} from '../../utils/functions/localSettings';
import type { BookmarkIdentity } from '../../utils/functions/bookmarkImport';
import type { CaptureScope } from '../../utils/functions/capture';
import type { CopyLinksLayout } from '../../utils/functions/copySessionLinks';
// `import type`, so nothing is emitted: the generator imports this slice's
// tabContainerData type in the other direction, and a value edge either way
// would complete a cycle. Same reason as the RootState note in the container
// slice.
import type { ExportLayout } from '../../utils/functions/sessionExportHtml';
import {
  asSessionSort,
  type SessionSort,
} from '../../utils/functions/sessionOrder';
import {
  readPendingAsk,
  readUnansweredCard,
  type PendingReviewAsk,
  type UnansweredReviewCard,
} from '../../utils/functions/reviewAsk';
import { readLandedReview } from '../../utils/functions/storeReviewCarousel';
import { readUiLanguage } from '../../utils/functions/uiLanguage';
import {
  Language,
  SHIPPED_LANGUAGES,
  asShippedLanguage,
  startupLanguage,
} from '../../utils/functions/languages';
// `import type`, same technique and same reason as the ExportLayout import
// above and the RootState note in the container slice: a value edge back to
// store.tsx (which combines this slice into storeConfig) would complete a
// cycle. RootState is used solely as a parameter type below, so the erased
// import leaves no runtime edge.
import type { RootState } from '../store';
import {
  Theme,
  afterChalkCharcoalMove,
  asTheme,
  defaultTheme,
} from '../../utils/constants/theme';

export { Theme };
export { Language, SHIPPED_LANGUAGES, asShippedLanguage, startupLanguage };

export type CloudConsent = 'granted' | 'declined' | '';

// KAN-7. Where this machine is in the new-install setup.
export type SetupState = 'none' | 'pending' | 'done';

export interface CloudDeletedElsewhere {
  wasAutoSync: boolean;
}

export interface SettingsData {
  theme: Theme;
  /**
   * Which layout an exported session uses (KAN-190). Chosen on the export
   * preview page rather than in Settings, because there the effect is visible.
   *
   * DEVICE-LOCAL, like everything else here: saveToFirestore sends
   * tabContainerData and nothing else.
   */
  exportLayout: ExportLayout;
  language: Language;
  isAutoSync: boolean;
  // KAN-410. '' never syncs and the welcome records 'declined', so only a yes uploads (see cloudSyncAllowed).
  cloudConsent: CloudConsent;
  extensionInstalledTime: number | '';
  isSkippedUserReviewOnce: boolean;
  isUserRatedAndReviewed: boolean;
  // Pressed the old "Never ask again" (before KAN-1045); nothing sets it now.
  isNeverAskAgainToRate: boolean;
  lastReviewRequestTime: number | '';
  // KAN-1045. When Rate Tab Keeper or No thanks last paused the asks; '' before either.
  reviewAskPausedAt: number | '';
  /**
   * An ask for a review that is due but not yet on screen (KAN-653). Saves,
   * restores and arriving sessions write it; the page shows it once nothing
   * covers it. Read it through readPendingAsk: an older build never wrote it.
   */
  pendingReviewAsk: PendingReviewAsk | null;
  // KAN-1047. The card shown and not yet answered; read through readUnansweredCard.
  unansweredReviewCard: UnansweredReviewCard | null;
  // KAN-653. The day-after-install ask is asked once; this says it has been.
  isTimeAskDone: boolean;
  // KAN-1044. The store review the card's last showing landed on; null before the first.
  lastLandedReview: number | null;
  // KAN-255. When this device last completed a sync, ms since epoch; '' until
  // the first. Per device, like the rest of this slice: the other device's
  // last sync is its own fact.
  lastSyncedTime: number | '';
  // KAN-759. When this device last said yes to the cloud, ms since epoch; ''
  // before the first, and on a build that predates the stamp.
  cloudConsentGrantedAt: number | '';
  // KAN-759. Set when a sync found the cloud copy gone that this device had
  // synced with: another device deleted it. Holds Auto sync as it was, for the
  // way back on. A yes clears it.
  cloudDeletedElsewhere: CloudDeletedElsewhere | null;
  // KAN-74. The tab-groups permission offer fires on every popup open that
  // finds groups open; this one flag keeps it quiet (setup's step left Off, or
  // an older build's "Don't ask again").
  //
  // It does not mirror whether the permission is GRANTED. That stays
  // hasTabGroupsPermission()'s job, so a user who grants and later revokes
  // from chrome://extensions -- the most explicit "no" available -- cannot be
  // re-armed into being asked again by a stale boolean.
  isNeverAskAgainForTabGroups: boolean;
  /**
   * Which date the session rows show, and therefore which word labels it
   * (KAN-141). Set by the two date items in the sort menu, so the number on
   * the row always describes the order the list is in.
   *
   * It lives HERE, in device-local settings, rather than on the container.
   * `saveToFirestore` sends tabContainerData and nothing else, so a preference
   * kept here needs no merge rule -- the same reasoning that kept the sort mode
   * derived in KAN-130 and KAN-136 rather than stored.
   *
   * The consequence is accepted and documented: the ORDER syncs, through ranks,
   * and this does not. Sort by date created here, open on another device, and
   * that device shows edited dates in created order until its own menu is
   * touched. Cosmetic, confined to the multi-device-plus-explicit-sort corner,
   * and cheaper than a container field with its own last-writer-wins rule.
   */
  sessionDateBasis: SessionDateBasis;
  // KAN-1095. The order this device shows saved sessions in; null until one is picked (sortInEffect).
  sessionSort: SessionSort | null;
  // KAN-587. Device-local like the rest of this slice (syncing settings is KAN-598).
  timeFormat: TimeFormat;
  /**
   * Whether the tab view opens with the saved session folded away, so Open
   * now takes its column (KAN-280 O4/O5). True until the fold button is
   * pressed, so a first open is folded. Only the fold buttons write it (the
   * saved session's, KAN-808, clears it): a peek
   * (globalState.isPeekingSavedSession) shows the session for now and leaves
   * this alone.
   *
   * DEVICE-LOCAL, like everything else here: saveToFirestore sends
   * tabContainerData and nothing else.
   */
  foldSavedSessionInTabView: boolean;
  /**
   * KAN-808. Whether the tab view folds Open now to its rail, so the saved
   * session takes the width: the saved session's title-line button. Never
   * true while foldSavedSessionInTabView is: one fold at a time.
   *
   * DEVICE-LOCAL, like everything else here.
   */
  foldOpenNowInTabView: boolean;
  /**
   * The width the user dragged Open now to (KAN-321 O1a), in CSS px, or null
   * for the O1 default. The STORED choice, not what is shown: the shown width
   * is clamped to the window's current limits at render (openNowWidth.ts),
   * so a window that narrows and widens again gets this back.
   *
   * DEVICE-LOCAL, like everything else here: saveToFirestore sends
   * tabContainerData and nothing else. Screens differ between devices.
   */
  openNowWidth: number | null;
  /**
   * The width the user dragged the saved list to (KAN-687), in CSS px, or
   * null for its default. Stored and clamped like openNowWidth
   * (paneWidths.ts). DEVICE-LOCAL like it too.
   */
  listWidth: number | null;
  // KAN-7. 'pending' as the welcome opens, so a popup closed on it still gets setup.
  setupState: SetupState;
  // KAN-7 §4. Skip or ✕ on the pin guide; a pin does not set it.
  isPinGuideDismissed: boolean;
  // KAN-7 §6. Set when the full view mounts.
  hasOpenedFullView: boolean;
  // KAN-7 §6. Try it, ✕, Esc or ⤢ on the full-view callout.
  isFullViewCalloutSeen: boolean;
  // KAN-7 §7. Mirrored to chrome.storage.local for the service worker.
  defaultView: DefaultView;
  // The guided first run on this machine, running or ended; one per machine.
  firstRun: FirstRun | null;
  // Set when an upgrader's What's new Hello first shows; no later open starts one.
  isWhatsNew2Seen: boolean;
  // KAN-932. Mirrored to chrome.storage.local for the service worker.
  toolbarIcon: ToolbarIcon;
  // KAN-459. Windows Tab Keeper opens or switches start with a pinned Tab Keeper tab.
  pinTabKeeperInNewWindows: boolean;
  // KAN-635. What the save button and Enter save; the other scope is in the ⋮ menu.
  defaultSaveScope: CaptureScope;
  // KAN-859. What Copy links pastes: one line per tab, or today's layout.
  copyLinksLayout: CopyLinksLayout;
  // KAN-892. Where Open on a saved window or session puts its tabs; the other way is in the ⋮ menu.
  openSavedWindowsIn: OpenSavedWindowsIn;
  // KAN-906. Adding to a saved session leaves out pages it has; a new one keeps one copy of each.
  skipDuplicateTabs: boolean;
  // KAN-910. Opening or dropping saved tabs into an open window leaves out pages it already has.
  skipTabsAlreadyOpen: boolean;
  // KAN-578. Go back, or a Pin that worked, on the card warning a press closes the full view.
  isClosesThisTabCardAnswered: boolean;
  // KAN-828. This device's saved list has held a session of the user's: the first-save pop is done here.
  hasHadSavedSession: boolean;
  // KAN-862. hasHadSavedSession is true, and only imports made it so: the first-save pop is still to come.
  hasHadOnlyImportedSessions: boolean;
  // KAN-826, KAN-911. Save as PDF… presses on this device, counted up to
  // SAVE_PDF_POINTER_PRESSES: the export page's pointer shows until then.
  saveAsPdfPresses: number;
  // KAN-731. This device's stored theme has had the Paper/Graphite to Chalk/Charcoal move.
  isChalkCharcoalMoveApplied: boolean;
  // KAN-879. The onboarding ending has shown in this view on this device.
  isPopupEndingSeen: boolean;
  isFullViewEndingSeen: boolean;
  // KAN-862. The sessions an import from bookmarks made on this device, so the tour can skip them.
  importedSessionIds: string[];
  // KAN-862 (11-16). What each of those sessions covers. It counts as imported only while its session is saved (R25); entries outlive a delete so a restore counts again.
  importedBookmarks: ImportedBookmarks[];
}

// KAN-862. One imported session's bookmarks: a user folder itself, or a top folder's loose links (R22), each by id and dateAdded, as Chrome reuses deleted ids.
export interface ImportedBookmarks {
  sessionId: string;
  bookmarks: BookmarkIdentity[];
}

/**
 * A stored pane width (Open now's or the list's), if it is one: a finite
 * number above zero, rounded to whole px. Anything else reads as null (the
 * default). asPartialSettings
 * checks only that settingsData is an object, so without this a hand-edited or
 * corrupted value would reach the grid as `NaNpx`. Range is not checked here:
 * the limits depend on the window, which storage cannot know.
 */
export function asPaneWidth(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : null;
}

export type OnboardingSettings = Pick<
  SettingsData,
  | 'setupState'
  | 'isPinGuideDismissed'
  | 'hasOpenedFullView'
  | 'isFullViewCalloutSeen'
  | 'defaultView'
  | 'firstRun'
  | 'isWhatsNew2Seen'
  | 'isClosesThisTabCardAnswered'
  | 'hasHadSavedSession'
  | 'hasHadOnlyImportedSessions'
  | 'saveAsPdfPresses'
  | 'isPopupEndingSeen'
  | 'isFullViewEndingSeen'
  | 'importedSessionIds'
  | 'importedBookmarks'
>;

export const ONBOARDING_DEFAULTS: OnboardingSettings = {
  setupState: 'none',
  isPinGuideDismissed: false,
  hasOpenedFullView: false,
  isFullViewCalloutSeen: false,
  defaultView: 'compact',
  firstRun: null,
  isWhatsNew2Seen: false,
  isClosesThisTabCardAnswered: false,
  hasHadSavedSession: false,
  hasHadOnlyImportedSessions: false,
  saveAsPdfPresses: 0,
  isPopupEndingSeen: false,
  isFullViewEndingSeen: false,
  importedSessionIds: [],
  importedBookmarks: [],
};

export function asSetupState(value: unknown): SetupState {
  return value === 'pending' || value === 'done' ? value : 'none';
}

const asFlag = (value: unknown): boolean => value === true;

// KAN-862. Anything that is not a list of strings reads as none; a stray non-string drops out.
export const asIds = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : [];

// KAN-862. A bookmark without a string id drops out; a dateAdded that is not a number reads as unknown.
const asBookmarkIdentities = (value: unknown): BookmarkIdentity[] =>
  Array.isArray(value)
    ? value.flatMap((item: unknown): BookmarkIdentity[] =>
        typeof item === 'object' &&
        item !== null &&
        'id' in item &&
        typeof item.id === 'string'
          ? [
              {
                id: item.id,
                dateAdded:
                  'dateAdded' in item && typeof item.dateAdded === 'number'
                    ? item.dateAdded
                    : null,
              },
            ]
          : []
      )
    : [];

// KAN-862. Entries of the wrong shape drop out; a stray bookmark inside one drops out alone. Other fields (R21's old isUndone) are dropped.
export const asImportedBookmarks = (value: unknown): ImportedBookmarks[] =>
  Array.isArray(value)
    ? value.flatMap((entry: unknown): ImportedBookmarks[] =>
        typeof entry === 'object' &&
        entry !== null &&
        'sessionId' in entry &&
        typeof entry.sessionId === 'string'
          ? [
              {
                sessionId: entry.sessionId,
                bookmarks: asBookmarkIdentities(
                  Reflect.get(entry, 'bookmarks')
                ),
              },
            ]
          : []
      )
    : [];

/** KAN-911. Presses after which the Save as PDF… pointer is done. */
export const SAVE_PDF_POINTER_PRESSES = 2;
const asPresses = (value: unknown): number =>
  Number.isInteger(value) && typeof value === 'number' && value > 0
    ? Math.min(value, SAVE_PDF_POINTER_PRESSES)
    : 0;
// KAN-759. Unvalidated like the rest of settingsDataLocal.
// KAN-1045. Any stored epoch-ms stamp: a finite number, or '' for none.
const asEpochMsOrBlank = (value: unknown): number | '' =>
  typeof value === 'number' && Number.isFinite(value) ? value : '';
export const asConsentTime = (value: unknown): number | '' =>
  typeof value === 'number' && Number.isFinite(value) ? value : '';
export const asCloudDeletedElsewhere = (
  value: unknown
): CloudDeletedElsewhere | null =>
  typeof value === 'object' && value !== null && 'wasAutoSync' in value
    ? { wasAutoSync: asFlag(value.wasAutoSync) }
    : null;

/**
 * KAN-7. The onboarding fields of a stored settings object, each guarded: a
 * value of the wrong shape reads as the default, an absent one keeps
 * `fallback`'s (an older page wrote it, or nothing has been saved yet).
 */
export function guardOnboarding(
  stored: unknown,
  fallback: OnboardingSettings
): OnboardingSettings {
  const isStoredObject =
    typeof stored === 'object' && stored !== null && !Array.isArray(stored);
  const read = <K extends keyof OnboardingSettings>(
    key: K,
    guard: (value: unknown) => OnboardingSettings[K]
  ): OnboardingSettings[K] =>
    isStoredObject && key in stored
      ? guard(Reflect.get(stored, key))
      : fallback[key];
  return {
    setupState: read('setupState', asSetupState),
    isPinGuideDismissed: read('isPinGuideDismissed', asFlag),
    hasOpenedFullView: read('hasOpenedFullView', asFlag),
    isFullViewCalloutSeen: read('isFullViewCalloutSeen', asFlag),
    defaultView: read('defaultView', asDefaultView),
    firstRun: read('firstRun', asFirstRun),
    isWhatsNew2Seen: read('isWhatsNew2Seen', asFlag),
    isClosesThisTabCardAnswered: read('isClosesThisTabCardAnswered', asFlag),
    hasHadSavedSession: read('hasHadSavedSession', asFlag),
    hasHadOnlyImportedSessions: read('hasHadOnlyImportedSessions', asFlag),
    // KAN-911. A device that pressed before the count kept only a flag: one press.
    saveAsPdfPresses:
      isStoredObject &&
      !('saveAsPdfPresses' in stored) &&
      'hasPressedSaveAsPdf' in stored
        ? asFlag(Reflect.get(stored, 'hasPressedSaveAsPdf'))
          ? 1
          : 0
        : read('saveAsPdfPresses', asPresses),
    isPopupEndingSeen: read('isPopupEndingSeen', asFlag),
    isFullViewEndingSeen: read('isFullViewEndingSeen', asFlag),
    importedSessionIds: read('importedSessionIds', asIds),
    importedBookmarks: read('importedBookmarks', asImportedBookmarks),
  };
}

/**
 * `edited` is the default because it is what the list is ordered by when
 * nothing has been pinned.
 */
export type SessionDateBasis = 'edited' | 'created';

/**
 * KAN-587. How times read: Intl's own hourCycle values, passed straight
 * through, so the stored word and what Intl draws cannot drift apart.
 * There is no "follow the language" value: a first run picks one (KAN-954).
 */
export type TimeFormat = 'h12' | 'h23';

/** KAN-954. Each shipped language's usual clock, as Intl draws it; a first run starts on it. */
export const USUAL_CLOCK: Readonly<Record<Language, TimeFormat>> = {
  [Language.DE]: 'h23',
  [Language.EN]: 'h12',
  [Language.ES]: 'h23',
  [Language.FR]: 'h23',
  [Language.HI]: 'h12',
  [Language.IT]: 'h23',
  [Language.JA]: 'h23',
  [Language.KO]: 'h12',
  [Language.PT]: 'h23',
  [Language.RU]: 'h23',
  [Language.SV]: 'h23',
  [Language.ZH]: 'h23',
  [Language.ZH_TW]: 'h12',
};

export type OpenSavedWindowsIn = 'new-window' | 'this-window';

// A stored time format, else 12-hour: an unknown hourCycle makes Intl throw.
export function asTimeFormat(value: unknown): TimeFormat {
  return value === 'h23' ? 'h23' : 'h12';
}

// A stored default save, else all windows.
export function asDefaultSaveScope(value: unknown): CaptureScope {
  return value === 'current-window' ? 'current-window' : 'all-windows';
}

// A stored Copy links layout, else links only.
export function asCopyLinksLayout(value: unknown): CopyLinksLayout {
  return value === 'with-headings' ? 'with-headings' : 'links-only';
}

// A stored Open saved windows choice, else a new window.
export function asOpenSavedWindowsIn(value: unknown): OpenSavedWindowsIn {
  return value === 'this-window' ? 'this-window' : 'new-window';
}

// Keys no build reads any more: dropped once, and settings written back
// without them. Two shipped: lastValueMomentTime (1.8.0's review gate,
// replaced by pendingReviewAsk in KAN-653) and isTabGroupsPromptAnsweredOnce
// (since 1.6.0; it unlocked the offer's "Don't ask again", gone in KAN-732).
// The rest were only ever written by unreleased builds.
const RETIRED_KEYS: readonly string[] = [
  'sampleTour',
  'isFullViewOfferAnswered',
  'isUiSoundOn',
  'lastValueMomentTime',
  'isTabGroupsPromptAnsweredOnce',
];

const withoutRetiredKeys = (stored: unknown): unknown =>
  typeof stored === 'object' && stored !== null && !Array.isArray(stored)
    ? Object.fromEntries(
        Object.entries(stored).filter(([key]) => !RETIRED_KEYS.includes(key))
      )
    : stored;

const storedSettings = loadFromLocalStorage('settingsData');
// KAN-954. Nothing readable saved: every setting write saves the whole object.
const isFirstRun =
  typeof storedSettings !== 'object' ||
  storedSettings === null ||
  Array.isArray(storedSettings);
const hasRetiredKeys =
  typeof storedSettings === 'object' &&
  storedSettings !== null &&
  RETIRED_KEYS.some((key) => key in storedSettings);
const keptSettings = asPartialSettings<SettingsData>(
  withoutRetiredKeys(storedSettings)
);

// KAN-731. Absent from anything an older build saved, so it reads false there and the move runs.
const storedTheme = asTheme(keptSettings.theme);
const movedTheme = asFlag(keptSettings.isChalkCharcoalMoveApplied)
  ? storedTheme
  : afterChalkCharcoalMove(storedTheme);
const isThemeMoveDue = movedTheme !== storedTheme;

// Retrieve settings from localStorage
const settingsDataLocal: Partial<SettingsData> = isThemeMoveDue
  ? { ...keptSettings, theme: movedTheme, isChalkCharcoalMoveApplied: true }
  : keptSettings;
// Written now, like the retired keys, so a close before any save keeps the move.
if (hasRetiredKeys || isThemeMoveDue) {
  saveToLocalStorage('settingsData', settingsDataLocal);
}

// KAN-961. Exported: a backup compares against these.
export const defaultSettings: SettingsData = {
  language: Language.EN, // overridden by startupLanguage in initialState
  theme: defaultTheme(), // KAN-731
  exportLayout: 'compact',
  isAutoSync: true,
  cloudConsent: '',
  extensionInstalledTime: '',
  isSkippedUserReviewOnce: false,
  isUserRatedAndReviewed: false,
  isNeverAskAgainToRate: false,
  lastReviewRequestTime: '',
  reviewAskPausedAt: '',
  pendingReviewAsk: null,
  unansweredReviewCard: null,
  isTimeAskDone: false,
  lastLandedReview: null,
  lastSyncedTime: '',
  cloudConsentGrantedAt: '',
  cloudDeletedElsewhere: null,
  isNeverAskAgainForTabGroups: false,
  sessionDateBasis: 'edited',
  sessionSort: null,
  timeFormat: 'h12',
  // KAN-280 O5. Also what a user whose saved settings predate the field
  // gets: initialState lays the stored object over these defaults.
  foldSavedSessionInTabView: true,
  foldOpenNowInTabView: false,
  openNowWidth: null,
  listWidth: null,
  toolbarIcon: 'colour',
  pinTabKeeperInNewWindows: false,
  defaultSaveScope: 'all-windows',
  copyLinksLayout: 'links-only',
  openSavedWindowsIn: 'new-window',
  skipDuplicateTabs: false,
  skipTabsAlreadyOpen: false,
  isChalkCharcoalMoveApplied: true, // KAN-731. A new install has nothing to move.
  ...ONBOARDING_DEFAULTS,
};

// KAN-282. Decided here, and read by i18n.tsx from here, so what renders
// and what the first setting write saves are the same language. Detecting
// only in i18n.tsx showed German once: this still held `en`, the first-run
// consent answer saved it, and every later open was English.
const language = startupLanguage(settingsDataLocal.language, readUiLanguage());

export const initialState: SettingsData = {
  ...defaultSettings,
  ...settingsDataLocal,
  // KAN-731. Guarded: a theme this build does not know gets the default.
  theme: asTheme(settingsDataLocal.theme),
  language,
  // KAN-321 O1a. Guarded rather than spread straight through: settingsDataLocal
  // is unvalidated (asPartialSettings checks only "is an object"), so a
  // hand-edited or corrupted value must not survive into the grid.
  openNowWidth: asPaneWidth(settingsDataLocal.openNowWidth),
  // KAN-687. Guarded the same way.
  listWidth: asPaneWidth(settingsDataLocal.listWidth),
  // KAN-932. Guarded: settingsDataLocal is unvalidated.
  toolbarIcon: asToolbarIcon(settingsDataLocal.toolbarIcon),
  // KAN-459. Guarded: settingsDataLocal is unvalidated.
  pinTabKeeperInNewWindows: asFlag(settingsDataLocal.pinTabKeeperInNewWindows),
  // KAN-808. Guarded, and off beside a folded saved session: one fold at a time.
  foldOpenNowInTabView:
    asFlag(settingsDataLocal.foldOpenNowInTabView) &&
    !(
      settingsDataLocal.foldSavedSessionInTabView ??
      defaultSettings.foldSavedSessionInTabView
    ),
  // KAN-587. Guarded: an unknown hourCycle would throw in every row's render.
  // KAN-954. A first run starts on its language's clock; saved settings without one keep 12-hour.
  timeFormat: isFirstRun
    ? USUAL_CLOCK[language]
    : asTimeFormat(settingsDataLocal.timeFormat),
  // KAN-635. Guarded: settingsDataLocal is unvalidated.
  defaultSaveScope: asDefaultSaveScope(settingsDataLocal.defaultSaveScope),
  // KAN-859. Guarded: settingsDataLocal is unvalidated.
  copyLinksLayout: asCopyLinksLayout(settingsDataLocal.copyLinksLayout),
  // KAN-892. Guarded: settingsDataLocal is unvalidated.
  openSavedWindowsIn: asOpenSavedWindowsIn(
    settingsDataLocal.openSavedWindowsIn
  ),
  // KAN-906. Guarded: settingsDataLocal is unvalidated.
  skipDuplicateTabs: asFlag(settingsDataLocal.skipDuplicateTabs),
  // KAN-910. Guarded like skipDuplicateTabs.
  skipTabsAlreadyOpen: asFlag(settingsDataLocal.skipTabsAlreadyOpen),
  // KAN-653. Guarded: an older build never wrote these.
  pendingReviewAsk: readPendingAsk(settingsDataLocal.pendingReviewAsk),
  isTimeAskDone: asFlag(settingsDataLocal.isTimeAskDone),
  // KAN-1047. Guarded: an older build never wrote it.
  unansweredReviewCard: readUnansweredCard(
    settingsDataLocal.unansweredReviewCard
  ),
  // KAN-1044. Guarded: an older build never wrote it.
  lastLandedReview: readLandedReview(settingsDataLocal.lastLandedReview),
  // KAN-759. Guarded: an older build never wrote these.
  cloudConsentGrantedAt: asConsentTime(settingsDataLocal.cloudConsentGrantedAt),
  // KAN-1045. Guarded: an older build never wrote it.
  reviewAskPausedAt: asEpochMsOrBlank(settingsDataLocal.reviewAskPausedAt),
  cloudDeletedElsewhere: asCloudDeletedElsewhere(
    settingsDataLocal.cloudDeletedElsewhere
  ),
  // KAN-1095. Guarded: settingsDataLocal is unvalidated.
  sessionSort: asSessionSort(settingsDataLocal.sessionSort),
  // KAN-7. Guarded like openNowWidth: settingsDataLocal is unvalidated.
  ...guardOnboarding(settingsDataLocal, ONBOARDING_DEFAULTS),
  // KAN-731. Applied by here: moved above, already applied, or nothing to move.
  isChalkCharcoalMoveApplied: true,
};
// KAN-661. What this page loaded is what its saves merge against.
noteStoredSettingsSeen(initialState);

export const settingsDataStateSlice = createSlice({
  name: 'settingsDataState',
  initialState,
  reducers: {
    setTheme: (state, action: PayloadAction<Theme>) => {
      state.theme = action.payload;

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    setLanguage: (state, action: PayloadAction<Language>) => {
      state.language = action.payload;

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    // KAN-259. Only the existing and enable dialogs grant; each caller sets Auto Sync, as one sync asked is not a setting.
    // KAN-759. A yes starts afresh: the first sync after it may upload into
    // an empty cloud, and a deleted-elsewhere record is answered.
    grantCloudConsent: (state) => {
      state.cloudConsent = 'granted';
      state.cloudConsentGrantedAt = Date.now();
      state.cloudDeletedElsewhere = null;
      saveLocalSettings(state);
    },

    markCloudDeletedElsewhere: (
      state,
      action: PayloadAction<CloudDeletedElsewhere>
    ) => {
      state.cloudDeletedElsewhere = action.payload;
      saveLocalSettings(state);
    },

    declineCloudConsent: (state) => {
      state.cloudConsent = 'declined';
      state.isAutoSync = false;
      saveLocalSettings(state);
    },

    // A set, not a toggle: callers name the state it must land on.
    setAutoSync: (state, action: PayloadAction<boolean>) => {
      state.isAutoSync = action.payload;

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    toggleAutoSync: (state) => {
      state.isAutoSync = !state.isAutoSync;

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    setExtensionInstalledTime: (state) => {
      state.extensionInstalledTime = Date.now();

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    setSkippedUserReviewOnce: (state) => {
      state.isSkippedUserReviewOnce = true;

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    // KAN-1045. Rate Tab Keeper, on the card or on About: rated, and no asks for six months.
    setUserRatedAndReviewed: (state) => {
      state.isUserRatedAndReviewed = true;
      state.reviewAskPausedAt = Date.now();

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    // KAN-1045. The card's No thanks: no asks for six months.
    pauseReviewAsks: (state) => {
      state.reviewAskPausedAt = Date.now();
      saveLocalSettings(state);
    },

    /**
     * Record that the extension just did something worth being asked about.
     *
     * Deliberately last-write-wins on a single timestamp rather than a count:
     * the prompt only ever asks "has anything happened since I last asked",
     * so a tally would be state nothing reads.
     */
    // KAN-255. Stamped by the sync thunk on the success path only; a failed
    // or refused sync leaves the last true time standing.
    recordSyncedNow: (state) => {
      state.lastSyncedTime = Date.now();
      saveLocalSettings(state);
    },

    // KAN-573. After Delete cloud data: nothing is in the cloud, so no time to show.
    forgetLastSync: (state) => {
      state.lastSyncedTime = '';
      saveLocalSettings(state);
    },

    // For tests and seeds; the app stamps through recordSyncedNow.
    setLastSyncedTime: (state, action: PayloadAction<number | ''>) => {
      state.lastSyncedTime = action.payload;
      saveLocalSettings(state);
    },

    // KAN-653. Written by a moment, cleared when the card shows.
    setPendingReviewAsk: (
      state,
      action: PayloadAction<PendingReviewAsk | null>
    ) => {
      state.pendingReviewAsk = action.payload;
      saveLocalSettings(state);
    },

    // KAN-1047. Written at each showing, cleared by any press on the card.
    setUnansweredReviewCard: (
      state,
      action: PayloadAction<UnansweredReviewCard | null>
    ) => {
      state.unansweredReviewCard = action.payload;
      saveLocalSettings(state);
    },

    setLastLandedReview: (state, action: PayloadAction<number>) => {
      state.lastLandedReview = action.payload;
      saveLocalSettings(state);
    },

    markTimeAskDone: (state) => {
      state.isTimeAskDone = true;
      saveLocalSettings(state);
    },

    updateLastReviewRequestTime: (state) => {
      state.lastReviewRequestTime = Date.now();

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    setNeverAskAgainForTabGroups: (state) => {
      state.isNeverAskAgainForTabGroups = true;

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    setExportLayout: (state, action: PayloadAction<ExportLayout>) => {
      state.exportLayout = action.payload;

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    setSessionDateBasis: (state, action: PayloadAction<SessionDateBasis>) => {
      state.sessionDateBasis = action.payload;

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    // KAN-1095. The rows show the created date only under Date created (KAN-144).
    setSessionSort: (state, action: PayloadAction<SessionSort>) => {
      state.sessionSort = action.payload;
      state.sessionDateBasis =
        action.payload === 'created' ? 'created' : 'edited';
      saveLocalSettings(state);
    },

    setTimeFormat: (state, action: PayloadAction<TimeFormat>) => {
      state.timeFormat = action.payload;
      saveLocalSettings(state);
    },

    // KAN-280 O5. The fold button's choice, and nothing else's. KAN-808:
    // folding the saved session shows Open now.
    setFoldSavedSessionInTabView: (state, action: PayloadAction<boolean>) => {
      state.foldSavedSessionInTabView = action.payload;
      if (action.payload) state.foldOpenNowInTabView = false;

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    // KAN-808. The saved session's title-line button: folding Open now shows the saved session.
    setFoldOpenNowInTabView: (state, action: PayloadAction<boolean>) => {
      state.foldOpenNowInTabView = action.payload;
      if (action.payload) state.foldSavedSessionInTabView = false;
      saveLocalSettings(state);
    },

    setPinTabKeeperInNewWindows: (state, action: PayloadAction<boolean>) => {
      state.pinTabKeeperInNewWindows = action.payload;
      saveLocalSettings(state);
    },

    setDefaultSaveScope: (state, action: PayloadAction<CaptureScope>) => {
      state.defaultSaveScope = action.payload;
      saveLocalSettings(state);
    },

    setCopyLinksLayout: (state, action: PayloadAction<CopyLinksLayout>) => {
      state.copyLinksLayout = action.payload;
      saveLocalSettings(state);
    },

    setOpenSavedWindowsIn: (
      state,
      action: PayloadAction<OpenSavedWindowsIn>
    ) => {
      state.openSavedWindowsIn = action.payload;
      saveLocalSettings(state);
    },

    setSkipDuplicateTabs: (state, action: PayloadAction<boolean>) => {
      state.skipDuplicateTabs = action.payload;
      saveLocalSettings(state);
    },

    setSkipTabsAlreadyOpen: (state, action: PayloadAction<boolean>) => {
      state.skipTabsAlreadyOpen = action.payload;
      saveLocalSettings(state);
    },

    // KAN-321 O1a. The grip's release, an arrow key, or a double-click (null).
    setOpenNowWidth: (state, action: PayloadAction<number | null>) => {
      state.openNowWidth = action.payload;

      // Save updated state to localStorage
      saveLocalSettings(state);
    },

    // KAN-687. The list grip's release, an arrow key, or a double-click (null).
    setListWidth: (state, action: PayloadAction<number | null>) => {
      state.listWidth = action.payload;
      saveLocalSettings(state);
    },

    // KAN-7. Only from 'none': a finished setup never restarts.
    beginSetup: (state) => {
      if (state.setupState !== 'none') return;
      state.setupState = 'pending';
      saveLocalSettings(state);
    },

    finishSetup: (state) => {
      state.setupState = 'done';
      saveLocalSettings(state);
    },

    // Run setup again: pending from any state, where beginSetup only starts it.
    restartSetup: (state) => {
      state.setupState = 'pending';
      saveLocalSettings(state);
    },

    dismissPinGuide: (state) => {
      state.isPinGuideDismissed = true;
      saveLocalSettings(state);
    },

    // Every full-view open dispatches this; only the first writes.
    markFullViewOpened: (state) => {
      if (state.hasOpenedFullView) return;
      state.hasOpenedFullView = true;
      saveLocalSettings(state);
    },

    // ⤢ dispatches this on every press; only the first writes.
    markFullViewCalloutSeen: (state) => {
      if (state.isFullViewCalloutSeen) return;
      state.isFullViewCalloutSeen = true;
      saveLocalSettings(state);
    },

    // Every answer dispatches this; only the first writes.
    markClosesThisTabCardAnswered: (state) => {
      if (state.isClosesThisTabCardAnswered) return;
      state.isClosesThisTabCardAnswered = true;
      saveLocalSettings(state);
    },

    // Dispatched while the list holds a session of the user's that no import made; only the first writes.
    markHadSavedSession: (state) => {
      if (state.hasHadSavedSession && !state.hasHadOnlyImportedSessions) return;
      state.hasHadSavedSession = true;
      state.hasHadOnlyImportedSessions = false;
      saveLocalSettings(state);
    },

    // KAN-862. An import fills the list too, but leaves the first-save pop for the user's own save (R14).
    markHadImportedSession: (state) => {
      if (state.hasHadSavedSession) return;
      state.hasHadSavedSession = true;
      state.hasHadOnlyImportedSessions = true;
      saveLocalSettings(state);
    },

    // KAN-862. An import's new sessions, kept so the tour can leave them out.
    noteImportedSessions: (state, action: PayloadAction<string[]>) => {
      const fresh = action.payload.filter(
        (id) => !state.importedSessionIds.includes(id)
      );
      if (fresh.length === 0) return;
      state.importedSessionIds.push(...fresh);
      saveLocalSettings(state);
    },

    // KAN-862 (11-16). What an import's sessions cover: none of it can be imported again here while they are saved (R25).
    noteImportedBookmarks: (
      state,
      action: PayloadAction<
        { sessionId: string; bookmarks: BookmarkIdentity[] }[]
      >
    ) => {
      const known = new Set(state.importedBookmarks.map((e) => e.sessionId));
      const fresh = action.payload.filter((e) => !known.has(e.sessionId));
      if (fresh.length === 0) return;
      state.importedBookmarks.push(...fresh);
      saveLocalSettings(state);
    },

    // Every Save as PDF… press dispatches this; it writes up to the second press.
    markPressedSaveAsPdf: (state) => {
      if (state.saveAsPdfPresses >= SAVE_PDF_POINTER_PRESSES) return;
      state.saveAsPdfPresses += 1;
      saveLocalSettings(state);
    },

    // KAN-879. As the ending card opens in that view; only the first writes.
    markEndingSeen: (state, action: PayloadAction<RunView>) => {
      if (action.payload === 'full') {
        if (state.isFullViewEndingSeen) return;
        state.isFullViewEndingSeen = true;
      } else {
        if (state.isPopupEndingSeen) return;
        state.isPopupEndingSeen = true;
      }
      saveLocalSettings(state);
    },

    setDefaultView: (state, action: PayloadAction<DefaultView>) => {
      state.defaultView = action.payload;
      saveLocalSettings(state);
    },

    setToolbarIcon: (state, action: PayloadAction<ToolbarIcon>) => {
      state.toolbarIcon = action.payload;
      saveLocalSettings(state);
    },

    // Every start writes a new record, replacing any other.
    recordFirstRun: (state, action: PayloadAction<FirstRun>) => {
      state.firstRun = action.payload;
      saveLocalSettings(state);
    },

    // Both ways: Next, Back and actions move it; only a start writes step 0.
    setFirstRunStep: (state, action: PayloadAction<RunStep>) => {
      const run = state.firstRun;
      if (run === null || run.ended !== null || action.payload === 0) return;
      const step = asRunStep(run.view, action.payload);
      if (step === null || step === run.step) return;
      run.step = step;
      run.welcomeShows = null;
      saveLocalSettings(state);
    },

    setFirstRunSession: (state, action: PayloadAction<string>) => {
      const run = state.firstRun;
      if (run === null || run.ended !== null) return;
      run.sessionId = action.payload;
      run.isSessionNameTyped = false;
      saveLocalSettings(state);
    },

    // KAN-879. Only a save sets it; any other session for the run clears it.
    setFirstRunSessionNameTyped: (state, action: PayloadAction<boolean>) => {
      const run = state.firstRun;
      if (run === null || run.ended !== null) return;
      run.isSessionNameTyped = action.payload;
      saveLocalSettings(state);
    },

    // Q7. One more opening of the welcome, up to the most it shows.
    countWelcomeShow: (state) => {
      const run = state.firstRun;
      if (run === null || run.ended !== null || run.welcomeShows === null) {
        return;
      }
      const next = nextWelcomeShows(run.welcomeShows);
      if (next === null) return;
      run.welcomeShows = next;
      saveLocalSettings(state);
    },

    endFirstRun: (state, action: PayloadAction<RunEnding>) => {
      const run = state.firstRun;
      if (run === null || run.ended !== null) return;
      run.ended = action.payload;
      saveLocalSettings(state);
    },

    markWhatsNew2Seen: (state) => {
      if (state.isWhatsNew2Seen) return;
      state.isWhatsNew2Seen = true;
      saveLocalSettings(state);
    },

    replaceState: (state, action: PayloadAction<typeof state>) => {
      // Save updated state to localStorage
      saveLocalSettings(state);

      return action.payload;
    },

    // KAN-279 D9. Another page wrote this; localStorage already holds it.
    // Unlike every other reducer here it never writes back -- a write here
    // would fire a storage event in the other page and the two would echo
    // forever.
    hydrateSettingsFromOtherPage: (
      _state,
      action: PayloadAction<SettingsData>
    ) => action.payload,
  },
});

export const {
  setTheme,
  setLanguage,
  toggleAutoSync,
  setAutoSync,
  grantCloudConsent,
  markCloudDeletedElsewhere,
  declineCloudConsent,
  pauseReviewAsks,
  setUserRatedAndReviewed,
  setSkippedUserReviewOnce,
  setExtensionInstalledTime,
  updateLastReviewRequestTime,
  setPendingReviewAsk,
  setUnansweredReviewCard,
  markTimeAskDone,
  setLastLandedReview,
  recordSyncedNow,
  setLastSyncedTime,
  forgetLastSync,
  setNeverAskAgainForTabGroups,
  setSessionDateBasis,
  setSessionSort,
  setTimeFormat,
  setExportLayout,
  setFoldSavedSessionInTabView,
  setFoldOpenNowInTabView,
  setOpenNowWidth,
  setListWidth,
  setPinTabKeeperInNewWindows,
  setDefaultSaveScope,
  setCopyLinksLayout,
  setOpenSavedWindowsIn,
  setSkipDuplicateTabs,
  setSkipTabsAlreadyOpen,
  beginSetup,
  finishSetup,
  restartSetup,
  dismissPinGuide,
  markFullViewOpened,
  markFullViewCalloutSeen,
  markEndingSeen,
  markClosesThisTabCardAnswered,
  markHadSavedSession,
  markHadImportedSession,
  noteImportedSessions,
  noteImportedBookmarks,
  markPressedSaveAsPdf,
  setDefaultView,
  setToolbarIcon,
  recordFirstRun,
  setFirstRunStep,
  setFirstRunSession,
  setFirstRunSessionNameTyped,
  countWelcomeShow,
  endFirstRun,
  markWhatsNew2Seen,
  hydrateSettingsFromOtherPage,
} = settingsDataStateSlice.actions;

export default settingsDataStateSlice.reducer;

/**
 * Whether this device may sync right now (KAN-259): the user said yes, and
 * has not since turned Auto Sync off. Every sync starter reads this, never
 * `isAutoSync` alone.
 */
export const cloudSyncAllowed = (settings: SettingsData): boolean =>
  settings.isAutoSync && settings.cloudConsent === 'granted';

// KAN-906. Whether a save leaves out pages the session already has.
export const selectSkipsDuplicateTabs = (state: RootState): boolean =>
  state.settingsDataState.skipDuplicateTabs;

// KAN-910. Whether opening or dropping saved tabs into an open window leaves out pages it has.
export const selectSkipsTabsAlreadyOpen = (state: RootState): boolean =>
  state.settingsDataState.skipTabsAlreadyOpen;

/**
 * Whether the tab view's own periodic/on-focus cloud read (KAN-279 D11) may
 * fire right now. Mirrors App's startup-sync condition --
 * `isSignedIn && isFirebaseAuthed && userId && cloudSyncAllowed(settings)`,
 * see App.tsx's sync effect -- including App's own truthiness check on
 * `userId` (`string | null`), not merely `!== null`: an empty string would
 * pass a null-check but fail App's `&&`, and this must refuse exactly when
 * App's effect would. Deliberately NOT drainQueuedSync's gate
 * (customMiddleware.ts), which is consent alone. A timed read is a sync
 * nobody asked for, and syncStateWithFirestore also uploads local edits, so
 * with Auto Sync off (consent granted or not) the tab must never sync on its
 * own. Do not "unify" this with drainQueuedSync's gate: they read different
 * things on purpose.
 */
export const timedCloudReadAllowed = (state: RootState): boolean =>
  state.globalState.isSignedIn &&
  state.globalState.isFirebaseAuthed &&
  !!state.globalState.userId &&
  cloudSyncAllowed(state.settingsDataState);

// KAN-759. Whether a sync has landed since this device's last yes: if so, the
// cloud copy existed after it, and finding none means another device deleted
// it. A device that predates the stamp counts any landed sync.
export function hasSyncedSinceConsent(
  settings: Pick<SettingsData, 'lastSyncedTime' | 'cloudConsentGrantedAt'>
): boolean {
  const { lastSyncedTime, cloudConsentGrantedAt } = settings;
  if (lastSyncedTime === '') return false;
  return (
    cloudConsentGrantedAt === '' || lastSyncedTime >= cloudConsentGrantedAt
  );
}
