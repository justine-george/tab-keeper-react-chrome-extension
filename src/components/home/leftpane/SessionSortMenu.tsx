import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import OverflowMenu from '../../common/OverflowMenu';
import type { OverflowMenuItem } from '../../common/OverflowMenu';
import type { IconName } from '../../common/iconNames';
import { panes, prepareLayoutGlide } from '../../common/layoutGlide';
import { ICON } from '../../../styles/scale';
import type { AppDispatch } from '../../../redux/store';
import { selectSessionSort } from '../../../redux/shownSessions';
import { setSessionSort } from '../../../redux/slices/settingsDataStateSlice';
import {
  isMarkedSort,
  SORT_LABEL,
  type SessionSort,
} from '../../../utils/functions/sessionOrder';

// The labels name the ORDER, not the act of sorting: the menu is named "Sort
// sessions", so a screen reader hears that before "Name" (KAN-136). Date edited
// comes first because it is the default, so the way back sits where the eye
// starts (KAN-141).
const SORTS: { sort: SessionSort; icon: IconName }[] = [
  { sort: 'edited', icon: 'history' },
  { sort: 'created', icon: 'schedule' },
  { sort: 'name', icon: 'sort_by_alpha' },
  { sort: 'tabCount', icon: 'tab' },
  { sort: 'yours', icon: 'drag_indicator' },
];

// KAN-1095. The saved list's sort, at the end of its search row. Each sort is
// live and this device's own; Your order is the one drags make.
export default function SessionSortMenu() {
  const { t } = useTranslation();
  const dispatch = useDispatch<AppDispatch>();
  const active = useSelector(selectSessionSort);

  const items: OverflowMenuItem[] = SORTS.map(({ sort, icon }) => ({
    key: sort,
    label: t(SORT_LABEL[sort]),
    icon,
    checked: sort === active,
    dividerBefore: sort === 'yours',
    onSelect: () => {
      if (sort === active) return;
      // KAN-996. Every row glides to its place.
      prepareLayoutGlide(panes('sessions'), 'reorder');
      dispatch(setSessionSort(sort));
    },
  }));

  return (
    <OverflowMenu
      ariaLabel={t('Sort sessions')}
      tooltipText={t('SortTooltip', { order: t(SORT_LABEL[active]) })}
      triggerIcon="swap_vert"
      triggerGlyphSize={ICON.SMALL}
      items={items}
      marked={isMarkedSort(active)}
    />
  );
}
