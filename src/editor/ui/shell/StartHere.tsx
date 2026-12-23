'use client';

import { Button } from '@/components';
import { useI18n } from '@/i18n';
import { useEditor } from '../../context';
import { els } from '../../store';
import { CommandIcon } from './icons';
import { useCommand } from './use-command';
import s from './StartHere.module.css';

/** First words on an empty board. They give way as soon as somebody takes a tool to draw with. */
export function StartHere() {
  const { t } = useI18n();
  const empty = useEditor((st) => (st.tool === 'select' || st.tool === 'hand') && !st.editing && !els(st).length);
  const templates = useCommand('templates');
  const diagram = useCommand('diagram');
  if (!empty) return null;
  return (
    <div className={s.start}>
      <h2>{t('ارسم ما تفكر فيه', 'Draw what is on your mind')}</h2>
      <p>{t('اختر أداة وابدأ، أو انطلق من شيء جاهز.', 'Pick a tool and begin, or start from something ready.')}</p>
      <div className={s.ways}>
        <Button icon={<CommandIcon id="templates" />} onClick={templates.run}>{t('اختيار قالب', 'Choose a template')}</Button>
        <Button icon={<CommandIcon id="diagram" />} onClick={diagram.run}>{t('تحويل نص إلى مخطط', 'Turn text into a diagram')}</Button>
      </div>
    </div>
  );
}
