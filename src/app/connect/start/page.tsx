import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginFrame } from '@/app/login/LoginFrame';
import { StartPage } from './StartPage';

export const metadata: Metadata = { title: 'ربط تطبيق', robots: { index: false } };

export default function Page() {
  return (
    <Suspense fallback={<LoginFrame />}>
      <StartPage />
    </Suspense>
  );
}
