import { css } from '@emotion/react';
import type { ReactNode } from 'react';

import { useThemeColors } from '../../hooks/useThemeColors';
import { RADIUS, TYPE } from '../../styles/scale';

/**
 * A keycap: the app's square frame, a heavier bottom edge for the key's depth.
 * Shared by Settings › Quick access (KAN-1025) and the Shortcuts & gestures page (KAN-1066).
 */
export function Keycap({ children }: { children: ReactNode }) {
  const COLORS = useThemeColors();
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
  return <kbd css={capStyle}>{children}</kbd>;
}
