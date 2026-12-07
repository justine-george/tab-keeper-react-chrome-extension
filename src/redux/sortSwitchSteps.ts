import type { SessionSort } from '../utils/functions/sessionOrder';

// KAN-1095. The saved steps whose drag left a sort for Your order, by step id,
// with the sort each left. Undo puts that sort back, redo Your order again:
// the sort is this device's setting, outside the history's snapshots.
const leftSorts = new Map<number, SessionSort>();

export function noteSortSwitch(step: number, left: SessionSort): void {
  leftSorts.set(step, left);
}

export function sortLeftBy(step: number | undefined): SessionSort | undefined {
  return step === undefined ? undefined : leftSorts.get(step);
}
