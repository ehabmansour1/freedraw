'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';
import { Suspense, use, useMemo } from 'react';
import { cx } from '@/components/cx';
import { sceneImages } from '@/editor/ui/panels/shared/images';
import { Preview } from '@/editor/ui/panels/shared/Preview';
import { elsIn, sceneOf } from '@/editor/ui/panels/templates/scenes';
import { pick } from '@/engine/theme';
import { useI18n } from '@/i18n';
import { useTheme } from '@/lib/theme';
import { TEMPLATES, type Template } from '@/templates';
import { useMounted } from './use-mounted';
import s from './TemplateStrip.module.css';

const templatePath = (id: string) => `/new?template=${encodeURIComponent(id)}`;

/** Ways to begin in one row that scrolls sideways: a blank sheet, then the ready drawings. The home page shows only those, larger. */
export function TemplateStrip({ large }: { large?: boolean }) {
  const { t, lang } = useI18n();
  return (
    <ul className={cx(s.strip, large && s.large)} aria-label={t('ابدأ لوحة جديدة', 'Start a new board')}>
      {!large && (
        <li>
          <Link href="/new" prefetch={false} className={s.start}>
            <span className={`paper ${s.sheet} ${s.blank}`}>
              <Plus aria-hidden="true" />
            </span>
            {t('لوحة فارغة', 'Blank board')}
          </Link>
        </li>
      )}
      {TEMPLATES.map((template) => (
        <li key={template.id}>
          <Link href={templatePath(template.id)} prefetch={false} className={s.start}>
            <span className={s.sheet}>
              <TemplatePicture template={template} />
            </span>
            {pick(template.name, lang)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** What a template looks like, drawn by the engine when its content has been loaded. */
function TemplatePicture({ template }: { template: Template }) {
  // Never on the server: it has no fonts to measure with.
  if (!useMounted()) return null;
  return (
    <Suspense>
      <Picture template={template} />
    </Suspense>
  );
}

function Picture({ template }: { template: Template }) {
  const { lang } = useI18n();
  const { theme } = useTheme();
  const scene = use(sceneOf(template));
  const els = useMemo(() => (scene ? elsIn(scene, lang) : []), [scene, lang]);
  // Offline and never loaded before: the sheet stays blank, its name still says what it is.
  return scene && <Preview els={els} images={sceneImages(scene.files)} lang={lang} theme={theme} statusNames={scene.settings.statusNames} inset={8} />;
}
