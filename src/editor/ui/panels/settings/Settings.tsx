'use client';

import { Dialog, Switch } from '@/components';
import { useEditor, useEditorApi } from '@/editor/context';
import { usePenMode } from '@/editor/pointer/pen-mode';
import { useI18n } from '@/i18n';
import { PaperPicker } from './PaperPicker';
import { StatusNames } from './StatusNames';
import s from './Settings.module.css';

/** Settings of this board, and two habits of the person who draws on it. */
export function Settings({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const penMode = usePenMode();
  const [baseLang, snap] = useEditor((st) => [st.settings.baseLang, st.snap] as const);
  const arabic = baseLang === 'ar';

  return (
    <Dialog open onClose={onClose} title={t('إعدادات اللوحة', 'Board settings')} className={s.dialog}>
      <div className={s.body}>
        <PaperPicker />
        <StatusNames />
        <section>
          <h2 className={s.title}>{t('لغة اللوحة', 'Language of the board')}</h2>
          <p className={s.hint}>
            {arabic
              ? t(
                  'رُسمت هذه اللوحة بالعربية، من اليمين إلى اليسار. عند عرضها بالإنجليزية ينعكس ترتيبها وحده، ويبقى الأصل كما هو.',
                  'This board was drawn in Arabic, from right to left. Shown in English, its layout mirrors by itself and the original stays as it is.',
                )
              : t(
                  'رُسمت هذه اللوحة بالإنجليزية، من اليسار إلى اليمين. عند عرضها بالعربية ينعكس ترتيبها وحده، ويبقى الأصل كما هو.',
                  'This board was drawn in English, from left to right. Shown in Arabic, its layout mirrors by itself and the original stays as it is.',
                )}
          </p>
        </section>
        <section>
          <h2 className={s.title}>{t('الرسم على هذا الجهاز', 'Drawing on this device')}</h2>
          <Switch
            label={t('المحاذاة التلقائية', 'Snap while drawing')}
            hint={t('تنجذب العناصر إلى حواف جيرانها ومنتصفها', 'Elements line up with the edges and middles of their neighbours')}
            checked={snap}
            onChange={(on) => editor.getState().set({ snap: on })}
          />
          <Switch
            label={t('وضع القلم', 'Pen mode')}
            hint={t('القلم يرسم، والإصبع يحرّك اللوحة، وراحة اليد لا تترك أثرًا', 'The pen draws, a finger moves the board and a resting palm leaves no trace')}
            checked={penMode.on}
            onChange={penMode.set}
          />
        </section>
      </div>
    </Dialog>
  );
}
