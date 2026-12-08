import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { ConfigurationPage } from './page-models/configuration-page';
import { Navigation } from './page-models/navigation';

// Under Playwright the app's "today" is fixed to 2017-01-01, so last-seen
// dates are set relative to it.
const SEVEN_DAYS_AGO = '2016-12-25';
const SIX_DAYS_AGO = '2016-12-26';
const TODAY = '2017-01-01';

async function lastSeenKey(page: Page) {
  const { id } = await page.evaluate(() => window.$send('load-prefs'));
  return `${id}-welcomeBack.lastSeen`;
}

async function setLastSeen(page: Page, value: string) {
  const key = await lastSeenKey(page);
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, JSON.stringify(value)),
    [key, value],
  );
}

async function readLastSeen(page: Page) {
  const key = await lastSeenKey(page);
  return page.evaluate(key => localStorage.getItem(key), key);
}

// Reloading reopens the same budget, as when the user comes back to it
async function reopenBudget(page: Page) {
  await page.reload();
  await expect(page.getByTestId('budget-table')).toBeVisible();
}

function welcomeBackPanel(page: Page) {
  return page.getByRole('region', { name: 'Welcome back' });
}

test.describe('Welcome back panel', () => {
  let page: Page;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    await page.goto('/');
    await new ConfigurationPage(page).createTestFile();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('is not shown on the first open of a budget', async () => {
    await expect(page.getByTestId('budget-table')).toBeVisible();
    await expect(welcomeBackPanel(page)).toHaveCount(0);
    await expect.poll(() => readLastSeen(page)).toBe(JSON.stringify(TODAY));
  });

  test('is shown after 7 days away and stays while navigating', async () => {
    await setLastSeen(page, SEVEN_DAYS_AGO);
    await reopenBudget(page);

    const panel = welcomeBackPanel(page);
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(
      "It's been 7 days since your last visit.",
    );
    await expect.poll(() => readLastSeen(page)).toBe(JSON.stringify(TODAY));
    await page.screenshot({
      path: test.info().outputPath('02-panel-budget.png'),
    });

    await new Navigation(page).goToAccountPage('Bank of America');
    await expect(panel).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath('02-panel-account.png'),
    });
  });

  test('is not shown after 6 days away', async () => {
    await setLastSeen(page, SIX_DAYS_AGO);
    await reopenBudget(page);

    await expect(welcomeBackPanel(page)).toHaveCount(0);
    await expect.poll(() => readLastSeen(page)).toBe(JSON.stringify(TODAY));
  });

  test('is hidden by Dismiss and not shown again on reload', async () => {
    await setLastSeen(page, SEVEN_DAYS_AGO);
    await reopenBudget(page);

    const panel = welcomeBackPanel(page);
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Dismiss' }).click();
    await expect(panel).toHaveCount(0);
    await page.screenshot({
      path: test.info().outputPath('02-dismissed.png'),
    });

    await reopenBudget(page);
    await expect(panel).toHaveCount(0);
  });

  test.describe('uncategorized section', () => {
    test('shows all caught up when nothing needs a category', async () => {
      await setLastSeen(page, SEVEN_DAYS_AGO);
      await reopenBudget(page);

      const panel = welcomeBackPanel(page);
      await expect(panel).toContainText('All caught up');
      await expect(panel.getByRole('button', { name: 'Review' })).toHaveCount(
        0,
      );
      await page.screenshot({
        path: test.info().outputPath('03-all-caught-up.png'),
      });
    });

    test('counts what the badge and the uncategorized page count, live', async () => {
      await setLastSeen(page, SEVEN_DAYS_AGO);
      await reopenBudget(page);
      const panel = welcomeBackPanel(page);
      await expect(panel).toBeVisible();

      const accountPage = await new Navigation(page).goToAccountPage(
        'Bank of America',
      );
      // Counted: no category
      await accountPage.createSingleTransaction({
        payee: 'Kroger',
        debit: '10.00',
      });
      // Counted: a transfer to an off-budget account still needs a category
      await accountPage.createSingleTransaction({
        payee: 'Vanguard 401k',
        debit: '20.00',
      });
      // Not counted: a transfer between on-budget accounts has no category
      // by design
      await accountPage.createSingleTransaction({
        payee: 'Ally Savings',
        debit: '30.00',
      });

      await expect(panel).toContainText('2 transactions need a category');
      await expect(panel.getByRole('button', { name: 'Review' })).toBeVisible();
      const badge = page.getByRole('button', {
        name: /uncategorized transactions/,
      });
      await expect(badge).toHaveText('2 uncategorized transactions');
      await page.screenshot({
        path: test.info().outputPath('03-count.png'),
      });

      await badge.click();
      await expect(page).toHaveURL(/\/categories\/uncategorized$/);
      const rows = page.getByTestId('transaction-table').getByTestId('row');
      await expect(rows).toHaveCount(2);

      // Categorizing one elsewhere in the app lowers the count, no reload
      const categoryCell = rows.first().getByTestId('category');
      await categoryCell.click();
      await categoryCell.getByRole('textbox').pressSequentially('Food');
      await page.keyboard.press('Tab');

      await expect(panel).toContainText('1 transaction needs a category');
      await expect(badge).toHaveText('1 uncategorized transactions');
      await page.screenshot({
        path: test.info().outputPath('03-count-after-categorizing.png'),
      });
    });
  });
});
