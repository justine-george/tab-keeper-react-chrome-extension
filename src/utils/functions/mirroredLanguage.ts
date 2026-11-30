// The page's resolved language, copied to chrome.storage.local: the worker cannot read the page's localStorage.
// Read by the uninstall survey (KAN-642) and the toolbar menu (KAN-1026). Worker-safe.
import type { Language } from './languages';

// Named for its first reader; installs already hold it under this name.
export const MIRRORED_LANGUAGE_KEY = 'uninstallSurveyLanguage';

export interface MirroredLanguageArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

// The page's half. Never rejects; true when it wrote.
export async function mirrorLanguage(
  area: MirroredLanguageArea,
  language: Language
): Promise<boolean> {
  try {
    const items = await area.get(MIRRORED_LANGUAGE_KEY);
    if (items[MIRRORED_LANGUAGE_KEY] === language) return false;
    await area.set({ [MIRRORED_LANGUAGE_KEY]: language });
    return true;
  } catch (error) {
    console.warn('Could not mirror the language for the worker:', error);
    return false;
  }
}
