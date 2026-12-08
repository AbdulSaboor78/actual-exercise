import { describe, expect, it } from 'vitest';

import { buildAcceptAll } from './acceptAll';

describe('buildAcceptAll', () => {
  it('updates only the rows that have a category, without learning', () => {
    const { update } = buildAcceptAll([
      { id: 'groceries', category: 'food' },
      { id: 'unknown', category: null },
      { id: 'split-line', category: 'gift' },
    ]);

    expect(update).toEqual({
      updated: [
        { id: 'groceries', category: 'food' },
        { id: 'split-line', category: 'gift' },
      ],
      learnCategories: false,
    });
  });

  it('remembers each applied row with the category it had before', () => {
    const { applied } = buildAcceptAll([
      { id: 'groceries', category: 'food' },
      { id: 'unknown', category: null },
    ]);

    expect(applied).toEqual([
      { id: 'groceries', category: 'food', previousCategory: null },
    ]);
  });

  it('updates nothing when no row has a category', () => {
    const { update, applied } = buildAcceptAll([
      { id: 'unknown', category: null },
    ]);

    expect(update.updated).toEqual([]);
    expect(applied).toEqual([]);
  });
});
