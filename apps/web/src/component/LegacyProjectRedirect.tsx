import { connection } from 'next/server';
import DashboardClientLayout from '@/app/dashboard/DashboardClientLayout';
import LegacyProjectRedirectClient from '@/component/LegacyProjectRedirectClient';
import MaintenanceScreen from '@/component/MaintenanceScreen';

// The old /dashboard/* project pages. They sit outside the route groups, so
// nothing else loads the user here: without the app bootstrap the redirect has
// no project to go to, and a signed-out visitor is never sent to login. It is
// here and not in app/dashboard/layout.tsx, because the product page preview
// shares that layout and must not start the app.
export default async function LegacyProjectRedirect() {
  await connection();
  if (process.env.MAINTENANCE_MODE === 'true') {
    return <MaintenanceScreen />;
  }

  return (
    <DashboardClientLayout variant="standalone">
      <LegacyProjectRedirectClient />
    </DashboardClientLayout>
  );
}
