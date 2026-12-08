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
};

/**
 * The Welcome back panel's count of transactions that need a category. It
 * uses the same live count as the titlebar badge, so it updates as soon as
 * a transaction gets categorized anywhere in the app.
 */
export function UncategorizedSection({ onReview }: UncategorizedSectionProps) {
  const { t } = useTranslation();
  const count: number | null = useSheetValue(bindings.uncategorizedCount());

  if (count === null) {
    return null;
  }

  if (count <= 0) {
    return (
      <Text style={{ color: theme.pageTextLight }}>
        <Trans>All caught up: no transactions need a category.</Trans>
      </Text>
    );
  }

  return (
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
  );
}
