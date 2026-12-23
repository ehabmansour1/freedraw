'use client';

import { GripVertical, Presentation } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button, cx, EmptyState } from '@/components';
import { frames } from '@/editor/actions';
import { runCommand } from '@/editor/commands';
import { useEditor, useEditorApi, useEditorEnv } from '@/editor/context';
import { els } from '@/editor/store';
import { elBox } from '@/engine/geometry';
import type { Bi, FrameEl, TextEl } from '@/engine/types';
import { useI18n } from '@/i18n';
import { glideToBox } from '../shared/camera';
import { boardImages } from '../shared/images';
import { Preview } from '../shared/Preview';
import { inReadingOrder } from '../shared/reading';
import { SidePanel } from '../shared/SidePanel';
import { lineOf } from '../shared/texts';
import { carry, layOut } from './reorder';
import { Title } from './Title';
import s from './Outline.module.css';

/** Free text of this size, or with a line under it, is a heading. */
const HEADING = 30;
const isHeading = (el: TextEl) => el.frame === null && (el.underline || el.fontSize >= HEADING);

/** The board as a list: slides first, then the headings outside them. */
export function Outline({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const env = useEditorEnv();
  const board = useEditor(els);
  const editable = useEditor((st) => st.mode === 'edit');
  const [lang, theme, statusNames] = useEditor((st) => [st.viewLang, st.theme, st.settings.statusNames] as const);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const [said, setSaid] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const hintId = useId();
  const refocus = useRef<string | null>(null);

  // `board` is what makes this list new; the order itself is decided in one place.
  const slides = board.length ? frames(editor) : [];
  const top = slides.filter((f) => f.frame === null);
  const headings = inReadingOrder(board.filter((el): el is TextEl => el.type === 'text' && isHeading(el)), elBox, lang);

  // React moves the row in the page, which makes the browser drop the focus.
  useLayoutEffect(() => {
    if (!refocus.current) return;
    list.current?.querySelector<HTMLElement>(`[data-handle="${refocus.current}"]`)?.focus();
    refocus.current = null;
  });

  const open = (el: FrameEl | TextEl) => {
    const st = editor.getState();
    if (st.mode === 'edit') st.select([el.id]);
    glideToBox(editor, elBox(el), { inset: el.type === 'frame' ? 40 : 90 });
  };
  const rename = (el: FrameEl | TextEl, words: string) => {
    const change = (b: Bi): Bi => ({ ...b, [lang]: words });
    editor.getState().patch([el.id], (now) => (now.type === 'frame' ? { title: change(now.title) } : now.type === 'text' ? { text: change(now.text) } : null));
  };

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= top.length) return;
    const corners = layOut(top.map((f) => ({ id: f.id, box: elBox(f) })), from, to, lang);
    const st = editor.getState();
    st.put(carry(els(st), corners));
    setSaid(t(`الشريحة الآن رقم ${to + 1} من ${top.length}`, `Slide is now ${to + 1} of ${top.length}`));
  };

  const onHandleKey = (e: KeyboardEvent, index: number, id: string) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    refocus.current = id;
    move(index, index + (e.key === 'ArrowUp' ? -1 : 1));
  };

  /** Place in the list under the pointer. */
  const placeAt = (y: number, from: number) => {
    const rows = [...(list.current?.querySelectorAll('[data-slide]') ?? [])];
    const above = rows.filter((row, i) => i !== from && y > row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2);
    return above.length;
  };
  const onDrag = (e: PointerEvent, from: number) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const to = placeAt(e.clientY, from);
    if (to !== drag?.to || from !== drag.from) setDrag({ from, to });
  };
  const onDrop = () => {
    if (drag) move(drag.from, drag.to);
    setDrag(null);
  };

  const untitled = (i: number) => t(`شريحة ${i + 1}`, `Slide ${i + 1}`);

  return (
    <SidePanel title={t('محتوى اللوحة', 'Board contents')} onClose={onClose}>
      <div className={s.body}>
        {!slides.length && !headings.length && (
          <EmptyState
            title={t('لا شرائح ولا عناوين بعد', 'No slides or headings yet')}
            text={t('ارسم إطارًا حول جزء من اللوحة ليصبح شريحة في العرض', 'Draw a frame around part of the board to make it a slide')}
            action={
              editable && (
                <Button
                  onClick={() => {
                    onClose();
                    editor.getState().setTool('frame');
                  }}
                >
                  {t('ارسم إطارًا', 'Draw a frame')}
                </Button>
              )
            }
          />
        )}
        {slides.length > 0 && (
          <section aria-label={t('الشرائح', 'Slides')}>
            <ol ref={list} className={s.list}>
              {slides.map((slide, i) => {
                const place = top.indexOf(slide);
                const line = drag && drag.from !== drag.to && drag.to === place && (drag.to > drag.from ? s.after : s.before);
                return (
                  <li
                    key={slide.id}
                    data-slide={place >= 0 ? '' : undefined}
                    className={cx(s.slide, place < 0 && s.inner, drag?.from === place && s.dragged, line || undefined)}
                  >
                    <span className={s.number}>{i + 1}</span>
                    <button type="button" className={s.thumb} tabIndex={-1} aria-hidden="true" onClick={() => open(slide)}>
                      <Preview els={board} images={boardImages(editor)} lang={lang} theme={theme} statusNames={statusNames} box={slide} inset={3} />
                    </button>
                    <Title
                      title={lineOf(slide.title, lang)}
                      fallback={untitled(i)}
                      onOpen={() => open(slide)}
                      onRename={editable ? (words) => rename(slide, words) : undefined}
                    />
                    {editable && top.length > 1 && place >= 0 && (
                      <button
                        type="button"
                        data-handle={slide.id}
                        className={s.handle}
                        aria-label={t(`ترتيب «${lineOf(slide.title, lang) || untitled(i)}»`, `Reorder “${lineOf(slide.title, lang) || untitled(i)}”`)}
                        aria-describedby={hintId}
                        onKeyDown={(e) => onHandleKey(e, place, slide.id)}
                        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                        onPointerMove={(e) => onDrag(e, place)}
                        onPointerUp={onDrop}
                        onPointerCancel={() => setDrag(null)}
                      >
                        <GripVertical aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        )}
        {headings.length > 0 && (
          <section aria-labelledby="outline-headings">
            <h3 id="outline-headings" className={s.heading}>
              {t('العناوين', 'Headings')}
            </h3>
            <ul className={s.list}>
              {headings.map((el) => (
                <li key={el.id} className={s.item}>
                  <Title
                    title={lineOf(el.text, lang)}
                    fallback={t('عنوان فارغ', 'Empty heading')}
                    onOpen={() => open(el)}
                    onRename={editable ? (words) => rename(el, words) : undefined}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
        <p id={hintId} hidden>
          {t('استخدم السهمين لأعلى ولأسفل', 'Use the up and down arrow keys')}
        </p>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
      {slides.length > 0 && (
        <div className={s.footer}>
          <Button
            variant="primary"
            icon={<Presentation />}
            onClick={() => {
              onClose();
              runCommand('present', editor, env);
            }}
          >
            {t('ابدأ العرض', 'Start presenting')}
          </Button>
        </div>
      )}
    </SidePanel>
  );
}
