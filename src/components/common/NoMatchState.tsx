import { css } from '@emotion/react';
import { useTranslation } from 'react-i18next';

import NoMatchArt from './NoMatchArt';
import { NormalLabel } from './Label';
import { useThemeColors } from '../../hooks/useThemeColors';
import { useFontFamily } from '../../hooks/useFontFamily';
import { TYPE } from '../../styles/scale';

interface NoMatchStateProps {
  // The trimmed query.
  query: string;
  // Side padding in px: 48 in the detail pane, 24 in the list.
  inset: 48 | 24;
  // What was searched: each looks in different things, so each has its own words.
  scope: 'saved' | 'open' | 'shortcuts';
}

const WORDS = {
  saved: {
    headline: 'NoSavedTabMatches',
    hint: 'Search looks in session names, window names, group names, tab titles and links.',
  },
  open: {
    headline: 'NoOpenTabMatches',
    hint: 'Search looks in tab titles, links and group names.',
  },
  shortcuts: {
    headline: 'NoShortcutMatches',
    hint: 'Search looks in task names and the ways to do them.',
  },
} as const;

// A search's empty state, centred both ways in whatever holds it.
export default function NoMatchState({
  query,
  inset,
  scope,
}: NoMatchStateProps) {
  const COLORS = useThemeColors();
  const FONT_FAMILY = useFontFamily();
  const { t } = useTranslation();

  const blockStyle = css`
    /* KAN-1038. The detail pane draws it outside any list: a drag selects nothing. */
    user-select: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 100%;
    min-height: 0;
    padding: 0 ${inset}px;
    gap: 12px;
    text-align: center;
    color: ${COLORS.LABEL_L3_COLOR};
  `;

  const hintStyle = css`
    margin: 0;
    max-width: 26em;
    font-family: ${FONT_FAMILY};
    font-size: ${TYPE.SECONDARY};
    line-height: 1.45;
    color: ${COLORS.LABEL_L3_COLOR};
    text-wrap: balance;
  `;

  return (
    <div css={blockStyle} data-no-match>
      <NoMatchArt />
      <NormalLabel
        value={t(WORDS[scope].headline, { text: query })}
        size={TYPE.BODY}
        color={COLORS.LABEL_L2_COLOR}
        style="max-width: 100%;"
      />
      <p css={hintStyle}>{t(WORDS[scope].hint)}</p>
    </div>
  );
}
