'use client';

import { useState } from 'react';
import { Button, Dialog, Field, Segmented } from '@/components';
import { bi, STATUS, STATUS_KEYS } from '@/engine/theme';
import type { Badge, ShapeEl, StatusKey } from '@/engine/types';
import { useI18n } from '@/i18n';
import { useEditor, useEditorApi } from '../../context';
import { selected } from '../../store';
import { FillSample } from './samples';
import { useShell } from './state';
import s from './Dialogs.module.css';

/** Small dialogs about the selection: its link and its badge. */
export function ShellDialogs() {
  const { t } = useI18n();
  const dialog = useShell((st) => st.dialog);
  const shape = useEditor((st) => selected(st).find((el) => el.type === 'shape'));
  const close = () => useShell.setState({ dialog: null });
  return (
    <>
      <Dialog open={dialog === 'link'} onClose={close} title={t('رابط العنصر', 'Link of the element')} size="s">
        <LinkForm close={close} />
      </Dialog>
      <Dialog open={dialog === 'badge' && !!shape} onClose={close} title={t('شارة الحالة', 'Status badge')} size="s">
        {shape?.type === 'shape' && <BadgeForm shape={shape} close={close} />}
      </Dialog>
    </>
  );
}

const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Makes an address out of what people type. Anything that is not a web page or a mailbox is refused. */
export function linkFrom(text: string): string | null {
  const raw = text.trim();
  if (!raw) return null;
  const full = MAIL.test(raw) ? `mailto:${raw}` : /^[a-z][a-z\d+.-]*:(?!\d)/i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(full);
    if (url.protocol === 'mailto:') return url.href;
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}

function LinkForm({ close }: { close: () => void }) {
  const { t } = useI18n();
  const editor = useEditorApi();
  const old = useEditor((st) => selected(st).find((el) => el.link)?.link ?? '');
  const [value, setValue] = useState(old);
  const [tried, setTried] = useState(false);
  const link = linkFrom(value);

  const save = (next: string | null) => {
    const st = editor.getState();
    st.patch(st.selection, (el) => (el.link === next || el.locked ? null : { link: next }));
    close();
  };

  return (
    <form
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        if (link) save(link);
        else setTried(true);
      }}
    >
      <Field
        autoFocus
        label={t('عنوان الصفحة أو البريد', 'Web address or e-mail')}
        type="text"
        dir="ltr"
        inputMode="url"
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        maxLength={2000}
        value={value}
        error={tried && !link ? t('اكتب عنوانًا كاملًا، مثل example.com', 'Type a whole address, like example.com') : null}
        onChange={(e) => setValue(e.target.value)}
      />
      <div className={s.actions}>
        {old && <Button onClick={() => save(null)}>{t('إزالة الرابط', 'Remove the link')}</Button>}
        <Button type="submit" variant="primary">{t('حفظ الرابط', 'Save the link')}</Button>
      </div>
    </form>
  );
}

const NEW: Badge = { status: 'progress', text: bi(), pos: 'te' };

function BadgeForm({ shape, close }: { shape: ShapeEl; close: () => void }) {
  const { t, lang } = useI18n();
  const editor = useEditorApi();
  const { names, board } = useEditor((st) => ({ names: st.settings.statusNames, board: st.viewLang }));
  const [badge, setBadge] = useState(shape.badge ?? NEW);
  const nameOf = (key: StatusKey, l = lang) => (names[key] ?? STATUS[key].name)[l] || STATUS[key].name[l];

  const save = (next: Badge | null) => {
    editor.getState().patch([shape.id], { badge: next });
    close();
  };

  return (
    <form
      className={s.form}
      onSubmit={(e) => {
        e.preventDefault();
        save(badge);
      }}
    >
      <fieldset className={s.statuses}>
        <legend>{t('اللون والحالة', 'Colour and status')}</legend>
        {STATUS_KEYS.map((key) => (
          <label key={key}>
            <input type="radio" name="badge" className="sr-only" checked={badge.status === key} onChange={() => setBadge({ ...badge, status: key })} />
            <FillSample status={key} />
            {nameOf(key)}
          </label>
        ))}
      </fieldset>
      <Field
        autoFocus
        label={board === 'ar' ? t('نص الشارة بالعربية', 'Text of the badge in Arabic') : t('نص الشارة بالإنجليزية', 'Text of the badge in English')}
        hint={t('اتركه فارغًا ليظهر اسم الحالة.', 'Leave it empty to show the name of the status.')}
        placeholder={nameOf(badge.status, board)}
        maxLength={120}
        value={badge.text[board]}
        onChange={(e) => setBadge({ ...badge, text: { ...badge.text, [board]: e.target.value } })}
      />
      <Segmented
        showLabel
        label={t('المكان', 'Place')}
        value={badge.pos}
        options={[
          { value: 'te', label: t('أعلى النهاية', 'Top, at the end') },
          { value: 'bs', label: t('أسفل البداية', 'Bottom, at the start') },
        ]}
        onChange={(pos) => setBadge({ ...badge, pos })}
      />
      <div className={s.actions}>
        {shape.badge && <Button onClick={() => save(null)}>{t('إزالة الشارة', 'Remove the badge')}</Button>}
        <Button type="submit" variant="primary">{t('حفظ الشارة', 'Save the badge')}</Button>
      </div>
    </form>
  );
}
