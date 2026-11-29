// A saved session row's own button: the one element there that takes the Delete key.
export function sessionRowButton(
  root: ParentNode,
  sessionId: string
): HTMLElement | null {
  return root.querySelector<HTMLElement>(
    `[data-drag-row-id="${CSS.escape(sessionId)}"] [aria-keyshortcuts]`
  );
}
