import { css } from '@emotion/react';
import { useTranslation } from 'react-i18next';

import { useThemeColors } from '../../hooks/useThemeColors';
import { TYPE } from '../../styles/scale';
import { Keycap } from './Keycap';
import { shortcutKeys } from '../../utils/functions/shortcutKeys';

export interface ShortcutRow {
  // As Chrome has it bound; '' = unset.
  binding: string;
  label: string;
}

/**
 * KAN-1025 (picks 3-A, 4-A). Setup's and Settings' keys: keycaps, then what
 * the key does. The binding is the one Chrome assigned (KAN-256), drawn as one
 * keycap per key; a key Chrome left unset says "Not set" in the caps' place.
 */
export function ShortcutList({ rows }: { rows: ShortcutRow[] }) {
  const COLORS = useThemeColors();
  const { t } = useTranslation();

  const listStyle = css`
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 8px 14px;
    margin: 0;
    padding: 0;
    list-style: none;
  `;
  // Each row's two cells sit in the list's columns, so every label starts at one edge.
  const rowStyle = css`
    display: contents;
  `;
  const capsStyle = css`
    display: inline-flex;
    gap: 4px;
  `;
  const unsetStyle = css`
    font-size: ${TYPE.SECONDARY};
    color: ${COLORS.LABEL_L1_COLOR};
  `;
  const labelStyle = css`
    line-height: 1.4;
    color: ${COLORS.LABEL_L1_COLOR};
  `;

  return (
    <ul data-testid="shortcut-list" css={listStyle}>
      {rows.map(({ binding, label }) => (
        <li key={label} data-shortcut-row css={rowStyle}>
          {binding === '' ? (
            <span css={unsetStyle}>{t('Not set')}</span>
          ) : (
            <span css={capsStyle}>
              {shortcutKeys(binding).map((key, i) => (
                <Keycap key={`${key}-${i}`}>{key}</Keycap>
              ))}
            </span>
          )}
          <span css={labelStyle}>{label}</span>
        </li>
      ))}
    </ul>
  );
}
