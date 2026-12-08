import { SettingsCategory } from '../../redux/slices/settingsCategoryStateSlice';

export type Version = `${number}.${number}.${number}`;

export interface EntryText {
  titleKey: string;
  bodyKey: string;
}

export interface WhatsNewEntry extends EntryText {
  settingsPage?: SettingsCategory;
  // No review ask after a What's new that shows this entry; set where an entry changes a default.
  holdsReviewAsk: boolean;
  // KAN-1101. Shown instead while Chrome has left either view key unset, so no key is named that does nothing.
  ifViewKeyUnset?: EntryText;
}

interface ReleaseBody {
  fixesOnly?: true;
  entries: readonly [WhatsNewEntry, ...WhatsNewEntry[]];
}

// 'next' reads as the installed version, never later than `ships`: a cut that forgets the rename shows it once.
export type WhatsNewRelease =
  | (ReleaseBody & { version: 'next'; ships: Version })
  | (ReleaseBody & { version: Version });

/** KAN-861: the main changes per release, newest first. The release PR renames 'next' to the manifest's version. */
export const WHATS_NEW: readonly WhatsNewRelease[] = [
  {
    version: '2.7.0',
    entries: [
      {
        // KAN-1025. The toolbar action's key is gone: a default changed, but asks follow anyway (his 12-08 call).
        titleKey: 'WhatsNewViewKeysTitle',
        bodyKey: 'WhatsNewViewKeysBody',
        settingsPage: SettingsCategory.QUICK_ACCESS,
        holdsReviewAsk: false,
        ifViewKeyUnset: {
          titleKey: 'WhatsNewViewKeysUnsetTitle',
          bodyKey: 'WhatsNewViewKeysUnsetBody',
        },
      },
      {
        // KAN-1095.
        titleKey: 'WhatsNewLiveSortTitle',
        bodyKey: 'WhatsNewLiveSortBody',
        holdsReviewAsk: false,
      },
      {
        // KAN-1062, KAN-1064.
        titleKey: 'WhatsNewCopyDragTitle',
        bodyKey: 'WhatsNewCopyDragBody',
        holdsReviewAsk: false,
      },
      {
        // KAN-1066.
        titleKey: 'WhatsNewShortcutsTitle',
        bodyKey: 'WhatsNewShortcutsBody',
        settingsPage: SettingsCategory.SHORTCUTS,
        holdsReviewAsk: false,
      },
    ],
  },
  {
    version: '2.5.0',
    entries: [
      {
        titleKey: 'WhatsNewImportBookmarksTitle',
        bodyKey: 'WhatsNewImportBookmarksBody',
        settingsPage: SettingsCategory.IMPORT,
        holdsReviewAsk: false,
      },
      {
        titleKey: 'WhatsNewFoldGroupTitle',
        bodyKey: 'WhatsNewFoldGroupBody',
        holdsReviewAsk: false,
      },
    ],
  },
  {
    version: '2.4.0',
    entries: [
      {
        titleKey: 'WhatsNewSplitViewTitle',
        bodyKey: 'WhatsNewSplitViewBody',
        holdsReviewAsk: false,
      },
      {
        titleKey: 'WhatsNewLiveNewWindowTitle',
        bodyKey: 'WhatsNewLiveNewWindowBody',
        holdsReviewAsk: false,
      },
      {
        titleKey: 'WhatsNewUndoDropTitle',
        bodyKey: 'WhatsNewUndoDropBody',
        holdsReviewAsk: false,
      },
    ],
  },
  {
    version: '2.3.0',
    entries: [
      {
        titleKey: 'WhatsNewToolbarIconTitle',
        bodyKey: 'WhatsNewToolbarIconBody',
        settingsPage: SettingsCategory.DISPLAY,
        holdsReviewAsk: false,
      },
      {
        titleKey: 'WhatsNewGroupColorTitle',
        bodyKey: 'WhatsNewGroupColorBody',
        holdsReviewAsk: false,
      },
      {
        titleKey: 'WhatsNewOpenNewWindowTitle',
        bodyKey: 'WhatsNewOpenNewWindowBody',
        holdsReviewAsk: false,
      },
    ],
  },
  {
    version: '2.2.0',
    entries: [
      {
        titleKey: 'WhatsNewOpenInThisWindowTitle',
        bodyKey: 'WhatsNewOpenInThisWindowBody',
        settingsPage: SettingsCategory.SESSIONS,
        holdsReviewAsk: false,
      },
      {
        titleKey: 'WhatsNewSkipTabsTitle',
        bodyKey: 'WhatsNewSkipTabsBody',
        settingsPage: SettingsCategory.SESSIONS,
        holdsReviewAsk: false,
      },
      {
        titleKey: 'WhatsNewSwitchToOpenTabTitle',
        bodyKey: 'WhatsNewSwitchToOpenTabBody',
        holdsReviewAsk: true,
      },
    ],
  },
  {
    version: '2.1.0',
    entries: [
      {
        titleKey: 'WhatsNewCopyLinksTitle',
        bodyKey: 'WhatsNewCopyLinksBody',
        settingsPage: SettingsCategory.SESSIONS,
        holdsReviewAsk: true,
      },
      {
        titleKey: 'WhatsNewReplaceWindowTitle',
        bodyKey: 'WhatsNewReplaceWindowBody',
        holdsReviewAsk: false,
      },
      {
        titleKey: 'WhatsNewOpenDuplicatesTitle',
        bodyKey: 'WhatsNewOpenDuplicatesBody',
        holdsReviewAsk: false,
      },
    ],
  },
];
