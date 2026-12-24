import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BoardHost } from '@/board/BoardHost';
import { langOf } from '@/board/link-lang';
import { I18nProvider } from '@/i18n';
import { findShare } from '@/server/share';

interface Props {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ lang?: string | string[] }>;
}

export const metadata: Metadata = {
  title: 'لوحة',
  robots: { index: false },
  referrer: 'no-referrer',
};

/** A shared board inside another site. With ?lang=en the board and its buttons are English, like the page around them. */
export default async function Page({ params, searchParams }: Props) {
  const [{ token }, { lang }] = await Promise.all([params, searchParams]);
  const share = await findShare(token);
  if (!share) notFound();
  const fixed = langOf(lang);
  return (
    <I18nProvider fixed={fixed}>
      <BoardHost boardId={share.id} shareToken={token} embed viewLang={fixed} />
    </I18nProvider>
  );
}
