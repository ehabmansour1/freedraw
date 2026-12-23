import type { Metadata } from 'next';
import { AccountPage } from './AccountPage';

export const metadata: Metadata = {
  title: 'حسابي',
  robots: { index: false },
};

export default function Page() {
  return <AccountPage />;
}
