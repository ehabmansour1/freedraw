'use client';

import { useEffect, useRef, type DragEvent } from 'react';
import { useI18n } from '@/i18n';
import { listenClipboard, receiveDrop } from './clipboard';
import { useEditor, useEditorApi } from './context';
import { mountStage } from './paint/stage';
import { TextEditor } from './TextEditor';
import { describe } from './tools/describe';
import { listenTyping } from './tools/text-session';
import styles from './Canvas.module.css';

/** The board: the drawing, what lies on top of it while it is being changed, and the text that is typed. */
export function Canvas() {
  const editor = useEditorApi();
  const { t } = useI18n();
  const board = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const stop = [mountStage(editor, board.current!, scene.current!, overlay.current!), listenTyping(editor), listenClipboard(editor)];
    return () => stop.forEach((f) => f());
  }, [editor]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    if (editor.getState().mode !== 'edit') return;
    const r = board.current!.getBoundingClientRect();
    const { camera: c } = editor.getState();
    void receiveDrop(editor, e.dataTransfer, { x: c.x + (e.clientX - r.left) / c.z, y: c.y + (e.clientY - r.top) / c.z });
  };

  return (
    <div
      ref={board}
      className={styles.board}
      // Coordinates grow to the right in both languages.
      dir="ltr"
      role="application"
      aria-label={t('لوحة الرسم', 'Drawing board')}
      tabIndex={0}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      {/* The drawing comes first: the change of language slides this canvas. */}
      <canvas ref={scene} className={styles.sheet} aria-hidden />
      <canvas ref={overlay} className={styles.sheet} aria-hidden />
      <TextEditor board={board} />
      <Announcer />
    </div>
  );
}

/** Tells people who cannot see the board what is selected. */
function Announcer() {
  const { lang } = useI18n();
  const text = useEditor((s) => describe(s, lang));
  return (
    <p className="sr-only" role="status" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      {text}
    </p>
  );
}
