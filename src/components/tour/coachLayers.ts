import { LAYER } from '../../styles/layers';

// The tour's layers: the dim over the panes, the mark and ring over it (order in styles/layers.ts).
export const COACH_LAYER = {
  DIM: LAYER.COACH_DIM,
  MARK: LAYER.COACH_MARK,
} as const;
