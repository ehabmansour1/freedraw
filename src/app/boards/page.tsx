import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BoardsPage } from './BoardsPage';

export const metadata: Metadata = {
  title: 'لوحاتي',
  robots: { index: false },
};

export default function Page() {
  return (
    <Suspense>
      <BoardsPage />
    </Suspense>
  );
}
