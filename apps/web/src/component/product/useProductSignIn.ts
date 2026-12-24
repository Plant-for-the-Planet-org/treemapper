'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAccessToken } from '@/hooks/useAccessToken';
import { buildSocialAuthorizeUrl, buildUniversalLoginAuthorizeUrl } from '@/lib/auth/auth0-config';
import { getSafeRedirectPath } from '@/lib/utils/auth';

/**
 * Follows the token, not the profile store: useUserStore is only filled in by
 * DashboardClientLayout, which does not wrap these pages, so a signed-in
 * visitor would otherwise still be asked to sign in.
 */
export function useIsSignedIn() {
  const { accessToken, tokenLoading } = useAccessToken();
  return !tokenLoading && !!accessToken;
}

/** Sign-in state and actions shared by the product page and its feature pages. */
export function useProductSignIn() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isAuthenticated = useIsSignedIn();

  const returnTo = searchParams.get('returnTo') ?? searchParams.get('redirectTo');
  const [loading, setLoading] = useState<string | false>(false);
  const [signInOpen, setSignInOpen] = useState(false);

  // Someone bounced off a protected route still gets sent straight back once
  // they are signed in. Visiting /login deliberately just shows the page.
  useEffect(() => {
    if (isAuthenticated && returnTo) {
      router.push(getSafeRedirectPath(returnTo));
    }
  }, [isAuthenticated, returnTo, router]);

  // Coming back from an Auth0 redirect through the bfcache restores this page
  // with `loading` still set, which would leave every button disabled.
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLoading(false);
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  const handleLogin = useCallback(
    async (connection?: string) => {
      setLoading(connection || 'auth0');
      try {
        const redirectTo = getSafeRedirectPath(returnTo);
        const authorizeUrl =
          connection && connection !== 'auth0'
            ? await buildSocialAuthorizeUrl(connection, redirectTo)
            : await buildUniversalLoginAuthorizeUrl(redirectTo);

        window.location.assign(authorizeUrl);
      } catch (error) {
        console.error('Login failed:', error);
        setLoading(false);
      }
    },
    [returnTo],
  );

  /** Signed in: go to the app. Signed out: ask them to sign in first. */
  const goToApp = useCallback(
    (path: string) => {
      if (isAuthenticated) {
        router.push(path);
        return;
      }
      setSignInOpen(true);
    },
    [isAuthenticated, router],
  );

  const openDashboard = useCallback(() => goToApp('/'), [goToApp]);

  return { isAuthenticated, loading, signInOpen, setSignInOpen, handleLogin, goToApp, openDashboard };
}
