import { describe, expect, test, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';

import { RunHelloDialog } from '../../components/modals/RunHelloDialog';
import type { RunHello } from '../../utils/functions/firstRun';
import { renderWithProviders } from '../setup/renderWithProviders';

// KAN-1059. Skip tutorial shows only where Start opens a new tab (the popup's What's new): in place, the tour's
// step 1 has its own Skip tutorial. Esc skips on every one.
async function renderHello(hello: RunHello, startOpensFullView: boolean) {
  const onSkip = vi.fn();
  const onStart = vi.fn();
  await renderWithProviders(
    <RunHelloDialog
      hello={hello}
      startOpensFullView={startOpensFullView}
      onStart={onStart}
      onSkip={onSkip}
    />
  );
  return { onSkip, onStart };
}
const skipLink = () =>
  screen.queryByRole('button', { name: 'Skip tutorial', hidden: true });
const pressEsc = () =>
  fireEvent(
    document.querySelector('dialog[data-run-hello]') ?? document,
    new Event('cancel', { bubbles: false, cancelable: true })
  );

describe('Skip tutorial on the tour’s first card (KAN-1059)', () => {
  test.each<[RunHello, string]>([
    ['welcome', 'the full view’s Hello'],
    ['whatsNew', 'the full view’s What’s new'],
  ])('%s in place (%s): no Skip tutorial; Esc still skips', async (hello) => {
    const { onSkip, onStart } = await renderHello(hello, false);
    expect(skipLink()).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Start', hidden: true })
    ).toBeInTheDocument();
    pressEsc();
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
  });

  test('the popup’s What’s new, whose Start opens a new tab, keeps Skip tutorial', async () => {
    const { onSkip } = await renderHello('whatsNew', true);
    const link = skipLink();
    if (link === null) throw new Error('no Skip tutorial');
    fireEvent.click(link);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
