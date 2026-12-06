import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';

import { Toast } from '../../components/common/Toast';
import { renderWithProviders } from '../setup/renderWithProviders';
import { isToastShowing } from '../setup/toasts';
import { showToast } from '../../redux/slices/globalStateSlice';
import { NEEDS_YOU_TOAST_MS } from '../../redux/toastDuration';
import { TOAST_MESSAGES } from '../../utils/constants/common';

// KAN-1051. A Copy all links toast carries what it copied; its Edit chip opens
// that text in Edit copied links, and the toast stays as long as Undo's does.

const SCOPE = {
  heading: 'W',
  tabs: [
    { tabId: 'a', favicon: '', title: 'A', url: 'https://a.example' },
    { tabId: 'b', favicon: '', title: 'B', url: 'https://b.example' },
  ],
};

const copiedToast = (withEdit: boolean) =>
  showToast({
    toastText: TOAST_MESSAGES.COPY_LINKS_SUCCESS,
    toastParams: { count: 2 },
    stacksOnTwin: true,
    ...(withEdit
      ? {
          edit: {
            source: { kind: 'scope' as const, scope: SCOPE },
            layout: 'links-only' as const,
            notes: [],
          },
        }
      : {}),
  });

const editChip = () =>
  within(screen.getByRole('status')).queryByRole('button', {
    name: 'Edit copied links',
  });
const dialog = () => screen.queryByTestId('copy-edit-dialog');

afterEach(() => vi.useRealTimers());

describe('Edit on the links-copied toast (KAN-1051)', () => {
  test('a toast with edit shows an Edit chip and lasts NEEDS_YOU_TOAST_MS', async () => {
    const { store } = await renderWithProviders(<Toast />);
    vi.useFakeTimers();
    await act(async () => {
      await store.dispatch(copiedToast(true));
    });

    expect(editChip()).toBeVisible();
    // KAN-1081. It reads Edit; its name says which edit, as the export page has its own.
    expect(editChip()).toHaveTextContent('Edit');
    act(() => vi.advanceTimersByTime(NEEDS_YOU_TOAST_MS - 1));
    expect(isToastShowing(store.getState())).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(isToastShowing(store.getState())).toBe(false);
  });

  test('a toast without edit has no Edit chip', async () => {
    const { store } = await renderWithProviders(<Toast />);
    await act(async () => {
      await store.dispatch(copiedToast(false));
    });

    expect(screen.getByText('2 links copied.')).toBeVisible();
    expect(editChip()).toBeNull();
  });

  test('Edit closes the toast and opens the dialog on the copied links', async () => {
    const { store } = await renderWithProviders(<Toast />);
    await act(async () => {
      await store.dispatch(copiedToast(true));
    });

    fireEvent.click(editChip() as HTMLElement);

    expect(isToastShowing(store.getState())).toBe(false);
    expect(dialog()).not.toBeNull();
    // It opens on the list (KAN-1051 C2): a row per copied link.
    expect(
      within(dialog() as HTMLElement)
        .getAllByRole('textbox', { name: 'Link title' })
        .map((f) => (f as HTMLInputElement).value)
    ).toEqual(['A', 'B']);
  });

  test("the dialog stays open after its toast's time runs out", async () => {
    const { store } = await renderWithProviders(<Toast />);
    vi.useFakeTimers();
    await act(async () => {
      await store.dispatch(copiedToast(true));
    });
    // A second copy's toast, still timing, while the dialog is open.
    await act(async () => {
      await store.dispatch(copiedToast(true));
    });

    fireEvent.click(
      within(screen.getByRole('status')).getAllByRole('button', {
        name: 'Edit copied links',
      })[0]
    );
    act(() => vi.advanceTimersByTime(NEEDS_YOU_TOAST_MS * 2));

    expect(isToastShowing(store.getState())).toBe(false);
    expect(dialog()).not.toBeNull();
  });
});
