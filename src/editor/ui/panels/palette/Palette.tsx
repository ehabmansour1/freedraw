'use client';

import { Check, Frame, LocateFixed } from 'lucide-react';
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cx, Dialog, Kbd, SearchField } from '@/components';
import { COMMANDS, runnable } from '@/editor/commands';
import { formatShortcut } from '@/editor/commands/shortcuts';
import type { Command } from '@/editor/commands/types';
import { useEditor, useEditorApi, useEditorEnv } from '@/editor/context';
import { els, getEl } from '@/editor/store';
import { elBox } from '@/engine/geometry';
import type { El } from '@/engine/types';
import { useI18n } from '@/i18n';
import { searchBoard } from '../search/find';
import { glideToBox } from '../shared/camera';
import { GROUPS } from '../shared/groups';
import { nameOf } from '../shared/texts';
import { rank } from './rank';
import { remember, useRecent } from './recent';
import s from './Palette.module.css';

interface Entry {
  key: string;
  label: string;
  run: () => void;
  icon?: ReactNode;
  keys?: string;
  checked?: boolean;
}

interface Section {
  title: string | null;
  entries: Entry[];
}

/** So many elements are enough to choose from; the board search shows the rest. */
const ELEMENTS = 8;

/** Every action of the editor by name, and the way to anything written on the board. */
export function Palette({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n();
  const editor = useEditorApi();
  const env = useEditorEnv();
  const board = useEditor(els);
  const viewLang = useEditor((st) => st.viewLang);
  const recent = useRecent();
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);

  const commands = useMemo(() => COMMANDS.filter((c) => !c.quiet && runnable(c, editor, env)), [editor, env]);

  const entryOf = (command: Command, prefix = ''): Entry => ({
    key: prefix + command.id,
    label: t(command.title.ar, command.title.en),
    keys: command.shortcuts?.[0] && formatShortcut(command.shortcuts[0]),
    checked: command.checked?.(editor, env),
    run: () => {
      remember(command.id);
      void command.run(editor, env);
    },
  });

  const goTo = (el: El): Entry => ({
    key: el.id,
    label: nameOf(el, viewLang),
    icon: el.type === 'frame' ? <Frame aria-hidden="true" /> : <LocateFixed aria-hidden="true" />,
    run: () => {
      const st = editor.getState();
      if (st.mode === 'edit') st.select([el.id]);
      glideToBox(editor, elBox(el, (id) => getEl(st, id)));
    },
  });

  const sections = (): Section[] => {
    if (!query.trim()) {
      const byId = new Map(commands.map((c) => [c.id, c]));
      const last = recent.flatMap((id) => byId.get(id) ?? []);
      return [
        { title: t('آخر ما استخدمت', 'Used lately'), entries: last.map((c) => entryOf(c, 'recent-')) },
        ...GROUPS.map((g) => ({ title: t(g.name.ar, g.name.en), entries: commands.filter((c) => c.group === g.id).map((c) => entryOf(c)) })),
      ];
    }
    const found = searchBoard(board, query, viewLang).flatMap((m) => board.find((el) => el.id === m.id) ?? []);
    const frames = found.filter((el) => el.type === 'frame');
    return [
      { title: null, entries: rank(query, commands, lang).map((c) => entryOf(c)) },
      { title: t('الإطارات', 'Frames'), entries: frames.slice(0, ELEMENTS).map(goTo) },
      { title: t('على اللوحة', 'On the board'), entries: found.filter((el) => el.type !== 'frame').slice(0, ELEMENTS).map(goTo) },
    ];
  };

  const shown = sections().filter((x) => x.entries.length);
  const flat = shown.flatMap((x) => x.entries);
  const active = Math.min(at, Math.max(0, flat.length - 1));

  const choose = (entry: Entry | undefined) => {
    if (!entry) return;
    onClose();
    entry.run();
  };

  const move = (next: number) => {
    setAt(next);
    list.current?.querySelectorAll('[role="option"]')[next]?.scrollIntoView({ block: 'nearest' });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const steps: Record<string, number> = { ArrowDown: active + 1, ArrowUp: active - 1, PageDown: active + 8, PageUp: active - 8 };
    if (e.key === 'Enter') choose(flat[active]);
    else if (e.key in steps && flat.length) {
      const jump = e.key.startsWith('Page');
      move(jump ? Math.max(0, Math.min(flat.length - 1, steps[e.key])) : (steps[e.key] + flat.length) % flat.length);
    } else return;
    e.preventDefault();
  };

  return (
    <Dialog open onClose={onClose} title={t('الأوامر', 'Commands')} className={s.palette}>
      <SearchField
        label={t('اكتب اسم أمر أو كلمة من اللوحة', 'Type a command or a word on the board')}
        value={query}
        onChange={(value) => {
          setQuery(value);
          setAt(0);
          list.current?.scrollTo({ top: 0 });
        }}
        onKeyDown={onKeyDown}
        autoFocus
        className={s.field}
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={flat.length ? `${listId}-${active}` : undefined}
      />
      <div ref={list} id={listId} role="listbox" aria-label={t('الأوامر', 'Commands')} className={s.list}>
        {shown.map((section, i) => (
          <div key={section.title ?? i} role="group" aria-label={section.title ?? t('الأوامر', 'Commands')}>
            {section.title && (
              <div className={s.heading} aria-hidden="true">
                {section.title}
              </div>
            )}
            {section.entries.map((entry) => {
              const index = flat.indexOf(entry);
              return (
                <div
                  key={entry.key}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  className={cx(s.option, index === active && s.active)}
                  onPointerMove={() => index !== active && setAt(index)}
                  // Keeps the focus, and the keyboard on phones, in the field.
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => choose(entry)}
                >
                  {entry.icon}
                  <span className={s.label} dir="auto">
                    {entry.label}
                  </span>
                  {entry.checked && <Check aria-label={t('مفعّل', 'On')} />}
                  {entry.keys && <Kbd keys={entry.keys} />}
                </div>
              );
            })}
          </div>
        ))}
        {!flat.length && <p className={s.nothing}>{t('لا يوجد أمر أو نص بهذا الاسم', 'No command or text with that name')}</p>}
      </div>
    </Dialog>
  );
}
