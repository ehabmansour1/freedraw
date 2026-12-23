import type { Metadata } from 'next';
import dynamic from 'next/dynamic';

export const metadata: Metadata = { title: 'الصفحة غير موجودة' };

/** Next sends this file along with every page, so its content is loaded only when it is needed. */
const NotFoundMessage = dynamic(() => import('@/pwa/NotFoundMessage').then((m) => m.NotFoundMessage));

export default function NotFound() {
  return <NotFoundMessage />;
}
