import { describe, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';

import { CopyEditList } from '../../components/modals/CopyEditList';
import type { EditRow } from '../../utils/functions/copyEditRows';
import { renderWithProviders } from '../setup/renderWithProviders';

// KAN-1051 C2. The list editor's rows: rename, remove, notes, and moving a row
// by keyboard or by drag (the drag's geometry is a real-browser claim, checked
// in e2e/copy-links-edit.spec.ts; here only that it starts, cancels and drops).

const ROWS: EditRow[] = [
  { id: 0, kind: 'note', text: 'For Friday:' },
  {
    id: 1,
    kind: 'link',
    url: 'https://www.a.example/x?y=1',
    title: 'Alpha',
    indent: '',
  },
  { id: 2, kind: 'link', url: 'https://b.example/', title: 'Beta', indent: '' },
];
const ICONS = { 'https://b.example/': 'https://b.example/b.png' };

function Harness({ onRows }: { onRows?: (rows: EditRow[]) => void }) {
  const [rows, setRows] = useState(ROWS);
  return (
    <CopyEditList
      rows={rows}
      setRows={(next) => {
        setRows(next);
        onRows?.(next);
      }}
      icons={ICONS}
      focusId={null}
    />
  );
}

// jsdom has no PointerEvent, and fireEvent.pointer* drops clientY: a MouseEvent
// of the pointer type carries it, and React reads only the type.
const pointer = (el: HTMLElement, type: string, clientY: number) =>
  fireEvent(
    el,
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientY,
      button: 0,
    })
  );

const order = () =>
  screen
    .getAllByRole('listitem')
    .map((li) => (within(li).getByRole('textbox') as HTMLInputElement).value);

describe('the copy editor list (KAN-1051 C2)', () => {
  test('typing in a title renames that link', async () => {
    const onRows = vi.fn();
    await renderWithProviders(<Harness onRows={onRows} />);
    fireEvent.change(
      screen.getAllByRole('textbox', { name: 'Link title' })[0],
      {
        target: { value: 'Alpha, renamed' },
      }
    );
    expect(onRows).toHaveBeenLastCalledWith([
      ROWS[0],
      { ...ROWS[1], title: 'Alpha, renamed' },
      ROWS[2],
    ]);
  });

  test('× removes its row', async () => {
    await renderWithProviders(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Alpha' }));
    expect(order()).toEqual(['For Friday:', 'Beta']);
  });

  test('a note is a field with the Note placeholder', async () => {
    await renderWithProviders(<Harness />);
    const note = screen.getByRole('textbox', { name: 'Note' });
    expect(note).toHaveValue('For Friday:');
    expect(note).toHaveAttribute('placeholder', 'Note');
  });

  test('a link shows its site without www., with the full address on hover', async () => {
    await renderWithProviders(<Harness />);
    const site = screen.getByText('a.example');
    expect(site).toHaveAttribute('title', 'https://www.a.example/x?y=1');
  });

  test('a link with an icon shows it; one without shows no image', async () => {
    await renderWithProviders(<Harness />);
    const [, alpha, beta] = screen.getAllByRole('listitem');
    // The icon is decoration (the title names the row), so it is read by selector.
    expect(beta.querySelector('img')).toHaveAttribute(
      'src',
      'https://b.example/b.png'
    );
    expect(alpha.querySelector('img')).toBeNull();
  });

  test('⌥↓ on a handle moves its row down, and focus stays on that handle', async () => {
    await renderWithProviders(<Harness />);
    const handle = screen.getByRole('button', { name: 'Move For Friday:' });
    act(() => handle.focus());
    fireEvent.keyDown(handle, { key: 'ArrowDown', altKey: true });
    expect(order()).toEqual(['Alpha', 'For Friday:', 'Beta']);
    expect(
      screen.getByRole('button', { name: 'Move For Friday:' })
    ).toHaveFocus();
    fireEvent.keyDown(
      screen.getByRole('button', { name: 'Move For Friday:' }),
      {
        key: 'ArrowUp',
        altKey: true,
      }
    );
    expect(order()).toEqual(['For Friday:', 'Alpha', 'Beta']);
  });

  test('Escape during a drag puts everything back, and the release moves nothing', async () => {
    await renderWithProviders(<Harness />);
    const handle = screen.getByRole('button', { name: 'Move Beta' });
    pointer(handle, 'pointerdown', 100);
    pointer(handle, 'pointermove', 20);
    expect(document.querySelector('[data-copy-edit-card]')).not.toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    pointer(handle, 'pointerup', 20);
    expect(document.querySelector('[data-copy-edit-card]')).toBeNull();
    expect(order()).toEqual(['For Friday:', 'Alpha', 'Beta']);
  });

  // jsdom has no layout: a row counts 1px high here, so 2px of travel is two rows.
  test('a drag and release drops the row where its slot was', async () => {
    await renderWithProviders(<Harness />);
    const handle = screen.getByRole('button', { name: 'Move For Friday:' });
    pointer(handle, 'pointerdown', 0);
    pointer(handle, 'pointermove', 2);
    pointer(handle, 'pointerup', 2);
    expect(order()).toEqual(['Alpha', 'Beta', 'For Friday:']);
  });

  test('a drag that loses its pointer (a context menu, a switch away) ends where it began', async () => {
    await renderWithProviders(<Harness />);
    const handle = screen.getByRole('button', { name: 'Move For Friday:' });
    pointer(handle, 'pointerdown', 0);
    pointer(handle, 'pointermove', 2);
    pointer(handle, 'lostpointercapture', 2);
    expect(document.querySelector('[data-copy-edit-card]')).toBeNull();
    pointer(handle, 'pointerup', 2);
    expect(order()).toEqual(['For Friday:', 'Alpha', 'Beta']);
  });
});
