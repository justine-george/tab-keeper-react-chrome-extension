// KAN-1038. The header's save, run from another control: the empty state's button.

// Viewport px: the pressed control's centre, where the first-save pop bursts.
export type PopOrigin = { x: number; y: number };

type HeaderSave = (popFrom: PopOrigin) => Promise<void>;

let provided: HeaderSave | null = null;

// The returned function unprovides only while this save is still the one provided.
export function provideHeaderSave(save: HeaderSave): () => void {
  provided = save;
  return () => {
    if (provided === save) provided = null;
  };
}

// False when no header save is mounted; else true once the save settles.
export async function runHeaderSave(popFrom: PopOrigin): Promise<boolean> {
  if (!provided) return false;
  await provided(popFrom);
  return true;
}
