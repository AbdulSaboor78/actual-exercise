import type {
  CategoryEntity,
  TransactionEntity,
} from '@actual-app/core/types/models';

/** A reviewed transaction and the category chosen for it, if any. */
export type ReviewedTransaction = {
  id: TransactionEntity['id'];
  category: CategoryEntity['id'] | null;
};

/**
 * One transaction categorized by "Accept all": the category we set and the
 * one it had before, so the batch can be undone later.
 */
export type AppliedCategorization = {
  id: TransactionEntity['id'];
  category: CategoryEntity['id'];
  previousCategory: CategoryEntity['id'] | null;
};

/**
 * Builds "Accept all" from the reviewed transactions: one batch update for
 * the rows that have a category, which doesn't learn categories (so no rules
 * are created or changed), and the record of what it applied. Rows without a
 * category are left uncategorized.
 */
export function buildAcceptAll(rows: readonly ReviewedTransaction[]) {
  const applied: AppliedCategorization[] = [];
  for (const { id, category } of rows) {
    if (category) {
      // Every reviewed transaction is uncategorized, so had no category
      applied.push({ id, category, previousCategory: null });
    }
  }

  return {
    update: {
      updated: applied.map(({ id, category }) => ({ id, category })),
      learnCategories: false,
    },
    applied,
  };
}
