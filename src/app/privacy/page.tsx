import type { Metadata } from 'next';
import { PrivacyPage } from './PrivacyPage';

export const metadata: Metadata = {
  title: 'الخصوصية',
  description: 'ماذا يحفظ رسم حُر عنك، وأين، ومن يراه، وكيف تحذفه كله. بلا تتبّع ولا إعلانات.',
  alternates: { canonical: '/privacy' },
};

export default function Page() {
  return <PrivacyPage />;
}
