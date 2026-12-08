import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';

import { useSheetValue } from '#hooks/useSheetValue';
import * as bindings from '#spreadsheet/bindings';

type UncategorizedSectionProps = {
  /** Opens the review flow. Until it is provided, Review is disabled. */
  onReview?: () => void;
  /** How many transactions the last "Accept all" categorized, if any. */
  categorizedCount?: number;
};

/**
 * The Welcome back panel's count of transactions that need a category. It
 * uses the same live count as the titlebar badge, so it updates as soon as
 * a transaction gets categorized anywhere in the app.
 */
export function UncategorizedSection({
  onReview,
  categorizedCount,
}: UncategorizedSectionProps) {
  const { t } = useTranslation();
  const count: number | null = useSheetValue(bindings.uncategorizedCount());

  if (count === null) {
    return null;
  }

  return (
    <View style={{ gap: spacing.xs }}>
      {count <= 0 ? (
        <Text style={{ color: theme.pageTextLight }}>
          <Trans>All caught up: no transactions need a category.</Trans>
        </Text>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
          }}
        >
          <Text>
            {t('{{count}} transactions need a category', {
              count,
              defaultValue_one: '{{count}} transaction needs a category',
              defaultValue_other: '{{count}} transactions need a category',
            })}
          </Text>
          <Button isDisabled={!onReview} onPress={onReview}>
            <Trans>Review</Trans>
          </Button>
        </View>
      )}
      {!!categorizedCount && (
        <Text style={{ color: theme.pageTextLight }}>
          {t('Categorized {{count}} transactions', {
            count: categorizedCount,
            defaultValue_one: 'Categorized {{count}} transaction',
            defaultValue_other: 'Categorized {{count}} transactions',
          })}
        </Text>
      )}
    </View>
  );
}
