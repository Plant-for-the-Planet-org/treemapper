'use client';

import { cn } from '@/lib/utils';
import { useIsSignedIn } from './useProductSignIn';

/**
 * One button with two jobs: "Sign In" for a visitor, "Open Dashboard" for
 * someone who is signed in. `onClick` is `openDashboard` from
 * `useProductSignIn`, which does the right thing in both cases.
 *
 * Both labels share one grid cell and only one can be seen, so the button is
 * always as wide as the longer one and nothing moves when the state changes.
 */
export function DashboardButton({
  onClick,
  label = 'Open Dashboard',
  className,
}: {
  onClick: () => void;
  /** The words for someone who is signed in. */
  label?: string;
  className?: string;
}) {
  const isSignedIn = useIsSignedIn();

  return (
    <button type="button" onClick={onClick} className={className}>
      <span className="grid text-center">
        <span aria-hidden={!isSignedIn} className={cn('col-start-1 row-start-1', !isSignedIn && 'invisible')}>
          {label}
        </span>
        <span aria-hidden={isSignedIn} className={cn('col-start-1 row-start-1', isSignedIn && 'invisible')}>
          Sign In
        </span>
      </span>
    </button>
  );
}
