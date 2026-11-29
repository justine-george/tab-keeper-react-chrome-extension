import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { css, keyframes } from '@emotion/react';

import Button from '../../common/Button';
import { onFirstClickOnly } from '../../common/firstClickOnly';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { useFontFamily } from '../../../hooks/useFontFamily';
import { selectRunHere } from '../../../redux/firstRun';
import type { RootState } from '../../../redux/store';
import { DURATION, EASE, RADIUS, TYPE } from '../../../styles/scale';
import { corners } from '../../../styles/corners';
import { SAVE_OF } from '../leftpane/saveScopes';
import { runHeaderSave } from '../leftpane/headerSave';
import { sessionRowButton } from '../leftpane/sessionRowFocus';
import { prefersReducedMotion } from '../../modals/getStartedMotion';
import EmptyWindowsPicture from './EmptyWindowsPicture';

const FADE_IN = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;

// Its button's words: shorter than the header's labels, which name "as a session".
const BUTTON_LABEL = {
  'all-windows': 'Save all open windows',
  'current-window': 'SaveCurrentShort',
} as const;

/**
 * KAN-1038 A2. Nothing saved yet: a picture, a heading, a line and the header's save as a button.
 *
 * place 'pane' is a panel card filling a pane that fills the window (his pick
 * C1), the block at 45% (the gap above to the gap below is 9:11); 'list' sits
 * at the top of the saved list, inside the list's own card.
 * fadeIn: the last session was just deleted; a page opening on it never fades.
 */
export default function SavedEmptyState({
  place,
  fadeIn,
}: {
  place: 'pane' | 'list';
  fadeIn: boolean;
}) {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t } = useTranslation();
  const scope = useSelector(
    (state: RootState) => state.settingsDataState.defaultSaveScope
  );
  // The tour's save step stays the one place to press.
  const isRunHere = useSelector(selectRunHere) !== null;
  const inPane = place === 'pane';

  const rootStyle = css`
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    ${
      inPane
        ? `flex: 1 1 auto; min-height: 0; border: 1px solid ${COLORS.PANEL_BORDER_COLOR}; ${corners(RADIUS.PANEL)}`
        : ''
    }
    padding: ${inPane ? '24px' : '28px 16px'};
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.BODY};
    text-align: center;
    /* A drag across it selects nothing, as in every pane. */
    user-select: none;
    ${
      inPane
        ? `&::before, &::after { content: ''; } &::before { flex: 9; } &::after { flex: 11; }`
        : ''
    }
    ${
      fadeIn && !prefersReducedMotion()
        ? css`
            animation: ${FADE_IN} ${DURATION.COLOR} ${EASE.OUT};
          `
        : ''
    }
  `;
  const headingStyle = css`
    margin: 4px 0 -6px;
    font-size: ${TYPE.SECTION};
    font-weight: inherit;
    color: ${COLORS.LABEL_L1_COLOR};
  `;
  const lineStyle = css`
    margin: 0;
    max-width: 24rem;
    line-height: 1.5;
    color: ${COLORS.LABEL_L2_COLOR};
  `;

  return (
    <div data-saved-empty-state={place} css={rootStyle}>
      <EmptyWindowsPicture scale={inPane ? 1 : 0.8} />
      <h2 css={headingStyle}>{t('Nothing saved yet')}</h2>
      <p css={lineStyle}>
        {t('Save your open windows to come back to them anytime.')}
      </p>
      {!isRunHere && (
        <Button
          variant="primary"
          text={t(BUTTON_LABEL[scope])}
          iconType={SAVE_OF[scope].icon}
          // KAN-698. A double-click saves once.
          onClick={onFirstClickOnly((event) => {
            const button = event.currentTarget;
            const box = button.getBoundingClientRect();
            const hadFocus = document.activeElement === button;
            void runHeaderSave(
              { x: box.left + box.width / 2, y: box.top + box.height / 2 },
              (sessionId) => {
                if (!hadFocus) return;
                // This block goes as the session arrives: focus follows to the new session's row, once drawn.
                requestAnimationFrame(() => {
                  if (button.isConnected) return;
                  sessionRowButton(document, sessionId)?.focus();
                });
              }
            );
          })}
        />
      )}
    </div>
  );
}
