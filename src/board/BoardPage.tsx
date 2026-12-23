'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useEffectEvent, useState } from 'react';
import { toast } from '@/components';
import { useI18n } from '@/i18n';
import { NotFoundMessage } from '@/pwa/NotFoundMessage';
import { useMounted } from '@/site/use-mounted';
import { BoardHost, OpeningBoard } from './BoardHost';
import { BoardProblemPage } from './BoardProblemPage';
import { newBoardFor } from './new-board';

const BOARD = /^\/d\/([A-Za-z0-9_-]{1,40})\/?$/;

/** Swaps the address without asking the server for a page, so it also works offline. */
const goTo = (id: string) => window.history.replaceState(null, '', `/d/${id}`);

/**
 * Every address of one's own boards: /d/:id and /new. The page itself is static
 * and says nothing about the address, so one cached copy opens every board.
 */
export function BoardPage() {
  const mounted = useMounted();
  const path = usePathname();
  // The static page was made for another address, so nothing of it can be drawn before this one is known.
  if (!mounted) return <OpeningBoard />;
  const id = BOARD.exec(path)?.[1];
  if (id) return <BoardHost key={id} boardId={id} onMoved={goTo} />;
  return path === '/new' ? <NewBoard /> : <NotFoundMessage />;
}

function NewBoard() {
  const { t, lang } = useI18n();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const make = useEffectEvent(() => newBoardFor(location.search, lang));
  const open = useEffectEvent(({ id, unknown }: Awaited<ReturnType<typeof make>>) => {
    if (unknown) toast(t('لا يوجد قالب بهذا الاسم، ففتحنا لك لوحة فارغة', 'There is no template with this name, so here is an empty board'));
    goTo(id);
  });
  useEffect(() => {
    let live = true;
    make().then((made) => live && open(made), () => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [attempt]);

  if (!failed) return <OpeningBoard />;
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  return <BoardProblemPage problem="server" retry={retry} boardId="" />;
}
