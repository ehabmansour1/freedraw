import { useEffect, useRef, useState } from 'react';
import { toast } from '@/components';
import type { Scene } from '@/engine/types';
import type { VideoOptions } from '@/export';
import { useI18n } from '@/i18n';

export interface Recorder {
  /** 0..1 while a film is being made. */
  part: number | null;
  /** Makes the film and saves it as a file. */
  record: (scene: Scene, o: Omit<VideoOptions, 'signal'>) => Promise<void>;
  stop: () => void;
}

/** Saving a board as a film, for the replay and the export dialog. */
export function useVideo(): Recorder {
  const { t } = useI18n();
  const [part, setPart] = useState<number | null>(null);
  const work = useRef<AbortController | null>(null);
  const stop = () => work.current?.abort();

  // Nobody waits for the film any more once the dialog is closed.
  useEffect(() => () => work.current?.abort(), []);

  const record: Recorder['record'] = async (scene, o) => {
    const control = new AbortController();
    work.current?.abort();
    work.current = control;
    setPart(0);
    try {
      const { recordVideo, download, titleIn } = await import('@/export');
      const film = await recordVideo(scene, { ...o, signal: control.signal }, setPart);
      download(film, titleIn(scene, o.lang));
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      if (name === 'NotSupportedError')
        toast(t('هذا المتصفح لا يسجل الفيديو. جرّب Chrome أو Safari بإصدار حديث.', 'This browser cannot record video. Try a recent Chrome or Safari.'), { tone: 'error' });
      else if (name !== 'AbortError') toast(t('تعذّر حفظ الفيديو. حاول مرة أخرى.', 'The video could not be saved. Try again.'), { tone: 'error' });
    } finally {
      if (work.current === control) setPart(null);
    }
  };
  return { part, record, stop };
}
