import { css } from '@emotion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { useCommandShortcuts } from '../../../../hooks/useCommandShortcuts';
import { useFontFamily } from '../../../../hooks/useFontFamily';
import { useIsMac } from '../../../../hooks/useIsMac';
import { focusRingCss, focusRingOutsideCss } from '../../../common/focusRing';
import { useThemeColors } from '../../../../hooks/useThemeColors';
import type { RootState } from '../../../../redux/store';
import { useSearchShortcut } from '../../../../hooks/useSearchShortcut';
import { DURATION, EASE, ICON, RADIUS, TYPE } from '../../../../styles/scale';
import { isTabView } from '../../../../utils/functions/viewMode';
import NoMatchState from '../../../common/NoMatchState';
import SearchRow from '../../../common/SearchRow';
import {
  animateTaskChange,
  measureTaskLayout,
  type TaskLayout,
} from './taskMotion';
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

  // The tasks shown for a search, in a view. Until Chrome names the platform,
  // none: no keys rather than the wrong ones.
  const searched = (among: typeof SHORTCUT_TASKS, q: string, v: WaysView) =>
    isMac === null
      ? []
      : filterTasks(visibleTasks(among, v, isMac, defaultSave), q, (key) =>
          wayPlainText(t(key), isMac, commands, t(UNSET_WAY))
        );
  // During a search, the tasks with a match: only their pills show (his pick A).
  // No search, null: every pill shows.
  const matchingFor = (q: string, v: WaysView) =>
    q.trim() === ''
      ? null
      : new Set(searched(SHORTCUT_TASKS, q, v).map((task) => task.heading));
  const matching = matchingFor(query, view);
  // A search or view that leaves the picked task no match falls back to All,
  // so it never lands on an empty page; clearing the search keeps All.
  const keepPill = (q: string, v: WaysView) => {
    const next = matchingFor(q, v);
    if (next !== null && pill !== ALL && !next.has(pill)) setPill(ALL);
  };
  const changeQuery = (q: string) => {
    keepPill(q, view);
    setQuery(q);
  };
  const tasks = searched(
    SHORTCUT_TASKS.filter((task) => pill === ALL || task.heading === pill),
    query,
    view
  );

  // Full view: cards that fill the gaps under shorter ones, order kept.
  const cards = isFullView;
  const pageRef = useRef<HTMLDivElement>(null);
  useSpanRows(pageRef, cards, 10);

  // A press that changes the list moves it (his pick A): measured before, drawn after.
  const layoutBefore = useRef<TaskLayout | null>(null);
  const measure = () => {
    if (pageRef.current)
      layoutBefore.current = measureTaskLayout(pageRef.current);
  };
  // Switching views keeps the item you were reading where it was.
  const reading = useRef<ReadingMark | null>(null);
  const changeView = (next: WaysView) => {
    // No change, no render: a measure left waiting would move the next render.
    if (next === view) return;
    measure();
    if (pageRef.current && barRef.current)
      reading.current = mark(pageRef.current, barRef.current);
    keepPill(query, next);
    setView(next);
  };
  // After useSpanRows, so the cards already have their final rows.
  useLayoutEffect(() => {
    const last = reading.current;
    reading.current = null;
    if (last && pageRef.current) restore(pageRef.current, last);
  }, [view]);
  // After the reading place is restored, so what you were reading stays still.
  useLayoutEffect(() => {
    const before = layoutBefore.current;
    layoutBefore.current = null;
    if (before && pageRef.current) animateTaskChange(pageRef.current, before);
  });

  const inset = isFullView
    ? 'clamp(16px, 8%, 72px)'
    : `calc(${ICON.DEFAULT} + 12px)`;
  const endPad = isFullView ? 'clamp(16px, 8%, 72px)' : '16px';

  const search = (
    <div
      css={css`
        /* The field's line sits 20px under the pane's content top, as every panel's first heading does (KAN-606).
           The bar starts 8px above that top, and the row centres the line; 1lh is the field's own line. */
        font-family: ${FONT_FAMILY};
        font-size: ${TYPE.BODY};
        line-height: normal;
        padding-top: calc(28px - (${SEARCH_HEIGHT} - 1lh) / 2);
      `}
    >
      <SearchRow
        text={query}
        onTextChange={changeQuery}
        inputRef={searchRef}
        label={t('Search shortcuts and gestures')}
        // The bar holds the insets. Full view: the / chip ends where the cards do; the popup's list has no right edge, so its row runs to the pane's.
        glassInset="0px"
        glassBox="tight"
        endBox={isFullView ? 'tight' : 'column'}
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
    transition: background-color ${DURATION.COLOR} ${EASE.OUT};
    &:hover {
      background: ${on ? COLORS.SELECTION_COLOR : COLORS.HOVER_COLOR};
    }
    &:active {
      background: ${on ? COLORS.SELECTION_COLOR : COLORS.ROW_PRESS_COLOR};
    }
    ${focusRingCss(COLORS)}
    @media (prefers-reduced-motion: reduce) {
      transition: none;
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
    /* No box of its own: the ring sits outside, as a link's does. */
    ${focusRingOutsideCss(COLORS)}
  `;

  const toggle = (key: string, open: boolean) => {
    measure();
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
      <li
        key={what}
        data-item={key}
        data-motion-key={`i:${key}`}
        css={cards ? cardStyle : undefined}
      >
        <div css={whatStyle}>{t(what)}</div>
        {shown.map((way) => (
          <div
            key={way.text}
            data-motion-key={`w:${key}/${way.text}`}
            css={wayStyle}
          >
            <WayLine text={way.text} isMac={isMac} commands={commands} />
          </div>
        ))}
        {rest > 0 && (
          <button
            type="button"
            css={moreStyle}
            data-motion-key={`m:${key}`}
            onClick={() => toggle(key, true)}
          >
            {t('MoreWays', { count: rest })}
          </button>
        )}
        {!cards && isOpen && ways.length > 1 && (
          <button
            type="button"
            css={moreStyle}
            data-motion-key={`m:${key}`}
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
      ref={pageRef}
      css={css`
        display: flex;
        flex-direction: column;
        /* The no-match block centres in the panel under the search, so this fills the panel. */
        flex: 1 0 auto;
        /* Holds the leaving copies' layer (taskMotion). */
        position: relative;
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
          padding-bottom: 2px;
          background: ${COLORS.PRIMARY_COLOR};
        `}
      >
        <div
          css={css`
            padding-left: ${inset};
            padding-right: ${isFullView ? endPad : '0px'};
            padding-bottom: 0.5rem;
          `}
        >
          {search}
          {waysFor}
        </div>
      </div>
      <div
        data-shortcuts-pills
        css={css`
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          /* The bar overlaps this block by 8px; these read as the same gap as search to switch.
             10px at a 16px root, and it grows with the text as the search row does. */
          margin-top: calc(6px + 0.25rem);
          padding-left: ${inset};
          padding-right: ${endPad};
        `}
      >
        {[ALL, ...SHORTCUT_TASKS.map((task) => task.heading)]
          .filter(
            (heading) =>
              matching === null ||
              heading === ALL ||
              heading === pill ||
              matching.has(heading)
          )
          .map((heading) => (
            <button
              key={heading}
              type="button"
              aria-pressed={pill === heading}
              css={pillStyle(pill === heading)}
              onClick={() => {
                // A task's pill pressed again lets go of it: back to All.
                const next = heading === pill ? ALL : heading;
                // No change, no render: a measure left waiting would move the next render.
                if (next === pill) return;
                measure();
                setPill(next);
              }}
            >
              {t(heading)}
            </button>
          ))}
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
      {isMac !== null && (
        // The list taskMotion clips while it glides, so nothing past its end stretches the scroll range.
        <div
          data-task-list
          css={css`
            width: 100%;
          `}
        >
          {tasks.map((task, i) => (
            <section
              key={task.heading}
              data-settings-section
              css={css`
                width: 100%;
                /* The first sits 20px under the pills. */
                margin-top: ${i === 0 ? 20 : 22}px;
              `}
            >
              <h2 data-motion-key={`h:${task.heading}`} css={headingStyle}>
                {t(task.heading)}
              </h2>
              <ul css={listStyle}>
                {task.items.map(({ what, ways }) =>
                  item(task.heading, what, ways, isMac)
                )}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
