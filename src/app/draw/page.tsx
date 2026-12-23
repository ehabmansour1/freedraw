import type { Metadata } from 'next';
import { BoardPage } from '@/board/BoardPage';

export const metadata: Metadata = {
  title: 'لوحة',
  robots: { index: false },
};

export default BoardPage;
