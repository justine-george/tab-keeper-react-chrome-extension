import { css } from '@emotion/react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { useCommandShortcuts } from '../../../../hooks/useCommandShortcuts';
import { useFontFamily } from '../../../../hooks/useFontFamily';
import { useIsMac } from '../../../../hooks/useIsMac';
import { useThemeColors } from '../../../../hooks/useThemeColors';
import type { RootState } from '../../../../redux/store';
import { RADIUS, TYPE } from '../../../../styles/scale';
import { isTabView } from '../../../../utils/functions/viewMode';
import { sectionInsetCss } from '../sectionInset';
import { WayLine } from './WayLine';
import { SHORTCUT_TASKS } from './shortcutsContent';
import { visibleTasks } from './visibleWays';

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
    margin-left: 6px;
    padding: 0 6px;
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    border-radius: ${RADIUS.MARK};
    font-size: ${TYPE.META};
    line-height: 1.6;
    color: ${COLORS.LABEL_L2_COLOR};
    vertical-align: middle;
    white-space: nowrap;
  `;

  // Until Chrome names the platform, draw nothing rather than the wrong keys.
  if (isMac === null) return null;
  const tasks = visibleTasks(SHORTCUT_TASKS, isTabView(), isMac, defaultSave);

  return (
    <div
      css={css`
        display: flex;
        flex-direction: column;
        align-items: center;
      `}
    >
      {tasks.map((task, i) => (
        <section
          key={task.heading}
          data-settings-section
          css={css`
            ${sectionInsetCss()}
            width: 100%;
            margin-top: ${i === 0 ? 20 : 32}px;
          `}
        >
          <h2 css={headingStyle}>{t(task.heading)}</h2>
          <ul css={listStyle}>
            {task.items.map(({ item, ways }) => (
              <li key={item.what}>
                <div css={whatStyle}>{t(item.what)}</div>
                {ways.map(({ way, tag }) => (
                  <div key={way.text} css={wayStyle}>
                    <WayLine
                      text={way.text}
                      isMac={isMac}
                      commands={commands}
                    />
                    {tag && <span css={tagStyle}>{t(tag)}</span>}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
