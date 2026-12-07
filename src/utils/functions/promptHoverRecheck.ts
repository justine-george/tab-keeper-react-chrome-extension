// KAN-1054. Chrome re-tests :hover under a resting pointer after a layout, but
// not when pointer-events alone turns back on (measured: no recheck in 1.5s).
// A padding change undone before paint forces one layout and draws nothing.
export function promptHoverRecheck(element: HTMLElement): void {
  const { paddingBottom } = element.style;
  element.style.paddingBottom = '1px';
  void element.offsetHeight;
  element.style.paddingBottom = paddingBottom;
}
