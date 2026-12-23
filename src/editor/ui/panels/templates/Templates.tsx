'use client';

import { Suspense, use, useMemo, useState } from 'react';
import { Dialog, Segmented, Spinner, toast } from '@/components';
import { useEditor, useEditorApi, useEditorEnv } from '@/editor/context';
import { els } from '@/editor/store';
import type { Bi, Lang, Theme } from '@/engine/types';
import { useI18n } from '@/i18n';
import { TEMPLATES, type Template, type TemplateCategory } from '@/templates';
import { sceneImages } from '../shared/images';
import { Preview } from '../shared/Preview';
import { placeScene } from './place';
import { elsIn, sceneOf } from './scenes';
import s from './Templates.module.css';

type Filter = 'all' | TemplateCategory;

const CATEGORIES: { value: Filter; name: Bi }[] = [
  { value: 'all', name: { ar: 'الكل', en: 'All' } },
  { value: 'projects', name: { ar: 'المشاريع', en: 'Projects' } },
  { value: 'planning', name: { ar: 'التخطيط', en: 'Planning' } },
  { value: 'ideas', name: { ar: 'الأفكار', en: 'Ideas' } },
  { value: 'teaching', name: { ar: 'التعليم', en: 'Teaching' } },
];

function Picture({ template, lang, theme }: { template: Template; lang: Lang; theme: Theme }) {
  const { t } = useI18n();
  const scene = use(sceneOf(template));
  const list = useMemo(() => (scene ? elsIn(scene, lang) : []), [scene, lang]);
  if (!scene) return <span className={s.missing}>{t('لا معاينة بلا اتصال', 'No preview while offline')}</span>;
  return <Preview els={list} images={sceneImages(scene.files)} lang={lang} theme={theme} statusNames={scene.settings.statusNames} inset={14} />;
}

/** Ready boards to start from, or to add beside what is there. */
export function Templates({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const env = useEditorEnv();
  const [empty, lang, theme] = useEditor((st) => [!els(st).length, st.viewLang, st.theme] as const);
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);

  const used = CATEGORIES.filter((c) => c.value === 'all' || TEMPLATES.some((x) => x.category === c.value));
  const list = TEMPLATES.filter((x) => filter === 'all' || x.category === filter);

  const insert = async (template: Template) => {
    setBusy(template.id);
    const scene = await sceneOf(template);
    setBusy(null);
    if (!scene) return toast(t('تعذّر تحميل القالب. تحقق من الاتصال وحاول مرة أخرى.', 'The template could not be loaded. Check your connection and try again.'), { tone: 'error' });
    onClose();
    placeScene(editor, scene, template.name[lang]);
  };

  const blank = () => {
    onClose();
    if (!empty) env.newBoard?.();
  };

  return (
    <Dialog open onClose={onClose} title={t('القوالب', 'Templates')} size="l" className={s.dialog}>
      <p className={s.intro}>
        {empty
          ? t('اختر رسمًا جاهزًا وغيّر فيه ما تشاء، أو ابدأ من ورقة بيضاء.', 'Pick a ready drawing and change what you like, or begin with a blank sheet.')
          : t('يُضاف القالب بجانب ما رسمته، ولا يحل محله.', 'The template is added beside your drawing. It replaces nothing.')}
      </p>
      {used.length > 2 && (
        <div className={s.filter}>
          <Segmented
            label={t('نوع القوالب', 'Kind of template')}
            value={filter}
            onChange={setFilter}
            options={used.map((c) => ({ value: c.value, label: t(c.name.ar, c.name.en) }))}
          />
        </div>
      )}
      <ul className={s.grid}>
        {filter === 'all' && (empty || env.newBoard) && (
          <li>
            <button type="button" className={s.card} onClick={blank}>
              <span className={`${s.picture} paper`} />
              <b>{t('ابدأ لوحة فارغة', 'Start with a blank board')}</b>
              <span className={s.about}>{empty ? t('ورقة وقلم، والباقي عليك', 'Paper and a pen. The rest is yours') : t('تُفتح لوحة جديدة، وتبقى هذه كما هي', 'Opens a new board and leaves this one as it is')}</span>
            </button>
          </li>
        )}
        {list.map((template) => (
          <li key={template.id}>
            <button type="button" className={s.card} aria-busy={busy === template.id} disabled={busy !== null} onClick={() => void insert(template)}>
              <span className={s.picture}>
                <Suspense fallback={<Spinner className={s.wait} />}>
                  <Picture template={template} lang={lang} theme={theme} />
                </Suspense>
              </span>
              <b>{t(template.name.ar, template.name.en)}</b>
              <span className={s.about}>{t(template.description.ar, template.description.en)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
