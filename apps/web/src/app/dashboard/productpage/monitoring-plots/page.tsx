import type { Metadata } from 'next';
import { MonitoringPlotsPage } from '@/component/product/features/MonitoringPlotsPage';

export const metadata: Metadata = { title: 'Monitoring plots | TreeMapper' };

export default function MonitoringPlotsPageRoute() {
  return <MonitoringPlotsPage />;
}
