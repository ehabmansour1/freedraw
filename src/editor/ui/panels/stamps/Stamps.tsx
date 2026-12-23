'use client';

import { useMemo, useState } from 'react';
import { Button, ColorSwatches, cx, Sketch } from '@/components';
import { insertEls } from '@/editor/actions';
import { useEditor, useEditorApi } from '@/editor/context';
import { STROKES } from '@/engine/theme';
import type { Bi, El, Pt } from '@/engine/types';
import { useI18n } from '@/i18n';
import { viewBox } from '../shared/camera';
import { SidePanel } from '../shared/SidePanel';
import { Placing } from './Placing';
import { makeStamp, MARKS, WORDS, type StampId } from './marks';
import s from './Stamps.module.css';

const ORIGIN: Pt = { x: 0, y: 0 };

/** Pick a stamp, then press the board wherever it should go, as often as wanted. */
export function Stamps({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const lang = useEditor((st) => st.viewLang);
  /** null: every stamp has its own colour. */
  const [color, setColor] = useState<string | null>(null);
  const [held, setHeld] = useState<StampId | null>(null);

  const samples = useMemo(() => {
    const all = [...WORDS, ...MARKS].map((x) => [x.id, makeStamp(x.id, color, ORIGIN)] as const);
    return Object.fromEntries(all) as Record<StampId, El[]>;
  }, [color]);

  const place = (id: StampId, at: Pt) => insertEls(editor, makeStamp(id, color, at), at);

  /** Without a pointer there is no place to press, so the stamp goes to the middle of the screen. */
  const placeInView = (id: StampId) => {
    const { camera, viewport } = editor.getState();
    const view = viewBox(camera, viewport);
    place(id, { x: view.x + view.w / 2, y: view.y + view.h / 2 });
  };

  const tile = ({ id, name }: { id: StampId; name: Bi }, className: string) => (
    <button
      key={id}
      type="button"
      className={cx(s.tile, className)}
      aria-label={t(name.ar, name.en)}
      title={t(name.ar, name.en)}
      aria-pressed={held === id}
      onClick={(e) => {
        if (e.detail === 0) placeInView(id);
        else setHeld(held === id ? null : id);
      }}
    >
      <Sketch els={samples[id]} lang={lang} padding={6} />
    </button>
  );

  return (
    <>
      <SidePanel title={t('أختام', 'Stamps')} onClose={onClose} className={cx(held && s.away)}>
        <div className={s.body}>
          <p className={s.hint}>
            {held ? t('اضغط على اللوحة لتضع الختم', 'Press the board to place the stamp') : t('اختر ختمًا، ثم اضغط على مكانه في اللوحة', 'Pick a stamp, then press its place on the board')}
          </p>
          <div className={s.words}>{WORDS.map((w) => tile(w, s.word))}</div>
          <div className={s.marks}>{MARKS.map((m) => tile(m, s.mark))}</div>
          <ColorSwatches label={t('اللون', 'Colour')} showLabel value={color ?? ''} colors={STROKES} onChange={setColor} />
          {color && (
            <Button variant="ghost" onClick={() => setColor(null)}>
              {t('ارجع إلى الألوان الأصلية', 'Back to the original colours')}
            </Button>
          )}
        </div>
      </SidePanel>
      {held && (
        <>
          <Placing els={samples[held]} onPlace={(at) => place(held, at)} onCancel={() => setHeld(null)} />
          <div className={s.done}>
            <Button variant="primary" onClick={() => setHeld(null)}>
              {t('انتهيت', 'Done')}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
