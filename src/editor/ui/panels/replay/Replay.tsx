'use client';

import { Film as FilmIcon, Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, EmptyState, IconButton, Segmented, Slider } from '@/components';
import { useEditorApi } from '@/editor/context';
import { els, toScene } from '@/editor/store';
import { useI18n } from '@/i18n';
import { calm } from '../shared/camera';
import { useFonts } from '../shared/fonts';
import { boardImages } from '../shared/images';
import { Recording } from '../shared/Recording';
import { useVideo } from '../shared/video';
import { Film } from './film';
import { timelineOf } from './timeline';
import s from './Replay.module.css';

type Speed = '1' | '2' | '4';
const SPEEDS: Speed[] = ['1', '2', '4'];

const clock = (ms: number) => {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** Shows the board being drawn again, element by element. */
export function Replay({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  // The board as it was when the replay opened: colleagues may go on drawing meanwhile.
  const [board] = useState(() => editor.getState());
  const list = useMemo(() => els(board), [board]);
  const timeline = useMemo(() => timelineOf(list), [list]);
  const { total } = timeline;

  const canvas = useRef<HTMLCanvasElement>(null);
  const film = useRef<Film | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [loaded, setLoaded] = useState(0);
  const fonts = useFonts();
  const video = useVideo();

  // Nothing moves by itself for people who asked for less motion: they see the finished board first.
  const [playing, setPlaying] = useState(() => !calm());
  const [time, setTime] = useState(() => (calm() ? total : 0));
  const [speed, setSpeed] = useState<Speed>('1');
  const over = time >= total;

  useEffect(() => {
    if (!canvas.current) return;
    const watch = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ w: width, h: height });
    });
    watch.observe(canvas.current);
    return () => watch.disconnect();
  }, []);

  useEffect(() => boardImages(editor).onLoad(() => setLoaded((n) => n + 1)), [editor]);

  useEffect(() => {
    if (!size || fonts < 0 || !canvas.current) return;
    const { viewLang: lang, theme, settings } = board;
    const look = { lang, theme, paper: settings.paper, statusNames: settings.statusNames };
    film.current = new Film(canvas.current, timeline, list, look, boardImages(editor).cache, size, Math.min(2, window.devicePixelRatio || 1));
  }, [board, editor, fonts, list, loaded, size, timeline]);

  // After the effect above, which may have made a new film.
  useEffect(() => film.current?.show(time), [time, size, fonts, loaded]);

  useEffect(() => {
    if (!playing || fonts < 0) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const passed = Math.min(100, now - last) * Number(speed);
      last = now;
      setTime((old) => Math.min(total, old + passed));
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, total, fonts]);

  const running = playing && !over;
  const toggle = () => {
    if (over) setTime(0);
    setPlaying(!running);
  };

  const save = () => {
    const state = editor.getState();
    setPlaying(false);
    void video.record(toScene(state), { lang: state.viewLang, theme: state.theme });
  };

  return (
    <Dialog open onClose={onClose} title={t('إعادة الرسم', 'Replay the drawing')} size="full">
      {list.length ? (
        <div className={s.body}>
          <canvas ref={canvas} className={s.screen} role="img" aria-label={t('اللوحة وهي تُرسم', 'The board being drawn')} />
          <div className={s.controls}>
            <IconButton
              label={running ? t('إيقاف مؤقت', 'Pause') : over ? t('إعادة من البداية', 'Start again') : t('تشغيل', 'Play')}
              icon={running ? <Pause /> : over ? <RotateCcw /> : <Play />}
              side="top"
              className={s.play}
              onClick={toggle}
            />
            <div className={s.scrubber}>
              <Slider
                label={t('الموضع', 'Position')}
                min={0}
                max={Math.round(total)}
                step={50}
                value={Math.round(time)}
                onChange={setTime}
                onStart={() => setPlaying(false)}
                format={(ms) => t(`${clock(ms)} من ${clock(total)}`, `${clock(ms)} of ${clock(total)}`)}
              />
            </div>
            <Segmented label={t('السرعة', 'Speed')} value={speed} onChange={setSpeed} options={SPEEDS.map((v) => ({ value: v, label: `${v}×` }))} />
            {video.part === null ? (
              <Button icon={<FilmIcon />} onClick={save}>
                {t('احفظ كفيديو', 'Save as video')}
              </Button>
            ) : (
              <Recording video={video} />
            )}
          </div>
        </div>
      ) : (
        <EmptyState title={t('لا شيء لإعادة رسمه بعد', 'Nothing to replay yet')} text={t('ارسم شيئًا على اللوحة، ثم شاهده هنا وهو يُرسم من جديد.', 'Draw something on the board, then watch it being drawn again here.')} />
      )}
    </Dialog>
  );
}
