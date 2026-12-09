import MaintenanceScreen from '@/component/MaintenanceScreen';
import DashboardClientLayout from '@/app/dashboard/DashboardClientLayout';

export const dynamic = 'force-dynamic';

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  if (process.env.MAINTENANCE_MODE === 'true') {
    return <MaintenanceScreen />;
  }

  return <DashboardClientLayout variant="workspace">{children}</DashboardClientLayout>;
}
