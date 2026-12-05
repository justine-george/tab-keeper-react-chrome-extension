import type { RootState } from './store';
import { cloudSyncAllowed } from './slices/settingsDataStateSlice';
import type { DefaultView } from '../utils/functions/defaultView';
import type { Language } from '../utils/functions/languages';
import type { Theme } from '../utils/constants/theme';

// KAN-1075. What setup's steps can change; each pick applies at once, so a skip keeps what was picked.
// The shortcut step only opens Chrome's page, which reports nothing back.
export interface SetupChoices {
  theme: Theme;
  language: Language;
  defaultView: DefaultView;
  isSyncOn: boolean;
  hasTabGroups: boolean;
  importedSessionCount: number;
}

export const selectSetupChoices = (state: RootState): SetupChoices => ({
  theme: state.settingsDataState.theme,
  language: state.settingsDataState.language,
  defaultView: state.settingsDataState.defaultView,
  isSyncOn: cloudSyncAllowed(state.settingsDataState),
  hasTabGroups: state.globalState.hasTabGroupsPermission,
  importedSessionCount: state.settingsDataState.importedSessionIds.length,
});

export const areSetupChoicesEqual = (a: SetupChoices, b: SetupChoices) =>
  a.theme === b.theme &&
  a.language === b.language &&
  a.defaultView === b.defaultView &&
  a.isSyncOn === b.isSyncOn &&
  a.hasTabGroups === b.hasTabGroups &&
  a.importedSessionCount === b.importedSessionCount;
