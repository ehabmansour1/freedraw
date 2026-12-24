'use client';

import { CopyPlus, RotateCcw, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Button, confirmDialog, cx, Dialog, Field, IconButton, Spinner, toast } from '@/components';
import type { Editor } from '@/editor/store';
import type { Lang, Scene } from '@/engine/types';
import { formatDate, useI18n } from '@/i18n';
import { counted } from '@/site/count';
import type { Refusal } from '@/sync/api';
import { createBoard } from '@/sync/boards';
import { copyTitle } from '@/sync/copy-title';
import { fetchPictures, picturesIn } from '@/sync/pictures';
import { listVersions, nameVersion, readVersion, removeVersion } from '@/sync/server-side';
import type { SyncHandle, SyncState } from '@/sync/session';
import type { VersionMeta } from '@/sync/types';
import { ELEMENTS } from './nouns';
import { refusalText } from './refusal';
import { restoreVersion } from './restore';
import { ScenePicture } from './ScenePicture';
import { NeedsAccount } from './ShareDialog';
import s from './history.module.css';

export interface HistoryDialogProps {
  editor: Editor;
  handle: SyncHandle;
  boardId: string;
  shareToken?: string;
  place: SyncState['place'];
  onClose: () => void;
  signIn: () => void;
}

const LOCALE: Record<Lang, string> = { ar: 'ar-u-ca-gregory-nu-latn', en: 'en-GB' };

const timeOf = (time: number, lang: Lang) => new Intl.DateTimeFormat(LOCALE[lang], { hour: 'numeric', minute: '2-digit' }).format(time);
const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** Today and yesterday by name, other days by date. */
function dayOf(time: number, lang: Lang): string {
  const ago = Math.round((midnight(Date.now()) - midnight(time)) / 86_400_000);
  return ago < 2 ? new Intl.RelativeTimeFormat(LOCALE[lang], { numeric: 'auto' }).format(-ago, 'day') : formatDate(time, lang);
}

/** How the board looked before: looking, going back, and going on from there on a new board. */
export function HistoryDialog(props: HistoryDialogProps) {
  const { t } = useI18n();
  const guest = props.place === 'device';
  return (
    <Dialog open size={guest ? 'm' : 'l'} onClose={props.onClose} title={t('سجل النسخ', 'Version history')}>
      {guest ? (
        <NeedsAccount
          boardId={props.boardId}
          signIn={props.signIn}
          guest={t('تُحفظ النسخ السابقة مع اللوحة في حسابك. سجّل دخولك لتبدأ.', 'Earlier versions are kept with the board in your account. Sign in to start.')}
          member={t('تُحفظ النسخ السابقة مع اللوحة في حسابك. انقلها إليه لتبدأ.', 'Earlier versions are kept with the board in your account. Move it there to start.')}
        />
      ) : (
        <History {...props} />
      )}
    </Dialog>
  );
}

function History({ editor, handle, boardId, shareToken, onClose }: HistoryDialogProps) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [items, setItems] = useState<VersionMeta[] | null>(null);
  const [refused, setRefused] = useState<Pick<Refusal, 'status' | 'code'> | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [scene, setScene] = useState<{ id: string; scene: Scene } | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<'name' | 'copy' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const seen = useRef(new Map<string, Scene>());
  const side = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void listVersions(boardId, shareToken).then((answer) => {
      if (!live) return;
      if (!answer.ok) return setRefused(answer);
      setItems(answer.data.items);
      setChosen((now) => now ?? answer.data.items[0]?.id ?? null);
    });
    return () => {
      live = false;
    };
  }, [boardId, shareToken, attempt]);

  useEffect(() => {
    if (!chosen) return;
    let live = true;
    const show = (found: Scene) => {
      seen.current.set(chosen, found);
      if (live) setScene({ id: chosen, scene: found });
    };
    const known = seen.current.get(chosen);
    void (async () => {
      if (known) return show(known);
      const answer = await readVersion(boardId, chosen, shareToken);
      if (!answer.ok) return live && setRefused(answer);
      const { files } = editor.getState();
      const wanted = picturesIn(answer.data.elements);
      const here = Object.fromEntries(wanted.flatMap((id) => (files[id] ? [[id, files[id]]] : [])));
      const others = await fetchPictures({ id: boardId, token: shareToken }, wanted.filter((id) => !files[id]));
      show({ format: 'freedraw', v: 1, ...answer.data, files: { ...here, ...others } });
    })();
    return () => {
      live = false;
    };
  }, [chosen, boardId, shareToken, editor, attempt]);

  const days = useMemo(() => {
    const groups = new Map<string, VersionMeta[]>();
    for (const item of items ?? []) {
      const day = dayOf(item.createdAt, lang);
      groups.set(day, [...(groups.get(day) ?? []), item]);
    }
    return [...groups];
  }, [items, lang]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy('name');
    setRefused(null);
    await handle.flush();
    const answer = await nameVersion(boardId, name.trim(), shareToken);
    setBusy(null);
    if (!answer.ok) return setRefused(answer);
    const { item } = answer.data;
    setItems((now) => [item, ...(now ?? [])]);
    setChosen(item.id);
    setName('');
    toast(t(`حُفظت نسخة باسم «${item.name}»`, `Saved as “${item.name}”`), { tone: 'ok' });
  };

  /** Automatic versions make room by themselves; named ones stay until the owner throws them away. */
  const remove = async ({ id, name }: VersionMeta) => {
    const sure = await confirmDialog({
      title: t(`حذف النسخة «${name}»؟`, `Delete the version “${name}”?`),
      text: t('لا يمكن استعادتها بعد ذلك. اللوحة نفسها لا تتغيّر.', 'This cannot be undone. The board itself does not change.'),
      confirm: t('حذف النسخة', 'Delete the version'),
      danger: true,
    });
    if (!sure) return;
    const answer = await removeVersion(boardId, id);
    // Deleted already, perhaps in another tab: that is what was wanted.
    if (!answer.ok && answer.status !== 404) return setRefused(answer);
    const all = items ?? [];
    const at = all.findIndex((item) => item.id === id);
    const near = all[at + 1] ?? all[at - 1];
    // The focus would go with the button. This has to happen while both are there.
    side.current?.querySelector<HTMLElement>(near ? `[data-version="${near.id}"]` : 'input')?.focus();
    setRefused(null);
    setItems((now) => now && now.filter((item) => item.id !== id));
    setChosen((now) => (now === id ? (near?.id ?? null) : now));
    toast(t(`حُذفت النسخة «${name}»`, `Deleted the version “${name}”`));
  };

  const current = scene?.id === chosen ? scene.scene : null;
  const restore = () => {
    if (!current) return;
    const goBack = restoreVersion(editor, current);
    onClose();
    toast(t('عادت اللوحة إلى النسخة السابقة', 'The board is back to the earlier version'), {
      tone: 'ok',
      action: { label: t('تراجع', 'Undo'), run: goBack },
    });
  };
  const copy = async () => {
    if (!current) return;
    setBusy('copy');
    try {
      const id = await createBoard({ title: copyTitle(current.title), scene: current });
      onClose();
      router.push(`/d/${id}`);
    } catch {
      setBusy(null);
      toast(t('تعذّر إنشاء اللوحة. حاول مرة أخرى.', 'The board could not be made. Try again.'), { tone: 'error' });
    }
  };

  const error = refused && (
    <div className={s.error} role="alert">
      <p>{refusalText(refused, lang)}</p>
      <Button onClick={() => { setRefused(null); setAttempt((n) => n + 1); }}>{t('إعادة المحاولة', 'Try again')}</Button>
    </div>
  );

  return (
    <div className={cx(s.history, items?.length === 0 && s.empty)}>
      <div ref={side} className={s.side}>
        <form className={s.name} onSubmit={(e) => void save(e)}>
          <Field label={t('احفظ اللوحة الآن باسم', 'Save the board now as')} value={name} maxLength={80} enterKeyHint="done" onChange={(e) => setName(e.target.value)} />
          <Button type="submit" busy={busy === 'name'}>{t('حفظ', 'Save')}</Button>
        </form>
        {items === null ? (
          !refused && <div className={s.wait}><Spinner label={t('جارٍ تحميل النسخ', 'Loading versions')} /></div>
        ) : items.length === 0 ? (
          <p className={s.none}>{t('لا نسخ بعد. تُحفظ نسخة تلقائيًا بين حين وآخر أثناء الرسم.', 'No versions yet. One is saved now and then while you draw.')}</p>
        ) : (
          <div className={s.list}>
            {days.map(([day, list]) => (
              <section key={day} aria-label={day}>
                <h2>{day}</h2>
                <ul>
                  {list.map((item) => (
                    <li key={item.id}>
                      <button type="button" data-version={item.id} className={cx(s.item, item.id === chosen && s.chosen)} aria-current={item.id === chosen || undefined} onClick={() => setChosen(item.id)}>
                        <span dir="auto">{item.name ?? timeOf(item.createdAt, lang)}</span>
                        <small>{item.name && `${timeOf(item.createdAt, lang)} · `}{counted(item.count, lang, ELEMENTS)}</small>
                      </button>
                      {item.name && handle.role === 'owner' && (
                        <IconButton label={t('حذف النسخة', 'Delete the version')} aria-description={item.name} icon={<Trash2 />} className={s.remove} onClick={() => void remove(item)} />
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      {(error || items?.length !== 0) && (
        <div className={s.preview}>
          {error}
          {!error && chosen && (
            <>
              <div className={s.frame}>
                {current ? (
                  <ScenePicture scene={current} lang={editor.getState().viewLang} label={t('صورة النسخة المختارة', 'Picture of the chosen version')} />
                ) : (
                  <Spinner label={t('جارٍ تحميل النسخة', 'Loading the version')} />
                )}
              </div>
              <div className={s.actions}>
                <Button variant="primary" icon={<RotateCcw />} aria-disabled={!current || undefined} onClick={restore}>{t('العودة إلى هذه النسخة', 'Go back to this version')}</Button>
                <Button icon={<CopyPlus />} busy={busy === 'copy'} onClick={() => void copy()}>{t('فتحها لوحةً جديدة', 'Open as a new board')}</Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
