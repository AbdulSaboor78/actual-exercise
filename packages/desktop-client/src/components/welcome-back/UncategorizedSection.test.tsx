import { initServer } from '@actual-app/core/platform/client/connection';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SpreadsheetProvider } from '#hooks/useSpreadsheet';
import { TestProviders } from '#mocks';

import { UncategorizedSection } from './UncategorizedSection';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

function renderSection(onUndo: () => Promise<void>) {
  initServer({
    'get-cell': async () => ({ name: 'uncategorized-count', value: 0 }),
  });
  render(
    <TestProviders>
      <SpreadsheetProvider>
        <UncategorizedSection categorizedCount={2} onUndo={onUndo} />
      </SpreadsheetProvider>
    </TestProviders>,
  );
}

function undoButton() {
  return screen.findByRole('button', { name: 'Undo' });
}

describe('UncategorizedSection', () => {
  it('offers Undo beside what Accept all categorized', async () => {
    const onUndo = vi.fn(() => Promise.resolve());
    renderSection(onUndo);

    expect(
      await screen.findByText('Categorized 2 transactions'),
    ).toBeInTheDocument();
    await userEvent.click(await undoButton());

    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('undoes once when Undo is pressed twice quickly', async () => {
    let finishUndo: (() => void) | undefined;
    const onUndo = vi.fn(
      () =>
        new Promise<void>(resolve => {
          finishUndo = resolve;
        }),
    );
    renderSection(onUndo);

    await userEvent.dblClick(await undoButton());
    finishUndo?.();

    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('shows an error and lets the user try again when Undo fails', async () => {
    const onUndo = vi.fn(() => Promise.reject(new Error('database is locked')));
    renderSection(onUndo);

    await userEvent.click(await undoButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't undo. Please try again.",
    );
    await waitFor(async () => expect(await undoButton()).toBeEnabled());
  });
});
