import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { BoardHost } from '@/board/BoardHost';
import { findShare } from '@/server/share';

interface Props {
  params: Promise<{ token: string }>;
}

/** The page and its preview data ask for the same link. */
const shareOf = cache(findShare);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const share = await shareOf(token);
  if (!share) return { title: 'الرابط لم يعد يعمل', robots: { index: false } };
  const title = share.title || 'لوحة بلا عنوان';
  const description =
    share.role === 'edit' ? `دعوة من ${share.ownerName} إلى الرسم معًا على هذه اللوحة.` : `لوحة من ${share.ownerName} على رسم حُر.`;
  const image = { url: `/api/share/${token}/image`, width: 960, height: 504, alt: title };
  return {
    title,
    description,
    robots: { index: false },
    // The address is the key to the board, so it is not passed on to linked sites.
    referrer: 'no-referrer',
    openGraph: { title, description, siteName: 'رسم حُر', type: 'website', locale: 'ar', url: `/s/${token}`, images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default async function Page({ params }: Props) {
  const { token } = await params;
  const share = await shareOf(token);
  if (!share) notFound();
  return <BoardHost key={token} boardId={share.id} shareToken={token} />;
}
