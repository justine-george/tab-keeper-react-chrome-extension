import { flushIn } from '../../../styles/corners';
import { RADIUS } from '../../../styles/scale';

// The save group's wide segment: the save button, and the first-save pop at its centre.
export const SAVE_SEGMENT_WIDTH = '58px';

// KAN-913. The save half's corners: rounded where the group rounds, square where ⋮ joins.
export const SAVE_SEGMENT_CORNERS = flushIn(
  ['top-left', 'bottom-left'],
  RADIUS.SQUARE
);
