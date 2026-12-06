import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import { CopyEditDialog } from '../../components/modals/CopyEditDialog';
import type { CopyEdit } from '../../redux/toastStack';
import { buildSession } from '../fixtures/sessionFixture';
import { renderWithProviders } from '../setup/renderWithProviders';
import { newestToast } from '../setup/toasts';
import type { tabData } from '../../redux/slices/tabContainerDataStateSlice';

// KAN-1051 H1. Edit copied links edits what was copied: rename, remove, notes
// on top, in either layout (the switch), live headings and counts; Edit as
// text, where changed text becomes the copy.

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
const written = async (write: ReturnType<typeof vi.fn>) => {
  const [[[item]]] = write.mock.calls as unknown as [[[FakeClipboardItem]]];
  return {
    plain: await item.items['text/plain'].text(),
    html: await item.items['text/html'].text(),
  };
};

afterEach(() => vi.unstubAllGlobals());

const tab = (id: string, title: string, g?: string): tabData => ({
  tabId: id,
  favicon: '',
  title,
  url: `https://${id}.example/`,
  ...(g ? { chromeGroupId: g } : {}),
});
const SCOPE: CopyEdit = {
  source: {
    kind: 'scope',
    scope: {
      heading: 'W',
      tabs: [tab('a', 'A'), tab('b', 'B'), tab('c', 'C')],
    },
  },
  layout: 'links-only',
  notes: [],
};
const KYOTO: CopyEdit = {
  source: {
    kind: 'session',
    session: buildSession({
      title: 'Kyoto trip',
      windowCount: 2,
      tabCount: 4,
      windows: [
        {
          windowId: 'w1',
          windowHeight: 1080,
          windowWidth: 1920,
          windowOffsetTop: 0,
          windowOffsetLeft: 0,
          tabCount: 3,
          title: 'Hotels',
          tabs: [
            tab('a', 'Ryokan'),
            tab('c', 'Nishiki', 'g1'),
            tab('d', 'Ramen', 'g1'),
          ],
          chromeTabGroups: [{ groupId: 'g1', title: 'Food', color: 'orange' }],
        },
        {
          windowId: 'w2',
          windowHeight: 1080,
          windowWidth: 1920,
          windowOffsetTop: 0,
          windowOffsetLeft: 0,
          tabCount: 1,
          title: 'Day trips',
          tabs: [tab('e', 'Nara')],
        },
      ],
    }),
  },
  layout: 'with-headings',
  notes: [],
};

const render = (edit: CopyEdit = SCOPE) => {
  const onClose = vi.fn();
  return renderWithProviders(
    <CopyEditDialog edit={edit} onClose={onClose} />
  ).then((r) => ({ ...r, onClose }));
};
const copyButton = () => screen.getByRole('button', { name: /^Copy/ });
const button = (name: string) => screen.getByRole('button', { name });
const titles = () =>
  screen
    .getAllByRole('textbox', { name: 'Link title' })
    .map((f) => (f as HTMLInputElement).value);
const box = () => screen.getByRole('textbox');
const type = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } });
// The Settings control: two buttons, the one switched on pressed.
const layoutButton = (name: 'Links only' | 'With headings') =>
  screen.queryByRole('button', { name });
const switchTo = (name: 'Links only' | 'With headings') =>
  fireEvent.click(layoutButton(name) as HTMLElement);

describe('Edit copied links, the list (KAN-1051 H1)', () => {
  test('it opens on a row per link, on the copy’s layout, and counts them', async () => {
    await render();
    expect(
      screen.getByRole('dialog', { name: 'Edit copied links' })
    ).toBeInTheDocument();
    expect(titles()).toEqual(['A', 'B', 'C']);
    expect(copyButton()).toHaveTextContent('Copy 3 links');
    expect(layoutButton('Links only')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/Links look like this/)).toBeNull();
  });

  test('a rename and a removal are what Copy writes, rich and plain', async () => {
    const { write } = stubClipboard();
    const { onClose } = await render();
    fireEvent.click(button('Remove B'));
    type(screen.getAllByRole('textbox', { name: 'Link title' })[0], 'Alpha');
    expect(copyButton()).toHaveTextContent('Copy 2 links');
    fireEvent.click(copyButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(await written(write)).toEqual({
      plain: 'https://a.example/ | Alpha\nhttps://c.example/ | C',
      html: '<a href="https://a.example/">Alpha</a><br><a href="https://c.example/">C</a>',
    });
  });

  test('Add a note puts a focused note on top; notes copy first, empty ones not at all', async () => {
    const { write } = stubClipboard();
    const { onClose } = await render();
    fireEvent.click(button('Add a note'));
    const note = screen.getByRole('textbox', { name: 'Note' });
    expect(note).toHaveFocus();
    type(note, 'For Friday:');
    fireEvent.click(button('Add a note'));
    fireEvent.click(copyButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const lines = (await written(write)).plain.split('\n');
    expect(lines[0]).toBe('For Friday:');
    expect(lines).toHaveLength(4);
  });

  test('with every link removed Copy is disabled, and a note alone copies as text', async () => {
    stubClipboard();
    const { store, onClose } = await render();
    for (const name of ['Remove A', 'Remove B', 'Remove C'])
      fireEvent.click(button(name));
    expect(copyButton()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button('Add a note'));
    type(screen.getByRole('textbox', { name: 'Note' }), 'Nothing yet');
    expect(copyButton()).toHaveTextContent(/^Copy$/);
    fireEvent.click(copyButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(newestToast(store.getState())).toMatchObject({ text: 'TextCopied' });
  });

  test('With headings shows the copy’s headings, and the counts follow a removal', async () => {
    await render(KYOTO);
    expect(screen.getByText('Kyoto trip')).toBeInTheDocument();
    expect(screen.getByText('2 Windows · 4 Tabs')).toBeInTheDocument();
    expect(screen.getByText('· 2 Tabs')).toBeInTheDocument(); // Food
    fireEvent.click(button('Remove Ramen'));
    expect(screen.getByText('2 Windows · 3 Tabs')).toBeInTheDocument();
    expect(screen.getAllByText('· 1 Tab')).toHaveLength(2); // Food, Day trips
    fireEvent.click(button('Remove Nara'));
    expect(screen.getByText('1 Window · 2 Tabs')).toBeInTheDocument();
    expect(screen.queryByText(/Day trips/)).toBeNull();
  });

  test('the switch changes the layout and keeps the edits; Copy writes that layout', async () => {
    const { write } = stubClipboard();
    const { onClose, store } = await render(KYOTO);
    fireEvent.click(button('Remove Ramen'));
    type(
      screen.getAllByRole('textbox', { name: 'Link title' })[0],
      'Ryokan near Gion'
    );
    switchTo('Links only');
    expect(screen.queryByText('Kyoto trip')).toBeNull();
    expect(titles()).toEqual(['Ryokan near Gion', 'Nishiki', 'Nara']);
    switchTo('With headings');
    expect(screen.getByText('2 Windows · 3 Tabs')).toBeInTheDocument();
    switchTo('Links only');
    fireEvent.click(copyButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((await written(write)).plain).toBe(
      'https://a.example/ | Ryokan near Gion\nhttps://c.example/ | Nishiki\nhttps://e.example/ | Nara'
    );
    // The new toast's Edit reopens this edit, on this layout: the edited copy.
    const reopened = newestToast(store.getState())?.edit;
    expect(reopened).toMatchObject({ layout: 'links-only', notes: [] });
    expect(
      reopened?.source.kind === 'session' &&
        reopened.source.session.windows.flatMap((w) =>
          w.tabs.map((x) => x.title)
        )
    ).toEqual(['Ryokan near Gion', 'Nishiki', 'Nara']);
  });
});

describe('Edit copied links, as text (KAN-1051 H1)', () => {
  test('Edit as text shows the list’s text with the hint, and Edit as list goes back', async () => {
    await render();
    fireEvent.click(button('Remove B'));
    fireEvent.click(button('Edit as text'));
    expect(box()).toHaveValue('https://a.example/ | A\nhttps://c.example/ | C');
    expect(
      screen.getByText('https://example.com | Page title')
    ).toBeInTheDocument();
    fireEvent.click(button('Edit as list'));
    expect(titles()).toEqual(['A', 'C']);
  });

  test('changed text is the copy: Reset replaces Edit as list, and the switch hides', async () => {
    await render();
    fireEvent.click(button('Edit as text'));
    type(box(), 'https://z.example/ | Z');
    expect(screen.queryByRole('button', { name: 'Edit as list' })).toBeNull();
    expect(layoutButton('Links only')).toBeNull();
    expect(copyButton()).toHaveTextContent('Copy 1 link');
    fireEvent.click(button('Reset'));
    expect(box()).toHaveValue(
      'https://a.example/ | A\nhttps://b.example/ | B\nhttps://c.example/ | C'
    );
    expect(button('Edit as list')).toBeInTheDocument();
    expect(layoutButton('Links only')).toBeInTheDocument();
  });

  test('anything pasted is copied as typed; no links says Text copied., and its toast has no Edit', async () => {
    const { write } = stubClipboard();
    const { store, onClose } = await render();
    fireEvent.click(button('Edit as text'));
    type(box(), 'groceries\nmilk, eggs');
    expect(copyButton()).toHaveTextContent(/^Copy$/);
    fireEvent.click(copyButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((await written(write)).plain).toBe('groceries\nmilk, eggs');
    expect(newestToast(store.getState())).toMatchObject({
      text: 'TextCopied',
      edit: null,
    });
  });

  test('a blank box disables Copy', async () => {
    const { write } = stubClipboard();
    await render();
    fireEvent.click(button('Edit as text'));
    type(box(), '  \n ');
    expect(copyButton()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(copyButton());
    await act(async () => {});
    expect(write).not.toHaveBeenCalled();
  });

  test('the hint follows the switch', async () => {
    await render(KYOTO);
    fireEvent.click(button('Edit as text'));
    // His pick E (11-30): the pattern shown, not described.
    expect(screen.getByText('Links look like this:')).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === 'CODE' &&
          el.textContent === '- Page title\n  https://example.com'
      )
    ).toBeInTheDocument();
    switchTo('Links only');
    expect(
      screen.getByText('https://example.com | Page title')
    ).toBeInTheDocument();
  });
});

describe('Edit copied links, focus (KAN-1051 final review)', () => {
  // His note on the demo (11-30): × must not drop you into editing a title.
  test('× moves focus to the next row’s ×, never into a title, and to the one before at the end', async () => {
    await render();
    fireEvent.click(button('Remove B'));
    expect(button('Remove C')).toHaveFocus();
    fireEvent.click(button('Remove C'));
    expect(button('Remove A')).toHaveFocus();
    expect(document.activeElement?.tagName).not.toBe('INPUT');
  });

  test('Reset puts focus back in the box', async () => {
    await render();
    fireEvent.click(button('Edit as text'));
    type(box(), 'changed');
    fireEvent.click(button('Reset'));
    expect(box()).toHaveFocus();
  });
});

describe('Edit copied links, follow-ups (KAN-1052)', () => {
  test('a note added after one was removed gets the cursor too', async () => {
    await render();
    fireEvent.click(button('Add a note'));
    fireEvent.click(button('Remove Note'));
    fireEvent.click(button('Add a note'));
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveFocus();
  });

  test('a second press of Copy while the first is writing does nothing', async () => {
    let finish: () => void = () => {};
    const { write } = stubClipboard(
      () => new Promise<void>((resolve) => (finish = resolve))
    );
    const { store, onClose } = await render();
    fireEvent.click(copyButton());
    fireEvent.click(copyButton());
    await act(async () => finish());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(write).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(store.getState().globalState.toasts).toHaveLength(1);
  });
});

describe('Edit copied links, leaving (KAN-1051)', () => {
  test('a refused write keeps the dialog open, and adds no toast', async () => {
    stubClipboard(refused, refused);
    const { store, onClose } = await render();
    fireEvent.click(copyButton());
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalled()
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(newestToast(store.getState())).toBeUndefined();
  });

  test('Cancel and Escape close without writing', async () => {
    const { write, writeText } = stubClipboard();
    const { onClose } = await render();
    fireEvent.click(button('Cancel'));
    fireEvent(screen.getByRole('dialog'), new Event('cancel'));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(write).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
  });

  test('a reopened edit shows its notes', async () => {
    await render({ ...SCOPE, notes: ['For Friday:'] });
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue(
      'For Friday:'
    );
  });
});

describe('Edit copied links, Undo and Redo (KAN-1055)', () => {
  const pair = (name: 'Undo' | 'Redo') =>
    screen.queryByRole('button', { name });
  const press = (
    key: string,
    mods: { shiftKey?: boolean; ctrlKey?: boolean } = {}
  ) =>
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key,
      metaKey: !mods.ctrlKey,
      ...mods,
    });

  test('Undo and Redo are dimmed until there is a step to take', async () => {
    await render();
    expect(pair('Undo')).toHaveAttribute('aria-disabled', 'true');
    expect(pair('Redo')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button('Remove B'));
    expect(pair('Undo')).not.toHaveAttribute('aria-disabled');
    fireEvent.click(pair('Undo') as HTMLElement);
    expect(pair('Undo')).toHaveAttribute('aria-disabled', 'true');
    expect(pair('Redo')).not.toHaveAttribute('aria-disabled');
  });

  test('× then Undo brings the tab back where it was, and Redo takes it away again', async () => {
    await render();
    fireEvent.click(button('Remove B'));
    expect(titles()).toEqual(['A', 'C']);
    fireEvent.click(pair('Undo') as HTMLElement);
    expect(titles()).toEqual(['A', 'B', 'C']);
    expect(copyButton()).toHaveTextContent('Copy 3 links');
    fireEvent.click(pair('Redo') as HTMLElement);
    expect(titles()).toEqual(['A', 'C']);
  });

  test('⌘Z and ⇧⌘Z, Ctrl+Z and Ctrl+Y do the same from the keyboard', async () => {
    await render();
    fireEvent.click(button('Remove B'));
    press('z');
    expect(titles()).toEqual(['A', 'B', 'C']);
    press('z', { shiftKey: true });
    expect(titles()).toEqual(['A', 'C']);
    press('z', { ctrlKey: true });
    expect(titles()).toEqual(['A', 'B', 'C']);
    press('y', { ctrlKey: true });
    expect(titles()).toEqual(['A', 'C']);
  });

  test('a restored row’s × takes focus after a key; the button keeps it after a click', async () => {
    await render();
    fireEvent.click(button('Remove B'));
    press('z');
    expect(button('Remove B')).toHaveFocus();
    fireEvent.click(button('Remove B'));
    const undoButton = pair('Undo') as HTMLElement;
    undoButton.focus();
    fireEvent.click(undoButton);
    expect(undoButton).toHaveFocus();
  });

  test('Add a note and a removed note are each one step', async () => {
    await render();
    fireEvent.click(button('Add a note'));
    expect(screen.getAllByRole('textbox', { name: 'Note' })).toHaveLength(1);
    fireEvent.click(pair('Undo') as HTMLElement);
    expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull();
    fireEvent.click(pair('Redo') as HTMLElement);
    fireEvent.click(button('Remove Note'));
    expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull();
    fireEvent.click(pair('Undo') as HTMLElement);
    expect(screen.getAllByRole('textbox', { name: 'Note' })).toHaveLength(1);
  });

  // KAN-1084. The layout is a view of the edits, not one of them.
  test('the switch is no step: alone it leaves Undo off, and Undo and Redo keep the layout showing', async () => {
    await render();
    switchTo('With headings');
    expect(pair('Undo')).toHaveAttribute('aria-disabled', 'true');
    expect(pair('Redo')).toHaveAttribute('aria-disabled', 'true');

    fireEvent.click(button('Add a note'));
    switchTo('Links only');
    fireEvent.click(pair('Undo') as HTMLElement);
    // The note goes; the layout stays where it was put.
    expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull();
    expect(layoutButton('Links only')).toHaveAttribute('aria-pressed', 'true');
    switchTo('With headings');
    fireEvent.click(pair('Redo') as HTMLElement);
    expect(screen.getAllByRole('textbox', { name: 'Note' })).toHaveLength(1);
    expect(layoutButton('With headings')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    // From the keyboard too, off the note's field (there the keys are the field's own).
    (layoutButton('With headings') as HTMLElement).focus();
    press('z');
    expect(screen.queryByRole('textbox', { name: 'Note' })).toBeNull();
    expect(layoutButton('With headings')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  test('a rename is one step once its field loses focus; in the field the keys are the field’s own', async () => {
    await render();
    const field = screen.getAllByRole('textbox', { name: 'Link title' })[0];
    field.focus();
    type(field, 'Al');
    type(field, 'Alpha');
    press('z');
    expect(titles()[0]).toBe('Alpha');
    fireEvent.blur(field);
    fireEvent.click(pair('Undo') as HTMLElement);
    expect(titles()[0]).toBe('A');
    fireEvent.click(pair('Redo') as HTMLElement);
    expect(titles()[0]).toBe('Alpha');
  });

  test('renames in two fields are two steps', async () => {
    await render();
    const [first, second] = screen.getAllByRole('textbox', {
      name: 'Link title',
    });
    first.focus();
    type(first, 'Alpha');
    fireEvent.blur(first);
    second.focus();
    type(second, 'Beta');
    fireEvent.blur(second);
    fireEvent.click(pair('Undo') as HTMLElement);
    expect(titles()).toEqual(['Alpha', 'B', 'C']);
  });

  test('a new change after an undo clears Redo', async () => {
    await render();
    fireEvent.click(button('Remove B'));
    fireEvent.click(pair('Undo') as HTMLElement);
    fireEvent.click(button('Remove C'));
    expect(pair('Redo')).toHaveAttribute('aria-disabled', 'true');
    expect(titles()).toEqual(['A', 'B']);
  });

  test('Copy after an undo writes the restored link', async () => {
    const { write } = stubClipboard();
    const { onClose } = await render();
    fireEvent.click(button('Remove B'));
    fireEvent.click(pair('Undo') as HTMLElement);
    fireEvent.click(copyButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((await written(write)).plain).toBe(
      'https://a.example/ | A\nhttps://b.example/ | B\nhttps://c.example/ | C'
    );
  });

  test('changed text hides the pair with the switch, in place, and the keys stand aside', async () => {
    await render();
    fireEvent.click(button('Edit as text'));
    expect(pair('Undo')).toBeInTheDocument();
    fireEvent.click(button('Edit as list'));
    fireEvent.click(button('Remove B'));
    fireEvent.click(button('Edit as text'));
    type(box(), 'https://z.example/ | Z');
    expect(pair('Undo')).toBeNull();
    button('Reset').focus();
    press('z');
    fireEvent.click(button('Reset'));
    expect(box()).toHaveValue('https://a.example/ | A\nhttps://c.example/ | C');
  });
});
