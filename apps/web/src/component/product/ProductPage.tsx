'use client';

import { Audiences } from './Audiences';
import { DashboardPreview } from './DashboardPreview';
import { DataExport } from './DataExport';
import { Faq } from './Faq';
import { ForestCloud } from './ForestCloud';
import { FormBuilder } from './FormBuilder';
import { Hero } from './Hero';
import { Interventions } from './Interventions';
import { MonitoringPlots } from './MonitoringPlots';
import { OpenSource } from './OpenSource';
import { PlatformStats } from './PlatformStats';
import { Pricing } from './Pricing';
import { ProductShell } from './ProductShell';
import { Stories } from './Stories';
import { SupportBlock } from './SupportBlock';
import { Testimonials } from './Testimonials';
import { TrustedBy } from './TrustedBy';
import { useProductSignIn } from './useProductSignIn';
import { VideoGuides } from './VideoGuides';
import { WhatIsTreeMapper } from './WhatIsTreeMapper';
import { WhatYouCanDo } from './WhatYouCanDo';

/**
 * TreeMapper product page.
 *
 * Still a POC, so it is not public yet: /login keeps serving the old
 * split-screen login screen, and this renders at /dashboard/productpage behind
 * a Plant-for-the-Planet-only gate for team review. The sign-in choices live in
 * a dialog behind the nav and run the same Auth0 flow, so the page is ready to
 * take over /login once it is signed off.
 */
export default function ProductPage() {
  const auth = useProductSignIn();
  const { goToApp, openDashboard } = auth;

  return (
    <ProductShell auth={auth}>
      <Hero onOpenDashboard={openDashboard} />
      <TrustedBy />
      <PlatformStats />
      <WhatIsTreeMapper onStartFree={openDashboard} />
      <WhatYouCanDo />
      <MonitoringPlots />
      <Interventions />
      <VideoGuides />
      <Stories />
      <DashboardPreview onOpenDashboard={openDashboard} />
      <Audiences />
      <Testimonials />
      <SupportBlock />
      <DataExport onOpenDataExplorer={() => goToApp('/')} />
      <FormBuilder onOpenFormBuilder={() => goToApp('/')} />
      <Faq />
      <Pricing onStartFree={openDashboard} />
      <OpenSource />
      <ForestCloud />
    </ProductShell>
  );
}
