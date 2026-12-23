'use client';

import { ChevronDown, ChevronUp, Replace } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Field, IconButton, SearchField, toast } from '@/components';
import { useEditor, useEditorApi } from '@/editor/context';
import { els, getEl, type Editor } from '@/editor/store';
import { boxHit, elBox } from '@/engine/geometry';
import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { glideToBox, viewBox } from '../shared/camera';
import { SidePanel } from '../shared/SidePanel';
import { replaceIn, searchBoard, snippet, type Match } from './find';
import s from './Search.module.css';

const boxOf = (editor: Editor, id: string) => {
  const state = editor.getState();
  const el = getEl(state, id);
  return el && elBox(el, (other) => getEl(state, other));
};

/** Shows a match clear of the panel: that is above on a phone, and beside the board elsewhere. */
function show(editor: Editor, match: Match | undefined, lang: Lang) {
  const box = match && boxOf(editor, match.id);
  if (!box) return;
  const narrow = editor.getState().viewport.w < 640;
  const beside = { top: 90, bottom: 90, left: lang === 'ar' ? 370 : 90, right: lang === 'ar' ? 90 : 370 };
  glideToBox(editor, box, { inset: narrow ? { top: 190, bottom: 90, left: 24, right: 24 } : beside });
}

/** The first match that is on screen already, so typing does not throw the reader around. */
function nearestMatch(editor: Editor, matches: Match[]): number {
  const { camera, viewport } = editor.getState();
  const view = viewBox(camera, viewport);
  const at = matches.findIndex((m) => {
    const box = boxOf(editor, m.id);
    return box && boxHit(view, box);
  });
  return Math.max(0, at);
}

/** Search and replace in every text of the board, in both languages. */
export function Search({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n();
  const editor = useEditorApi();
  const list = useEditor(els);
  const viewLang = useEditor((st) => st.viewLang);
  const editable = useEditor((st) => st.mode === 'edit');
  const active = useEditor((st) => st.found.active);
  const [query, setQuery] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [by, setBy] = useState('');
  const follow = useRef(0);

  const matches = useMemo(() => searchBoard(list, query, viewLang), [list, query, viewLang]);
  const at = Math.min(active, Math.max(0, matches.length - 1));
  const current = matches[at];

  // The rings on the board follow the results, also when somebody else edits a text.
  useEffect(() => {
    const { found, set } = editor.getState();
    const ids = matches.map((m) => m.id);
    const same = ids.length === found.ids.length && ids.every((id, i) => id === found.ids[i]);
    if (!same || found.active !== at) set({ found: { ids, active: at } });
  }, [editor, matches, at]);

  useEffect(
    () => () => {
      window.clearTimeout(follow.current);
      editor.getState().set({ found: { ids: [], active: 0 } });
    },
    [editor],
  );

  const goTo = (index: number, among = matches) => {
    window.clearTimeout(follow.current);
    editor.getState().set({ found: { ids: among.map((m) => m.id), active: index } });
    show(editor, among[index], lang);
  };

  const type = (value: string) => {
    setQuery(value);
    const next = searchBoard(els(editor.getState()), value, viewLang);
    const first = nearestMatch(editor, next);
    editor.getState().set({ found: { ids: next.map((m) => m.id), active: first } });
    window.clearTimeout(follow.current);
    // The camera waits for the end of the word.
    follow.current = window.setTimeout(() => show(editor, next[first], lang), 350);
  };

  const step = (by: 1 | -1) => matches.length && goTo((at + by + matches.length) % matches.length);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    step(e.shiftKey ? -1 : 1);
  };

  const replace = (ids: Set<string>) => {
    const { put } = editor.getState();
    const changed = replaceIn(list.filter((el) => ids.has(el.id)), query, by, viewLang);
    if (!changed.length) return toast(t('العنصر مقفل، فلم يتغيّر نصه', 'This element is locked, so its text stays'));
    put(changed);
    if (ids.size > 1) toast(t(`استُبدل النص في ${countAr(changed.length)}`, `Replaced in ${changed.length} ${changed.length === 1 ? 'element' : 'elements'}`), { tone: 'ok' });
    else {
      const rest = searchBoard(els(editor.getState()), query, viewLang);
      if (rest.length) goTo(Math.min(at, rest.length - 1), rest);
    }
  };

  const piece = current && snippet(current.text, current.range);

  return (
    <SidePanel title={t('بحث في اللوحة', 'Search the board')} onClose={onClose} phone="top">
      <div className={s.body}>
        <div className={s.row}>
          <SearchField label={t('ابحث عن كلمة', 'Find a word')} value={query} onChange={type} onKeyDown={onKeyDown} className={s.field} data-autofocus="" />
          <IconButton label={t('النتيجة السابقة', 'Previous result')} icon={<ChevronUp />} shortcut="Shift+Enter" disabled={!matches.length} onClick={() => step(-1)} />
          <IconButton label={t('النتيجة التالية', 'Next result')} icon={<ChevronDown />} shortcut="Enter" disabled={!matches.length} onClick={() => step(1)} />
        </div>
        <div className={s.row}>
          <p className={s.count} aria-live="polite">
            {query.trim() && (matches.length ? t(`${at + 1} من ${matches.length}`, `${at + 1} of ${matches.length}`) : t('لا نتائج', 'No results'))}
          </p>
          {editable && (
            <IconButton label={t('استبدال', 'Replace')} icon={<Replace />} active={replacing} onClick={() => setReplacing(!replacing)} />
          )}
        </div>
        {piece && (
          <p className={s.snippet} dir="auto">
            {piece.before}
            <mark>{piece.hit}</mark>
            {piece.after}
            {current.hiddenIn && (
              <span className={s.note} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
                {current.hiddenIn === 'ar' ? t('في النص العربي', 'In the Arabic text') : t('في النص الإنجليزي', 'In the English text')}
              </span>
            )}
          </p>
        )}
        {editable && replacing && (
          <div className={s.replace}>
            <Field label={t('استبدله بـ', 'Replace with')} value={by} onChange={(e) => setBy(e.target.value)} />
            <div className={s.actions}>
              <Button disabled={!current} onClick={() => replace(new Set([current.id]))}>
                {t('استبدال', 'Replace')}
              </Button>
              <Button disabled={!current} onClick={() => replace(new Set(matches.map((m) => m.id)))}>
                {t('استبدال الكل', 'Replace all')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </SidePanel>
  );
}

/** Arabic counts one, two, few and many with different words. */
function countAr(n: number): string {
  if (n === 1) return 'عنصر واحد';
  if (n === 2) return 'عنصرين';
  return n % 100 >= 3 && n % 100 <= 10 ? `${n} عناصر` : `${n} عنصرًا`;
}
