import { css } from '@emotion/react';
import { useTranslation } from 'react-i18next';

import TabKeeperMark from '../common/TabKeeperMark';
import { useThemeColors } from '../../hooks/useThemeColors';
import { ICON, TYPE } from '../../styles/scale';
import { dialogTitleSize } from './dialogTitleSize';
import { WELCOME_SPACE } from './welcomeSpace';

// Under the cover: the mark and the name on one small line, then the headline, each of its lines on its own row.
// The dialog takes both as its name, through `brandId` and `headlineId`; the mark's shutter is found under `brandId`.
export default function WelcomeHeading({
  brandId,
  headlineId,
  lines,
}: {
  brandId: string;
  headlineId: string;
  lines: readonly string[];
}) {
  const { t } = useTranslation();
  const COLORS = useThemeColors();
  const brandStyle = css`
    display: flex;
    align-items: center;
    gap: 8px;
    margin: ${WELCOME_SPACE.COVER_TO_BRAND}px 0
      ${WELCOME_SPACE.BRAND_TO_HEADLINE}px;
    font-size: ${TYPE.BODY};
    line-height: 20px;
    color: ${COLORS.LABEL_L2_COLOR};
  `;
  const headlineStyle = css`
    margin: 0 0 ${WELCOME_SPACE.HEADLINE_TO_TEXT}px;
    font-size: ${dialogTitleSize()};
    /* KAN-654, KAN-921: the dialogs' one weight; the headline is told apart by size and its own lines. */
    font-weight: inherit;
    line-height: 1.25;
    color: ${COLORS.TEXT_COLOR};
    text-wrap: balance;
  `;
  const lineStyle = css`
    display: block;
  `;
  return (
    <>
      <p id={brandId} css={brandStyle}>
        <TabKeeperMark size={ICON.SMALL} />
        {t('Tab Keeper')}
      </p>
      <h2 id={headlineId} css={headlineStyle}>
        {lines.map((line, i) => (
          // The space keeps the lines apart in the dialog's name; on screen each line is its own row.
          <span key={line} css={lineStyle}>
            {i > 0 && ' '}
            {line}
          </span>
        ))}
      </h2>
    </>
  );
}
