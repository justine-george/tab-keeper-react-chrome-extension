import type { ReactNode } from 'react';
import { css } from '@emotion/react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import PictureCardPair, { type PictureCardChoice } from './PictureCardPair';
import { MARK_MINT } from './markColours';
import { CompactViewArt, FullViewArt } from '../modals/defaultViewArt';
import { VIEW_IN_PICTURE } from '../modals/defaultViewArtGeometry';
import { chooseDefaultView } from '../../redux/defaultViewChoice';
import type { AppDispatch, RootState } from '../../redux/store';
import type { DefaultView } from '../../utils/functions/defaultView';
import { isTabView } from '../../utils/functions/viewMode';
import { useThemeColors } from '../../hooks/useThemeColors';
import { RADIUS, TYPE } from '../../styles/scale';
import { mixHex } from '../../utils/functions/mixHex';

// The pin's fill: this share of the mark's mint over the page, so it reads in every theme.
const PIN_MINT_SHARE = 0.3;

// KAN-7 §5 step 3, and Settings › Default view since KAN-749: the two views as
// picture cards, each a toggle button that sets Default view, joined as one switch
// since KAN-1082. One component, so setup and Settings cannot drift apart.
// KAN-1061. The card of the view you are in carries a "You're here" pin under that view in its picture, whatever
// the default; the knob still marks the default.
export default function DefaultViewCards() {
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const COLORS = useThemeColors();
  const defaultView = useSelector(
    (s: RootState) => s.settingsDataState.defaultView
  );
  const currentView: DefaultView = isTabView() ? 'full' : 'compact';
  const here = t('You’re here');

  // A row across the picture, on the view's bottom edge, like a map's label on its pin. The picture's room beside
  // the pill is split as the view's middle splits the picture, so the pill sits under the view and never past an edge.
  const pinRowStyle = (view: DefaultView) => css`
    position: absolute;
    left: 0;
    right: 0;
    top: ${VIEW_IN_PICTURE[view].bottom * 100}%;
    transform: translateY(-50%);
    display: flex;
    pointer-events: none;
  `;
  const roomStyle = (share: number) => css`
    flex: ${share} 1 0;
  `;
  const pinStyle = css`
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 9px;
    border-radius: ${RADIUS.PILL};
    background-color: ${mixHex(MARK_MINT, COLORS.PRIMARY_COLOR, PIN_MINT_SHARE)};
    color: ${COLORS.TEXT_COLOR};
    font-size: ${TYPE.META};
    line-height: 1.4;
    white-space: nowrap;
  `;
  const pin = (view: DefaultView) => (
    <span css={pinRowStyle(view)}>
      <span css={roomStyle(VIEW_IN_PICTURE[view].x)} />
      <span data-current-view-pin css={pinStyle}>
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"
          />
        </svg>
        {here}
      </span>
      <span css={roomStyle(1 - VIEW_IN_PICTURE[view].x)} />
    </span>
  );

  const choice = (
    view: DefaultView,
    label: string,
    caption: string,
    art: ReactNode
  ): PictureCardChoice => ({
    key: view,
    isPressed: defaultView === view,
    label,
    caption,
    art,
    marker: view === currentView ? { node: pin(view), text: here } : undefined,
    onPress: () => void dispatch(chooseDefaultView(view)),
  });

  return (
    <PictureCardPair
      choices={[
        choice(
          'compact',
          t('Compact view'),
          t('Opens under the toolbar icon'),
          <CompactViewArt />
        ),
        choice(
          'full',
          t('Full view'),
          t('Opens in its own tab'),
          <FullViewArt />
        ),
      ]}
    />
  );
}
