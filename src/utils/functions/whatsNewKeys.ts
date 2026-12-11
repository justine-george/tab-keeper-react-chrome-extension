import type { CommandShortcuts } from '../../hooks/useCommandShortcuts';
import { capFor } from '../../components/settings/rightpane/shortcuts/keycaps';
import {
  FULL_VIEW_KEY_MOVE,
  type EntryText,
  type WhatsNewEntry,
} from '../constants/whatsNew';

/** The keys What's new names, written as this platform writes them (KAN-1101). */
export interface WhatsNewKeys {
  /** As Chrome bound them, in Chrome's own spelling; '' where Chrome left one unset. */
  compactKey: string;
  fullKey: string;
  /** The toolbar key 2.7.0 stopped suggesting (KAN-1025). */
  oldKey: string;
  /** The key held while dragging to copy (KAN-1062). */
  copyKey: string;
  /** The full view's suggested key, before and after it moved. Not what Chrome bound: changing it back must not reword this. */
  fullKeyWas: string;
  fullKeyNow: string;
}

// Chrome's spelling of Alt+Shift+K on each platform, as getAll() reports a binding.
const OLD_KEY = { mac: '⌥⇧K', other: 'Alt+Shift+K' } as const;

/** null until both the platform and Chrome's bindings are known, so no key changes once shown. */
export function whatsNewKeys(
  isMac: boolean | null,
  commands: CommandShortcuts
): WhatsNewKeys | null {
  if (isMac === null || commands === undefined) return null;
  return {
    compactKey: commands['open-compact-view'],
    fullKey: commands['open-full-view'],
    oldKey: isMac ? OLD_KEY.mac : OLD_KEY.other,
    copyKey: capFor('copy', isMac),
    fullKeyWas: FULL_VIEW_KEY_MOVE.from[isMac ? 'mac' : 'other'],
    fullKeyNow: FULL_VIEW_KEY_MOVE.to[isMac ? 'mac' : 'other'],
  };
}

/** The title and body an entry shows with these keys. */
export function entryText(entry: WhatsNewEntry, keys: WhatsNewKeys): EntryText {
  const aViewKeyIsUnset = keys.compactKey === '' || keys.fullKey === '';
  return aViewKeyIsUnset && entry.ifViewKeyUnset
    ? entry.ifViewKeyUnset
    : { titleKey: entry.titleKey, bodyKey: entry.bodyKey };
}
