import type { Metadata } from 'next';
import { OfflineMessage } from '@/pwa/OfflineMessage';

export const metadata: Metadata = { title: 'لا يوجد اتصال', robots: { index: false } };

export default function OfflinePage() {
  return <OfflineMessage />;
}
