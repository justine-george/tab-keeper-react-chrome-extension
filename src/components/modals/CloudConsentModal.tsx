import { DIALOG_LEAVE, useLeaveRef } from '../common/popoverMotion';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { css } from '@emotion/react';

import Icon from '../common/Icon';
import { focusRingOutsideCss } from '../common/focusRing';
import WelcomeHero from './WelcomeHero';
import WelcomeHeading from './WelcomeHeading';
import { WELCOME_SPACE, welcomeDialogPadding } from './welcomeSpace';
import { useFontFamily } from '../../hooks/useFontFamily';
import { useThemeColors } from '../../hooks/useThemeColors';
import { AppDispatch, RootState } from '../../redux/store';
import {
  closeCloudConsentModal,
  syncNowWhenSignedIn,
} from '../../redux/slices/globalStateSlice';
import {
  declineCloudConsent,
  grantCloudConsent,
  setAutoSync,
} from '../../redux/slices/settingsDataStateSlice';
import { welcomeGetStarted, welcomeShowMeHere } from '../../redux/firstRun';
import {
  playShutterClick,
  prepareShutterClick,
} from '../../utils/functions/uiSound';
import { PRIVACY_POLICY_LINK } from '../../utils/constants/common';
import { DIALOG, ICON, RADIUS, TYPE } from '../../styles/scale';
import {
  dialogButtonStyles,
  flushLinkCss,
  pairCss,
  tallButtonCss,
} from './dialogButtons';
import { dialogTitleSize } from './dialogTitleSize';
import { dialogRiseCss } from './dialogRise';
import { useHasRisen } from '../../hooks/useHasRisen';
import {
  canAnimate,
  markShutter,
  playGetStarted,
  prefersReducedMotion,
  type Motion,
} from './getStartedMotion';
import { useHeroLoop } from './useHeroLoop';
import { corners } from '../../styles/corners';
import { dialogFitsWindow } from './dialogFit';

const BRAND_ID = 'cloud-consent-brand';
const TITLE_ID = 'cloud-consent-title';
const BODY_ID = 'cloud-consent-body';

/**
 * The cloud question (KAN-259), asked before anything is uploaded.
 *
 * 'welcome' is a fresh install and asks nothing (KAN-410): what Tab Keeper
 * does, Get started into the full view, or Show me here into the popup run. Its
 * opening already recorded the device as local-only; sync comes later,
 * through 'enable'. 'existing' is a user whose sessions are already synced:
 * the current state first, then what is stored, then the question, then what
 * turning it off does and does not do -- a preference, not a confession.
 * 'enable' is the question asked when someone reaches for sync without having
 * said yes.
 *
 * The questions give two complete answers and no "OK" hiding a default.
 * Escape never grants: for an existing user it is Turn off sync (KAN-410), as
 * "currently synced" may be untrue and only a click may upload.
 * Same <dialog> contract as FocusConfirmModal.
 */
export const CloudConsentModal: React.FC = () => {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  // KAN-982. On its way out a copy fades with its dim.
  const leaveRef = useLeaveRef<HTMLDialogElement>(DIALOG_LEAVE, dialogRef);
  const getStartedRef = useRef<HTMLButtonElement>(null);
  const motion = useRef<Motion | null>(null);
  const loop = useHeroLoop();
  const { play, cancel } = loop;
  // Decided once: a still hero shows its end frame (reduced motion, or no Web Animations).
  const [heroFrame] = useState<'start' | 'end'>(() =>
    prefersReducedMotion() || typeof Element.prototype.animate !== 'function'
      ? 'end'
      : 'start'
  );
  // Opens UNLIT, as the rate prompt does (KAN-243): the dialog itself takes
  // the focus (tabIndex -1), so Escape still works and the first Tab lands on
  // the first control, but no button wears a ring on open. A lit button on a
  // consent screen reads as the answer already chosen, and the one this
  // dialog first lit was Turn off sync -- a settings change one accidental
  // Enter away. showModal() would otherwise focus the privacy-policy link.
  //
  // Escape remains the answer that changes nothing for each variant.

  const isOpen = useSelector(
    (s: RootState) => s.globalState.isCloudConsentModalOpen
  );
  const variant = useSelector(
    (s: RootState) => s.globalState.cloudConsentVariant
  );
  const then = useSelector((s: RootState) => s.globalState.cloudConsentThen);
  const answer = useSelector(
    (s: RootState) => s.settingsDataState.cloudConsent
  );

  // KAN-296. Another page answered: this one closes and writes nothing, or it would overwrite that answer.
  const answerWhenAsked = useRef(answer);
  useEffect(() => {
    if (isOpen && answer !== answerWhenAsked.current) {
      dispatch(closeCloudConsentModal());
    }
    answerWhenAsked.current = answer;
  }, [isOpen, answer, dispatch]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    }
    // Outside the open guard: StrictMode re-runs this with the dialog already open.
    const hero = dialog?.querySelector<HTMLElement>(
      '[data-hero-frame="start"]'
    );
    if (hero) play(hero);
    return cancel;
  }, [isOpen, play, cancel]);

  // Above the open guard, as every hook here is.
  const hasRisen = useHasRisen(dialogRef, isOpen);

  if (!isOpen) return null;

  // 'enable' Not now and Escape only close: a re-ask leaves the earlier answer as it is.
  const close = () => dispatch(closeCloudConsentModal());
  const decline = () => {
    dispatch(declineCloudConsent());
    close();
  };
  // A yes. What it does beyond recording consent depends on what the user
  // was doing: the Auto Sync toggle turns Auto Sync on; the existing user
  // keeps what they had; the cloud button gets its ONE sync, with Auto Sync
  // left as it was (Justine's case: "I pressed sync, it turned auto sync on"
  // -- it must not).
  const grant = () => {
    dispatch(grantCloudConsent());
    close();
    if (then === 'autoSync') {
      dispatch(setAutoSync(true));
    } else if (then === 'syncNow') {
      // KAN-266/289. Waits for sign-in, and a failed sign-in shows as a
      // failed sync. See syncNowWhenSignedIn.
      void dispatch(syncNowWhenSignedIn());
    }
  };
  // The moment plays once; a press while it plays does nothing.
  const getStarted = () => {
    if (motion.current !== null) return;
    loop.finish();
    const dialog = dialogRef.current;
    const button = getStartedRef.current;
    if (
      dialog === null ||
      button === null ||
      prefersReducedMotion() ||
      !canAnimate(dialog)
    ) {
      // No beat is drawn, so the click sounds at the press.
      playShutterClick();
      void dispatch(welcomeGetStarted());
      return;
    }
    motion.current = playGetStarted({
      button,
      shutter: markShutter(dialog, BRAND_ID),
      dialog,
      onShutterStart: prepareShutterClick,
      onShutterShut: playShutterClick,
    });
    // R12: cut short or not, Get started was chosen and completes.
    void motion.current.finished.then(() => {
      motion.current = null;
      void dispatch(welcomeGetStarted());
    });
  };
  // Esc is Show me here (KAN-516); during Get started's beat either cuts the beat short, and Get started completes (R12).
  const showMeHere = () => {
    if (motion.current !== null) {
      motion.current.cancel();
      return;
    }
    void dispatch(welcomeShowMeHere());
  };
  // Escape never uploads: existing declines (KAN-410), enable changes nothing,
  // and the welcome's Escape is Show me here.
  const handleCancel =
    variant === 'welcome'
      ? showMeHere
      : variant === 'existing'
        ? decline
        : close;

  const buttons = dialogButtonStyles(COLORS);
  const titleSize = dialogTitleSize();

  const dialogStyle = css`
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    margin: 0;
    padding: 20px;
    width: ${DIALOG.WIDTH};
    max-width: none;
    ${dialogFitsWindow()}
    background-color: ${COLORS.PRIMARY_COLOR};
    color: ${COLORS.LABEL_L1_COLOR};
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    ${corners(RADIUS.DIALOG)}
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.BODY};
    &[open] {
      display: block;
    }
    /* Focused by script only; a ring on the container would say "this box
       is a control". Tab never reaches it, so nothing is lost. */
    &:focus {
      outline: none;
    }
    &::backdrop {
      background: ${COLORS.MODAL_BACKDROP};
    }
  `;
  const titleStyle = css`
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 12px 0;
    font-size: ${titleSize};
    /* KAN-654: the popup's one weight, not the heading's bold. */
    font-weight: inherit;
    color: ${COLORS.TEXT_COLOR};
  `;
  const bodyStyle = css`
    margin: 0 0 12px 0;
    line-height: 1.5;
    color: ${COLORS.LABEL_L1_COLOR};
  `;
  // KAN-1059. The welcome sits under its cover, with more room at its sides and bottom.
  const welcomeDialogStyle = css`
    padding: ${welcomeDialogPadding};
  `;
  const welcomeBodyStyle = css`
    text-wrap: pretty;
  `;
  // §5: the hint is smaller, in the fine print's style.
  const hintStyle = css`
    margin: 0 0 ${WELCOME_SPACE.TEXT_TO_ACTIONS}px 0;
    text-wrap: pretty;
    font-size: ${TYPE.SECONDARY};
    line-height: 1.5;
    color: ${COLORS.LABEL_L1_COLOR};
  `;
  const welcomeActionsStyle = css`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  `;
  const endStyle = css`
    margin-left: auto;
  `;
  // KAN-623. As About's ★ Rate Tab Keeper: the glyph first, in the filled button's text colour.
  const iconLabelStyle = css`
    display: inline-flex;
    align-items: center;
    gap: 8px;
  `;
  const questionStyle = css`
    margin: 0 0 12px 0;
    color: ${COLORS.TEXT_COLOR};
  `;
  const fineStyle = css`
    margin: 0 0 20px 0;
    font-size: ${TYPE.SECONDARY};
    line-height: 1.5;
    color: ${COLORS.LABEL_L1_COLOR};
    a {
      color: ${COLORS.TEXT_COLOR};
      ${focusRingOutsideCss(COLORS)}
    }
  `;
  // KAN-654: the way out, then the yes half as wide again, at the right.
  const actionsStyle = css`
    ${pairCss}
    margin-left: auto;
  `;
  const tall = tallButtonCss(24);
  const policyLink = (
    <a
      href={PRIVACY_POLICY_LINK}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => {
        e.preventDefault();
        chrome.tabs.create({ url: PRIVACY_POLICY_LINK });
      }}
    >
      {t('Read the privacy policy')}
    </a>
  );

  return (
    <dialog
      ref={leaveRef}
      // Focusable only by script, never by Tab; see the effect above.
      tabIndex={-1}
      css={[
        dialogStyle,
        variant === 'welcome' && welcomeDialogStyle,
        dialogRiseCss(hasRisen),
      ]}
      aria-labelledby={
        variant === 'welcome' ? `${BRAND_ID} ${TITLE_ID}` : TITLE_ID
      }
      aria-describedby={BODY_ID}
      onCancel={(e) => {
        e.preventDefault();
        handleCancel();
      }}
    >
      {variant === 'welcome' ? (
        <>
          <WelcomeHero
            frame={heroFrame}
            sideInset={WELCOME_SPACE.SIDE}
            isResting={loop.isResting}
            onReplay={() => {
              const hero = dialogRef.current?.querySelector<HTMLElement>(
                '[data-hero-frame="start"]'
              );
              if (hero) play(hero);
            }}
          />
          <WelcomeHeading
            brandId={BRAND_ID}
            headlineId={TITLE_ID}
            lines={[t('Manage tabs now.'), t('Keep them for later.')]}
          />
          <p id={BODY_ID} css={[bodyStyle, welcomeBodyStyle]}>
            {t('Save every window in one click, and open it again any time.')}
          </p>
          <p css={hintStyle}>
            {t('Get started opens the full view in a new tab.')}
          </p>
          <div css={welcomeActionsStyle}>
            <button
              type="button"
              css={[buttons.link, flushLinkCss]}
              onClick={showMeHere}
            >
              {t('Show me here')}
            </button>
            <button
              ref={getStartedRef}
              type="button"
              css={[buttons.filled, endStyle, iconLabelStyle, tall]}
              onClick={getStarted}
            >
              {/* KAN-623. Get started opens the full view in its own tab. */}
              <Icon
                type="open_in_full"
                size={ICON.SMALL}
                color={COLORS.PRIMARY_COLOR}
                disable={true}
                style="padding: 0;"
              />
              <span>{t('Get started')}</span>
            </button>
          </div>
        </>
      ) : variant === 'enable' ? (
        <>
          <h2 id={TITLE_ID} css={titleStyle}>
            <Icon
              type="cloud"
              size={ICON.DEFAULT}
              disable={true}
              style="padding: 0;"
            />
            {t('Sync your sessions across devices?')}
          </h2>
          <p id={BODY_ID} css={bodyStyle}>
            {t('EnableSyncBody')}
          </p>
          <p css={fineStyle}>
            {then === 'syncNow' ? t('EnableSyncOnceFine') : t('EnableSyncFine')}{' '}
            {policyLink}
          </p>
          <div css={actionsStyle}>
            <button type="button" css={[buttons.quiet, tall]} onClick={close}>
              {t('Not now')}
            </button>
            <button type="button" css={[buttons.filled, tall]} onClick={grant}>
              {t('Sync')}
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 id={TITLE_ID} css={titleStyle}>
            <Icon
              type="cloud_done"
              size={ICON.DEFAULT}
              disable={true}
              style="padding: 0;"
            />
            {t('Your sessions are currently synced')}
          </h2>
          <p id={BODY_ID} css={bodyStyle}>
            {t('ExistingSyncBody')}
          </p>
          <p css={questionStyle}>
            {t('Would you like to keep sync on for this device?')}
          </p>
          <p css={fineStyle}>
            {t('ExistingSyncOff')} {policyLink}
          </p>
          <div css={actionsStyle}>
            <button type="button" css={[buttons.quiet, tall]} onClick={decline}>
              {t('Turn off sync')}
            </button>
            <button type="button" css={[buttons.filled, tall]} onClick={grant}>
              {t('Keep sync on')}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
};
