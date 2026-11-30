import { useEffect } from 'react';
import { useSelector } from 'react-redux';

import type { RootState } from '../redux/store';
import { mirrorLanguage } from '../utils/functions/mirroredLanguage';

// KAN-642. Mirrors the resolved language, not the pick, so every path that changes it is covered.
export function useMirroredLanguage(): void {
  const language = useSelector((s: RootState) => s.settingsDataState.language);

  useEffect(() => {
    const area =
      typeof chrome === 'undefined' ? undefined : chrome.storage?.local;
    if (area === undefined) return;
    void mirrorLanguage(area, language);
  }, [language]);
}
