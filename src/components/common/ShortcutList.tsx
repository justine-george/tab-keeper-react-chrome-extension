import { css } from '@emotion/react';
import { useTranslation } from 'react-i18next';

import { useThemeColors } from '../../hooks/useThemeColors';
import { RADIUS, TYPE } from '../../styles/scale';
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
  // A keycap: the app's square frame, a heavier bottom edge for the key's depth.
  const capStyle = css`
    display: inline-grid;
    place-items: center;
    box-sizing: border-box;
    min-width: 26px;
    height: 26px;
    padding: 0 6px;
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    border-bottom-width: 2px;
    border-radius: ${RADIUS.MARK};
    background: ${COLORS.PRIMARY_COLOR};
    font-family: inherit;
    font-size: ${TYPE.SECONDARY};
    color: ${COLORS.TEXT_COLOR};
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
                <kbd key={`${key}-${i}`} css={capStyle}>
                  {key}
                </kbd>
              ))}
            </span>
          )}
          <span css={labelStyle}>{label}</span>
        </li>
      ))}
    </ul>
  );
}
