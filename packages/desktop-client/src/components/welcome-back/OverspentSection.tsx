import { useId } from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { currentMonth } from '@actual-app/core/shared/months';

import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNavigate } from '#hooks/useNavigate';
import { useOverspentCategories } from '#hooks/useOverspentCategories';

/**
 * The Welcome back panel's list of categories overspent this month, using the
 * app's existing definition of overspent (no income or rollover categories).
 * Each row opens the budget page at this month.
 */
export function OverspentSection() {
  const headingId = useId();
  const format = useFormat();
  const navigate = useNavigate();
  const [, setStartMonth] = useLocalPref('budget.startMonth');
  const month = currentMonth();
  const { categories, amountsByCategory } = useOverspentCategories({ month });

  function openBudget() {
    setStartMonth(month);
    void navigate('/budget');
  }

  return (
    <section
      aria-labelledby={headingId}
      style={{ display: 'flex', flexDirection: 'column', gap: spacing.xs }}
    >
      <h3 id={headingId} style={{ margin: 0, fontSize: 'inherit' }}>
        <Trans>Overspent this month</Trans>
      </h3>
      {categories.length === 0 ? (
        <Text style={{ color: theme.pageTextLight }}>
          <Trans>All caught up: nothing is overspent this month.</Trans>
        </Text>
      ) : (
        <View style={{ alignItems: 'flex-start' }}>
          {categories.map(category => (
            <Button
              key={category.id}
              variant="bare"
              onPress={openBudget}
              style={{ gap: spacing.md, justifyContent: 'flex-start' }}
            >
              <Text data-testid="category-name">{category.name}</Text>
              <FinancialText
                data-testid="amount"
                style={{ color: theme.errorText }}
              >
                {format(amountsByCategory.get(category.id) ?? 0, 'financial')}
              </FinancialText>
            </Button>
          ))}
        </View>
      )}
    </section>
  );
}
