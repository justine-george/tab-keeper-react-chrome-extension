import { memo } from 'react';

import { useSelector } from 'react-redux';

import { css } from '@emotion/react';

import { RootState } from '../../../redux/store';
import { paneInsetCss } from '../../../styles/paneInset';
import HeroContainerRight from './HeroContainerRight';
import { selectVisibleTabGroups } from '../../../utils/functions/local';
import { useSavedSearch } from '../../../hooks/useSavedSearch';
import { useSavedSearchScroll } from '../../../hooks/useSavedSearchScroll';
import TabGroupDetailsContainer from './TabGroupDetailsContainer';
import NoMatchState from '../../common/NoMatchState';
import { useNoMatchPlace } from '../../../hooks/useNoMatchPlace';
import { useIsSavedListEmpty } from '../../../hooks/useIsSavedListEmpty';
import { useEmptiedLive } from '../../../hooks/useEmptiedLive';
import SavedEmptyState from '../emptystate/SavedEmptyState';
import { useThemeColors } from '../../../hooks/useThemeColors';
import { corners } from '../../../styles/corners';
import { RADIUS } from '../../../styles/scale';

function RightPane() {
  const COLORS = useThemeColors();
  const tabContainerDataList = useSelector(
    (state: RootState) => state.tabContainerDataState
  );

  const { text: searchText } = useSavedSearch();
  useSavedSearchScroll(tabContainerDataList.selectedTabGroupId);
  const { query, place } = useNoMatchPlace();
  const isEmpty = useIsSavedListEmpty();
  const emptiedLive = useEmptiedLive(isEmpty);

  const hasTabGroupsPermission = useSelector(
    (state: RootState) => state.globalState.hasTabGroupsPermission
  );

  // the same list both children below read, so the guard here cannot disagree
  // with what they find
  const visibleTabGroups = selectVisibleTabGroups(
    tabContainerDataList.tabGroups,
    searchText,
    hasTabGroupsPermission
  );

  // to identify whether no tab groups are selected
  const isNoneSelected = visibleTabGroups.length === 0;

  const containerStyle = css`
    display: flex;
    flex-direction: column;
    padding: 8px 8px;
    ${paneInsetCss}
    height: 100%;
  `;

  // KAN-1068. One panel from the card's top to the windows panel's bottom: the column stays framed.
  const noMatchPanelStyle = css`
    flex-grow: 1;
    min-height: 0;
    border: 1px solid ${COLORS.PANEL_BORDER_COLOR};
    ${corners(RADIUS.PANEL)}
  `;

  if (place === 'detail')
    return (
      <div css={containerStyle}>
        <div css={noMatchPanelStyle}>
          <NoMatchState query={query} inset={48} scope="saved" />
        </div>
      </div>
    );
  // KAN-1038. Mounted only where the layout has a detail pane, so the list draws nothing then.
  if (isEmpty)
    return (
      <div css={containerStyle}>
        <SavedEmptyState place="pane" fadeIn={emptiedLive} />
      </div>
    );

  return (
    <>
      {/* Only render right pane when atleast one selected item exists */}
      {!isNoneSelected && (
        <div css={containerStyle}>
          <HeroContainerRight />
          <TabGroupDetailsContainer />
        </div>
      )}
    </>
  );
}

// Memoised (KAN-321 O1a): MainContainer re-renders on every pointermove of
// an Open now resize, and this pane has nothing to redraw for it.
export default memo(RightPane);
