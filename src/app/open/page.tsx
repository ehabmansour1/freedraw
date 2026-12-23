import type { Metadata } from 'next';
import { OpenPage } from './OpenPage';

export const metadata: Metadata = { title: 'فتح ملف', robots: { index: false } };

export default function Page() {
  return <OpenPage />;
}
