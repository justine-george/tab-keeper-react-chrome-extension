import { Fragment, useEffect, useId, useRef } from 'react';

import { useDispatch, useSelector } from 'react-redux';

import { css } from '@emotion/react';

import ClickableRow from '../../common/ClickableRow';
import Divider from '../../common/Divider';
import { NormalLabel } from '../../common/Label';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { AppDispatch, RootState } from '../../../redux/store';
import {
  RAIL_GROUPS,
  SettingsCategory,
  selectCategory,
} from '../../../redux/slices/settingsCategoryStateSlice';
import { useTranslation } from 'react-i18next';
import { corners, trackClearOfCorners } from '../../../styles/corners';
import {
  ROW_GUTTER_END,
  ROW_GUTTER_PX,
  rowHighlightCss,
} from '../../../styles/rowHighlight';
import { RADIUS, TYPE } from '../../../styles/scale';
import { focusRingRowCss, whileKeyNav } from '../../common/focusRing';
import {
  LINE_HIDDEN,
  lineBeforeSibling,
  linesBeside,
} from '../../common/rowLines';
import { BACK_LABEL_INSET } from '../../common/headerBackTarget';
import { useScrollbarWidthVar } from '../../../hooks/useScrollbarWidthVar';

export interface SettingsCategoryContainer {
  name: SettingsCategory;
  isSelected: boolean;
}

const SettingsCategoryContainer: React.FC = () => {
  const COLORS = useThemeColors();
  const { t } = useTranslation();

  const settingsCategoryList = useSelector(
    (state: RootState) => state.settingsCategoryState
  );

  const dispatch: AppDispatch = useDispatch();

  // KAN-721 R6. A scrolling menu's rows read the end gutter off the box.
  const navRef = useRef<HTMLDivElement>(null);
  const headingId = useId();
  useScrollbarWidthVar(navRef, navRef);

  // KAN-1066. The popup's rail scrolls. A page opened from elsewhere (the
  // tour's link, About's story, the menu's Help) must not leave its row out of
  // view; a click on a row already in view moves nothing.
  const selectedRowRef = useRef<HTMLButtonElement>(null);
  const clickedInRail = useRef(false);
  const selectedName = settingsCategoryList.find((c) => c.isSelected)?.name;
  useEffect(() => {
    if (clickedInRail.current) {
      clickedInRail.current = false;
      return;
    }
    selectedRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedName]);

  const handleSelectCategoryClick = (name: SettingsCategory) => {
    clickedInRail.current = name !== selectedName;
    dispatch(selectCategory(name));
  };

  const containerStyle = css`
    display: flex;
    flex-direction: column;
    height: 100%;
    /* KAN-1066. The scroller has no border of its own: each group's box draws
       one, and the headings between them sit on the pane. */
    /* 10px, not the 8px every other gap uses, so this box's top edge meets
       the details box across the divider (KAN-239). The right pane reaches
       its box by 8px pane padding + a 50px framed card + 8px; this pane by
       1px pane border + a 56px unframed header row + this margin. The two
       differ by the card's two borders, and 6px -- what it was -- left the
       tops 4px apart. Measured: 67px on both sides. */
    margin: 10px 0 8px 0;
    /* No scrollbar-gutter (KAN-807): it drew an empty strip beside every row. The column keeps its 10px. */
    overflow: auto;
    /* KAN-888. The bar meets the corners of the boxes it scrolls past. */
    ${trackClearOfCorners(RADIUS.PANEL, ['top', 'bottom'])}
    user-select: none;
  `;

  // A plain string, not css``: handed to ClickableRow's `style` prop. width
  // is explicit because a <button> shrink-wraps its content where the div it
  // replaced stretched to fill the flex column.
  const selectableStyle = (isSelected: boolean) => `
    cursor: pointer;
    /* KAN-721. The fill 4px in at 8, and the ring inside it (focusRingRowCss). */
    position: relative;
    ${rowHighlightCss()}
    ${whileKeyNav('&:focus-visible')} {
      outline: none;
    }
    ${focusRingRowCss(COLORS, '&:focus-visible')}
    /* KAN-721. The lines touching this row hide while it is filled. */
    ${linesBeside(
      ['&:hover', '&:active', ...(isSelected ? ['&'] : [])],
      lineBeforeSibling
    )}
    ${whileKeyNav('&:focus-visible + [data-row-divider]')} {
      ${LINE_HIDDEN}
    }
    /* lineBeforeSibling's selector, written out: the key-nav gate reads literals. */
    ${whileKeyNav('[data-row-divider]:has(+ &:focus-visible)')} {
      ${LINE_HIDDEN}
    }
    /* KAN-1067. No fade: it left rows half-lit behind a fast pointer. A session row fills at once too. */
    width: 100%;
    /* The hover rule is EMITTED ONLY WHEN UNSELECTED (KAN-96).

       It used to be emitted always, as
       'background-color: ${'${'}!isSelected ? HOVER_COLOR : "unset"}'. The
       'unset' was presumably meant as "leave this property alone". It is not:
       background-color is not an inherited property, so unset resolves to
       initial, which is transparent. And :hover outranks the bare declaration
       below, so hovering the SELECTED row actively erased its fill -- the row
       read as unselected for exactly as long as the pointer sat on it, which
       is the moment someone is most likely to be looking at it.

       The way to leave a property alone is to not declare it. This is the
       shape TabGroupEntry already uses for the session list, which is why the
       home pane never had this bug. */
    ${
      !isSelected
        ? `&:hover {
      background-color: ${COLORS.HOVER_COLOR};
    }
    /* KAN-721 R5. Keyboard focus fills as hover does, as a session row's does,
       so the lines beside it hide for the same reason. */
    ${whileKeyNav('&:focus-visible')} {
      background-color: ${COLORS.HOVER_COLOR};
    }`
        : ''
    }
    /* KAN-236. A press, one rung past the hover, as every other row has had
       since KAN-205 -- this one was left out of that sweep. After the hover
       rule so a press wins over it: the pointer is necessarily hovering
       whatever it presses. Emitted for the SELECTED row too, unlike the hover
       above: a press is feedback about the pointer, not about selection, and
       the session row presses when selected as well. */
    &:active {
      background-color: ${COLORS.ACTIVE_COLOR};
    }
    background-color: ${
      isSelected ? COLORS.SELECTION_COLOR : COLORS.PRIMARY_COLOR
    };
    /* KAN-517. The label starts where the header's "Back" does: its inset, less this box's 1px border.
       KAN-754. The right padding only stops a long label; at 10px the longest word (sv "säkerhetskopia") fits the popup's rail at 24px text.
       KAN-862: one more category; rows shrink as text grows (15px at 16, 13 at 20, 11 at 24). The popup's rail still scrolls at 16px (KAN-1066), hence the scroll to the open row. */
    padding: calc(23px - 0.5rem) calc(10px - ${ROW_GUTTER_END})
      calc(23px - 0.5rem) calc(${BACK_LABEL_INSET} - 1px - ${ROW_GUTTER_PX}px);
    /* Korean wraps mid-word otherwise: a seven-syllable label in a wider CJK font split after its sixth. */
    &:lang(ko) {
      word-break: keep-all;
    }
  `;

  // KAN-1066. A group's heading: plain text on the pane, starting where "Back"
  // does (the box's 1px border is not in play here, unlike the rows').
  const headingStyle = css`
    font-size: ${TYPE.SECONDARY};
    color: ${COLORS.LABEL_L2_COLOR};
    padding: 14px 10px 6px ${BACK_LABEL_INSET};
  `;

  // KAN-1066. One bordered box per group; its first row's fill sits the row
  // gutter below the border (KAN-721), and so does the last row's above it.
  const boxStyle = css`
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    ${corners(RADIUS.PANEL)}
    padding-top: ${ROW_GUTTER_PX}px;
    padding-bottom: ${ROW_GUTTER_PX}px;
    overflow: hidden;
    flex-shrink: 0;
  `;

  const isSelected = (name: SettingsCategory) =>
    settingsCategoryList.some((c) => c.name === name && c.isSelected);

  return (
    <div data-panel="settings-nav" ref={navRef} css={containerStyle}>
      {RAIL_GROUPS.map(({ heading, names }, groupIndex) => (
        <Fragment key={heading}>
          {/* The first group draws no heading, so its box starts on the page panel's line; it is still named. */}
          {groupIndex > 0 && (
            <div id={`${headingId}-${groupIndex}`} css={headingStyle}>
              {t(heading)}
            </div>
          )}
          <div
            role="group"
            aria-label={groupIndex === 0 ? t(heading) : undefined}
            aria-labelledby={
              groupIndex === 0 ? undefined : `${headingId}-${groupIndex}`
            }
            css={boxStyle}
          >
            {names.map((name, i) => (
              // A named Fragment, not <>: the shorthand cannot take a key, and
              // this row is a button plus its Divider. `name` is the
              // SettingsCategory enum value, unique across the rail.
              <Fragment key={name}>
                {/* KAN-64: a real button, named by its label (already translated, so no new i18n key). */}
                <ClickableRow
                  ariaLabel={t(name)}
                  buttonRef={isSelected(name) ? selectedRowRef : undefined}
                  onClick={() => handleSelectCategoryClick(name)}
                  style={selectableStyle(isSelected(name))}
                >
                  {/* KAN-754. Wraps in the popup's fixed rail at Chrome's larger text; the full view's column grows instead. */}
                  <NormalLabel
                    value={t(name)}
                    size={TYPE.BODY}
                    color={COLORS.LABEL_L1_COLOR}
                    wraps
                  />
                </ClickableRow>
                {i < names.length - 1 && <Divider />}
              </Fragment>
            ))}
          </div>
        </Fragment>
      ))}
    </div>
  );
};

export default SettingsCategoryContainer;
