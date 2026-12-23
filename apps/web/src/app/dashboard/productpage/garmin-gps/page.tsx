import type { Metadata } from 'next';
import { GarminGpsPage } from '@/component/product/features/GarminGpsPage';

export const metadata: Metadata = { title: 'Garmin GPS | TreeMapper' };

export default function GarminGpsPageRoute() {
  return <GarminGpsPage />;
}
