'use client';

import { useMemo } from 'react';
import { useEditorApi } from '@/editor/context';
import { elBox } from '@/engine/geometry';
import { useI18n } from '@/i18n';
import { boardImages } from '../shared/images';
import { Preview } from '../shared/Preview';
import { languagesOf, partOf, seenIn, type Choices } from './options';
import s from './Export.module.css';

/** What the file will look like, in every language it is made in. */
export function ExportPreview({ choices: c, frames }: { choices: Choices; frames: { id: string; name: string }[] }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const { scope, frame, tongue, theme, paper, format } = c;

  const views = useMemo(() => {
    const scene = partOf(editor, { scope, frame } as Choices);
    return languagesOf(tongue).map((lang) => ({ lang, scene, els: seenIn(scene, lang) }));
  }, [editor, scope, frame, tongue]);

  const paperOf = (own: Parameters<typeof Preview>[0]['paper']) => (paper || (format !== 'png' && format !== 'svg') ? own : null);

  return (
    <div className={s.preview} data-count={views.length} dir={views.length > 1 ? 'rtl' : undefined}>
      {views.map(({ lang, scene, els }) => {
        const look = { els, images: boardImages(editor), lang, theme, statusNames: scene.settings.statusNames, paper: paperOf(scene.settings.paper) };
        const name = lang === 'ar' ? t('معاينة بالعربية', 'Preview in Arabic') : t('معاينة بالإنجليزية', 'Preview in English');
        if (scope !== 'pages')
          return (
            <div key={lang} className={s.sheet} data-theme={theme} data-clear={look.paper === null || undefined}>
              <Preview {...look} inset={20} label={name} />
            </div>
          );
        return (
          <ol key={lang} className={s.pages} aria-label={name} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
            {frames.map((f) => {
              const el = els.find((e) => e.id === f.id);
              return (
                <li key={f.id}>
                  <span className={s.page}>{el && <Preview {...look} box={elBox(el)} inset={5} />}</span>
                  <bdi>{f.name}</bdi>
                </li>
              );
            })}
          </ol>
        );
      })}
    </div>
  );
}
