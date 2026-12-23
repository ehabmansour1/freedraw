'use client';

import { Fragment, useState } from 'react';
import { Dialog, Kbd } from '@/components';
import { COMMANDS, formatShortcut, offered } from '@/editor/commands';
import type { Shortcut } from '@/editor/commands/types';
import { useEditorApi, useEditorEnv } from '@/editor/context';
import { useI18n } from '@/i18n';
import { GROUPS } from '../shared/groups';
import { GESTURES } from './gestures';
import s from './Help.module.css';

/** Names of the keys that carry a word instead of a letter. */
const KEY_NAMES: Record<string, string> = {
  Escape: 'خروج', Space: 'مسافة', Enter: 'إدخال', Delete: 'حذف', Backspace: 'مسح للخلف', Tab: 'تبديل',
  ArrowUp: 'سهم لأعلى', ArrowDown: 'سهم لأسفل', ArrowLeft: 'سهم لليسار', ArrowRight: 'سهم لليمين',
};

/** Every shortcut and gesture. The list is made from the commands, so it is always complete. */
export function Help({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n();
  const editor = useEditorApi();
  const env = useEditorEnv();
  const arabic = lang === 'ar';
  // Somebody with a tablet or a phone looks for the gestures first.
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches);

  const keys = (shortcut: Shortcut) => (
    <>
      {arabic && KEY_NAMES[shortcut.code] && <small>{KEY_NAMES[shortcut.code]}</small>}
      <Kbd keys={formatShortcut(shortcut, { arabic })} />
    </>
  );

  const groups = GROUPS.map((g) => ({
    ...g,
    commands: COMMANDS.filter((c) => c.group === g.id && c.shortcuts?.length && offered(c, editor, env)),
  })).filter((g) => g.commands.length);

  const shortcuts = groups.map((g) => (
    <section key={g.id} aria-labelledby={`help-${g.id}`}>
      <h2 id={`help-${g.id}`}>{t(g.name.ar, g.name.en)}</h2>
      <dl>
        {g.commands.map((c) => (
          <div key={c.id} className={s.row}>
            <dt>{t(c.title.ar, c.title.en).replace('…', '')}</dt>
            <dd>
              {c.shortcuts?.map((shortcut, i) => (
                <Fragment key={formatShortcut(shortcut)}>
                  {i > 0 && <small>{t('أو', 'or')}</small>}
                  {keys(shortcut)}
                </Fragment>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  ));
  const gestures = GESTURES.map((g) => (
    <section key={g.id} aria-labelledby={`help-${g.id}`}>
      <h2 id={`help-${g.id}`}>{t(g.name.ar, g.name.en)}</h2>
      <dl>
        {g.items.map((item) => (
          <div key={item.how.en} className={s.gesture}>
            <dt>{t(item.what.ar, item.what.en)}</dt>
            <dd>{t(item.how.ar, item.how.en)}</dd>
          </div>
        ))}
      </dl>
    </section>
  ));

  return (
    <Dialog open onClose={onClose} title={t('المساعدة والاختصارات', 'Help and shortcuts')} size="l">
      {arabic && <p className={s.intro}>تعمل الاختصارات نفسها ولوحة المفاتيح على العربية، وبجانب كل حرف نظيره العربي على المفتاح ذاته.</p>}
      <div className={s.columns}>{touch ? [gestures, shortcuts] : [shortcuts, gestures]}</div>
    </Dialog>
  );
}
