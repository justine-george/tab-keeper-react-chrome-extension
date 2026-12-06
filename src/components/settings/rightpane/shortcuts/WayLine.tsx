import { css } from '@emotion/react';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import { Keycap } from '../../../common/Keycap';
import type { CommandShortcuts } from '../../../../hooks/useCommandShortcuts';
import { UNSET_WAY, wayParts } from './keycaps';

/** One way, translated, with its {tokens} drawn as keycaps. A way whose Chrome command is cleared reads as one line pointing to Quick access. */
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
  const capsStyle = css`
    display: inline-flex;
    gap: 4px;
    vertical-align: middle;
    /* KAN-1079. Room either side; the negative block margin keeps caps from growing the line. */
    margin: -3px 3px;
  `;
  // A › gets about 5px of room either side; the spaces stay so the line copies and reads as words.
  const chevronStyle = css`
    display: inline-block;
    margin: 0 2px;
    opacity: 0.7;
  `;
  // "⌘-click" and "⌘+clic" read as "⌘ click", "⌘ clic".
  const words = (text: string, afterCap: boolean) =>
    (afterCap ? text.replace(/^[-+]/, ' ') : text)
      .split(/ ?› ?/)
      .map((piece, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <>
              {' '}
              <span css={chevronStyle}>›</span>{' '}
            </>
          )}
          {piece}
        </Fragment>
      ));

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
            <span
              css={[
                capsStyle,
                i === 0 &&
                  css`
                    margin-left: 0;
                  `,
              ]}
            >
              {group.map((part, j) => (
                <Keycap key={j} size="compact">
                  {'cap' in part ? part.cap : null}
                </Keycap>
              ))}
            </span>
          ) : 'unset' in group[0] ? (
            words(t(UNSET_WAY), false)
          ) : (
            'text' in group[0] &&
            words(group[0].text, i > 0 && 'cap' in groups[i - 1][0])
          )}
        </Fragment>
      ))}
    </>
  );
}
