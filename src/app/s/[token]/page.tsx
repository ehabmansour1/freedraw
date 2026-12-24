import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { BoardHost } from '@/board/BoardHost';
import { langOf, linkIn } from '@/board/link-lang';
import { findShare } from '@/server/share';

interface Props {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ lang?: string | string[] }>;
}

/** The page and its preview data ask for the same link. */
const shareOf = cache(findShare);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  // The preview of a link in a chat speaks the language the link opens in.
  const lang = langOf(query.lang);
  const t = (ar: string, en: string) => (lang === 'en' ? en : ar);
  const share = await shareOf(token);
  if (!share) return { title: t('الرابط لم يعد يعمل', 'This link no longer works'), robots: { index: false } };
  const { ownerName } = share;
  const title = share.title || t('لوحة بلا عنوان', 'Untitled board');
  const description =
    share.role === 'edit'
      ? t(`دعوة من ${ownerName} إلى الرسم معًا على هذه اللوحة.`, `${ownerName} invites you to draw together on this board.`)
      : t(`لوحة من ${ownerName} على رسم حُر.`, `A board by ${ownerName} on freedraw.`);
  const image = { url: `/api/share/${token}/image`, width: 960, height: 504, alt: title };
  return {
    title,
    description,
    robots: { index: false },
    // The address is the key to the board, so it is not passed on to linked sites.
    referrer: 'no-referrer',
    openGraph: { title, description, siteName: t('رسم حُر', 'freedraw'), type: 'website', locale: lang ?? 'ar', url: linkIn(`/s/${token}`, lang), images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

/** With ?lang=en the board opens in English. The interface follows for people who are new here. */
export default async function Page({ params, searchParams }: Props) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const share = await shareOf(token);
  if (!share) notFound();
  return <BoardHost key={token} boardId={share.id} shareToken={token} viewLang={langOf(query.lang)} />;
}
