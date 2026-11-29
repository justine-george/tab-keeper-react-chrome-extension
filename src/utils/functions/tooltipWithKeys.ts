import type { TFunction } from 'i18next';

// KAN-1025. A tooltip that names its key, as Chrome has it bound; an unset key adds nothing.
export function tooltipWithKeys(
  t: TFunction,
  label: string,
  binding: string
): string {
  return binding === ''
    ? label
    : t('{{label}} ({{keys}})', { label, keys: binding });
}
