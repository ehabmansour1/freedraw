'use client';

import { ArrowDownUp, FileUp, Plus } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { Button, EmptyState, IconButton, LinkButton, Menu, SearchField, Segmented, type MenuItem } from '@/components';
import { topModal } from '@/components/modals';
import { useI18n } from '@/i18n';
import { counted, DAYS } from '@/site/count';
import { Header } from '@/site/Header';
import { TemplateStrip } from '@/site/TemplateStrip';
import { usePageTitle } from '@/site/use-page-title';
import { useAccount } from '@/sync/account';
import { TRASH_DAYS, useBoards, type BoardItem } from '@/sync/boards';
import { BoardGrid } from './BoardGrid';
import { useNotice } from './Notices';
import { SelectionBar } from './SelectionBar';
import { sorted, viewOf, type Order, type View } from './sorting';
import { useBoardActions } from './use-board-actions';
import { useImport } from './use-import';
import { useSelection } from './use-selection';
import s from './boards.module.css';

const ShareDialog = dynamic(() => import('@/board/ShareDialog').then((m) => m.ShareDialog), { ssr: false });

const FILES = '.freedraw,.excalidraw,application/json,image/*,text/html,.pdf';

export function BoardsPage() {
  const { t, lang } = useI18n();
  usePageTitle(t('لوحاتي', 'My boards'));
  const view = viewOf(useSearchParams().get('view'));
  const [q, setQ] = useState('');
  const [order, setOrder] = useState<Order>('changed');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [sharing, setSharing] = useState<BoardItem | null>(null);
  const { items, loading, error } = useBoards({ view, q: useDeferredValue(q.trim()) });
  const { account } = useAccount();
  const boards = sorted(items, order, lang);
  const selection = useSelection(boards.map((b) => b.id));
  const files = useImport();
  const picker = useRef<HTMLInputElement>(null);
  const actions = useBoardActions({ rename: setRenaming, share: setSharing });
  const search = useSlashKey();
  const { at, notice } = useNotice();

  const show = (next: View) => {
    selection.clear();
    // Next.js follows the address without asking the server for anything.
    window.history.replaceState(null, '', next === 'all' ? '/boards' : `/boards?view=${next}`);
  };
  const orders: MenuItem[] = (
    [
      ['changed', t('آخر تعديل', 'Last changed')],
      ['created', t('الأحدث إنشاءً', 'Newest')],
      ['title', t('الاسم', 'Name')],
    ] as const
  ).map(([id, label]) => ({ id, label, checked: order === id, onSelect: () => setOrder(id) }));

  return (
    <div className={`paper ${s.page}`}>
      <Header />
      <main className={s.desk}>
        <div className={s.top}>
          <h1>{t('لوحاتي', 'My boards')}</h1>
          <div className={s.new}>
            <Button icon={<FileUp />} busy={files.busy} onClick={() => picker.current?.click()}>
              {t('فتح ملف', 'Open a file')}
            </Button>
            <LinkButton href="/new" prefetch={false} variant="primary" icon={<Plus />}>
              {t('لوحة جديدة', 'New board')}
            </LinkButton>
          </div>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept={FILES}
            onChange={(e) => {
              void files.take(e.target.files ?? []);
              // The same file may be chosen again.
              e.target.value = '';
            }}
          />
        </div>
        {at === 'top' && notice}
        {view !== 'trash' && !q && <TemplateStrip />}

        <div className={s.filters}>
          <Segmented
            label={t('عرض', 'Show')}
            value={view}
            onChange={show}
            options={[
              { value: 'all', label: t('الكل', 'All') },
              { value: 'starred', label: t('المفضلة', 'Favourites') },
              { value: 'trash', label: t('المهملات', 'Trash') },
            ]}
          />
          <SearchField ref={search} className={s.search} label={t('ابحث في لوحاتك', 'Search your boards')} shortcut="/" value={q} onChange={setQ} />
          <Menu align="end" items={orders} label={t('الترتيب', 'Sort by')} trigger={<IconButton label={t('ترتيب اللوحات', 'Sort the boards')} icon={<ArrowDownUp />} />} />
        </div>

        {boards.length > 0 ? (
          <BoardGrid
            boards={boards}
            actions={actions}
            selection={selection}
            renaming={renaming}
            onRename={setRenaming}
            hasAccount={account !== null}
            label={t('اللوحات', 'Boards')}
          />
        ) : loading ? (
          <Waiting />
        ) : (
          <Nothing view={view} q={q.trim()} failed={error} guest={account === null} onClear={() => setQ('')} />
        )}
        {at === 'end' && !loading && notice}
      </main>
      <SelectionBar picked={pickedOf(boards, selection.ids)} actions={actions} onClear={selection.clear} />
      {sharing && <ShareDialog board={sharing} onClose={() => setSharing(null)} />}
      {files.dropping && (
        <div className={s.drop}>
          <p>{t('أفلت الملف لنفتحه في لوحة جديدة', 'Drop the file to open it as a new board')}</p>
        </div>
      )}
    </div>
  );
}

const pickedOf = (boards: BoardItem[], ids: ReadonlySet<string>) => boards.filter((b) => ids.has(b.id));

/** "/" moves to the search, unless somebody is typing. */
function useSlashKey() {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Slash' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || topModal()) return;
      if (e.target instanceof Element && e.target.closest('input:not([type=radio], [type=checkbox]), textarea, dialog, [popover]')) return;
      e.preventDefault();
      field.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  return field;
}

function Waiting() {
  const { t } = useI18n();
  return (
    <div className={s.grid} role="status" aria-label={t('جارٍ فتح لوحاتك', 'Opening your boards')}>
      {Array.from({ length: 8 }, (_, i) => (
        <span key={i} className={s.ghost} />
      ))}
    </div>
  );
}

function Nothing({ view, q, failed, guest, onClear }: { view: View; q: string; failed: boolean; guest: boolean; onClear: () => void }) {
  const { t } = useI18n();
  if (q) {
    return (
      <EmptyState
        title={t('لا نتائج', 'Nothing found')}
        text={t(`لم نجد لوحة فيها «${q}».`, `No board matches “${q}”.`)}
        action={<Button onClick={onClear}>{t('مسح البحث', 'Clear the search')}</Button>}
      />
    );
  }
  if (view === 'trash') {
    return (
      <EmptyState
        title={t('المهملات فارغة', 'The trash is empty')}
        text={
          guest
            ? t(`ما تحذفه يبقى هنا ${counted(TRASH_DAYS, 'ar', DAYS)}، ثم يُحذف نهائيًا.`, `What you delete stays here for ${counted(TRASH_DAYS, 'en', DAYS)}, then it is gone for good.`)
            : t('ما تحذفه يبقى هنا حتى تحذفه نهائيًا.', 'What you delete stays here until you delete it for good.')
        }
      />
    );
  }
  if (view === 'starred') return <EmptyState title={t('لا مفضلة بعد', 'No favourites yet')} text={t('اضغط النجمة على لوحة لتجدها هنا بسرعة.', 'Press the star of a board to find it here quickly.')} />;
  if (failed) return <EmptyState title={t('تعذّر جلب لوحاتك', 'Your boards could not be loaded')} text={t('سنحاول مرة أخرى عند عودة الاتصال.', 'We try again when the connection is back.')} />;
  return (
    <EmptyState
      title={t('ورقة بيضاء بانتظارك', 'A blank sheet is waiting')}
      text={t('ابدأ برسم أول لوحة، أو أفلت هنا ملف ‎.freedraw أو Excalidraw أو PDF أو صورة.', 'Draw your first board, or drop a .freedraw, Excalidraw or PDF file or a picture here.')}
      action={
        <LinkButton href="/new" prefetch={false} variant="primary" size="l" icon={<Plus />}>
          {t('ابدأ أول لوحة', 'Start your first board')}
        </LinkButton>
      }
    />
  );
}
