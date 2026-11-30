import { useEffect, useRef, type KeyboardEvent } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { css, keyframes } from '@emotion/react';

import { useFontFamily } from '../../hooks/useFontFamily';
import { useThemeColors } from '../../hooks/useThemeColors';
import { useHasRisen } from '../../hooks/useHasRisen';
import type { AppDispatch, RootState } from '../../redux/store';
import { closeReviewCard } from '../../redux/slices/globalStateSlice';
import { hasPageCover } from '../../redux/pageCovers';
import { answerReviewCard } from '../../redux/reviewAsk';
import {
  pauseReviewAsks,
  setSkippedUserReviewOnce,
  setUserRatedAndReviewed,
} from '../../redux/slices/settingsDataStateSlice';
import {
  APP_CHROME_WEBSTORE_LINK,
  APP_VERSION,
} from '../../utils/constants/common';
import { feedbackMailLink } from '../../utils/functions/feedbackMail';
import { reviewCardCopy } from '../../utils/functions/reviewAsk';
import { isTabView } from '../../utils/functions/viewMode';
import { dialogButtonStyles } from '../modals/dialogButtons';
import ClickableTabKeeperMark from '../common/ClickableTabKeeperMark';
import { StoreReviews } from './StoreReviews';
import Icon from '../common/Icon';
import { corners } from '../../styles/corners';
import {
  CONTROL,
  DURATION,
  EASE,
  ICON,
  RADIUS,
  TYPE,
} from '../../styles/scale';

const TITLE_ID = 'review-card-title';

// Look D (KAN-653, mock rounds 3-4): the full view's card is the bigger one,
// M; the popup keeps the small one. Body and Rate are TYPE.BODY in both: the
// mock's 1rem is not on the type scale (scaleConformance.test).
const SIZE = {
  full: {
    width: '440px',
    pad: 24,
    title: TYPE.TITLE,
    mark: '28px',
    gap: 10,
  },
  popup: {
    width: '360px',
    pad: 16,
    title: TYPE.SECTION,
    mark: '24px',
    gap: 8,
  },
} as const;

const RISE = keyframes`
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: translateY(0); }
`;

// The ✕'s square: a row-high box, which the title keeps out from under.
const CLOSE_BOX = CONTROL.ROW;

/**
 * The review card (KAN-653): a corner card that asks for a rating. Not a
 * dialog -- nothing behind it is blocked, and it never takes focus, so it
 * cannot swallow a keystroke meant for the page. ✕ means Not now, and so does
 * Share feedback once its mail opens. "No thanks" is offered to someone who
 * has closed one, rated, or said no before; it and Rate pause the asks for six
 * months (KAN-1045).
 *
 * Always mounted, so its live region exists before the card does: a region
 * that arrives with its content is not reliably announced.
 *
 * KAN-877. Hidden, not closed, while a cover is on the page: a tour or setup
 * started over it. It rises again once the page is clear.
 */
export function ReviewCard() {
  const reviewCard = useSelector(
    (state: RootState) => state.globalState.reviewCard
  );
  const isCovered = useSelector(hasPageCover);
  const dispatch: AppDispatch = useDispatch();
  // KAN-1047. Answered on another page: the record turns null, the card here closes.
  const unanswered = useSelector(
    (state: RootState) => state.settingsDataState.unansweredReviewCard
  );
  const wasUnanswered = useRef(unanswered !== null);
  useEffect(() => {
    if (wasUnanswered.current && unanswered === null && reviewCard !== null)
      dispatch(closeReviewCard());
    wasUnanswered.current = unanswered !== null;
  }, [unanswered, reviewCard, dispatch]);
  return (
    <div aria-live="polite">
      {reviewCard !== null && !isCovered && (
        <OpenReviewCard
          moment={reviewCard.moment}
          offersNoThanks={reviewCard.offersNoThanks}
          landsOnReview={reviewCard.landsOnReview}
        />
      )}
    </div>
  );
}

function OpenReviewCard({
  moment,
  offersNoThanks,
  landsOnReview,
}: NonNullable<RootState['globalState']['reviewCard']>) {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const language = useSelector(
    (state: RootState) => state.settingsDataState.language
  );
  const cardRef = useRef<HTMLElement>(null);
  // Pointer input waits for the rise. Reduced motion has no rise.
  const hasRisen = useHasRisen(cardRef);

  const size = isTabView() ? SIZE.full : SIZE.popup;
  const { titleKey, bodyKey } = reviewCardCopy(moment);
  const buttons = dialogButtonStyles(COLORS);

  const notNow = () => {
    dispatch(setSkippedUserReviewOnce());
    dispatch(answerReviewCard());
  };

  const openReviewsPage = () =>
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      chrome.tabs.create({
        url: APP_CHROME_WEBSTORE_LINK + '/reviews',
        active: true,
        index: tabs[0].index + 1,
      });
    });

  const rate = () => {
    openReviewsPage();
    dispatch(setUserRatedAndReviewed());
    dispatch(answerReviewCard());
  };

  // KAN-1044. The reviews' stars and Featured line: a look at the store, not a rating, so the asks go on.
  const lookAtStore = () => {
    openReviewsPage();
    notNow();
  };

  // KAN-1045. A no, not a never: no asks for six months.
  const noThanks = () => {
    dispatch(pauseReviewAsks());
    dispatch(answerReviewCard());
  };

  // KAN-403. Only from inside the card, and consumed, or Chrome closes the
  // popup. An Esc anywhere else is the page's, untouched.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    notNow();
  };

  const cardStyle = css`
    position: fixed;
    right: ${size.pad}px;
    bottom: ${size.pad}px;
    /* Over the Open now drawer (900), which can open over a card already
       up; under menus (1000), the tour's dim (1010) and toasts (1050). */
    z-index: 950;
    box-sizing: border-box;
    width: ${size.width};
    max-width: calc(100vw - 32px);
    padding: ${size.pad}px;
    background-color: ${COLORS.PRIMARY_COLOR};
    color: ${COLORS.LABEL_L1_COLOR};
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    ${corners(RADIUS.PANEL)}
    box-shadow: ${COLORS.REVIEW_CARD_SHADOW};
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.BODY};
    pointer-events: ${hasRisen ? 'auto' : 'none'};
    animation: ${RISE} ${DURATION.MOVE} ${EASE.OUT};
    @media (prefers-reduced-motion: reduce) {
      animation: none;
    }
  `;
  const titleStyle = css`
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 ${size.gap}px 0;
    padding-right: ${CLOSE_BOX};
    font-size: ${size.title};
    /* The popup's one weight, not the heading's bold: hierarchy is size and
       colour tier (scaleConformance.test). */
    font-weight: inherit;
    color: ${COLORS.TEXT_COLOR};
    overflow-wrap: anywhere;
  `;
  const closeStyle = css`
    position: absolute;
    top: ${size.pad - 6}px;
    right: ${size.pad - 6}px;
    width: ${CLOSE_BOX};
    height: ${CLOSE_BOX};
    display: grid;
    place-items: center;
  `;
  const bodyStyle = css`
    margin: 0 0 ${size.pad - 2}px 0;
    line-height: 1.5;
  `;
  const reviewsStyle = css`
    margin: -${size.gap}px 0 ${size.pad - 6}px 0;
  `;
  const rateStyle = css`
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    width: 100%;
    height: ${CONTROL.DEFAULT};
  `;
  const quietLinksStyle = css`
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px 20px;
    margin-top: 10px;
  `;
  const quietLinkStyle = css`
    padding: 0;
    background: none;
    border: none;
    font: inherit;
    color: ${COLORS.TEXT_COLOR};
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  `;

  return (
    <aside
      aria-labelledby={TITLE_ID}
      data-testid="review-card"
      ref={cardRef}
      onKeyDown={onKeyDown}
      css={cardStyle}
    >
      <h2 id={TITLE_ID} css={titleStyle}>
        <ClickableTabKeeperMark
          markSize={size.mark}
          shutterOnMountAfterMs={parseInt(DURATION.MOVE, 10)}
        />
        <span>{t(titleKey)}</span>
      </h2>
      <div css={closeStyle}>
        <Icon
          type="close"
          size={ICON.DEFAULT}
          ariaLabel={t('Not now')}
          onClick={notNow}
          style="padding: 4px;"
        />
      </div>
      <p css={bodyStyle}>{t(bodyKey)}</p>
      {/* KAN-1044. Other people's words, last before the button. */}
      <div css={reviewsStyle}>
        <StoreReviews landsOnReview={landsOnReview} onOpenStore={lookAtStore} />
      </div>
      <button type="button" css={[buttons.filled, rateStyle]} onClick={rate}>
        <Icon
          type="star"
          size={ICON.MEDIUM}
          color={COLORS.PRIMARY_COLOR}
          disable={true}
          style="padding: 0;"
        />
        <span>{t('Rate Tab Keeper')}</span>
      </button>
      <div css={quietLinksStyle}>
        {/* KAN-864. A real link: the click closes the card, the browser opens the mail. */}
        <a
          href={feedbackMailLink(language, APP_VERSION)}
          css={quietLinkStyle}
          onClick={notNow}
        >
          {t('Share feedback')}
        </a>
        {offersNoThanks && (
          <button type="button" css={quietLinkStyle} onClick={noThanks}>
            {t('No thanks')}
          </button>
        )}
      </div>
    </aside>
  );
}
