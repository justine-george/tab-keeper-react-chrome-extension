// The card a drag shows at the pointer (KAN-354, KAN-820 2B): what it says,
// and how it looks. CarryLayer draws it for every drag in the app; a modal
// draws its own copy (KAN-1051), since the top layer hides CarryLayer's.
import { useTranslation } from 'react-i18next';

import { css } from '@emotion/react';

import Icon from '../common/Icon';
import type { ThemeColors } from '../../hooks/useThemeColors';
import { ICON, RADIUS, TYPE } from '../../styles/scale';
import { NON_INTERACTIVE_ICON_STYLE } from '../../utils/constants/common';
import { windowLabel } from '../../utils/functions/windowLabel';
import type { CarryCard } from '../../redux/carry';
import { CARD_WIDTH_PX } from './cardPlace';
import { corners } from '../../styles/corners';

// The card's own look; who draws it adds its place and its stacking.
export const dragCardCss = (colors: ThemeColors) => css`
  position: fixed;
  left: 0;
  top: 0;
  box-sizing: border-box;
  width: ${CARD_WIDTH_PX}px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  /* KAN-721 (his R7 pick). It floats with a shadow, as menus and toasts do: their corners. */
  ${corners(RADIUS.PANEL)}
  background-color: ${colors.PRIMARY_LIGHT};
  color: ${colors.TEXT_COLOR};
  box-shadow: ${colors.FLOATING_SHADOW};
  font-size: ${TYPE.BODY};
  pointer-events: none;
`;

export function DragCardBody({ card }: { card: CarryCard }) {
  const { t } = useTranslation();
  const nameStyle = css`
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  `;
  switch (card.kind) {
    case 'tab':
      return (
        <>
          <Icon
            faviconUrl={card.faviconUrl}
            type="globe"
            style={NON_INTERACTIVE_ICON_STYLE}
          />
          <span data-carry-card-name="" css={nameStyle}>
            {card.title}
          </span>
        </>
      );
    case 'pair':
      // KAN-486 A1. Two rows, a tab card's each.
      return (
        <div
          css={css`
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 4px;
          `}
        >
          {[card.first, card.second].map((half, i) => (
            <div
              key={i}
              css={css`
                display: flex;
                align-items: center;
                gap: 10px;
                min-width: 0;
              `}
            >
              <Icon
                faviconUrl={half.faviconUrl}
                type="globe"
                style={NON_INTERACTIVE_ICON_STYLE}
              />
              <span data-carry-card-name="" css={nameStyle}>
                {half.title}
              </span>
            </div>
          ))}
        </div>
      );
    case 'group':
      return (
        <>
          <span
            data-carry-card-dot=""
            // KAN-817 B: centred in an Icon's box, so the card is a tab's or a window's height, its name at their x.
            css={css`
              flex: none;
              width: 14px;
              height: 14px;
              margin: calc((${ICON.DEFAULT} + 8px - 14px) / 2);
              border-radius: ${RADIUS.CIRCLE};
            `}
            // Chrome's own group colour, not app chrome: a fixed map, the
            // same one the band paints with.
            style={{ backgroundColor: card.color }}
          />
          <span data-carry-card-name="" css={nameStyle}>
            {t('CarryCardNameAndCount', {
              name: card.title || t('Unnamed group'),
              count: card.tabCount,
            })}
          </span>
        </>
      );
    case 'window':
      return (
        <>
          <Icon type="tab" style={NON_INTERACTIVE_ICON_STYLE} />
          <span data-carry-card-name="" css={nameStyle}>
            {/* Named as its header names it (WindowEntryContainer). */}
            {t('CarryCardNameAndCount', {
              name: windowLabel(
                card.title,
                t('WindowNumbered', { number: card.number })
              ).text,
              count: card.tabCount,
            })}
          </span>
        </>
      );
  }
}
