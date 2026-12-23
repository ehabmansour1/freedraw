'use client';

import { Copy, Download, Share2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button, Dialog, EmptyState, Segmented, Spinner, Switch, toast } from '@/components';
import { useEditor, useEditorApi } from '@/editor/context';
import { els, toScene } from '@/editor/store';
import type { Bi, Theme } from '@/engine/types';
import type { ExportOptions } from '@/export';
import { useI18n } from '@/i18n';
import { Recording } from '../shared/Recording';
import { useVideo } from '../shared/video';
import { ASKS, FORMATS, frameNames, idsOf, languagesOf, settle, type Choices, type Scale, type Scope, type Tongue } from './options';
import { ExportPreview } from './ExportPreview';
import s from './Export.module.css';

type Exporter = typeof import('@/export');

const THEMES: { value: Theme; name: Bi }[] = [
  { value: 'light', name: { ar: 'فاتح', en: 'Light' } },
  { value: 'dark', name: { ar: 'داكن', en: 'Dark' } },
  { value: 'chalk', name: { ar: 'سبورة', en: 'Chalkboard' } },
];
const TONGUES: { value: Tongue; name: Bi }[] = [
  { value: 'ar', name: { ar: 'العربية', en: 'Arabic' } },
  { value: 'en', name: { ar: 'الإنجليزية', en: 'English' } },
  { value: 'both', name: { ar: 'كلتاهما', en: 'Both' } },
];
const SCALES: Scale[] = ['1', '2', '3', '4'];

/** One place for every way out of the app. */
export function Export({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n();
  const editor = useEditorApi();
  const empty = useEditor((st) => !els(st).length);
  // Loaded before the first click: browsers allow copying and sharing only right at the click.
  const [io, setIo] = useState<Exporter | null>(null);
  const [busy, setBusy] = useState(false);
  const video = useVideo();

  const [frames] = useState(() => frameNames(editor, lang, (n) => t(`إطار ${n}`, `Frame ${n}`)));
  const [picked, setPicked] = useState<Choices>(() => {
    const { viewLang, theme, selection } = editor.getState();
    return { format: 'png', scope: selection.length ? 'selection' : 'board', frame: frames[0]?.id ?? '', tongue: viewLang, theme, paper: true, scale: '2' };
  });
  const [selection] = useState(() => editor.getState().selection.length);
  const set = (patch: Partial<Choices>) => setPicked({ ...picked, ...patch });
  const c = useMemo(() => settle(picked), [picked]);
  const asks = ASKS[c.format];

  useEffect(() => {
    let live = true;
    import('@/export').then(
      (x) => live && setIo(x),
      () => live && toast(t('تعذّر تحميل أدوات التصدير. تحقق من الاتصال وحاول مرة أخرى.', 'The export tools could not be loaded. Check your connection and try again.'), { tone: 'error' }),
    );
    return () => {
      live = false;
    };
  }, [t]);

  const scopes: { value: Scope; label: string }[] = [
    { value: 'board', label: t('اللوحة كلها', 'Whole board') },
    ...(selection ? [{ value: 'selection' as const, label: t('المحدد', 'Selection') }] : []),
    ...(frames.length ? [{ value: 'frame' as const, label: t('إطار واحد', 'One frame') }] : []),
    ...(frames.length > 1 && asks.pages ? [{ value: 'pages' as const, label: t('كل إطار في صفحة', 'A page for each frame') }] : []),
  ];

  const optionsFor = (tongue: Exclude<Tongue, 'both'>): ExportOptions => ({
    lang: tongue,
    theme: c.theme,
    ids: idsOf(editor, c),
    scale: asks.scale ? Number(c.scale) : undefined,
    paper: asks.paper && !c.paper ? null : undefined,
  });

  /** Runs one job at a time and says so when it fails. */
  const work = async (job: () => Promise<unknown>, problem: string) => {
    setBusy(true);
    try {
      await job();
    } catch {
      toast(problem, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!io) return;
    const scene = toScene(editor.getState());
    const frame = c.scope === 'frame' ? frames.find((f) => f.id === c.frame)?.name : undefined;
    if (c.format === 'video') return void video.record(scene, optionsFor(languagesOf(c.tongue)[0]));
    if (c.format === 'file') return io.download(io.exportFile(scene, { ids: idsOf(editor, c) }), frame ?? scene.title);
    const { format } = c;
    const make = { png: io.exportPng, svg: io.exportSvg, pdf: io.exportPdf, html: io.exportHtml }[format];
    void work(async () => {
      const tongues = languagesOf(c.tongue);
      for (const tongue of tongues) {
        const blob = await make(scene, { ...optionsFor(tongue), ...(c.scope === 'pages' && { pages: 'frames' as const }) });
        const title = frame ?? io.titleIn(scene, tongue);
        io.download(blob instanceof Blob ? blob : new Blob([blob], { type: 'image/svg+xml' }), tongues.length > 1 ? `${title} (${tongue})` : title);
      }
    }, t('تعذّر حفظ الملف. إن كانت اللوحة كبيرة فاختر دقة أقل أو إطارًا واحدًا.', 'The file could not be saved. For a large board choose a lower resolution or a single frame.'));
  };

  const [first] = languagesOf(c.tongue);
  const copy = () => {
    if (!io) return;
    const copied = io.copyPng(toScene(editor.getState()), optionsFor(first));
    void work(async () => {
      await copied;
      toast(t('نُسخت الصورة', 'Picture copied'), { tone: 'ok' });
    }, t('منع المتصفح نسخ الصورة. نزّلها بدلًا من ذلك.', 'The browser did not allow copying the picture. Download it instead.'));
  };
  const share = () => {
    if (!io) return;
    const shared = io.shareImage(toScene(editor.getState()), optionsFor(first));
    void work(() => shared, t('تعذّرت المشاركة. نزّل الصورة وأرسلها بنفسك.', 'Sharing did not work. Download the picture and send it yourself.'));
  };

  const title = t('تصدير اللوحة', 'Export the board');
  if (empty)
    return (
      <Dialog open onClose={onClose} title={title}>
        <EmptyState title={t('لا شيء للتصدير بعد', 'Nothing to export yet')} text={t('ارسم شيئًا أولًا، ثم احفظه من هنا صورةً أو ملفًا.', 'Draw something first, then save it from here as a picture or a file.')} />
      </Dialog>
    );

  const disabled = !io || busy;
  const footer =
    video.part !== null ? (
      <Recording video={video} />
    ) : (
      <>
        {busy && <Spinner label={t('يُجهَّز الملف', 'Preparing the file')} className={s.busy} />}
        {c.format === 'png' && (
          <>
            {typeof navigator !== 'undefined' && 'share' in navigator && (
              <Button icon={<Share2 />} disabled={disabled} onClick={share}>
                {t('مشاركة', 'Share')}
              </Button>
            )}
            <Button icon={<Copy />} disabled={disabled} onClick={copy}>
              {t('نسخ الصورة', 'Copy picture')}
            </Button>
          </>
        )}
        <Button variant="primary" icon={<Download />} disabled={disabled} onClick={save}>
          {c.format === 'video' ? t('تسجيل الفيديو', 'Record the video') : c.tongue === 'both' ? t('تنزيل الملفين', 'Download both files') : t('تنزيل الملف', 'Download the file')}
        </Button>
      </>
    );

  return (
    <Dialog open onClose={onClose} title={title} size="l" className={s.dialog} footer={footer}>
      <div className={s.body}>
        <ExportPreview choices={c} frames={frames} />
        <fieldset className={s.options} disabled={video.part !== null}>
          <legend className="sr-only">{t('خيارات التصدير', 'Export options')}</legend>
          <fieldset className={s.formats}>
            <legend>{t('الصيغة', 'Format')}</legend>
            {FORMATS.map((f) => (
              <label key={f.value}>
                <input type="radio" name="export-format" className="sr-only" value={f.value} checked={c.format === f.value} onChange={() => set({ format: f.value })} />
                {t(f.name.ar, f.name.en)}
              </label>
            ))}
            <p aria-live="polite">{FORMATS.filter((f) => f.value === c.format).map((f) => t(f.about.ar, f.about.en))}</p>
          </fieldset>
          {scopes.length > 1 && (
            <Segmented showLabel label={t('ما الذي تصدّره؟', 'What to export')} value={c.scope} onChange={(scope) => set({ scope })} options={scopes} />
          )}
          {c.scope === 'frame' && (
            <label className={s.frame}>
              {t('الإطار', 'Frame')}
              <select value={c.frame} onChange={(e) => set({ frame: e.target.value })}>
                {frames.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {asks.look && (
            <>
              <Segmented
                showLabel
                label={c.format === 'html' ? t('لغة البداية', 'Language to start with') : t('لغة اللوحة', 'Language of the board')}
                value={c.tongue}
                onChange={(tongue) => set({ tongue })}
                options={TONGUES.filter((x) => asks.both || x.value !== 'both').map((x) => ({ value: x.value, label: t(x.name.ar, x.name.en) }))}
              />
              <Segmented showLabel label={t('المظهر', 'Theme')} value={c.theme} onChange={(theme) => set({ theme })} options={THEMES.map((x) => ({ value: x.value, label: t(x.name.ar, x.name.en) }))} />
            </>
          )}
          {asks.scale && (
            <Segmented showLabel label={t('الدقة', 'Resolution')} value={c.scale} onChange={(scale) => set({ scale })} options={SCALES.map((v) => ({ value: v, label: `${v}×` }))} />
          )}
          {asks.paper && (
            <Switch
              label={t('مع الورقة', 'With the paper')}
              hint={t('بدونها تكون الخلفية شفافة', 'Without it the background is transparent')}
              checked={c.paper}
              onChange={(paper) => set({ paper })}
            />
          )}
        </fieldset>
      </div>
    </Dialog>
  );
}
