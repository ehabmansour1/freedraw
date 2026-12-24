'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { Spinner } from '@/components';
import { Editor } from '@/editor/Editor';
import type { EditorEnv } from '@/editor/env';
import { isMirrored, type Editor as EditorStore } from '@/editor/store';
import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { beforeUpdate } from '@/pwa';
import { useAccount, guestName } from '@/sync/account';
import type { SyncHandle, SyncState } from '@/sync/session';
import { resumeMove } from '@/sync/upload';
import { BoardProblemPage } from './BoardProblemPage';
import { GuestName } from './GuestName';
import { TroubleBar } from './TroubleBar';
import { useBoard, useSyncState } from './use-board';
import { useCopy, useLeave } from './use-leave';
import { greetIn, rememberLang } from './view-lang';
import { useArrival } from './use-arrival';
import s from './board.module.css';

const ShareDialog = dynamic(() => import('./ShareDialog').then((m) => m.ShareDialog), { ssr: false });
const HistoryDialog = dynamic(() => import('./HistoryDialog').then((m) => m.HistoryDialog), { ssr: false });
const StartShow = dynamic(() => import('./StartShow').then((m) => m.StartShow), { ssr: false });
const SignInDialog = dynamic(() => import('./SignInDialog').then((m) => m.SignInDialog), { ssr: false });

export interface BoardHostProps {
  boardId: string;
  /** Opened through a link. */
  shareToken?: string;
  /** Inside another site: read-only, and nothing is stored on the device. */
  embed?: boolean;
  /** Language the board is shown in first. By default the one it was last shown in on this device, or else its own. */
  viewLang?: Lang;
  /** The board got another id while it moved to an account. */
  onMoved?: (id: string) => void;
}

/** One open board with everything around it. Give it a key: another board needs another host. */
export function BoardHost({ boardId, shareToken, embed, viewLang, onMoved }: BoardHostProps) {
  const { account } = useAccount();
  const [name] = useState(() => account?.name || guestName());
  const opening = useBoard({ boardId, shareToken, memory: embed, user: name ? { name } : null, onMoved });
  useEffect(() => {
    if (viewLang && !embed) void greetIn(viewLang);
  }, [viewLang, embed]);

  if (opening.kind === 'failed') return <BoardProblemPage {...opening} boardId={boardId} shareToken={shareToken} embed={embed} />;
  if (opening.kind === 'opening') return <OpeningBoard />;
  return <Open {...opening} boardId={boardId} shareToken={shareToken} embed={embed} />;
}

/** The paper is there at once. The spinner only comes when it takes a while. */
export function OpeningBoard() {
  const { t } = useI18n();
  return (
    <div className={`paper ${s.opening}`}>
      <div className={s.patience}>
        <Spinner size={30} label={t('جارٍ فتح اللوحة', 'Opening the board')} />
      </div>
    </div>
  );
}

type Panel = 'share' | 'history' | 'sign-in';
/** What asked for signing in, and comes back afterwards. */
type Asker = Exclude<Panel, 'sign-in'> | null;

interface OpenProps extends Omit<BoardHostProps, 'onMoved' | 'viewLang'> {
  editor: EditorStore;
  handle: SyncHandle;
}

function Open({ editor, handle, boardId, shareToken, embed }: OpenProps) {
  const { lang, dir } = useI18n();
  const router = useRouter();
  const sync = useSyncState(handle);
  const { account, expired } = useAccount();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [asker, setAsker] = useState<Asker>(null);
  const [guest, setGuest] = useState(guestName);
  const { place, role } = sync;
  const name = account?.name || guest;
  const close = () => setPanel(null);
  const signIn = (from: Asker) => {
    setAsker(from);
    setPanel('sign-in');
  };

  const [show, startShow] = useArrival(editor, !embed);

  useTitle(editor);
  useEffect(() => beforeUpdate(() => handle.flush()), [handle]);
  useEffect(() => name ? handle.rename(name) : undefined, [handle, name]);
  useLanguage(editor, { boardId, embed, inAddress: shareToken !== undefined && new URLSearchParams(location.search).has('lang') });
  // Signed in, but still a guest board: perhaps moving it was interrupted. The sign-in form moves boards itself.
  const leftBehind = place === 'device' && account !== null && !expired && panel !== 'sign-in';
  useEffect(() => {
    if (leftBehind) void resumeMove().catch(() => undefined);
  }, [leftBehind]);
  // The owner came through the link: their own board can do more.
  const own = shareToken !== undefined && role === 'owner' && !embed;
  useEffect(() => {
    if (own) router.replace(`/d/${boardId}`);
  }, [own, router, boardId]);

  const leave = useLeave(handle);
  const copy = useCopy(editor, boardId, shareToken);
  const env = useMemo<EditorEnv>(() => {
    const inside = { boardId, role, shareToken, lang, user: account && { name: account.name } };
    if (embed) return inside;
    return {
      ...inside,
      home: () => void leave('/boards'),
      openShare: role === 'owner' ? () => setPanel('share') : undefined,
      openHistory: role === 'view' ? undefined : () => setPanel('history'),
      duplicate: () => void copy(),
      newBoard: () => void leave('/new'),
      connectAi: () => void leave('/ai'),
      signIn: () => signIn(null),
      save: () => handle.flush(),
    };
  }, [account, boardId, copy, embed, handle, lang, leave, role, shareToken]);

  // Others see where the pointer is on the board, whatever part of it or language they look at.
  const point = (e: PointerEvent<HTMLElement>) => {
    const state = editor.getState();
    const { left, top } = e.currentTarget.getBoundingClientRect();
    const x = state.camera.x + (e.clientX - left) / state.camera.z;
    const y = state.camera.y + (e.clientY - top) / state.camera.z;
    handle.sendCursor({ x: isMirrored(state) ? -x : x, y });
  };

  return (
    // An embedded board can have another language than the rest of the document.
    <div className={s.page} lang={lang} dir={dir}>
      {!embed && <TroubleBar editor={editor} handle={handle} sync={sync} env={env} />}
      <div className={s.board} onPointerMove={point} onPointerLeave={() => handle.sendCursor(null)}>
        <Editor editor={editor} env={env} embed={embed} />
      </div>
      {show && <StartShow onStart={() => startShow(true)} onClose={() => startShow(false)} />}
      {panel === 'share' && (
        <Share editor={editor} handle={handle} boardId={boardId} sync={sync} onClose={close} signIn={() => signIn('share')} />
      )}
      {panel === 'history' && (
        <HistoryDialog editor={editor} handle={handle} boardId={boardId} shareToken={shareToken} place={place} onClose={close} signIn={() => signIn('history')} />
      )}
      {panel === 'sign-in' && <SignInDialog boardId={boardId} expired={expired} handle={handle} onDone={() => setPanel((now) => (now === 'sign-in' ? asker : now))} onClose={close} />}
      {place === 'link' && role === 'edit' && !name && !embed && <GuestName onChoose={setGuest} />}
    </div>
  );
}

function Share(o: { editor: EditorStore; handle: SyncHandle; boardId: string; sync: SyncState; onClose: () => void; signIn: () => void }) {
  const title = useSyncExternalStore(o.editor.subscribe, () => o.editor.getState().title);
  return (
    <ShareDialog
      board={{ id: o.boardId, title, place: o.sync.place === 'device' ? 'device' : 'account', shareMode: o.sync.shareMode }}
      prepare={() => o.handle.flush()}
      onChange={() => void o.handle.flush()}
      onClose={o.onClose}
      signIn={o.signIn}
    />
  );
}

/** Keeps in mind which language the board is shown in, so that it comes back in the same one. */
function useLanguage(editor: EditorStore, { boardId, embed, inAddress }: { boardId: string; embed?: boolean; inAddress: boolean }) {
  useEffect(() => {
    if (embed) return;
    rememberLang(boardId, editor.getState());
    return editor.subscribe((s, before) => {
      if (s.viewLang === before.viewLang) return;
      rememberLang(boardId, s);
      // A reload would go back to the language in the address, and a copied address would send the wrong one.
      if (inAddress) window.history.replaceState(null, '', `?lang=${s.viewLang}`);
    });
  }, [editor, boardId, embed, inAddress]);
}

function useTitle(editor: EditorStore) {
  const { t } = useI18n();
  const title = useSyncExternalStore(editor.subscribe, () => editor.getState().title);
  useEffect(() => {
    document.title = `${title || t('لوحة بلا عنوان', 'Untitled board')} · ${t('رسم حُر', 'freedraw')}`;
  }, [title, t]);
}
