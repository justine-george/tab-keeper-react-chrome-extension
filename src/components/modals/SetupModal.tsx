import { DIALOG_LEAVE, useLeaveRef } from '../common/popoverMotion';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { css } from '@emotion/react';

import Icon from '../common/Icon';
import ProgressLine from '../common/ProgressLine';
import DefaultViewCards from '../common/DefaultViewCards';
import BookmarksImportSource from '../common/BookmarksImportSource';
import SlidingPair from '../common/SlidingPair';
import { SETTINGS_PAIR_METRICS } from '../common/slidingPairMetrics';
import TabKeeperMark from '../common/TabKeeperMark';
import { ShortcutList } from '../common/ShortcutList';
import { slidingPairColors } from '../common/slidingPairColors';
import { pressedCellStyle } from '../common/pressedCellStyle';
import { pickTheme } from '../settings/rightpane/pickMotion';
import { useCheckPop } from '../settings/rightpane/useCheckPop';
import ThemeSwatch from '../settings/rightpane/ThemeSwatch';
import { chromeLanguageOrder } from '../settings/rightpane/languageOptions';
import { themeChoices } from '../settings/rightpane/themeChoices';
import { useFontFamily } from '../../hooks/useFontFamily';
import { useThemeColors } from '../../hooks/useThemeColors';
import {
  openShortcutsBeside,
  useCommandShortcuts,
} from '../../hooks/useCommandShortcuts';
import type { AppDispatch, RootState } from '../../redux/store';
import { leaveSetup, type SetupExit } from '../../redux/firstOpenFollowUps';
import { selectImportedSessionIds } from '../../redux/bookmarkImport';
import {
  areSetupChoicesEqual,
  selectSetupChoices,
} from '../../redux/setupChoices';
import { openCloudConsentModal } from '../../redux/slices/globalStateSlice';
import {
  cloudSyncAllowed,
  setAutoSync,
  setNeverAskAgainForTabGroups,
  setTheme,
  type Language,
} from '../../redux/slices/settingsDataStateSlice';
import { chooseLanguage } from '../../redux/languageChoice';
import {
  removeTabGroupsPermission,
  requestTabGroupsPermission,
} from '../../utils/functions/permissions';
import { shouldAskTabGroupsInSetup } from '../../utils/functions/tabGroupsOffer';
import { PRIVACY_POLICY_LINK } from '../../utils/constants/common';
import { ICON, RADIUS, TYPE } from '../../styles/scale';
import {
  dialogButtonStyles,
  flushLinkCss,
  pairCss,
  tallButtonCss,
} from './dialogButtons';
import { dialogTitleSize } from './dialogTitleSize';
import { setupFinePrintCss } from './setupFinePrint';
import { dialogRiseCss } from './dialogRise';
import { holdStep, playStep, type StepBefore } from './setupStepMotion';
import { useHasRisen } from '../../hooks/useHasRisen';
import { corners } from '../../styles/corners';
import { dialogFitsWindow } from './dialogFit';

const TITLE_ID = 'setup-title';
type Step =
  | 'theme'
  | 'language'
  | 'defaultView'
  | 'shortcut'
  | 'tabGroups'
  | 'import'
  | 'sync';
const FIRST_STEPS: readonly Step[] = [
  'theme',
  'language',
  'defaultView',
  'shortcut',
];
// Where the caption's link goes in its translated sentence: an invisible separator it is split on.
const LINK_SLOT = '\u2063';

// KAN-7 §5. A new install, in the full view. Each pick applies at once; Done,
// Skip setup, ✕ and Esc end it for good. Only a closed tab leaves it pending.
export const SetupModal: React.FC = () => {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t, i18n } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const theme = useSelector((s: RootState) => s.settingsDataState.theme);
  const language = useSelector((s: RootState) => s.settingsDataState.language);
  // KAN-1031. A pick pops the new cell's check in.
  const languageCells = useRef<HTMLDivElement>(null);
  useCheckPop(languageCells, language);
  const settings = useSelector((s: RootState) => s.settingsDataState);
  const hasTabGroups = useSelector(
    (s: RootState) => s.globalState.hasTabGroupsPermission
  );
  const importedCount = useSelector(selectImportedSessionIds).length;
  // KAN-862. The import step shows what came in while setup was open, not before.
  const [importedAtOpen] = useState(importedCount);
  // KAN-1075. A skip after a pick says the pick was kept.
  const choices = useSelector(selectSetupChoices, areSetupChoicesEqual);
  const [choicesAtOpen] = useState(choices);
  const shortcuts = useCommandShortcuts();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  // KAN-982. On its way out a copy fades with its dim.
  const leaveRef = useLeaveRef<HTMLDialogElement>(DIALOG_LEAVE, dialogRef);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hasMoved = useRef(false);
  const [stepIndex, setStepIndex] = useState(0);
  // KAN-1033. The step's own contents and the buttons, for its change's motion.
  const stepRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const stepBefore = useRef<StepBefore | null>(null);
  const holdStepFor = (dir: 1 | -1) => {
    const dialog = dialogRef.current;
    const contents = stepRef.current;
    stepBefore.current =
      dialog && contents
        ? holdStep(
            dialog,
            contents,
            nextRef.current,
            backRef.current !== null,
            dir
          )
        : null;
  };
  // Chrome's language first, fixed for the dialog's life: a pick presses its cell where it is.
  const [languages] = useState(chromeLanguageOrder);
  // A9: asked as setup opens and again as the shortcut step is left; null until Chrome answers.
  const [asksTabGroups, setAsksTabGroups] = useState<boolean | null>(null);
  useEffect(() => {
    let isLive = true;
    void shouldAskTabGroupsInSetup().then((asks) => {
      if (isLive) setAsksTabGroups(asks);
    });
    return () => {
      isLive = false;
    };
  }, []);
  const steps: readonly Step[] = [
    ...FIRST_STEPS,
    ...(asksTabGroups === true ? (['tabGroups'] as const) : []),
    // KAN-862. Before sync, so what comes in is there when sync is offered.
    'import',
    'sync',
  ];
  const step: Step = steps[Math.min(stepIndex, steps.length - 1)];
  const isLast = step === 'sync';
  const pairCaptionId = useId();

  // Opens unlit (KAN-243): the dialog holds the focus, not its first control.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    }
  }, []);

  // KAN-1033. The step drawn, its change plays from what was held.
  useLayoutEffect(() => {
    const was = stepBefore.current;
    stepBefore.current = null;
    const dialog = dialogRef.current;
    const contents = stepRef.current;
    const foot = footRef.current;
    if (was && dialog && contents && foot) {
      playStep(dialog, contents, foot, nextRef.current, backRef.current, was);
    }
  }, [stepIndex]);

  // D5. A new step takes the focus to its heading, so it is announced.
  useEffect(() => {
    if (hasMoved.current) headingRef.current?.focus();
  }, [stepIndex]);

  const goTo = (index: number) => {
    hasMoved.current = true;
    holdStepFor(index > stepIndex ? 1 : -1);
    setStepIndex(index);
  };
  const leave = (exit: SetupExit) => void dispatch(leaveSetup(exit));
  const dismiss = () =>
    leave({
      kind: 'dismissed',
      hasChanged: !areSetupChoicesEqual(choicesAtOpen, choices),
    });
  const next = async () => {
    const from = stepIndex;
    if (step === 'shortcut')
      setAsksTabGroups(await shouldAskTabGroupsInSetup());
    // Q9 2a: Next with step 5 Off is the answer the pop-up offer would ask for.
    if (step === 'tabGroups' && !hasTabGroups) {
      dispatch(setNeverAskAgainForTabGroups());
    }
    hasMoved.current = true;
    holdStepFor(1);
    // A Go back pressed while Chrome answered wins over this late move.
    setStepIndex((at) => (at === from ? from + 1 : at));
  };
  const pickLanguage = (next: Language) => dispatch(chooseLanguage(next, i18n));

  const buttons = dialogButtonStyles(COLORS);
  const titleSize = dialogTitleSize();
  const hasRisen = useHasRisen(dialogRef);
  const pressed = slidingPairColors(COLORS);

  const dialogStyle = css`
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    margin: 0;
    padding: 20px;
    /* KAN-731: 600 keeps the sync caption on one line in every locale (KAN-519). */
    width: min(calc(100% - 32px), 600px);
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
    &:focus {
      outline: none;
    }
    &::backdrop {
      background: ${COLORS.MODAL_BACKDROP};
    }
  `;
  const titleRowStyle = css`
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 16px 0;
  `;
  const titleStyle = css`
    flex: 1;
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font-size: ${titleSize};
    /* KAN-654: the popup's one weight, not the heading's bold. */
    font-weight: inherit;
    color: ${COLORS.TEXT_COLOR};
  `;
  const stepHeadingStyle = css`
    margin: 0 0 12px 0;
    font-size: ${TYPE.BODY};
    font-weight: inherit;
    color: ${COLORS.TEXT_COLOR};
    &:focus {
      outline: none;
    }
  `;
  const swatchRowStyle = css`
    display: grid;
    grid-template-columns: repeat(4, max-content);
    gap: 14px;
  `;
  const languageGridStyle = css`
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  `;
  const cellStyle = css`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
    /* Fixed, so the check's padded box never resizes the pressed row. */
    height: 3rem;
    padding-block: 0;
  `;
  const pressedCell = css`
    ${pressedCellStyle(COLORS)}
  `;
  const fineStyle = css`
    margin: 12px 0 0 0;
    ${setupFinePrintCss(COLORS)}
  `;
  const pairRowStyle = css`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 12px;
  `;
  const pairLabelStyle = css`
    color: ${COLORS.TEXT_COLOR};
  `;
  const shortcutRowStyle = css`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    margin-top: 14px;
  `;
  const shortcutsPointerStyle = css`
    flex-basis: 100%;
    margin: 0;
    font-size: ${TYPE.SECONDARY};
    line-height: 1.35;
    color: ${COLORS.LABEL_L1_COLOR};
  `;
  const footerStyle = css`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 12px;
  `;
  const tall = tallButtonCss(24);

  // KAN-1074. Plain text: a link here would leave setup for the Settings page.
  const shortcutAction = (label: string) => (
    <div css={shortcutRowStyle}>
      <button
        type="button"
        css={[buttons.quiet, tall]}
        onClick={() => void openShortcutsBeside()}
      >
        {label}
      </button>
      <p data-shortcuts-pointer css={shortcutsPointerStyle}>
        {t('Every shortcut and gesture is listed in Settings › {{page}}.', {
          page: t('Shortcuts & gestures'),
        })}
      </p>
    </div>
  );

  // KAN-1025. A key per view; the toolbar action has no key by default.
  const shortcutBody: ReactNode =
    shortcuts === undefined ? null : (
      <>
        <ShortcutList
          rows={[
            {
              binding: shortcuts['open-compact-view'],
              label: t('Open the compact view'),
            },
            {
              binding: shortcuts['open-full-view'],
              label: t('Open the full view'),
            },
          ]}
        />
        {shortcutAction(t('Change shortcuts'))}
      </>
    );

  const [syncCaptionBefore, syncCaptionAfter = ''] = t(
    'Off: your sessions stay on this device. On asks you to confirm first, with what is stored and the {{policy}}.',
    { policy: LINK_SLOT }
  ).split(LINK_SLOT);

  const content: Record<Step, { heading: string; body: ReactNode }> = {
    theme: {
      heading: t('Pick a theme'),
      body: (
        <>
          <div css={swatchRowStyle}>
            {themeChoices(t).map(([id, palette, name]) => (
              <ThemeSwatch
                key={id}
                palette={palette}
                name={name}
                isActive={theme === id}
                onSelect={() => pickTheme(() => dispatch(setTheme(id)))}
              />
            ))}
          </div>
          <p css={fineStyle}>
            {t('You can change this any time in Settings.')}
          </p>
        </>
      ),
    },
    language: {
      heading: t('Which language do you prefer?'),
      body: (
        <div ref={languageCells} css={languageGridStyle}>
          {languages.map(([id, endonym]) => {
            const isActive = language === id;
            return (
              <button
                key={id}
                type="button"
                lang={id}
                aria-pressed={isActive}
                css={[buttons.quiet, cellStyle, isActive && pressedCell]}
                onClick={() => pickLanguage(id)}
              >
                {isActive && (
                  <Icon
                    type="check"
                    size={ICON.SMALL}
                    color={pressed.labelOnKnob}
                  />
                )}
                {endonym}
              </button>
            );
          })}
        </div>
      ),
    },
    defaultView: {
      heading: t('When you click Tab Keeper, open…'),
      body: (
        <>
          <DefaultViewCards />
          <p css={fineStyle}>
            {t('You can change this any time in Settings.')}
          </p>
        </>
      ),
    },
    shortcut: {
      heading: t('Open Tab Keeper from the keyboard'),
      body: shortcutBody,
    },
    tabGroups: {
      heading: t('Save tab groups too?'),
      body: (
        <>
          <div css={pairRowStyle}>
            <span css={pairLabelStyle}>{t('Save Tab Groups')}</span>
            <SlidingPair
              label={t('Save Tab Groups')}
              options={[
                { value: 'off', label: t('Off') },
                { value: 'on', label: t('On') },
              ]}
              value={hasTabGroups ? 'on' : 'off'}
              onChange={(chosen) => {
                if (chosen === 'on') requestTabGroupsPermission();
                else removeTabGroupsPermission();
              }}
              metrics={SETTINGS_PAIR_METRICS}
              describedBy={pairCaptionId}
            />
          </div>
          <p id={pairCaptionId} css={fineStyle}>
            {t(
              "Saved sessions keep each tab group's name and colour. Chrome will ask you to allow it."
            )}
          </p>
          <p css={fineStyle}>
            {t('You can change this any time in Settings.')}
          </p>
        </>
      ),
    },
    import: {
      heading: t('Already keep tabs somewhere?'),
      body: (
        <>
          <BookmarksImportSource
            importedInSetup={importedCount - importedAtOpen}
          />
          <p css={fineStyle}>
            {t('You can also import from Settings › Import.')}
          </p>
        </>
      ),
    },
    sync: {
      heading: t('Sync across your devices?'),
      body: (
        <>
          <div css={pairRowStyle}>
            <span css={pairLabelStyle}>{t('Auto Sync')}</span>
            <SlidingPair
              label={t('Auto Sync')}
              options={[
                { value: 'off', label: t('Off') },
                { value: 'on', label: t('On') },
              ]}
              value={cloudSyncAllowed(settings) ? 'on' : 'off'}
              onChange={(chosen) => {
                // KAN-259: On never syncs by itself; only the question's Sync does.
                if (chosen === 'on' && settings.cloudConsent !== 'granted') {
                  dispatch(
                    openCloudConsentModal({
                      variant: 'enable',
                      then: 'autoSync',
                    })
                  );
                  return;
                }
                dispatch(setAutoSync(chosen === 'on'));
              }}
              metrics={SETTINGS_PAIR_METRICS}
              describedBy={pairCaptionId}
            />
          </div>
          <p id={pairCaptionId} css={fineStyle}>
            {syncCaptionBefore}
            <a
              href={PRIVACY_POLICY_LINK}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => {
                e.preventDefault();
                chrome.tabs.create({ url: PRIVACY_POLICY_LINK });
              }}
            >
              {t('privacy policy')}
            </a>
            {syncCaptionAfter}
          </p>
          <p css={fineStyle}>
            {t('You can change this any time in Settings.')}
          </p>
        </>
      ),
    },
  };

  return (
    <dialog
      ref={leaveRef}
      // Focusable only by script, never by Tab; see the effect above.
      tabIndex={-1}
      css={[dialogStyle, dialogRiseCss(hasRisen)]}
      aria-labelledby={TITLE_ID}
      // Justine 2026-10-04: a prompt the user dismissed must not come back.
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      {asksTabGroups !== null && (
        <ProgressLine
          n={stepIndex + 1}
          total={steps.length}
          label={t('Step {{n}} of {{total}}', {
            n: stepIndex + 1,
            total: steps.length,
          })}
        />
      )}
      <div css={titleRowStyle}>
        <h2 id={TITLE_ID} css={titleStyle}>
          <TabKeeperMark size={ICON.DEFAULT} />
          {t('Make Tab Keeper yours')}
        </h2>
        {/* Named for what it does: it ends setup for good, as the link does. */}
        <Icon
          type="close"
          ariaLabel={t('Skip setup')}
          tooltipText={t('Skip setup')}
          onClick={dismiss}
        />
      </div>
      <div ref={stepRef} data-setup-step>
        <h3 ref={headingRef} tabIndex={-1} css={stepHeadingStyle}>
          {content[step].heading}
        </h3>
        {content[step].body}
      </div>
      <div ref={footRef} data-setup-foot css={footerStyle}>
        <button
          type="button"
          css={[buttons.link, flushLinkCss]}
          onClick={dismiss}
        >
          {t('Skip setup')}
        </button>
        {/* KAN-654: Next half as wide again as Back, once Back shows. */}
        <span css={stepIndex > 0 ? pairCss : undefined}>
          {stepIndex > 0 && (
            <button
              ref={backRef}
              type="button"
              css={[buttons.quiet, tall]}
              onClick={() => goTo(stepIndex - 1)}
            >
              {t('Back')}
            </button>
          )}
          {isLast ? (
            <button
              ref={nextRef}
              type="button"
              css={[buttons.filled, tall]}
              onClick={() => leave({ kind: 'done' })}
            >
              {t('Done')}
            </button>
          ) : (
            <button
              ref={nextRef}
              type="button"
              css={[buttons.filled, tall]}
              onClick={(e) => {
                // A double-click's second press would answer the next step unseen.
                if (e.detail > 1) return;
                void next();
              }}
            >
              {t('Next')}
            </button>
          )}
        </span>
      </div>
    </dialog>
  );
};
