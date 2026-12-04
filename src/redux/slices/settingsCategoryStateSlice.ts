import { PayloadAction, createSlice } from '@reduxjs/toolkit';

export enum SettingsCategory {
  DISPLAY = 'Display',
  SYNC = 'Sync & Backup',
  IMPORT = 'Import',
  SESSIONS = 'Sessions',
  QUICK_ACCESS = 'Quick access',
  RECENTLY_DELETED = 'Recently deleted',
  LANGUAGE = 'Language',
  ABOUT = 'About',
  SHORTCUTS = 'Shortcuts & gestures',
  TOUR_AND_SETUP = 'Tour & setup',
}

export interface SettingsCategoryContainer {
  name: SettingsCategory;
  isSelected: boolean;
}

// The rail's three groups, in order (KAN-1066). Display stays first: it is the
// pane the gear opens. `heading` is an i18n key.
export const RAIL_GROUPS: readonly {
  heading: string;
  names: readonly SettingsCategory[];
}[] = [
  {
    heading: 'Tab Keeper',
    names: [
      SettingsCategory.DISPLAY,
      SettingsCategory.LANGUAGE,
      SettingsCategory.QUICK_ACCESS,
    ],
  },
  {
    heading: 'Your data',
    names: [
      SettingsCategory.SESSIONS,
      SettingsCategory.SYNC,
      SettingsCategory.IMPORT,
      SettingsCategory.RECENTLY_DELETED,
    ],
  },
  {
    heading: 'Help',
    names: [
      SettingsCategory.SHORTCUTS,
      SettingsCategory.TOUR_AND_SETUP,
      SettingsCategory.ABOUT,
    ],
  },
];

export const initialState: SettingsCategoryContainer[] = RAIL_GROUPS.flatMap(
  (group) => group.names
).map((name) => ({ name, isSelected: name === SettingsCategory.DISPLAY }));

export const settingsCategoryStateSlice = createSlice({
  name: 'settingsCategoryState',
  initialState,
  reducers: {
    selectCategory: (state, action: PayloadAction<SettingsCategory>) => {
      const name = action.payload;
      // mutate the state such that if name matches state[].name,
      // set isSelected as true and if no match, set as false
      state.forEach((category) => {
        if (category.name === name) {
          category.isSelected = true;
        } else {
          category.isSelected = false;
        }
      });
    },

    replaceState: (state, action: PayloadAction<typeof state>) =>
      action.payload,
  },
});

export const { selectCategory } = settingsCategoryStateSlice.actions;

export default settingsCategoryStateSlice.reducer;
