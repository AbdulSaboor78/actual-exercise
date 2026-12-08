import {
  generateCategory,
  generateCategoryGroup,
} from '@actual-app/core/mocks';
import {
  initServer,
  serverPush,
} from '@actual-app/core/platform/client/connection';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SpreadsheetProvider } from '#hooks/useSpreadsheet';
import { createTestQueryClient, TestProviders } from '#mocks';

import type { AppliedCategorization } from './acceptAll';
import { ReviewUncategorizedModal } from './ReviewUncategorizedModal';

vi.mock(
  '@actual-app/core/platform/client/connection',
  () => import('#mocks/connection'),
);

const group = generateCategoryGroup('Usual Expenses');
const food = generateCategory('Food', group.id);
const categoryGroups = [{ ...group, categories: [food] }];

type Row = {
  id: string;
  date: string;
  amount: number;
  isChild: boolean;
  accountName: string;
  payeeName: string | null;
  transferAccountName: string | null;
};

function row(id: string, payeeName: string, amount: number): Row {
  return {
    id,
    date: '2017-01-01',
    amount,
    isChild: false,
    accountName: 'Bank of America',
    payeeName,
    transferAccountName: null,
  };
}

const kroger = row('kroger', 'Kroger', -1000);
const homeDepot = row('home-depot', 'Home Depot', -2500);

function renderModal({
  rows,
  batchUpdate = () => Promise.resolve(),
}: {
  rows: () => Row[];
  /** Runs while the server applies the batch; throw to make it fail. */
  batchUpdate?: () => Promise<void>;
}) {
  const sentBatches: unknown[] = [];
  initServer({
    query: async () => ({ data: rows(), dependencies: ['transactions'] }),
    'get-categories': async () => ({
      grouped: categoryGroups,
      list: [food],
    }),
    'get-cell': async () => ({ name: 'test-cell', value: 0 }),
    'transactions-batch-update': async args => {
      sentBatches.push(args);
      await batchUpdate();
      return { added: [], updated: [], deleted: [], errors: [] };
    },
  });
  const onAccepted = vi.fn<(batch: readonly AppliedCategorization[]) => void>();
  render(
    <TestProviders queryClient={createTestQueryClient()}>
      <SpreadsheetProvider>
        <ReviewUncategorizedModal onAccepted={onAccepted} />
      </SpreadsheetProvider>
    </TestProviders>,
  );
  return { onAccepted, sentBatches };
}

function picker(payee: RegExp) {
  return within(screen.getByRole('row', { name: payee })).getByRole('textbox');
}

async function pickFood(payee: RegExp) {
  await screen.findByRole('row', { name: payee });
  await userEvent.click(picker(payee));
  await userEvent.keyboard('Food');
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(picker(payee)).toHaveValue('Food'));
}

function acceptAllButton() {
  return screen.getByRole('button', { name: 'Accept all' });
}

describe('ReviewUncategorizedModal', () => {
  it('names each picker after its transaction', async () => {
    renderModal({ rows: () => [kroger, homeDepot] });

    expect(
      await screen.findByRole('textbox', {
        name: 'Category for Kroger, 01/01/2017, -10.00',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('textbox', {
        name: 'Category for Home Depot, 01/01/2017, -25.00',
      }),
    ).toBeInTheDocument();
  });

  it('shows an error, keeps the picks and remembers nothing when Accept all fails', async () => {
    const { onAccepted } = renderModal({
      rows: () => [kroger],
      batchUpdate: async () => {
        throw new Error('database is locked');
      },
    });
    await pickFood(/Kroger/);

    await userEvent.click(acceptAllButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't categorize the transactions. Please try again.",
    );
    expect(onAccepted).not.toHaveBeenCalled();
    expect(picker(/Kroger/)).toHaveValue('Food');
    expect(acceptAllButton()).toBeEnabled();
  });

  it('sends one batch when Accept all is pressed twice quickly', async () => {
    let finishBatch: (() => void) | undefined;
    const batchApplied = new Promise<void>(resolve => {
      finishBatch = resolve;
    });
    const { onAccepted, sentBatches } = renderModal({
      rows: () => [kroger],
      batchUpdate: () => batchApplied,
    });
    await pickFood(/Kroger/);

    await userEvent.dblClick(acceptAllButton());
    finishBatch?.();

    await waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1));
    expect(sentBatches).toHaveLength(1);
  });

  it('applies picks only to rows that still need a category', async () => {
    let rows = [kroger, homeDepot];
    const { onAccepted, sentBatches } = renderModal({ rows: () => rows });
    await pickFood(/Kroger/);
    await pickFood(/Home Depot/);

    // Kroger gets categorized elsewhere while the modal is open
    rows = [homeDepot];
    serverPush('sync-event', { type: 'applied', tables: ['transactions'] });
    await waitFor(() =>
      expect(
        screen.queryByRole('row', { name: /Kroger/ }),
      ).not.toBeInTheDocument(),
    );

    await userEvent.click(acceptAllButton());

    await waitFor(() =>
      expect(onAccepted).toHaveBeenCalledWith([
        { id: homeDepot.id, category: food.id, previousCategory: null },
      ]),
    );
    expect(sentBatches).toEqual([
      {
        updated: [{ id: homeDepot.id, category: food.id }],
        learnCategories: false,
      },
    ]);
  });
});
