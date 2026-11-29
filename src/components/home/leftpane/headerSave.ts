// KAN-1038. The header's save, run from another control: the empty state's button.

// Viewport px: the pressed control's centre, where the first-save pop bursts.
export type PopOrigin = { x: number; y: number };

export interface HeaderSave {
  save: (popFrom: PopOrigin) => Promise<void>;
  // Focus the header's own save button: where a keyboard user lands when the pressed control goes.
  focus: () => void;
}

let provided: HeaderSave | null = null;

// The returned function unprovides only while this save is still the one provided.
export function provideHeaderSave(header: HeaderSave): () => void {
  provided = header;
  return () => {
    if (provided === header) provided = null;
  };
}

// False when no header save is mounted; else true once the save settles.
export async function runHeaderSave(popFrom: PopOrigin): Promise<boolean> {
  if (!provided) return false;
  await provided.save(popFrom);
  return true;
}

export function focusHeaderSave(): void {
  provided?.focus();
}
