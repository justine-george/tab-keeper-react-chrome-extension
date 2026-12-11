import { DIALOG_LEAVE, useLeaveRef } from '../common/popoverMotion';
import { useHasRisen } from '../../hooks/useHasRisen';
import { dialogRiseCss } from './dialogRise';
import { useEffect, useRef } from 'react';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { css } from '@emotion/react';

import TabKeeperMark from '../common/TabKeeperMark';
import { useFontFamily } from '../../hooks/useFontFamily';
import { useThemeColors } from '../../hooks/useThemeColors';
import type { AppDispatch } from '../../redux/store';
import { closeWhatsNew } from '../../redux/slices/globalStateSlice';
import { answerWhatsNew, type WhatsNewAnswer } from '../../redux/whatsNew';
import type { WhatsNewEntry } from '../../utils/constants/whatsNew';
import {
  anyTellsOfKeyMove,
  settingsPageOf,
  type ShownRelease,
} from '../../utils/functions/whatsNew';
import { WHATS_NEW_SINCE_KEY } from '../../utils/functions/whatsNewSince';
import {
  entryText,
  whatsNewKeys,
  type WhatsNewKeys,
} from '../../utils/functions/whatsNewKeys';
import { useCommandShortcuts } from '../../hooks/useCommandShortcuts';
import { useIsMac } from '../../hooks/useIsMac';
import { DIALOG, ICON, RADIUS, TYPE } from '../../styles/scale';
import {
  dialogButtonStyles,
  flushLinkCss,
  tallButtonCss,
} from './dialogButtons';
import { corners, trackClearOfCorners } from '../../styles/corners';
import { dialogTitleSize } from './dialogTitleSize';

const TITLE_ID = 'whats-new-title';

// KAN-861. The main changes since the version this person last ran, on the first open after an update.
// KAN-1101. It waits for the platform and Chrome's key bindings, so the keys it names never change once shown.
export const WhatsNewDialog: React.FC<{ shown: readonly ShownRelease[] }> = ({
  shown,
}) => {
  const keys = whatsNewKeys(useIsMac(), useCommandShortcuts());
  return keys === null ? null : <ShownWhatsNew shown={shown} keys={keys} />;
};

const ShownWhatsNew: React.FC<{
  shown: readonly ShownRelease[];
  keys: WhatsNewKeys;
}> = ({ shown, keys }) => {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  // KAN-982. On its way out a copy fades with its dim.
  const leaveRef = useLeaveRef<HTMLDialogElement>(DIALOG_LEAVE, dialogRef);
  const hasRisen = useHasRisen(dialogRef);

  // Opens unlit (KAN-243), with no entrance motion.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    }
  }, []);

  // Answered on another page: the key is gone, so it closes here too.
  useEffect(() => {
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>
    ) => {
      const change = changes[WHATS_NEW_SINCE_KEY];
      if (change && change.newValue === undefined) dispatch(closeWhatsNew());
    };
    chrome.storage.local.onChanged.addListener(onChanged);
    return () => chrome.storage.local.onChanged.removeListener(onChanged);
  }, [dispatch]);

  const answer = (a: WhatsNewAnswer) => () =>
    dispatch(answerWhatsNew(a, shown));
  const isSingle = shown.length === 1;
  const hasSettings = settingsPageOf(shown) !== null;

  const buttons = dialogButtonStyles(COLORS);
  const dialogStyle = css`
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    margin: 0;
    padding: 20px;
    width: ${DIALOG.WIDTH};
    max-width: none;
    max-height: calc(100vh - 48px);
    box-sizing: border-box;
    background-color: ${COLORS.PRIMARY_COLOR};
    color: ${COLORS.LABEL_L1_COLOR};
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    ${corners(RADIUS.DIALOG)}
    /* KAN-888. An open modal dialog is overflow: auto; at a high zoom this box itself scrolls into both corners. */
    ${trackClearOfCorners(RADIUS.DIALOG, ['top', 'bottom'])}
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.BODY};
    &[open] {
      display: flex;
      flex-direction: column;
    }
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
    margin: 0 0 16px 0;
    font-size: ${dialogTitleSize()};
    font-weight: inherit;
    color: ${COLORS.TEXT_COLOR};
  `;
  const scrollStyle = css`
    overflow-y: auto;
    min-height: 0;
    display: grid;
    gap: 18px;
    margin: 0 0 16px 0;
  `;
  const versionStyle = css`
    margin: 0 0 8px 0;
    padding-bottom: 4px;
    font-size: ${TYPE.SECONDARY};
    font-weight: normal;
    color: ${COLORS.LABEL_L2_COLOR};
    border-bottom: 1px solid ${COLORS.PANEL_BORDER_COLOR};
  `;
  const listStyle = css`
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 14px;
  `;
  const entryTitleStyle = css`
    margin: 0 0 4px 0;
    font-weight: 500;
    color: ${COLORS.TEXT_COLOR};
  `;
  const entryBodyStyle = css`
    margin: 0;
    line-height: 1.5;
  `;
  const footStyle = css`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  `;
  const endStyle = css`
    margin-left: auto;
  `;

  const list = (entries: readonly WhatsNewEntry[]) => (
    <ul css={listStyle}>
      {entries.map((entry) => {
        const text = entryText(entry, keys);
        return (
          <li key={entry.titleKey}>
            <p css={entryTitleStyle}>{t(text.titleKey, { ...keys })}</p>
            <p css={entryBodyStyle}>{t(text.bodyKey, { ...keys })}</p>
          </li>
        );
      })}
    </ul>
  );

  return (
    <dialog
      ref={leaveRef}
      tabIndex={-1}
      data-whats-new
      css={[dialogStyle, dialogRiseCss(hasRisen)]}
      aria-labelledby={TITLE_ID}
      onCancel={(e) => {
        e.preventDefault();
        answer('dismissed')();
      }}
    >
      <h2 id={TITLE_ID} css={titleStyle}>
        <TabKeeperMark size={ICON.DEFAULT} />
        {isSingle
          ? t("What's new in Tab Keeper {{version}}", {
              version: shown[0].version,
            })
          : t("What's new in Tab Keeper")}
      </h2>
      <div css={scrollStyle} data-whats-new-scroll>
        {isSingle
          ? list(shown[0].entries)
          : shown.map((release) => (
              <section key={release.version}>
                <h3 css={versionStyle}>{release.version}</h3>
                {list(release.entries)}
              </section>
            ))}
      </div>
      <div css={footStyle}>
        {anyTellsOfKeyMove(shown) && (
          <button
            type="button"
            css={[buttons.link, flushLinkCss]}
            onClick={answer('changeShortcuts')}
          >
            {t('Change shortcuts')}
          </button>
        )}
        {hasSettings && (
          <button
            type="button"
            css={[buttons.link, flushLinkCss]}
            onClick={answer('openSettings')}
          >
            {t('Open Settings')}
          </button>
        )}
        <button
          type="button"
          css={[buttons.filled, endStyle, tallButtonCss(24)]}
          onClick={answer('gotIt')}
        >
          {t('Got it')}
        </button>
      </div>
    </dialog>
  );
};
