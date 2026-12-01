import { useEffect, useRef } from 'react';

import type { CopyEdit } from '../../redux/toastStack';

// KAN-1051. Edit copied links: the copy's text, to change and copy again.
export function CopyEditDialog({
  edit,
  onClose,
}: {
  edit: CopyEdit;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog ref={dialogRef} data-testid="copy-edit-dialog" onCancel={onClose}>
      <textarea defaultValue={edit.text} />
    </dialog>
  );
}
