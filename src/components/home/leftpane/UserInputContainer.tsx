import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { useDispatch, useSelector, useStore } from 'react-redux';

import { css } from '@emotion/react';

import Button from '../../common/Button';
import { DropBoxLabel } from '../../common/dropBox';
import { dropBoxStyle } from '../../common/dropBoxStyle';
import OverflowMenu from '../../common/OverflowMenu';
import { NormalLabel } from '../../common/Label';
import TextBox from '../../common/TextBox';
import { useSavedSearch } from '../../../hooks/useSavedSearch';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { corners, flushIn } from '../../../styles/corners';
import { RADIUS, TYPE } from '../../../styles/scale';
import { AppDispatch, type RootState } from '../../../redux/store';
import {
  captureOpenWindows,
  isNameSourceNoise,
  isNotANameSource,
  isTabKeeperPage,
  type CaptureScope,
} from '../../../utils/functions/capture';
import { dropNotificationCount } from '../../../utils/functions/sessionExportHtml';
import { selectRunAwaitsSave, takeRunSave } from '../../../redux/firstRun';
import { saveToTabContainer } from '../../../redux/slices/tabContainerDataStateSlice';
import { unfoldForNewSession } from '../../../redux/unfoldForNewSession';
import { normalizeTitle } from '../../../utils/functions/local';
import { exportOpenWindows } from '../exportOpenWindows';
import { copyAllLinksItem } from '../../common/rowMenu/copyAllLinksItem';
import { copySessionLinks } from '../../../utils/functions/copySessionLinks';
import { tidySessionForExport } from '../../../utils/functions/sessionExportHtml';
import { showToast } from '../../../redux/slices/globalStateSlice';
import { TOAST_MESSAGES } from '../../../utils/constants/common';
import {
  isTabView,
  pickNameSourceTab,
} from '../../../utils/functions/viewMode';
import { useTranslation } from 'react-i18next';
import { useNewSessionReceiver } from './useNewSessionReceiver';
import { otherScope, SAVE_OF } from './saveScopes';
import { afterFirstSavePop } from './afterFirstSavePop';
import FirstSavePop from './FirstSavePop';
import {
  provideHeaderSave,
  type HeaderSave,
  type PopOrigin,
} from './headerSave';
import { SAVE_SEGMENT_CORNERS, SAVE_SEGMENT_WIDTH } from './saveSegment';
import { useMarkHadSavedSession } from '../../../hooks/useMarkHadSavedSession';
import { onFirstClickOnly } from '../../common/firstClickOnly';
import { panes, prepareLayoutGlide } from '../../common/layoutGlide';

export default function UserInputContainer() {
  const { t, i18n } = useTranslation();
  const COLORS = useThemeColors();
  const dispatch: AppDispatch = useDispatch();
  const store = useStore<RootState>();
  const { isSearching } = useSavedSearch();
  useMarkHadSavedSession();

  const [newTitle, setNewTitle] = useState<string>('');
  const [currentTabName, setCurrentTabName] = useState<string>('');
  const [popFrom, setPopFrom] = useState<PopOrigin | null>(null);
  const awaitsRunSave = useSelector(selectRunAwaitsSave);
  // KAN-635. The button and Enter save this; the menu saves the other.
  const buttonScope = useSelector(
    (state: RootState) => state.settingsDataState.defaultSaveScope
  );
  const buttonSave = SAVE_OF[buttonScope];
  const menuScope = otherScope(buttonScope);
  // Once touched, the field is the user's for the rest of the page's run.
  const [isPrefillDropped, setPrefillDropped] = useState(false);
  // §8: an untouched field shows the name an empty save would use right now.
  const prefill =
    awaitsRunSave &&
    !isPrefillDropped &&
    newTitle === '' &&
    currentTabName !== ''
      ? normalizeTitle(currentTabName) || t('New Tab Group')
      : null;

  const sessionName = () =>
    normalizeTitle(prefill ?? newTitle) ||
    normalizeTitle(currentTabName) ||
    t('New Tab Group');

  // KAN-922. Every open window, as Save all would capture them: the popup has no Currently open to copy from.
  const copyLinksLayout = useSelector(
    (state: RootState) => state.settingsDataState.copyLinksLayout
  );
  const copyAllLinks = copyAllLinksItem(
    async () => {
      const session = await captureOpenWindows(sessionName(), 'all-windows');
      if (!session) {
        void dispatch(showToast({ toastText: TOAST_MESSAGES.NOTHING_TO_SAVE }));
        return null;
      }
      return copySessionLinks(
        tidySessionForExport(session),
        t,
        i18n.language,
        copyLinksLayout
      );
    },
    { t, dispatch }
  );

  // Only a stored session consumes the name, and never text typed since.
  const consumeName = useCallback(
    (typed: string) => setNewTitle((now) => (now === typed ? '' : now)),
    []
  );

  // KAN-394 P3. From a carriable drag's pick-up the row is a New session target.
  const rowRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  // KAN-1094. The save button and its ⋮: a right-click on either opens the ⋮ menu.
  const saveGroupRef = useRef<HTMLDivElement>(null);
  const takesCarry = useNewSessionReceiver(
    rowRef,
    targetRef,
    newTitle,
    consumeName
  );

  useEffect(() => {
    // Guards loadSuggestion below against setting state after this
    // component has unmounted -- its query crosses an await, and a popup
    // that closes mid-query must not resume into a dead component.
    // handleVisibilityChange (further down) does NOT read this: it only
    // ever runs in the tab view, whose page is not torn down the way the
    // popup is, and removeEventListener (its own cleanup, below) is what
    // stops it from running at all once this effect unmounts.
    let cancelled = false;

    // A "(3) Gmail" badge is stale the moment it is saved.
    function cleanSuggestion(title: string | undefined): string {
      return title ? dropNotificationCount(title) : t('New Tab Group');
    }

    async function fetchSuggestedTitle(): Promise<string | undefined> {
      if (isTabView()) {
        // In the tab the active tab is Tab Keeper: the most recent tab that names something (D15).
        const tabsOfWindow = await new Promise<chrome.tabs.Tab[]>((resolve) =>
          chrome.tabs.query({ currentWindow: true }, (tabs) => resolve(tabs))
        );
        return pickNameSourceTab(tabsOfWindow, isNotANameSource)?.title;
      }
      // KAN-299. A popup over Tab Keeper's own page falls back the same way.
      const [activeTab] = await new Promise<chrome.tabs.Tab[]>((resolve) =>
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) =>
          resolve(tabs)
        )
      );
      if (activeTab === undefined || isNameSourceNoise(activeTab))
        return undefined;
      if (!isTabKeeperPage(activeTab)) return activeTab.title;
      const tabsOfWindow = await new Promise<chrome.tabs.Tab[]>((resolve) =>
        chrome.tabs.query({ currentWindow: true }, (tabs) => resolve(tabs))
      );
      return pickNameSourceTab(tabsOfWindow, isNotANameSource)?.title;
    }

    async function loadSuggestion() {
      const suggested = cleanSuggestion(await fetchSuggestedTitle());
      if (cancelled) return;
      setCurrentTabName(suggested);
    }

    loadSuggestion();

    // KAN-299. Tab-view only: the popup remounts on every open, so its
    // mount-once suggestion above is never stale enough to matter, but the
    // tab can sit open for days -- long enough for the tab this suggestion
    // was drawn from to no longer be the most recently used one. Recompute
    // whenever the page becomes visible again.
    if (!isTabView()) {
      return () => {
        cancelled = true;
      };
    }

    async function handleVisibilityChange() {
      if (document.visibilityState !== 'visible') return;
      const suggested = cleanSuggestion(await fetchSuggestedTitle());

      // The name an empty save uses must follow the current tab.
      setCurrentTabName(suggested);
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
    // `t` is deliberately not a dependency. The mount-time suggestion above
    // must run only once, on mount; re-running the whole effect on a
    // language change would re-attach the visibility listener a second time.
    // Nothing is lost by omitting it either -- the language can only be
    // changed from the settings page, which unmounts this component, so the
    // next mount already picks up the new language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateUserInput(e: React.ChangeEvent<HTMLInputElement>) {
    setNewTitle(e.target.value);
    if (awaitsRunSave) setPrefillDropped(true);
  }

  // The scope is this row's word (KAN-5), read from Default save here (KAN-635).
  // Focus mode saves through this same captureOpenWindows before closing every
  // window, so nothing it does not pass itself may reach that path.
  // KAN-1038. from: where a save from another control was pressed; null from this row.
  // The origin is this save's alone: cleared once it is done, so no later pop (Open now's saves) bursts there.
  // onStored: told the new session's id as it lands in the list.
  async function createTabGroup(
    scope: CaptureScope,
    from: PopOrigin | null = null,
    onStored: (sessionId: string) => void = () => {}
  ) {
    setPopFrom(from);
    try {
      await saveScope(scope, onStored);
    } finally {
      setPopFrom(null);
    }
  }

  async function saveScope(
    scope: CaptureScope,
    onStored: (sessionId: string) => void
  ) {
    const typed = newTitle;
    // KAN-84. This was `newTitle || currentTabName`, which already intended a
    // fallback but only caught the empty string -- a whitespace-only name is
    // truthy, so it passed straight through and produced a session with no
    // visible name and no accessible name on its row.
    //
    // A fallback rather than a refusal, unlike the rename path: there is no
    // prior title here to keep, so refusing would leave the user with no
    // session at all for a keystroke they may not have noticed. The last
    // resort is translated, because it is a name the user will see and can
    // rename.
    const title = sessionName();

    // KAN-279 D6 / KAN-300. In the tab, "the current window" includes Tab
    // Keeper's own page -- captureOpenWindows leaves every Tab Keeper page
    // out of its own accord now (isTabKeeperPage, capture.ts), so there is
    // nothing left for this call site to ask for.
    const containerData = await captureOpenWindows(title, scope);
    // KAN-522. Nothing but Tab Keeper in scope: say so rather than do nothing.
    if (!containerData) {
      void dispatch(
        showToast({
          toastText:
            scope === 'current-window'
              ? TOAST_MESSAGES.NOTHING_TO_SAVE_IN_WINDOW
              : TOAST_MESSAGES.NOTHING_TO_SAVE,
        })
      );
      return;
    }

    const popsBefore = store.getState().globalState.firstSavePops;
    // KAN-988. The new row fades in as the sessions below glide down.
    prepareLayoutGlide(panes('sessions'), 'arrive');
    await dispatch(saveToTabContainer({ container: containerData, scope }));
    // A save can store nothing (every tab already saved, KAN-906): only a session in the list is told.
    if (
      store
        .getState()
        .tabContainerDataState.tabGroups.some(
          (g) => g.tabGroupId === containerData.tabGroupId
        )
    )
      onStored(containerData.tabGroupId);
    dispatch(unfoldForNewSession());
    consumeName(typed);
    // KAN-875. The tour's next card waits for the first save's pop (his pick, option 4).
    await afterFirstSavePop(store, popsBefore);
    // Every save on the run's save step is the run's (KAN-876).
    // The field's suggested name is `prefill`, never `typed`.
    dispatch(
      takeRunSave(containerData.tabGroupId, normalizeTitle(typed) !== '')
    );
  }

  // The empty state's button saves as this row's button does, through the latest render's closure.
  const saveFrom: HeaderSave = (from, onStored) =>
    createTabGroup(buttonScope, from, onStored);
  const headerSaveRef = useRef(saveFrom);
  useLayoutEffect(() => {
    headerSaveRef.current = saveFrom;
  });
  useEffect(
    () =>
      provideHeaderSave((from, onStored) =>
        headerSaveRef.current(from, onStored)
      ),
    []
  );

  const containerStyle = css`
    position: relative;
    display: flex;
    justify-content: space-between;
    align-items: stretch;
  `;

  // Over the whole row; App.css shows it on the New session marker (setDragNewSession).
  const sessionTargetStyle = css`
    position: absolute;
    inset: 0;
    visibility: hidden;
    pointer-events: none;
  `;

  /**
   * The row's height, set by an invisible column rather than a number (KAN-492).
   *
   * The session header card beside this column is a title line, two caption
   * lines and a row of icons; the header above this row is the same icons in
   * 24px of padding. The row makes up the difference so the two end on one
   * line: two of the card's caption lines, drawn here, plus 26px for the
   * card's 8px offset, 2px of border, 32px title line and 8px above its icons,
   * less this header's 24px. The captions' height comes from the font, not a
   * constant, so only the same labels keep pace at every font size. Pinned by
   * e2e/searchRowAlignment.spec.ts.
   */
  const rowHeightStyle = css`
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    width: 0;
    padding-top: 26px;
    overflow: hidden;
    visibility: hidden;
  `;
  const captionLine = (
    <NormalLabel value={'\u00a0'} size={TYPE.META} style="padding-top: 2px;" />
  );

  // The save button and the menu trigger share one border and one height with
  // the field beside them, so the row reads as one block. Box-sizing is
  // border-box globally (App.css), so the group's own border sits inside that
  // height and the row stays flush -- the segments take 100% of what is left.
  const saveGroupStyle = css`
    position: relative;
    display: flex;
    flex-shrink: 0;
    border: 1px solid ${COLORS.CONTROL_BORDER_COLOR};
    ${corners(RADIUS.PANEL)}
  `;

  return (
    <div
      ref={rowRef}
      data-save-row=""
      css={containerStyle}
      data-tour-anchor="save"
    >
      <TextBox
        id="name"
        name="name"
        value={prefill ?? newTitle}
        placeholder={t('Name the new session')}
        autoComplete="off"
        onChange={updateUserInput}
        onKeyEnter={isSearching ? undefined : () => createTabGroup(buttonScope)}
        style={`${isSearching ? '' : 'margin-right: 8px; '}height: auto;`}
      />
      {/* One wide save and a menu (KAN-208).

          The save-all button keeps the wide segment and its place at the
          right, where the only save button has always been. What moved is the
          narrow one: saving just the current window is now a menu item, beside
          the export of what is open.

          Two SAVES need two scopes, because a save is permanent and the wrong
          scope leaves clutter in the list. Export creates nothing until a
          button on the preview is pressed, and the preview's edit mode can
          hide a whole window -- so there is ONE export item, covering
          everything open, and the scope is chosen after seeing it rather than
          blind. That also matches a saved session, whose menu has one Save as PDF…
          whatever it holds.

          A third plus-bearing glyph in this group was ruled out: the group
          would then mean two different things (KAN-213's rule). The pair that
          used to live here measured 75% distinct, and the pair before that
          52% -- which is what "twins" looks like as a number. Re-measure
          before putting any second glyph back in this box.

          Labels instead of a glyph would beat icons outright and do not fit:
          the row is 339px and the German pair alone needed 318px of it. A menu
          item, though, carries words for free -- which is the whole reason the
          secondary save reads better there than it did as a glyph.

          KAN-635. Which save holds the wide segment is the Default save
          setting; the menu holds the other. Still one plus-bearing glyph.

          KAN-780. The saves' glyphs are now one window and two windows, each
          with the same plus badge: still a plus on a container, still
          "creates a session". The two measure 56.2% apart (the library_add /
          add_box pair they replaced, 54.0%), on purpose: one family, told
          apart by the windows. Open now's header shows them side by side. */}
      {!isSearching && (
        <div ref={saveGroupRef} css={saveGroupStyle}>
          <Button
            tooltipText={t(buttonSave.labelKey)}
            ariaLabel={t(buttonSave.labelKey)}
            iconType={buttonSave.icon}
            // KAN-698. A double-click saves once.
            onClick={onFirstClickOnly(() => createTabGroup(buttonScope))}
            style={`width: ${SAVE_SEGMENT_WIDTH}; height: 100%; padding: 0; flex-shrink: 0; border: none; ${SAVE_SEGMENT_CORNERS}`}
          />
          <FirstSavePop from={popFrom} />
          <OverflowMenu
            // The same name the session header's and the group row's menus
            // carry. Three controls in the popup now answer to it, which is
            // fine for a user -- each is read in its own context -- but it does
            // mean an e2e locator written on the name alone is ambiguous, and
            // Playwright's strict mode refuses it. The specs scope to this row
            // by the name box beside it.
            ariaLabel={t('More actions')}
            rightClickAreaRef={saveGroupRef}
            // The trigger sits at the END of the row, so the menu opens
            // leftward, staying inside this pane -- the opposite call from the
            // session header (KAN-193), whose trigger is near the start.
            //
            // The group is flex-shrink: 0, so every pixel here comes straight
            // out of the name box beside it, and `more_vert` inks only 4px of
            // its 24px box -- the rest is air worth giving back. Measured at
            // 790x550, the name box went 231 -> 239 -> 243 as this went
            // 40 -> 32 -> 28.
            //
            // 24px is the FLOOR, and this sits one step above it: below 24 two
            // things break at once -- the 24px glyph box overflows its own
            // control, and the target drops under WCAG 2.2 SC 2.5.8's 24x24
            // minimum. The spacing exception does not rescue it, because the
            // save button is 1px away, so a 24px circle centred here overlaps
            // its neighbour. 28 keeps 12px of air around the dots, so the
            // hover and pressed fills still read as a button rather than as a
            // box drawn tight around the glyph.
            //
            // `padding: 0` is what lets the box be narrower than 32 at all:
            // Icon otherwise adds 4px all round. Its height comes from
            // fillsHeight: the group inside its border, as the Button beside it
            // gets through `height: 100%`.
            fillsHeight
            triggerStyle={`width: 28px; padding: 0;
                         border-left: 1px solid ${COLORS.CONTROL_BORDER_COLOR};
                         ${flushIn(['top-right', 'bottom-right'], RADIUS.SQUARE)}`}
            items={[
              {
                key: `save-${menuScope}`,
                label: t(SAVE_OF[menuScope].labelKey),
                icon: SAVE_OF[menuScope].icon,
                onSelect: () => createTabGroup(menuScope),
              },
              { ...copyAllLinks, label: t('Copy links from open windows') },
              {
                key: 'export-open-windows',
                label: t('Save open windows as PDF'),
                icon: 'ios_share',
                onSelect: () => void exportOpenWindows(dispatch),
              },
            ]}
          />
        </div>
      )}
      <span aria-hidden="true" css={rowHeightStyle}>
        {captionLine}
        {captionLine}
      </span>
      {takesCarry && (
        <div
          ref={targetRef}
          data-new-session-target=""
          aria-hidden="true"
          css={[dropBoxStyle(COLORS), sessionTargetStyle]}
        >
          <DropBoxLabel text={t('CarryNewSessionTarget')} />
        </div>
      )}
    </div>
  );
}
