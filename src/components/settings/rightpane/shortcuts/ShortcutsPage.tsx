import { css } from '@emotion/react';
import { useRef, useState } from 'react';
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
import { sectionInsetCss } from '../sectionInset';
import { filterTasks } from './filterTasks';
import { UNSET_WAY, wayPlainText } from './keycaps';
import { WayLine } from './WayLine';
import { SHORTCUT_TASKS, type Way } from './shortcutsContent';
import { visibleTasks, type ViewTag } from './visibleWays';

/** KAN-1066. Settings › Shortcuts & gestures: every way to do a thing, task by task. */
export function ShortcutsPage() {
  const { t } = useTranslation();
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const isMac = useIsMac();
  const commands = useCommandShortcuts();
  const defaultSave = useSelector(
    (state: RootState) => state.settingsDataState.defaultSaveScope
  );

  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  useSearchShortcut('shortcuts', () => searchRef.current?.focus());

  const headingStyle = css`
    margin: 0;
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.BODY};
    font-weight: inherit;
    color: ${COLORS.LABEL_L1_COLOR};
  `;
  const listStyle = css`
    list-style: none;
    margin: 10px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 36rem;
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
    line-height: 1.5;
    margin-top: 2px;
  `;
  const tagStyle = css`
    display: inline-block;
    margin-right: 6px;
    padding: 0 6px;
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    border-radius: ${RADIUS.MARK};
    font-size: ${TYPE.META};
    line-height: 1.6;
    color: ${COLORS.LABEL_L2_COLOR};
    vertical-align: middle;
    white-space: nowrap;
  `;

  // Until Chrome names the platform, draw no keys rather than the wrong ones.
  let tasks: ReturnType<typeof filterTasks> = [];
  const tagOf = new Map<Way, ViewTag | null>();
  if (isMac !== null) {
    // Filter what is shown here, so a match on a hidden way finds nothing.
    const shown = visibleTasks(SHORTCUT_TASKS, isTabView(), isMac, defaultSave);
    const asTasks = shown.map(({ heading, items }) => ({
      heading,
      items: items.map(({ item, ways }) => {
        for (const { way, tag } of ways) tagOf.set(way, tag);
        return { what: item.what, ways: ways.map(({ way }) => way) };
      }),
    }));
    tasks = filterTasks(asTasks, query, (key) =>
      wayPlainText(t(key), isMac, commands, t(UNSET_WAY))
    );
  }

  return (
    <div
      css={css`
        display: flex;
        flex-direction: column;
        align-items: center;
        /* The no-match block centres in the panel under the search, so this fills the panel. */
        flex: 1 0 auto;
      `}
    >
      <div
        css={css`
          /* top:-8px sticks it over the pane's 8px top padding; margin-top:4px keeps its start gap. */
          position: sticky;
          top: -8px;
          z-index: 2;
          width: 100%;
          margin-top: 4px;
          background: ${COLORS.PRIMARY_COLOR};
        `}
      >
        <SearchRow
          text={query}
          onTextChange={setQuery}
          inputRef={searchRef}
          label={t('Search shortcuts and gestures')}
          glassInset={
            isTabView()
              ? 'clamp(16px, 8%, 72px)'
              : `calc(${ICON.DEFAULT} + 12px)`
          }
          glassBox="tight"
          textInset="10px"
          pane="shortcuts"
          emptyEscape="leave-field"
        />
      </div>
      {isMac !== null && tasks.length === 0 && (
        <div
          css={css`
            /* Fills what the pinned search leaves. The 8px on top puts the block's centre midway to the panel's border, past the pane's own 8px bottom padding. */
            flex: 1 1 0;
            display: grid;
            width: 100%;
            min-height: 12rem;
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
              ${sectionInsetCss()}
              width: 100%;
              margin-top: ${i === 0 ? 27 : 32}px;
            `}
          >
            <h2 css={headingStyle}>{t(task.heading)}</h2>
            <ul css={listStyle}>
              {task.items.map(({ what, ways }) => (
                <li key={what}>
                  <div css={whatStyle}>{t(what)}</div>
                  {ways.map((way) => {
                    const tag = tagOf.get(way);
                    return (
                      <div key={way.text} css={wayStyle}>
                        {tag && <span css={tagStyle}>{t(tag)}</span>}
                        <WayLine
                          text={way.text}
                          isMac={isMac}
                          commands={commands}
                        />
                      </div>
                    );
                  })}
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}
