import { css } from '@emotion/react';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { Keycap } from '../../../common/Keycap';
import { useThemeColors } from '../../../../hooks/useThemeColors';
import type { CommandShortcuts } from '../../../../hooks/useCommandShortcuts';
import { TYPE } from '../../../../styles/scale';
import { wayParts } from './keycaps';

/** One way, translated, with its {tokens} drawn as keycaps. A cleared Chrome command reads "Not set". */
export function WayLine({
  text,
  isMac,
  commands,
}: {
  text: string;
  isMac: boolean;
  commands: CommandShortcuts;
}) {
  const { t } = useTranslation();
  const COLORS = useThemeColors();
  const unsetStyle = css`
    font-size: ${TYPE.SECONDARY};
    color: ${COLORS.LABEL_L1_COLOR};
  `;
  const capsStyle = css`
    display: inline-flex;
    gap: 4px;
    vertical-align: middle;
  `;

  // Adjacent caps sit in one group, so they stay together when the line wraps.
  const groups: ReturnType<typeof wayParts>[] = [];
  for (const part of wayParts(t(text), isMac, commands)) {
    const last = groups[groups.length - 1];
    if ('cap' in part && last && 'cap' in last[0]) last.push(part);
    else groups.push([part]);
  }

  return (
    <>
      {groups.map((group, i) => (
        <Fragment key={i}>
          {'cap' in group[0] ? (
            <span css={capsStyle}>
              {group.map((part, j) => (
                <Keycap key={j} size="compact">
                  {'cap' in part ? part.cap : null}
                </Keycap>
              ))}
            </span>
          ) : 'unset' in group[0] ? (
            <span css={unsetStyle}>{t('Not set')}</span>
          ) : (
            'text' in group[0] && group[0].text
          )}
        </Fragment>
      ))}
    </>
  );
}
