import { Fragment, useEffect, useId, useRef, useState } from 'react';

import { useDispatch, useSelector } from 'react-redux';

import { css } from '@emotion/react';

import Button from '../../common/Button';
import DeleteCloudDataButton from './DeleteCloudDataButton';
import { focusRingOutsideCss } from '../../common/focusRing';
import { RecentlyDeleted } from './RecentlyDeleted';
import ClickableTabKeeperMark from '../../common/ClickableTabKeeperMark';
import HelpSettings from './HelpSettings';
import { ShortcutsPage } from './shortcuts/ShortcutsPage';
import { pickTheme } from './pickMotion';
import { useCheckPop } from './useCheckPop';
import { useEndRoom } from './useEndRoom';
import ThemeSwatch from './ThemeSwatch';
import ToolbarIconTiles from './ToolbarIconTiles';
import { chromeLanguageOrder } from './languageOptions';
import { pressedCellStyle } from '../../common/pressedCellStyle';
import { slidingPairColors } from '../../common/slidingPairColors';
import { themeChoices } from './themeChoices';
import { NormalLabel } from '../../common/Label';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { AppDispatch, RootState } from '../../../redux/store';
import { chooseLanguage } from '../../../redux/languageChoice';
import {
  importButtonFocused,
  openCloudConsentModal,
} from '../../../redux/slices/globalStateSlice';
import {
  setCopyLinksLayout,
  setOpenSavedWindowsIn,
  setSkipDuplicateTabs,
  setSkipTabsAlreadyOpen,
  setTheme,
  setPinTabKeeperInNewWindows,
  setTimeFormat,
  setUserRatedAndReviewed,
  toggleAutoSync,
} from '../../../redux/slices/settingsDataStateSlice';
import {
  APP_CHROME_WEBSTORE_LINK,
  APP_VERSION,
  PRIVACY_POLICY_LINK,
} from '../../../utils/constants/common';
import { feedbackMailLink } from '../../../utils/functions/feedbackMail';
import { SettingsCategoryContainer } from '../leftpane/SettingsCategoryContainer';
import { loadBackupFile, saveBackupFile } from '../../../redux/backupFile';
import { importBookmarksFromSettings } from '../../../redux/startBookmarkImport';
import { requestTabView } from '../../../utils/functions/popOut';
import { isTabView } from '../../../utils/functions/viewMode';
import {
  removeTabGroupsPermission,
  requestTabGroupsPermission,
} from '../../../utils/functions/permissions';
import {
  SettingsCategory,
  selectCategory,
} from '../../../redux/slices/settingsCategoryStateSlice';
import SyncStatus from './Account/SyncStatus';
import SlidingPair from '../../common/SlidingPair';
import DefaultSaveChoice from './DefaultSaveChoice';
import DefaultViewCards from '../../common/DefaultViewCards';
import { SETTINGS_PAIR_METRICS } from '../../common/slidingPairMetrics';
import { useTranslation } from 'react-i18next';
import { corners, trackClearOfCorners } from '../../../styles/corners';
import { CONTROL, ICON, RADIUS, TYPE } from '../../../styles/scale';
import {
  openShortcutsBeside,
  useCommandShortcuts,
} from '../../../hooks/useCommandShortcuts';
import { ShortcutList } from '../../common/ShortcutList';
import { defaultViewKeyLabel } from '../../../utils/functions/defaultViewKeyLabel';
import { useFontFamily } from '../../../hooks/useFontFamily';
import { sectionInsetCss } from './sectionInset';

// The theme picker's swatches live in ThemeSwatch (KAN-237), which also carries
// the KAN-88/KAN-95 marker rule and its reasoning.

// Sections after the first on a pane sit 32px apart (KAN-241, KAN-253); the
// first keeps 20px from the pane top. Written on each section rather than as a
// constant so a section reads as a unit; the settingsRail test holds them to it.

const SettingsDetailsContainer: React.FC = () => {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();

  // The settings secondary style: a help line 8px under its control, capped at a reading width.
  const helpLineStyle = css`
    margin: 8px 0 0;
    max-width: 36rem;
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.SECONDARY};
    line-height: 1.45;
    color: ${COLORS.LABEL_L1_COLOR};
  `;
  const pinTabKeeperHelpId = useId();
  const defaultViewHelpId = useId();
  const toolbarIconHelpId = useId();
  const defaultSaveHelpId = useId();
  const copyLinksHelpId = useId();
  const openSavedWindowsHelpId = useId();
  const autoSyncHelpId = useId();
  const backupHelpId = useId();
  const importHelpId = useId();
  const cloudDataHelpId = useId();
  const saveTabGroupsHelpId = useId();
  const skipDuplicateTabsHelpId = useId();
  const skipTabsAlreadyOpenHelpId = useId();
  const shortcuts = useCommandShortcuts();
  const { i18n } = useTranslation();
  const { t } = useTranslation();

  const dispatch: AppDispatch = useDispatch();
  const importButtonBox = useRef<HTMLDivElement>(null);
  const isImportFocusRequested = useSelector(
    (state: RootState) => state.globalState.isImportButtonFocusRequested
  );
  const selectedCategory = useSelector(
    (state: RootState) =>
      state.settingsCategoryState.find((c) => c.isSelected)?.name
  );
  // KAN-862. One-shot: kept until the Import pane has rendered the button to focus.
  useEffect(() => {
    if (!isImportFocusRequested) return;
    const button = importButtonBox.current?.querySelector('button');
    if (!button) return;
    button.focus();
    dispatch(importButtonFocused());
  }, [isImportFocusRequested, selectedCategory, dispatch]);

  // Chrome's language doesn't change while the page is open.
  const [languageCells] = useState(chromeLanguageOrder);
  const pressed = slidingPairColors(COLORS);

  const settingsCategoryList = useSelector(
    (state: RootState) => state.settingsCategoryState
  );

  const settingsData = useSelector(
    (state: RootState) => state.settingsDataState
  );
  // KAN-1031. A language pick pops the new cell's check in.
  const languageCellsRef = useRef<HTMLDivElement>(null);
  useCheckPop(languageCellsRef, settingsData.language);
  const paneRef = useRef<HTMLDivElement>(null);

  const hasTabGroups = useSelector(
    (state: RootState) => state.globalState.hasTabGroupsPermission
  );

  const containerStyle = css`
    display: flex;
    flex-direction: column;
    padding: 8px;
    /* KAN-1065. A page that scrolls ends as it starts: this 8px plus its 20px top margin. */
    &[data-end-room] > * {
      margin-bottom: 20px;
    }
    flex-grow: 1;
    margin-top: 8px;
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    ${corners(RADIUS.PANEL)}
    /* Contain this pane's content. Several settings rows are still laid out at
       fixed pixel widths, so without this they push the whole popup wide
       instead of scrolling within the pane. */
    overflow: auto;
    /* KAN-802. Room for the scrollbar kept free, so a long page's bar never narrows the pane under you. */
    scrollbar-gutter: stable;
    /* KAN-888. This box is the panel: its bar meets both of its corners. */
    ${trackClearOfCorners(RADIUS.PANEL, ['top', 'bottom'])}
    min-width: 0;
    user-select: none;
  `;

  const selectedSettingsCategory: SettingsCategoryContainer =
    settingsCategoryList.filter((settings) => settings.isSelected)[0];
  useEndRoom(paneRef, selectedSettingsCategory?.name);

  if (!selectedSettingsCategory) {
    return null;
  }

  // KAN-290. Only the flag. App's sync effect depends on syncAllowed
  // (consent AND Auto Sync), so turning Auto Sync on already starts the
  // sign-in there and syncs once isFirebaseAuthed flips -- including for a
  // user who declined and said yes from Settings, who has never contacted
  // Firebase until now. This used to ALSO start the sign-in and a sync in the
  // same tick: the read beat the sign-in, the rules refused it, and the card
  // said "Last sync failed" for a moment on a working connection.
  const handleToggleAutoSync = () => {
    dispatch(toggleAutoSync());
  };

  // Fire-and-forget on purpose -- see requestTabGroupsPermission. The button's
  // label is driven by hasTabGroupsPermission from the store, which is
  // refreshed by the change listener or by the next popup open, so the UI
  // catches up even when this popup is destroyed by the native prompt.
  const handleToggleTabGroups = () => {
    if (hasTabGroups) {
      removeTabGroupsPermission();
    } else {
      requestTabGroupsPermission();
    }
  };

  // KAN-579. A native file picker takes the focus, and Chrome closes a popup
  // that loses it -- Cancel or Esc there closed the popup. So the popup asks the
  // full view (requestTabView), which opens on this pane and does the file step.
  const handleExportJSON = () => {
    if (isTabView()) dispatch(saveBackupFile());
    else void requestTabView('saveBackup');
  };

  const handleImportJSON = () => {
    if (isTabView()) dispatch(loadBackupFile(i18n));
    else void requestTabView('loadBackup');
  };

  let settingsOptionsDiv;
  if (selectedSettingsCategory.name === SettingsCategory.DISPLAY) {
    settingsOptionsDiv = (
      <div
        css={css`
          display: flex;
          flex-direction: column;
          justify-content: flex-start;
          align-items: center;
        `}
      >
        {/* Theme Section */}
        <div
          data-settings-section
          css={css`
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 20px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Themes')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>

          <div
            css={css`
              display: grid;
              grid-template-columns: repeat(4, max-content);
              justify-content: flex-start;
              align-items: center;
              /* KAN-247. 14, not 16: in ja two katakana captions are wider
                 than their tiles; the grid replaced the one-row ceiling. */
              gap: 14px;
              max-width: 100%;
              margin-top: 8px;
            `}
          >
            {themeChoices(t).map(([theme, palette, name]) => (
              <ThemeSwatch
                key={theme}
                palette={palette}
                name={name}
                isActive={settingsData.theme === theme}
                onSelect={() => pickTheme(() => dispatch(setTheme(theme)))}
              />
            ))}
          </div>
        </div>

        {/* KAN-932. The icon in Chrome's toolbar. */}
        <div
          data-settings-section
          css={css`
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <NormalLabel
            value={t('Toolbar icon')}
            size={TYPE.BODY}
            color={COLORS.LABEL_L1_COLOR}
          />
          <div
            role="group"
            aria-label={t('Toolbar icon')}
            css={css`
              display: grid;
              grid-template-columns: repeat(2, max-content);
              gap: 14px;
              margin-top: 8px;
            `}
          >
            <ToolbarIconTiles describedBy={toolbarIconHelpId} />
          </div>
          <p id={toolbarIconHelpId} css={helpLineStyle}>
            {t('ToolbarIconHelp')}
          </p>
        </div>

        {/* KAN-587. 12-hour unless picked; every time in the app follows it. */}
        <div
          data-settings-section
          css={css`
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <NormalLabel
            value={t('Time format')}
            size={TYPE.BODY}
            color={COLORS.LABEL_L1_COLOR}
          />
          <div
            css={css`
              margin-top: 8px;
            `}
          >
            <SlidingPair
              label={t('Time format')}
              options={[
                { value: 'h12', label: t('12-hour') },
                { value: 'h23', label: t('24-hour') },
              ]}
              value={settingsData.timeFormat}
              onChange={(next) => dispatch(setTimeFormat(next))}
              metrics={SETTINGS_PAIR_METRICS}
            />
          </div>
        </div>
      </div>
    );
  } else if (selectedSettingsCategory.name === SettingsCategory.SYNC) {
    settingsOptionsDiv = (
      <div
        css={css`
          display: flex;
          flex-direction: column;
          justify-content: flex-start;
          align-items: center;
        `}
      >
        {/* Auto Sync */}
        <div
          data-settings-section
          css={css`
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 20px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Auto Sync')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>

          <div
            css={css`
              margin-top: 8px;
            `}
          >
            {/* KAN-248. Was one Button whose whole text was its value ("On"),
                which read as either the state or the action. The pair shows
                both sides with the pressed one marked. KAN-88's concern -- the
                name must say which setting -- is met by the group's name;
                each side's name is its own word, so Label in Name holds. */}
            <SlidingPair
              label={t('Auto Sync')}
              options={[
                { value: 'on', label: t('On') },
                { value: 'off', label: t('Off') },
              ]}
              value={settingsData.isAutoSync ? 'on' : 'off'}
              onChange={(next) => {
                // KAN-259. Turning it on without consent asks the cloud
                // question instead: the answer sets the flag. Off is off.
                if (next === 'on' && settingsData.cloudConsent !== 'granted') {
                  dispatch(
                    openCloudConsentModal({
                      variant: 'enable',
                      then: 'autoSync',
                    })
                  );
                  return;
                }
                if ((next === 'on') !== settingsData.isAutoSync) {
                  handleToggleAutoSync();
                }
              }}
              metrics={SETTINGS_PAIR_METRICS}
              describedBy={autoSyncHelpId}
            />
          </div>
          {/* KAN-860. Sync off is the Sync status line's to explain. */}
          <p id={autoSyncHelpId} css={helpLineStyle}>
            {t(
              'Syncs your sessions across your Chrome devices. Settings stay separate on each device.'
            )}
          </p>
        </div>

        {/* Sync Status */}
        <div
          data-settings-section
          css={css`
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Sync Status')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>
          <SyncStatus />
        </div>

        {/* Backup. KAN-251: the buttons name what they do to SESSIONS --
            "Restore" is this app's verb for opening a saved session, and
            "App Data" promised settings the file does not carry -- and the
            icons are output (save) and input (load), KAN-962. "Replace" because that is what loading a backup does to
            what is there (KAN-252 holds the question of whether it should). */}
        <div
          data-settings-section
          css={css`
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Backup')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>

          <div
            css={css`
              /* One column sized to the wider label, so the two buttons share
                 an edge in every locale and neither wraps; capped at the
                 pane so a long translation narrows rather than overflows. The
                 old 260px cap wrapped both German labels. */
              display: inline-grid;
              grid-template-columns: minmax(0, max-content);
              row-gap: 12px;
              max-width: 100%;
              margin-top: 8px;
            `}
          >
            <Button
              text={t('Save a backup')}
              iconType="output"
              onClick={handleExportJSON}
              style="width: 100%; justify-content: center;"
              ariaDescribedBy={backupHelpId}
            />
            <Button
              text={t('Load a backup')}
              iconType="input"
              onClick={handleImportJSON}
              style="width: 100%; justify-content: center;"
              ariaDescribedBy={backupHelpId}
            />
          </div>
          <p id={backupHelpId} css={helpLineStyle}>
            {t(
              'A backup is a file with your saved sessions and settings. When you load a backup, you choose to merge its sessions with yours, or replace yours with its sessions and settings.'
            )}
          </p>
        </div>

        {/* Cloud data. KAN-254: the one way to make the Firestore document
            stop existing. Last on the pane, as destructive actions are; the
            dialog it opens says what else it does (auto sync off here) and
            what it cannot do (other devices' copies). */}
        <div
          data-settings-section
          css={css`
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Cloud data')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>
          <div
            css={css`
              margin-top: 8px;
            `}
          >
            <DeleteCloudDataButton describedBy={cloudDataHelpId} />
          </div>
          <p id={cloudDataHelpId} css={helpLineStyle}>
            {t(
              'Removes your sessions from the cloud and turns Auto sync off. Your sessions stay on this device and on your other devices.'
            )}
          </p>
        </div>
      </div>
    );
  } else if (selectedSettingsCategory.name === SettingsCategory.IMPORT) {
    // KAN-862. One section per place to import from; bookmarks is the only one so far.
    settingsOptionsDiv = (
      <div
        css={css`
          display: flex;
          flex-direction: column;
          justify-content: flex-start;
          align-items: center;
        `}
      >
        {/* Bookmarks. KAN-862: bookmark folders become saved sessions. The
            thunk asks for the permission (or hands the popup's press to the
            full view), so the button just starts it. */}
        <div
          data-settings-section
          css={css`
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 20px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Bookmarks')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>
          <div
            ref={importButtonBox}
            css={css`
              margin-top: 8px;
            `}
          >
            <Button
              text={t('Import from bookmarks')}
              iconType="input"
              onClick={() => void dispatch(importBookmarksFromSettings())}
              ariaDescribedBy={importHelpId}
            />
          </div>
          <p id={importHelpId} css={helpLineStyle}>
            {t('ImportBookmarksHelp')}
          </p>
        </div>

        {/* A backup file loads from Sync & backup; this points there. A locale whose line lost {page} gets the line as it is, no link (as EndingCard's). */}
        <div
          data-settings-section
          css={css`
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <NormalLabel
            value={t('ImportBackupHeading')}
            size={TYPE.BODY}
            color={COLORS.LABEL_L1_COLOR}
          />
          <p css={helpLineStyle}>
            {(() => {
              const [before, after] = t(
                'To load a backup file, go to {page}.'
              ).split('{page}');
              if (after === undefined) return before;
              return (
                <>
                  {before}
                  <button
                    type="button"
                    css={css`
                      all: unset;
                      cursor: pointer;
                      text-decoration: underline;
                      text-underline-offset: 3px;
                      &:hover {
                        text-decoration-thickness: 2px;
                      }
                      ${focusRingOutsideCss(COLORS)}
                    `}
                    onClick={() =>
                      dispatch(selectCategory(SettingsCategory.SYNC))
                    }
                  >
                    {t(SettingsCategory.SYNC)}
                  </button>
                  {after}
                </>
              );
            })()}
          </p>
        </div>
      </div>
    );
  } else if (
    selectedSettingsCategory.name === SettingsCategory.RECENTLY_DELETED
  ) {
    settingsOptionsDiv = (
      <div
        css={css`
          display: flex;
          flex-direction: column;
          align-items: center;
        `}
      >
        <RecentlyDeleted />
      </div>
    );
  } else if (selectedSettingsCategory.name === SettingsCategory.SESSIONS) {
    settingsOptionsDiv = (
      <div
        css={css`
          display: flex;
          flex-direction: column;
          justify-content: flex-start;
          align-items: center;
        `}
      >
        {/* KAN-635. What the save button and Enter save. */}
        <div
          data-settings-section
          css={css`
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 20px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Default save')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>
          <div
            css={css`
              margin-top: 8px;
            `}
          >
            <DefaultSaveChoice describedBy={defaultSaveHelpId} />
          </div>
          <p id={defaultSaveHelpId} css={helpLineStyle}>
            {t(
              'Used by the save button and the Enter key. The other save is in the ⋮ menu.'
            )}
          </p>
        </div>

        {/* Save Tab Groups */}
        <div
          data-settings-section
          css={css`
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Save Tab Groups')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>

          <div
            css={css`
              margin-top: 8px;
            `}
          >
            {/* KAN-249. Not a store toggle: On asks Chrome for the permission,
                Off gives it back, and the pressed side follows
                hasTabGroupsPermission, written by the change listener or the
                next popup open -- permissions.request() may close this popup
                before it settles (KAN-226), so the knob may not move here. */}
            <SlidingPair
              label={t('Save Tab Groups')}
              options={[
                { value: 'on', label: t('On') },
                { value: 'off', label: t('Off') },
              ]}
              value={hasTabGroups ? 'on' : 'off'}
              onChange={(next) => {
                if ((next === 'on') !== hasTabGroups) {
                  handleToggleTabGroups();
                }
              }}
              metrics={SETTINGS_PAIR_METRICS}
              describedBy={saveTabGroupsHelpId}
            />
          </div>
          <p id={saveTabGroupsHelpId} css={helpLineStyle}>
            {t(
              'Saved sessions keep each tab group’s name and colour, and the groups come back when you reopen the session.'
            )}
          </p>
        </div>

        {/* KAN-906. Whether adding to a saved session leaves out pages it already has. */}
        <div
          data-settings-section
          css={css`
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Skip duplicates when saving')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>
          <div
            css={css`
              margin-top: 8px;
            `}
          >
            <SlidingPair
              label={t('Skip duplicates when saving')}
              options={[
                { value: 'on', label: t('On') },
                { value: 'off', label: t('Off') },
              ]}
              value={settingsData.skipDuplicateTabs ? 'on' : 'off'}
              onChange={(next) => dispatch(setSkipDuplicateTabs(next === 'on'))}
              metrics={SETTINGS_PAIR_METRICS}
              describedBy={skipDuplicateTabsHelpId}
            />
          </div>
          <p id={skipDuplicateTabsHelpId} css={helpLineStyle}>
            {t(
              'When you add or move a window or tabs to a saved session, pages it already has are left out, and a new session keeps one copy of each.'
            )}
          </p>
        </div>

        {/* KAN-892. Where Open on a saved window or session puts its tabs. */}
        <div
          data-settings-section
          css={css`
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Open saved windows')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>
          <div
            css={css`
              margin-top: 8px;
            `}
          >
            <SlidingPair
              label={t('Open saved windows')}
              options={[
                { value: 'new-window', label: t('CarryNewWindowTarget') },
                { value: 'this-window', label: t('This window') },
              ]}
              value={settingsData.openSavedWindowsIn}
              onChange={(next) => dispatch(setOpenSavedWindowsIn(next))}
              metrics={SETTINGS_PAIR_METRICS}
              describedBy={openSavedWindowsHelpId}
            />
          </div>
          <p id={openSavedWindowsHelpId} css={helpLineStyle}>
            {t('OpenSavedWindowsHelp')}
          </p>
        </div>

        {/* KAN-910. Whether Open and drops into an open window leave out pages it already has. */}
        <div
          data-settings-section
          css={css`
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Skip duplicates when opening')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>
          <div
            css={css`
              margin-top: 8px;
            `}
          >
            <SlidingPair
              label={t('Skip duplicates when opening')}
              options={[
                { value: 'on', label: t('On') },
                { value: 'off', label: t('Off') },
              ]}
              value={settingsData.skipTabsAlreadyOpen ? 'on' : 'off'}
              onChange={(next) =>
                dispatch(setSkipTabsAlreadyOpen(next === 'on'))
              }
              metrics={SETTINGS_PAIR_METRICS}
              describedBy={skipTabsAlreadyOpenHelpId}
            />
          </div>
          <p id={skipTabsAlreadyOpenHelpId} css={helpLineStyle}>
            {t(
              'Opening or dropping saved tabs into a window that’s already open leaves out pages it already has.'
            )}
          </p>
        </div>

        {/* KAN-859. What every Copy links button puts on the clipboard. */}
        <div
          data-settings-section
          css={css`
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Copy links')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>
          <div
            css={css`
              margin-top: 8px;
            `}
          >
            <SlidingPair
              label={t('Copy links')}
              options={[
                { value: 'links-only', label: t('Links only') },
                { value: 'with-headings', label: t('With headings') },
              ]}
              value={settingsData.copyLinksLayout}
              onChange={(next) => dispatch(setCopyLinksLayout(next))}
              metrics={SETTINGS_PAIR_METRICS}
              describedBy={copyLinksHelpId}
            />
          </div>
          <p id={copyLinksHelpId} css={helpLineStyle}>
            {t(
              'Links only pastes one link per line. With headings adds the session name, counts and a heading for each window.'
            )}
          </p>
        </div>
      </div>
    );
  } else if (selectedSettingsCategory.name === SettingsCategory.QUICK_ACCESS) {
    // KAN-652. How Tab Keeper itself opens, moved out of Sessions.
    settingsOptionsDiv = (
      <div
        css={css`
          display: flex;
          flex-direction: column;
          justify-content: flex-start;
          align-items: center;
        `}
      >
        {/* KAN-7 §7. What the toolbar icon and the puzzle menu open; KAN-1025: the view keys ignore it. */}
        <div
          data-settings-section
          css={css`
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 20px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Default view')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>
          <p id={defaultViewHelpId} css={helpLineStyle}>
            {t('What opens when you click Tab Keeper in the toolbar.')}
          </p>
          {/* KAN-749. Setup's picture cards, named as the pair was. */}
          <div
            role="group"
            aria-label={t('Default view')}
            aria-describedby={defaultViewHelpId}
            css={css`
              margin-top: 8px;
            `}
          >
            <DefaultViewCards />
          </div>
        </div>

        {/* KAN-459. Whether windows Tab Keeper opens start with it pinned. */}
        <div
          data-settings-section
          css={css`
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Pin Tab Keeper in new windows')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>
          <div
            css={css`
              margin-top: 8px;
            `}
          >
            <SlidingPair
              label={t('Pin Tab Keeper in new windows')}
              options={[
                { value: 'on', label: t('On') },
                { value: 'off', label: t('Off') },
              ]}
              value={settingsData.pinTabKeeperInNewWindows ? 'on' : 'off'}
              onChange={(next) =>
                dispatch(setPinTabKeeperInNewWindows(next === 'on'))
              }
              metrics={SETTINGS_PAIR_METRICS}
              describedBy={pinTabKeeperHelpId}
            />
          </div>
          <p id={pinTabKeeperHelpId} css={helpLineStyle}>
            {t(
              'Windows Tab Keeper opens or switches to start with Tab Keeper pinned.'
            )}
          </p>
        </div>

        {/* Keyboard shortcuts. KAN-256: the bindings Chrome actually assigned
            -- read from chrome.commands, never the manifest's suggestion,
            which Chrome honours only when the key is free -- one keycap per
            key, and a button to the one page where they can be changed.
            KAN-1025 (pick 4-A): all three keys, as setup lists them. */}
        <div
          data-settings-section
          css={css`
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 32px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Keyboard shortcuts')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>
          {shortcuts !== undefined && (
            <div
              css={css`
                margin-top: 8px;
                font-size: ${TYPE.BODY};
              `}
            >
              <ShortcutList
                rows={[
                  // A key the user set for the toolbar action themselves; it has none by default (KAN-1025).
                  ...(shortcuts._execute_action === ''
                    ? []
                    : [
                        {
                          binding: shortcuts._execute_action,
                          label: defaultViewKeyLabel(
                            t,
                            settingsData.defaultView
                          ),
                        },
                      ]),
                  {
                    binding: shortcuts['open-compact-view'],
                    label: t('Open or close the compact view'),
                  },
                  {
                    binding: shortcuts['open-full-view'],
                    label: t('Switch between your tab and the full view'),
                  },
                ]}
              />
            </div>
          )}
          <div
            css={css`
              margin-top: 8px;
            `}
          >
            <Button
              text={t('Change or remove shortcuts')}
              iconType="keyboard"
              onClick={() => {
                void openShortcutsBeside();
              }}
            />
          </div>
        </div>
      </div>
    );
  } else if (selectedSettingsCategory.name === SettingsCategory.LANGUAGE) {
    settingsOptionsDiv = (
      <div
        css={css`
          display: flex;
          flex-direction: column;
          justify-content: flex-start;
          align-items: center;
        `}
      >
        {/* Language Switcher */}
        <div
          data-settings-section
          css={css`
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 20px;
          `}
        >
          <div
            css={css`
              display: flex;
              align-items: flex-start;
              width: 100%;
            `}
          >
            <NormalLabel
              value={t('Choose Language')}
              size={TYPE.BODY}
              color={COLORS.LABEL_L1_COLOR}
            />
          </div>

          <div
            ref={languageCellsRef}
            css={css`
              display: grid;
              /* KAN-510. Two columns from the label's edge, not half the
                 pane each (745px at 1920). The popup's pane is 434px wide at
                 every root size, so two 200px columns always fit. */
              grid-template-columns: repeat(2, 200px);
              gap: 12px;
              align-items: center;
              margin-top: 8px;
              ${
                isTabView() &&
                css`
                  /* KAN-1032. The full view draws setup's cells: 274px, 10px
                   apart (a 600px dialog's grid), narrower only in a narrow
                   pane. */
                  grid-template-columns: repeat(2, minmax(0, 1fr));
                  gap: 10px;
                  width: 100%;
                  max-width: ${2 * 274 + 10}px;
                `
              }
            `}
          >
            {languageCells.map(([language, endonym]) => {
              const isActive = settingsData.language === language;
              return (
                <Button
                  key={language}
                  text={endonym}
                  ariaPressed={isActive}
                  iconType={isActive ? 'check' : undefined}
                  iconSize={ICON.SMALL}
                  iconColor={pressed.labelOnKnob}
                  onClick={() => {
                    dispatch(chooseLanguage(language, i18n));
                  }}
                  // Border-box and a fixed height, so the check moves nothing.
                  style={`width: 100%; min-width: 0; justify-content: center; ${
                    isActive ? pressedCellStyle(COLORS) : ''
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>
    );
  } else if (selectedSettingsCategory.name === SettingsCategory.ABOUT) {
    // KAN-728. A nameplate, a short signed note in one voice, the two actions in one row, then the policy.
    const noteLineStyle = css`
      margin: 0;
      font-size: ${TYPE.SECONDARY};
      line-height: 1.5;
      color: ${COLORS.TEXT_COLOR};
      text-wrap: pretty;
    `;
    settingsOptionsDiv = (
      <div
        css={css`
          display: flex;
          flex-direction: column;
          justify-content: flex-start;
          align-items: center;
        `}
      >
        <div
          data-settings-section
          css={css`
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            ${sectionInsetCss()}
            width: 100%;
            margin-top: 20px;
          `}
        >
          {/* Nameplate (KAN-521): the header's mark beside the name and the version. */}
          <div
            css={css`
              display: flex;
              align-items: center;
              gap: 12px;
            `}
          >
            <ClickableTabKeeperMark markSize={ICON.NAMEPLATE} />
            <div
              css={css`
                display: flex;
                flex-direction: column;
                gap: 2px;
              `}
            >
              <NormalLabel
                value={t('Tab Keeper')}
                size={TYPE.SECTION}
                color={COLORS.TEXT_COLOR}
              />
              {/* LABEL_L1, not L2: L2 is 4.32:1 on Graphite, and this is the
                  line a bug report has to be able to read. */}
              <NormalLabel
                value={t('Version {{version}}', { version: APP_VERSION })}
                size={TYPE.SECONDARY}
                color={COLORS.LABEL_L1_COLOR}
              />
            </div>
          </div>
          {/* KAN-728. One size, weight and colour for every line, capped at a reading width. */}
          <div
            data-about-note
            css={css`
              display: flex;
              flex-direction: column;
              gap: 12px;
              max-width: 36rem;
              margin-top: 24px;
              font-family: ${FONT_FAMILY};
            `}
          >
            <p css={noteLineStyle}>{t('AboutStory')}</p>
            <p css={noteLineStyle}>{t('AboutPromise')}</p>
            <div
              css={css`
                display: flex;
                flex-direction: column;
                gap: 2px;
              `}
            >
              {/* KAN-728. A name, not a string: the same in every locale. */}
              <span css={noteLineStyle}>Justine George</span>
              <span css={noteLineStyle}>{t('Tab Keeper Creator')}</span>
            </div>
          </div>
          {/* KAN-728. One row, each button sized to its label; a long locale wraps instead of clipping. */}
          <div
            css={css`
              display: flex;
              flex-wrap: wrap;
              gap: 12px;
              align-items: flex-start;
              margin-top: calc(${CONTROL.ROW} - 8px);
            `}
          >
            {/* KAN-511. The one thing the page asks for, drawn as the dialogs draw their main action, with the rating dialog's star. */}
            <Button
              text={t('Rate Tab Keeper')}
              iconType="star"
              variant="primary"
              onClick={() => {
                window.open(APP_CHROME_WEBSTORE_LINK + '/reviews');
                // KAN-149. The modal's own CTA has always recorded this; this
                // button never did, so someone who rated from here kept being
                // asked by the modal afterwards.
                //
                // It records INTENT, not a confirmed review -- the store tells
                // us nothing about what the user does once they arrive, so a
                // click is the only evidence available. Someone who clicks and
                // then does not review is never asked again, which is the
                // right way round: the cost of asking someone who already went
                // is worse than the cost of missing a review we were never
                // owed.
                dispatch(setUserRatedAndReviewed());
              }}
              style="justify-content: center;"
            />
            <Button
              text={t('Share feedback')}
              iconType="mail"
              onClick={() =>
                (window.location.href = feedbackMailLink(
                  settingsData.language,
                  APP_VERSION
                ))
              }
              style="justify-content: center;"
            />
          </div>
          {/* KAN-260, KAN-728. The policy, a quiet line under the actions.
              Opened in a tab: a popup that follows a link navigates itself away. */}
          <a
            href={PRIVACY_POLICY_LINK}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => {
              e.preventDefault();
              chrome.tabs.create({ url: PRIVACY_POLICY_LINK });
            }}
            css={css`
              margin-top: 24px;
              font-size: ${TYPE.SECONDARY};
              color: ${COLORS.LABEL_L2_COLOR};
              text-decoration: underline;
              ${focusRingOutsideCss(COLORS)}
            `}
          >
            {t('Privacy policy')}
          </a>
        </div>
      </div>
    );
  } else if (selectedSettingsCategory.name === SettingsCategory.SHORTCUTS) {
    settingsOptionsDiv = <ShortcutsPage />;
  } else if (
    selectedSettingsCategory.name === SettingsCategory.TOUR_AND_SETUP
  ) {
    settingsOptionsDiv = <HelpSettings />;
  }

  // Keyed on the category so React remounts the panel instead of reconciling
  // one against the next (KAN-44). Every branch above renders into this
  // one position, so without a key React matched them element by element and
  // handed the Display panel's first theme swatch <button> to Sync & Backup's
  // Auto Sync button. A swatch is hardcoded to LIGHT_THEME.PRIMARY_COLOR, and
  // Button carries `transition: background-color ${DURATION.MOVE}`, so on a dark theme the
  // recycled node animated white -> black over 200ms.
  //
  // A Fragment rather than a wrapper div: this is a flex context and an extra
  // element would change the layout. Fragments take a key as long as they are
  // written out in full -- the <> shorthand cannot, the same constraint as
  // SettingsCategoryContainer in KAN-28.
  return (
    <div ref={paneRef} data-panel="settings-details" css={containerStyle}>
      <Fragment key={selectedSettingsCategory.name}>
        {settingsOptionsDiv}
      </Fragment>
    </div>
  );
};

export default SettingsDetailsContainer;
