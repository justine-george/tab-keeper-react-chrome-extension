import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import { CopyEditDialog } from '../../components/modals/CopyEditDialog';
import type { CopyEdit } from '../../redux/toastStack';
import { renderWithProviders } from '../setup/renderWithProviders';
import { newestToast } from '../setup/toasts';

// KAN-1051. Edit copied links (B2): the copied text to change, a hint, Reset,
// and Copy counting the links it will copy.

class FakeClipboardItem {
  constructor(readonly items: Record<string, Blob>) {}
}

const refused = () => Promise.reject(new DOMException('no', 'NotAllowedError'));

function stubClipboard(
  write: () => Promise<void> = () => Promise.resolve(),
  writeText: () => Promise<void> = () => Promise.resolve()
) {
  const spies = { write: vi.fn(write), writeText: vi.fn(writeText) };
  vi.stubGlobal('ClipboardItem', FakeClipboardItem);
  Object.defineProperty(navigator, 'clipboard', {
    value: spies,
    configurable: true,
  });
  return spies;
}

afterEach(() => vi.unstubAllGlobals());

const THREE = [
  'https://a.example | A',
  'https://b.example | B',
  'https://c.example | C',
].join('\n');

const render = (edit: Partial<CopyEdit> = {}) => {
  const onClose = vi.fn();
  return renderWithProviders(
    <CopyEditDialog
      edit={{ text: THREE, layout: 'links-only', icons: {}, ...edit }}
      onClose={onClose}
    />
  ).then((r) => ({ ...r, onClose }));
};

// The text view, behind Edit as text: the B2 box, its hint and Reset.
const renderText = async (edit: Partial<CopyEdit> = {}) => {
  const r = await render(edit);
  fireEvent.click(screen.getByRole('button', { name: 'Edit as text' }));
  return r;
};

const box = () => screen.getByRole('textbox');
const copyButton = () => screen.getByRole('button', { name: /^Copy/ });
const resetButton = () => screen.getByRole('button', { name: 'Reset' });
const setText = (text: string) =>
  fireEvent.change(box(), { target: { value: text } });

describe('Edit copied links, as text (KAN-1051)', () => {
  test('it is titled, and the box holds the copied text', async () => {
    await renderText();
    expect(
      screen.getByRole('dialog', { name: 'Edit copied links' })
    ).toBeInTheDocument();
    expect(box()).toHaveValue(THREE);
  });

  test('the button counts link lines as you type', async () => {
    await renderText();
    expect(copyButton()).toHaveTextContent('Copy 3 links');
    setText(THREE.split('\n').slice(1).join('\n'));
    expect(copyButton()).toHaveTextContent('Copy 2 links');
    setText('https://a.example | A');
    expect(copyButton()).toHaveTextContent('Copy 1 link');
    setText('Just a note');
    expect(copyButton()).toHaveTextContent(/^Copy$/);
  });

  test('Reset is disabled until the text changes, and puts the copied text back', async () => {
    await renderText();
    expect(resetButton()).toHaveAttribute('aria-disabled', 'true');
    setText('Changed');
    expect(resetButton()).not.toHaveAttribute('aria-disabled');
    fireEvent.click(resetButton());
    expect(box()).toHaveValue(THREE);
    expect(resetButton()).toHaveAttribute('aria-disabled', 'true');
  });

  test('Copy is disabled for an empty or blank box, and a press writes nothing', async () => {
    const { write, writeText } = stubClipboard();
    const { onClose } = await renderText();
    setText('  \n ');
    expect(copyButton()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(copyButton());
    await act(async () => {});
    expect(write).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test('Copy writes and closes, and the new toast counts the links and offers Edit with the edited text', async () => {
    const { write } = stubClipboard();
    const { store, onClose } = await renderText();
    const edited = `Reading for Friday:\n${THREE.split('\n').slice(1).join('\n')}`;
    setText(edited);
    fireEvent.click(copyButton());

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    const [[[item]]] = write.mock.calls as unknown as [[[FakeClipboardItem]]];
    expect(await item.items['text/plain'].text()).toBe(edited);
    expect(newestToast(store.getState())).toMatchObject({
      text: 'LinksCopied',
      params: { count: 2 },
      edit: { text: edited, layout: 'links-only' },
    });
  });

  test('a copy with no links says Text copied.', async () => {
    stubClipboard();
    const { store, onClose } = await renderText();
    setText('Just a note');
    fireEvent.click(copyButton());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(newestToast(store.getState())).toMatchObject({
      text: 'TextCopied',
      params: undefined,
    });
  });

  test('a refused write keeps the dialog open with the text, and adds no toast', async () => {
    const { write, writeText } = stubClipboard(refused, refused);
    const { store, onClose } = await renderText();
    setText('Changed https://a.example');
    fireEvent.click(copyButton());

    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(write).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(box()).toHaveValue('Changed https://a.example');
    expect(newestToast(store.getState())).toBeUndefined();
  });

  test('Cancel and Escape close without writing', async () => {
    const { write, writeText } = stubClipboard();
    const { onClose } = await renderText();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent(screen.getByRole('dialog'), new Event('cancel'));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(write).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
  });

  test('the hint follows the layout', async () => {
    const first = await renderText();
    expect(
      screen.getByText(
        'One link per line, as address | title. Other lines are copied as text.'
      )
    ).toBeInTheDocument();
    first.unmount();
    await renderText({ layout: 'with-headings' });
    expect(
      screen.getByText(
        'Each link is a “- title” line with its address on the next line. Other lines are copied as text.'
      )
    ).toBeInTheDocument();
  });
});

// KAN-1051 C2. The dialog opens on the list.
describe('Edit copied links, as a list (KAN-1051 C2)', () => {
  const titles = () =>
    screen
      .getAllByRole('textbox', { name: 'Link title' })
      .map((f) => (f as HTMLInputElement).value);

  test('it opens on one row per link, and counts them', async () => {
    await render();
    expect(titles()).toEqual(['A', 'B', 'C']);
    expect(copyButton()).toHaveTextContent('Copy 3 links');
    expect(screen.queryByText(/Other lines are copied as text/)).toBeNull();
  });

  test('removing a row and renaming one changes what Copy writes', async () => {
    const { write } = stubClipboard();
    const { onClose } = await render();
    fireEvent.click(screen.getByRole('button', { name: 'Remove B' }));
    fireEvent.change(
      screen.getAllByRole('textbox', { name: 'Link title' })[0],
      {
        target: { value: 'Alpha' },
      }
    );
    expect(copyButton()).toHaveTextContent('Copy 2 links');
    fireEvent.click(copyButton());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [[[item]]] = write.mock.calls as unknown as [[[FakeClipboardItem]]];
    expect(await item.items['text/plain'].text()).toBe(
      'https://a.example | Alpha\nhttps://c.example | C'
    );
  });

  test('Add a note puts a focused note on top', async () => {
    await render();
    fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
    const note = screen.getByRole('textbox', { name: 'Note' });
    expect(note).toHaveFocus();
    expect(screen.getAllByRole('listitem')[0]).toContainElement(note);
  });

  test('removing every row leaves Copy disabled', async () => {
    await render();
    for (const name of ['Remove A', 'Remove B', 'Remove C'])
      fireEvent.click(screen.getByRole('button', { name }));
    expect(copyButton()).toHaveAttribute('aria-disabled', 'true');
  });

  test('Edit as text shows the list as text, and Edit as list brings the same rows back', async () => {
    await render();
    fireEvent.click(screen.getByRole('button', { name: 'Remove B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit as text' }));
    expect(box()).toHaveValue('https://a.example | A\nhttps://c.example | C');
    fireEvent.click(screen.getByRole('button', { name: 'Edit as list' }));
    expect(titles()).toEqual(['A', 'C']);
  });

  test('a broken link line comes back to the list as a note', async () => {
    await render();
    fireEvent.click(screen.getByRole('button', { name: 'Edit as text' }));
    setText('https//a.example | A');
    fireEvent.click(screen.getByRole('button', { name: 'Edit as list' }));
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue(
      'https//a.example | A'
    );
  });
});
