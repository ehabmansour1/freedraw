'use client';

import { CloudUpload, EllipsisVertical, HardDrive, Star, Users } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { cx, IconButton, Menu, Sketch, Tooltip } from '@/components';
import { hash } from '@/engine/sketch';
import { formatAgo, useI18n } from '@/i18n';
import { counted, DAYS } from '@/site/count';
import { drawing } from '@/site/drawing';
import { renameBoard, TRASH_DAYS, type BoardItem } from '@/sync/boards';
import { hasPhoto } from './has-photo';
import { daysLeft } from './sorting';
import { boardPath, type BoardActions } from './use-board-actions';
import s from './BoardCard.module.css';

export interface BoardCardProps {
  board: BoardItem;
  actions: BoardActions;
  selected: boolean;
  /** Something is selected: a click chooses instead of opening. */
  choosing: boolean;
  onPick: (range: boolean) => void;
  /** Right click: the list shows the menu there. */
  onMenu: (at: { x: number; y: number }) => void;
  renaming: boolean;
  onRenamed: () => void;
  /** Whether the person has an account, so that "only on this device" means something. */
  hasAccount: boolean;
}

/** A board as a sheet of paper lying on the desk, never quite straight. */
export function BoardCard({ board, actions, selected, choosing, onPick, onMenu, renaming, onRenamed, hasAccount }: BoardCardProps) {
  const { t, lang } = useI18n();
  const name = actions.nameOf(board);
  const seed = hash(board.id);
  const left = board.trashedAt === null ? null : daysLeft(board.trashedAt, TRASH_DAYS);
  // Only the trash of a device empties itself; an account keeps everything until it is told otherwise.
  const when =
    left === null
      ? formatAgo(board.updatedAt, lang)
      : board.place === 'device'
        ? t(`تُحذف نهائيًا بعد ${counted(left, 'ar', DAYS)}`, `Gone for good in ${counted(left, 'en', DAYS)}`)
        : `${t('حُذفت', 'Deleted')} ${formatAgo(board.trashedAt!, lang)}`;

  const open = (e: MouseEvent) => {
    if (!choosing || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    onPick(e.shiftKey);
  };
  const askMenu = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('input')) return;
    e.preventDefault();
    // A long press on a touch screen picks the board, as in every gallery.
    const touch = 'pointerType' in e.nativeEvent && e.nativeEvent.pointerType === 'touch';
    if (touch) onPick(false);
    else onMenu({ x: e.clientX, y: e.clientY });
  };

  return (
    <li className={cx(s.card, selected && s.selected, choosing && s.choosing)} onContextMenu={askMenu}>
      <div className={s.sheet} style={{ '--tilt': `${((seed % 17) - 8) / 11}deg` } as CSSProperties}>
        <Picture board={board} seed={seed} />
      </div>
      <div className={s.words}>
        {renaming ? (
          <Rename board={board} label={t('اسم اللوحة', 'Name of the board')} onDone={onRenamed} />
        ) : (
          <Link href={boardPath(board.id)} prefetch={false} className={s.name} data-board={board.id} onClick={open}>
            <span dir="auto" className={s.title}>
              {name}
            </span>
          </Link>
        )}
        <p className={s.meta}>
          <span>{when}</span>
          {board.starred && <Star className={s.liked} aria-hidden="true" />}
          {board.pending && <Mark icon={<CloudUpload />} text={t('بانتظار الرفع إلى حسابك', 'Waiting to be uploaded')} />}
          {hasAccount && board.place === 'device' && <Mark icon={<HardDrive />} text={t('على هذا الجهاز فقط', 'Only on this device')} />}
          {board.shareMode !== 'off' && !board.trashedAt && (
            <Mark icon={<Users />} text={board.shareMode === 'edit' ? t('مشتركة للتعديل', 'Shared for editing') : t('مشتركة للمشاهدة', 'Shared for viewing')} />
          )}
        </p>
      </div>
      <div className={s.tools}>
        {!board.trashedAt && (
          <IconButton
            className={cx(s.star, board.starred && s.starred)}
            label={t(`«${name}» في المفضلة`, `“${name}” in favourites`)}
            active={board.starred}
            icon={<Star />}
            onClick={() => void actions.star([board], !board.starred)}
          />
        )}
        <Menu align="end" items={actions.menu(board, () => onPick(false))} trigger={<IconButton label={t(`خيارات «${name}»`, `Options for “${name}”`)} icon={<EllipsisVertical />} />} />
      </div>
      <label className={s.pick}>
        <input
          type="checkbox"
          checked={selected}
          aria-label={t(`تحديد «${name}»`, `Select “${name}”`)}
          onChange={(e) => onPick((e.nativeEvent as unknown as MouseEvent).shiftKey)}
        />
      </label>
    </li>
  );
}

function Mark({ icon, text }: { icon: React.ReactElement; text: string }) {
  return (
    <Tooltip text={text}>
      <span className={s.mark} role="img" aria-label={text}>
        {icon}
      </span>
    </Tooltip>
  );
}

/** The saved picture, pencil lines until there is one, or bare paper for an empty board. */
function Picture({ board, seed }: { board: BoardItem; seed: number }) {
  const lines = useMemo(
    () =>
      drawing(board.id, 'ar', (b) => {
        b.shape({ x: 0, y: 0, w: 260, h: 150 }, undefined, undefined, { stroke: '#ced4da', fill: '#ced4da', fillStyle: 'hachure', strokeWidth: 1.4, seed });
      }),
    [board.id, seed],
  );
  if (board.thumb) return <Thumb src={board.thumb} />;
  return board.count ? <Sketch els={lines} padding={14} /> : null;
}

/** Pictures are drawn on white paper. The style sheet gives them the paper of a dark theme, once it is known what they show. */
function Thumb({ src }: { src: string }) {
  const [shows, setShows] = useState<'drawing' | 'photo'>();
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small picture from memory or from our own cache
    <img
      src={src}
      className={shows && s[shows]}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={(e) => setShows(hasPhoto(e.currentTarget) ? 'photo' : 'drawing')}
    />
  );
}

function Rename({ board, label, onDone }: { board: BoardItem; label: string; onDone: () => void }) {
  const [title, setTitle] = useState(board.title);
  const save = () => {
    const next = title.trim();
    if (next !== board.title) void renameBoard(board.id, next);
    onDone();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    // Enter also ends a word of a phonetic keyboard.
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') save();
    if (e.key === 'Escape') onDone();
  };
  return (
    <input
      className={s.rename}
      aria-label={label}
      dir="auto"
      autoFocus
      maxLength={200}
      value={title}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setTitle(e.target.value)}
      onKeyDown={onKeyDown}
      onBlur={save}
    />
  );
}
