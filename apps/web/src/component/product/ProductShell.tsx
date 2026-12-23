'use client';

import EmailVerificationModal from '@/component/EmailVerificationModal';
import { cn } from '@/lib/utils';
import { FooterCta } from './FooterCta';
import { productFont } from './font';
import { SignInDialog } from './SignInDialog';
import { SiteNav } from './SiteNav';
import type { useProductSignIn } from './useProductSignIn';

/** Nav, footer and sign-in dialog around the product page and its feature pages. */
export function ProductShell({
  auth,
  homePath,
  children,
}: {
  auth: ReturnType<typeof useProductSignIn>;
  /** Set on the feature pages, so the nav's section links lead back to the product page. */
  homePath?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn(productFont.className, 'min-h-screen bg-tm-cream text-tm-body antialiased')}>
      <EmailVerificationModal />

      <SiteNav
        isAuthenticated={auth.isAuthenticated}
        onSignIn={auth.openSignIn}
        onOpenDashboard={auth.openDashboard}
        homePath={homePath}
      />

      <main>{children}</main>

      <FooterCta onOpenDashboard={auth.openDashboard} />

      <SignInDialog
        open={auth.signInOpen}
        onOpenChange={auth.setSignInOpen}
        loading={auth.loading}
        onLogin={auth.handleLogin}
      />
    </div>
  );
}
