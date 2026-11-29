import type { TFunction } from 'i18next';

import type { DefaultView } from './defaultView';

// KAN-1025. ⌥⇧K opens the Default view, so its row in the key list names that view.
export function defaultViewKeyLabel(t: TFunction, view: DefaultView): string {
  return view === 'full'
    ? t('Open your default view (full)')
    : t('Open your default view (compact)');
}
