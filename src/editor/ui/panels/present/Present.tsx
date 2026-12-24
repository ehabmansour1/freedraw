'use client';

import { useEffect, useRef, useState } from 'react';
import { cx } from '@/components';
import { contentBox, frames } from '@/editor/actions';
import { useEditor, useEditorApi } from '@/editor/context';
import { els, type Mode } from '@/editor/store';
import { follow } from '@/editor/tools/follow';
import { pointedAt } from '@/editor/tools/pick';
import { showBoardIn } from '@/editor/ui/shell/flip';
import { useI18n } from '@/i18n';
import { glide } from '../shared/camera';
import { useAwake } from './awake';
import { Bar, Clock, type PresentTool } from './Bar';
import { Curtain } from './Curtain';
import { takeScreen } from './fullscreen';
import { Ink } from './Ink';
import { Mask } from './Mask';
import { Overview } from './Overview';
import { cameraOfSlide, restsOn, slidesOf, swipeTurn, turnBy, turnOf, turnTo, type Turn } from './slides';
import { Spotlight } from './Spotlight';
import { useStage } from './stage';
import { useCues } from './cues';
import { useTimer } from './timer';
import s from './Present.module.css';

/** How the editor was when the presentation began. */
export interface Before {
  mode: Mode;
  /** The presentation starts at the slide that is selected, or that holds what is selected. */
  selection: string[];
}

/** How far from a line or an edge the mouse still points at it, in CSS pixels. */
const REACH = 5;

const TOOLS: Record<string, PresentTool> = { KeyK: 'laser', KeyP: 'pen', KeyS: 'spotlight', KeyC: 'curtain' };

/**
 * Presentation mode. The slides are the frames of the board, shown on the
 * board's own canvas by moving the camera. Nothing done here is saved.
 */
export function Present({ before }: { before: () => Before }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const board = useEditor(els);
  const [lang, width, height] = useEditor((st) => [st.viewLang, st.viewport.w, st.viewport.h] as const);
  const list = board.length ? frames(editor) : [];
  const slides = slidesOf(list, list.length ? null : contentBox(editor), lang);
  const framed = list.length > 0;

  const [wanted, setWanted] = useState(() => {
    const { selection } = before();
    const chosen = list.findIndex((f) => board.some((e) => selection.includes(e.id) && (e.id === f.id || e.frame === f.id)));
    const index = Math.max(0, chosen);
    return { index, id: slides.at(index)?.id };
  });
  const [tool, setTool] = useState<PresentTool | null>(null);
  const [overview, setOverview] = useState(false);
  const [menu, setMenu] = useState(false);
  const timer = useTimer();
  const { awake, toggle } = useAwake(root, menu || overview);

  // Somebody may add slides before the one on screen, or delete it.
  const same = slides.findIndex(({ id }) => id === wanted.id);
  const at = same < 0 ? Math.min(wanted.index, Math.max(0, slides.length - 1)) : same;
  const slide = slides.at(at);

  const exit = () => editor.getState().set({ mode: before().mode });
  const goTo = (index: number, among = slides) => {
    const to = among.at(index);
    setWanted({ index, id: to?.id });
    if (to) glide(editor, cameraOfSlide(to, editor.getState().viewport));
  };
  const turn = (way: Turn) => goTo(turnTo(way, at, slides.length));
  const pickTool = (id: PresentTool) => setTool((now) => (now === id ? null : id));

  // The handlers below live as long as the presentation and always need the current slides.
  const now = useRef({ exit, turn, slide });
  useEffect(() => {
    now.current = { exit, turn, slide };
  });

  useEffect(() => {
    const { camera, viewLang } = editor.getState();
    const focused = document.activeElement;
    // Whoever came with the keyboard goes on from the board when the menu that was used is gone.
    const byKeys = !!focused?.matches(':focus-visible');
    const page = root.current!.parentElement!;
    follow(editor, null);
    stage.current?.focus({ preventScroll: true });
    const release = takeScreen(page, s.cover, () => now.current.exit());
    return () => {
      release();
      follow(editor, null);
      // The editor is found again as it was left.
      editor.getState().setViewLang(viewLang);
      editor.getState().setCamera(camera);
      const back = focused?.isConnected ? focused : byKeys && page.querySelector('[role=application]');
      if (back instanceof HTMLElement) back.focus({ preventScroll: true });
    };
  }, [editor]);

  // A new screen size, also when full screen begins: the slide fits again.
  useEffect(() => {
    const { slide: shown } = now.current;
    if (shown) editor.getState().setCamera(cameraOfSlide(shown, { w: width, h: height }));
  }, [editor, width, height]);

  // After the effect above, which would otherwise put the first slide back in front.
  useCues(editor, (cues) => {
    if (cues.includes('end')) {
      exit();
      return true;
    }
    // Asked for the slides of this moment: a cue often comes together with a new one.
    const drawn = frames(editor);
    const among = drawn.length ? slidesOf(drawn, null, lang) : slides;
    const from = Math.max(0, among.findIndex(({ id }) => id === slide?.id));
    const to = cues.reduce((n, cue) => turnBy(cue, n, among) ?? n, from);
    if (among.at(to)?.id !== slide?.id) goTo(to, among);
    return cues.length === 0 || turnBy(cues[cues.length - 1], to, among) !== null;
  });

  useStage(stage, editor, {
    tap: (pointer) => (pointer === 'mouse' && framed ? turn('next') : toggle()),
    swipe: (dx) => framed && turn(swipeTurn(dx, lang)),
    pans() {
      const { camera, viewport } = editor.getState();
      return !framed || !slide || !restsOn(camera, cameraOfSlide(slide, viewport));
    },
    point(at) {
      const st = editor.getState();
      const { x, y, z } = st.camera;
      follow(editor, at && pointedAt(st, { x: x + at.x / z, y: y + at.y / z }, REACH / z, { locked: true }));
    },
  });

  const language = () => showBoardIn(editor, lang === 'ar' ? 'en' : 'ar');
  const leave = () => {
    if (overview) setOverview(false);
    else if (tool) setTool(null);
    else exit();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const button = e.target instanceof Element && e.target.closest('button');
      const way = overview ? null : turnOf(e, lang);
      if (e.key === 'Escape') leave();
      // A focused button is pressed by these keys.
      else if (button && (e.key === ' ' || e.key === 'Enter')) return;
      else if (way) turn(way);
      else if (e.code === 'KeyL' && e.shiftKey) language();
      else if (e.code === 'KeyG' && framed) setOverview(!overview);
      else if (TOOLS[e.code] && !e.shiftKey && !overview) pickTool(TOOLS[e.code]);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div ref={root} className={cx(s.present, !awake && s.asleep)}>
      {framed && slide && <Mask slide={slide} />}
      <div ref={stage} className={s.stageLayer} tabIndex={-1} role="region" aria-roledescription={t('شريحة', 'slide')} aria-label={slide?.title || t('العرض', 'Presentation')} />
      {(tool === 'laser' || tool === 'pen') && <Ink key={tool} tool={tool} />}
      {tool === 'spotlight' && <Spotlight width={width} height={height} />}
      {tool === 'curtain' && <Curtain lang={lang} />}
      <div className={s.controls}>
        <Clock timer={timer} />
        <Bar
          at={at}
          count={framed ? slides.length : 1}
          lang={lang}
          tool={tool}
          timer={timer}
          onTurn={turn}
          onTool={pickTool}
          onOverview={() => setOverview(true)}
          onLanguage={language}
          onExit={exit}
          onMenu={setMenu}
        />
      </div>
      {overview && (
        <Overview
          slides={slides}
          at={at}
          onClose={() => setOverview(false)}
          onPick={(index) => {
            setOverview(false);
            goTo(index);
            stage.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}
