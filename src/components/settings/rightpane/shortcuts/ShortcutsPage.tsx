import { css } from '@emotion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { useCommandShortcuts } from '../../../../hooks/useCommandShortcuts';
import { useFontFamily } from '../../../../hooks/useFontFamily';
import { useIsMac } from '../../../../hooks/useIsMac';
import { useThemeColors } from '../../../../hooks/useThemeColors';
import type { RootState } from '../../../../redux/store';
import { useSearchShortcut } from '../../../../hooks/useSearchShortcut';
import { ICON, RADIUS, TYPE } from '../../../../styles/scale';
import { isTabView } from '../../../../utils/functions/viewMode';
import NoMatchState from '../../../common/NoMatchState';
import SearchRow from '../../../common/SearchRow';
import SlidingPair from '../../../common/SlidingPair';
import { SETTINGS_PAIR_METRICS } from '../../../common/slidingPairMetrics';
import { sectionInsetCss } from '../sectionInset';
import { filterTasks } from './filterTasks';
import { UNSET_WAY, wayPlainText } from './keycaps';
import { WayLine } from './WayLine';
import { SHORTCUT_TASKS, type Way } from './shortcutsContent';
import { visibleTasks, type WaysView } from './visibleWays';
import { mark, restore, type ReadingMark } from './holdReadingItem';
import { useSpanRows } from './useSpanRows';

/** The pill that shows every task. */
const ALL = 'AllTasks';

// KAN-1079. The search row's room above, and its height: rem, so it grows with the text as the rows do.
const SEARCH_ROOM = '4px';
const SEARCH_HEIGHT = '2.5rem';

/** KAN-1066, KAN-1079. Settings › Shortcuts & gestures: every way to do a thing, task by task. */
export function ShortcutsPage() {
  const { t } = useTranslation();
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const isMac = useIsMac();
  const commands = useCommandShortcuts();
  const defaultSave = useSelector(
    (state: RootState) => state.settingsDataState.defaultSaveScope
  );
  const isFullView = isTabView();

  const [query, setQuery] = useState('');
  const [pill, setPill] = useState(ALL);
  // The switch starts on the view you're in.
  const [view, setView] = useState<WaysView>(isFullView ? 'full' : 'compact');
  // Items showing all their ways, by key; per visit.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const searchRef = useRef<HTMLInputElement>(null);
  useSearchShortcut('shortcuts', () => searchRef.current?.focus());

  // The pinned bar's height, so the task headings stick under it.
  const barRef = useRef<HTMLDivElement>(null);
  const [barHeight, setBarHeight] = useState(0);
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    setBarHeight(bar.offsetHeight);
    // jsdom has no ResizeObserver.
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setBarHeight(bar.offsetHeight));
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  // Until Chrome names the platform, draw no keys rather than the wrong ones.
  const tasks =
    isMac === null
      ? []
      : filterTasks(
          visibleTasks(
            SHORTCUT_TASKS.filter(
              (task) => pill === ALL || task.heading === pill
            ),
            view,
            isMac,
            defaultSave
          ),
          query,
          (key) => wayPlainText(t(key), isMac, commands, t(UNSET_WAY))
        );

  // Full view: cards that fill the gaps under shorter ones, order kept.
  const cards = isFullView;
  const listsRef = useRef<HTMLDivElement>(null);
  useSpanRows(listsRef, cards, 10);

  // Switching views keeps the item you were reading where it was.
  const reading = useRef<ReadingMark | null>(null);
  const changeView = (next: WaysView) => {
    if (listsRef.current && barRef.current)
      reading.current = mark(listsRef.current, barRef.current);
    setView(next);
  };
  // After useSpanRows, so the cards already have their final rows.
  useLayoutEffect(() => {
    const last = reading.current;
    reading.current = null;
    if (last && listsRef.current) restore(listsRef.current, last);
  }, [view]);

  const inset = isFullView
    ? 'clamp(16px, 8%, 72px)'
    : `calc(${ICON.DEFAULT} + 12px)`;
  const endPad = isFullView ? 'clamp(16px, 8%, 72px)' : '16px';

  const search = (
    <div
      css={css`
        padding-top: ${SEARCH_ROOM};
      `}
    >
      <SearchRow
        text={query}
        onTextChange={setQuery}
        inputRef={searchRef}
        label={t('Search shortcuts and gestures')}
        // Full view: the row holds the inset, so 8% reads the pane's width as the headings' does, not the narrower field's.
        glassInset={isFullView ? '0px' : inset}
        glassBox="tight"
        textInset="10px"
        pane="shortcuts"
        emptyEscape="leave-field"
        rowHeight={SEARCH_HEIGHT}
        divider={false}
      />
    </div>
  );
  const waysFor = (
    <div
      css={css`
        flex: none;
        max-width: 100%;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 8px;
        font-family: ${FONT_FAMILY};
        font-size: ${TYPE.SECONDARY};
        color: ${COLORS.LABEL_L2_COLOR};
      `}
    >
      {/* The pair's own name carries it for a screen reader. */}
      <span
        aria-hidden="true"
        css={css`
          white-space: nowrap;
        `}
      >
        {t('Ways for')}
      </span>
      <SlidingPair
        label={t('Ways for')}
        options={[
          { value: 'compact', label: t('Compact view') },
          { value: 'full', label: t('Full view') },
        ]}
        value={view}
        onChange={changeView}
        metrics={SETTINGS_PAIR_METRICS}
      />
    </div>
  );

  const pillStyle = (on: boolean) => css`
    flex: none;
    height: 26px;
    padding: 0 11px;
    border-radius: ${RADIUS.CONTROL};
    border: 1px solid ${on ? 'transparent' : COLORS.PANEL_BORDER_COLOR};
    background: ${on ? COLORS.SELECTION_COLOR : 'transparent'};
    color: ${COLORS.TEXT_COLOR};
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.SECONDARY};
    cursor: pointer;
    white-space: nowrap;
    &:hover {
      background: ${on ? COLORS.SELECTION_COLOR : COLORS.HOVER_COLOR};
    }
  `;
  const headingStyle = css`
    ${sectionInsetCss()}
    position: sticky;
    /* Under the pinned bar, which itself sits 8px over the pane's top padding. */
    top: ${barHeight - 8}px;
    z-index: 2;
    margin: 0;
    padding-top: 8px;
    padding-bottom: 6px;
    background: ${COLORS.PRIMARY_COLOR};
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.META};
    font-weight: inherit;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: ${COLORS.LABEL_L2_COLOR};
    /* Rows fade out under it rather than cut off. */
    &::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      top: 100%;
      height: 12px;
      background: linear-gradient(${COLORS.PRIMARY_COLOR}, transparent);
      pointer-events: none;
    }
  `;
  const listStyle = css`
    ${sectionInsetCss()}
    list-style: none;
    margin: 12px 0 0;
    ${
      cards
        ? `display: grid;
         grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr));
         column-gap: 10px;
         grid-auto-rows: 1px;
         align-items: start;`
        : `display: flex;
         flex-direction: column;
         gap: 14px;
         max-width: 36rem;`
    }
  `;
  const cardStyle = css`
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    border-radius: ${RADIUS.PANEL};
    padding: 10px 14px;
  `;
  const whatStyle = css`
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.BODY};
    color: ${COLORS.TEXT_COLOR};
    line-height: 1.45;
  `;
  const wayStyle = css`
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.SECONDARY};
    color: ${COLORS.LABEL_L2_COLOR};
    line-height: 1.55;
    margin-top: 3px;
  `;
  const moreStyle = css`
    border: none;
    background: none;
    padding: 0;
    margin-top: 2px;
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.SECONDARY};
    line-height: 22px;
    color: ${COLORS.TEXT_COLOR};
    text-decoration: underline;
    text-decoration-color: ${COLORS.PANEL_BORDER_COLOR};
    text-underline-offset: 3px;
    cursor: pointer;
  `;

  const toggle = (key: string, open: boolean) => {
    const next = new Set(opened);
    if (open) next.add(key);
    else next.delete(key);
    setOpened(next);
  };

  const item = (
    heading: string,
    what: string,
    ways: readonly Way[],
    isMac: boolean
  ) => {
    const key = `${heading}/${what}`;
    const isOpen = opened.has(key);
    // The popup lists one way, then "+N more ways"; the cards list them all.
    const shown = cards || isOpen ? ways : ways.slice(0, 1);
    const rest = ways.length - shown.length;
    return (
      <li key={what} data-item={key} css={cards ? cardStyle : undefined}>
        <div css={whatStyle}>{t(what)}</div>
        {shown.map((way) => (
          <div key={way.text} css={wayStyle}>
            <WayLine text={way.text} isMac={isMac} commands={commands} />
          </div>
        ))}
        {rest > 0 && (
          <button
            type="button"
            css={moreStyle}
            onClick={() => toggle(key, true)}
          >
            {t('MoreWays', { count: rest })}
          </button>
        )}
        {!cards && isOpen && ways.length > 1 && (
          <button
            type="button"
            css={moreStyle}
            onClick={() => toggle(key, false)}
          >
            {t('Show fewer')}
          </button>
        )}
      </li>
    );
  };

  return (
    <div
      ref={listsRef}
      css={css`
        display: flex;
        flex-direction: column;
        /* The no-match block centres in the panel under the search, so this fills the panel. */
        flex: 1 0 auto;
      `}
    >
      <div
        ref={barRef}
        data-shortcuts-bar
        css={css`
          /* Starts where it pins, over the pane's 8px top padding, so scrolling never moves the search (KAN-1076). */
          position: sticky;
          top: -8px;
          z-index: 3;
          width: 100%;
          margin-top: -16px;
          padding-bottom: ${isFullView ? '0' : '2px'};
          background: ${COLORS.PRIMARY_COLOR};
        `}
      >
        {isFullView ? (
          <div
            css={css`
              display: flex;
              flex-wrap: wrap;
              align-items: center;
              column-gap: 12px;
              padding-left: ${inset};
              padding-right: ${endPad};
            `}
          >
            <div
              css={css`
                flex: 1 1 16rem;
                min-width: 0;
              `}
            >
              {search}
            </div>
            <div
              css={css`
                margin-left: auto;
                padding-block: ${SEARCH_ROOM};
              `}
            >
              {waysFor}
            </div>
          </div>
        ) : (
          <div
            css={css`
              padding-bottom: 0.5rem;
            `}
          >
            {search}
            <div
              css={css`
                padding-left: ${inset};
              `}
            >
              {waysFor}
            </div>
          </div>
        )}
      </div>
      <div
        css={css`
          width: 100%;
        `}
      >
        <div
          data-shortcuts-pills
          css={css`
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            /* The bar overlaps this block by 8px; these read as the same gap as search to switch. */
            margin-top: ${isFullView ? '8px' : '10px'};
            padding-left: ${inset};
            padding-right: ${endPad};
          `}
        >
          {[ALL, ...SHORTCUT_TASKS.map((task) => task.heading)].map(
            (heading) => (
              <button
                key={heading}
                type="button"
                aria-pressed={pill === heading}
                css={pillStyle(pill === heading)}
                onClick={() => setPill(heading)}
              >
                {t(heading)}
              </button>
            )
          )}
        </div>
      </div>
      {isMac !== null && tasks.length === 0 && (
        <div
          css={css`
            /* Fills what the pills leave, no taller than its block needs, so a 24px popup does not scroll. The 8px on top puts the block's centre midway to the panel's border, past the pane's own 8px bottom padding. */
            flex: 1 1 0;
            display: grid;
            width: 100%;
            padding-top: 8px;
          `}
        >
          <NoMatchState query={query.trim()} inset={48} scope="shortcuts" />
        </div>
      )}
      {isMac !== null &&
        tasks.map((task, i) => (
          <section
            key={task.heading}
            data-settings-section
            css={css`
              width: 100%;
              /* The first sits 20px under the pills. */
              margin-top: ${i === 0 ? 20 : 22}px;
            `}
          >
            <h2 css={headingStyle}>{t(task.heading)}</h2>
            <ul css={listStyle}>
              {task.items.map(({ what, ways }) =>
                item(task.heading, what, ways, isMac)
              )}
            </ul>
          </section>
        ))}
    </div>
  );
}
