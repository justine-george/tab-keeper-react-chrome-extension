// KAN-1038. The header's save, run from another control: the empty state's button.

// Viewport px: the pressed control's centre, where the first-save pop bursts.
export type PopOrigin = { x: number; y: number };

// onStored: called with the new session's id once it is in the list, before the pop plays out.
export type HeaderSave = (
  popFrom: PopOrigin,
  onStored: (sessionId: string) => void
) => Promise<void>;

let provided: HeaderSave | null = null;

// The returned function unprovides only while this save is still the one provided.
export function provideHeaderSave(save: HeaderSave): () => void {
  provided = save;
  return () => {
    if (provided === save) provided = null;
  };
}

// False when no header save is mounted; else true once the save settles.
export async function runHeaderSave(
  popFrom: PopOrigin,
  onStored: (sessionId: string) => void = () => {}
): Promise<boolean> {
  if (!provided) return false;
  await provided(popFrom, onStored);
  return true;
}
