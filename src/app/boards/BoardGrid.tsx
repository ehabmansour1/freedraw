'use client';

import { useState, type KeyboardEvent } from 'react';
import { ContextMenu } from '@/components';
import type { BoardItem } from '@/sync/boards';
import { BoardCard } from './BoardCard';
import type { BoardActions } from './use-board-actions';
import type { Selection } from './use-selection';
import s from './boards.module.css';

export interface BoardGridProps {
  boards: BoardItem[];
  actions: BoardActions;
  selection: Selection;
  renaming: string | null;
  onRename: (id: string | null) => void;
  hasAccount: boolean;
  label: string;
}

const linksIn = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>('[data-board]')];

/** Next sheet in the direction of an arrow key, by where the sheets really are. */
function neighbour(links: HTMLElement[], from: HTMLElement, key: string): HTMLElement | undefined {
  const place = (el: HTMLElement) => el.closest('li')!.getBoundingClientRect();
  const a = place(from);
  const sideways = key === 'ArrowLeft' || key === 'ArrowRight';
  const sign = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
  const distance = (el: HTMLElement) => {
    const b = place(el);
    const dx = b.left - a.left;
    const dy = b.top - a.top;
    const ahead = sign * (sideways ? dx : dy);
    if (ahead < 4 || (sideways && Math.abs(dy) > a.height / 2)) return Infinity;
    return ahead + Math.abs(sideways ? dy : dx) * 3;
  };
  const best = links.map((el) => [distance(el), el] as const).sort((x, y) => x[0] - y[0])[0];
  return best && best[0] < Infinity ? best[1] : undefined;
}

/** The sheets. Arrows move between them, F2 renames, Space picks, Delete moves to the trash. */
export function BoardGrid({ boards, actions, selection, renaming, onRename, hasAccount, label }: BoardGridProps) {
  const [asked, setAsked] = useState<{ board: BoardItem; at: { x: number; y: number } } | null>(null);

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const link = e.target as HTMLElement;
    const board = boards.find((b) => b.id === link.dataset.board);
    if (!board || e.altKey) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') {
      e.preventDefault();
      return selection.set(boards.map((b) => b.id));
    }
    if (e.ctrlKey || e.metaKey) return;
    if (e.key.startsWith('Arrow')) {
      const next = neighbour(linksIn(e.currentTarget), link, e.key);
      if (!next) return;
      e.preventDefault();
      next.focus();
    } else if (e.key === ' ') {
      e.preventDefault();
      selection.pick(board.id, e.shiftKey);
    } else if (e.key === 'F2' && !board.trashedAt) {
      e.preventDefault();
      onRename(board.id);
    } else if (e.key === 'Delete') {
      e.preventDefault();
      const list = selection.ids.has(board.id) ? boards.filter((b) => selection.ids.has(b.id)) : [board];
      void (board.trashedAt ? actions.remove(list) : actions.trash(list));
      selection.clear();
    }
  };

  /** After renaming, the keyboard goes on from the same sheet. */
  const renamed = (id: string) => {
    onRename(null);
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-board="${CSS.escape(id)}"]`)?.focus();
    });
  };

  return (
    <>
      <ul className={s.grid} aria-label={label} onKeyDown={onKeyDown}>
        {boards.map((board) => (
          <BoardCard
            key={board.id}
            board={board}
            actions={actions}
            selected={selection.ids.has(board.id)}
            choosing={selection.ids.size > 0}
            onPick={(range) => selection.pick(board.id, range)}
            onMenu={(at) => setAsked({ board, at })}
            renaming={renaming === board.id}
            onRenamed={() => renamed(board.id)}
            hasAccount={hasAccount}
          />
        ))}
      </ul>
      {/* Not inside a sheet: those are laid out on their own, and so would be the place of the menu. */}
      <ContextMenu
        at={asked?.at ?? null}
        items={asked ? actions.menu(asked.board, () => selection.pick(asked.board.id, false)) : []}
        label={asked ? actions.nameOf(asked.board) : ''}
        onClose={() => setAsked(null)}
      />
    </>
  );
}
