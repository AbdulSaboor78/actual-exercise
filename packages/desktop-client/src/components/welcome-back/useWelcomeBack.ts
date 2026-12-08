import { useEffect, useRef, useState } from 'react';

import { currentDay } from '@actual-app/core/shared/months';

import { useLocalPref } from '#hooks/useLocalPref';

import { decideWelcomeBack } from './decideWelcomeBack';

type WelcomeBackState = {
  isVisible: boolean;
  daysAway: number;
  dismiss: () => void;
};

/**
 * Decides once, when the budget opens, whether to welcome the user back,
 * then records today as the last visit. Use it once, in the app shell, which
 * mounts again on every budget open. Visibility lives in memory only, so it
 * survives navigation and ends on Dismiss, a reload or reopening the budget.
 */
export function useWelcomeBack(): WelcomeBackState {
  const [lastSeen, setLastSeen] = useLocalPref('welcomeBack.lastSeen');
  // `currentDay()` is the fixed test date under Playwright and unit tests.
  const [today] = useState(currentDay);
  // Read the stored value once, before it is overwritten below.
  const [decision] = useState(() => decideWelcomeBack(lastSeen, today));
  const [isDismissed, setIsDismissed] = useState(false);
  const hasRecordedVisit = useRef(false);

  useEffect(() => {
    if (hasRecordedVisit.current) {
      return;
    }
    hasRecordedVisit.current = true;
    setLastSeen(today);
  }, [setLastSeen, today]);

  return {
    isVisible: decision.show && !isDismissed,
    daysAway: decision.daysAway,
    dismiss: () => setIsDismissed(true),
  };
}
