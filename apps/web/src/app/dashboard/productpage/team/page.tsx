import type { Metadata } from 'next';
import { TeamPage } from '@/component/product/features/TeamPage';

export const metadata: Metadata = { title: 'Team | TreeMapper' };

export default function TeamPageRoute() {
  return <TeamPage />;
}
