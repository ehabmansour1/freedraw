'use client';

import { useState, type FormEvent } from 'react';
import { Button, Dialog, Field } from '@/components';
import { useI18n } from '@/i18n';
import { MAX_GUEST_NAME, setGuestName } from '@/sync/account';
import s from './board.module.css';

/** Asks a guest once per device how others on the board should see them. */
export function GuestName({ onChoose }: { onChoose: (name: string) => void }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const choose = (value: string) => {
    const chosen = value.trim() || t('ضيف', 'Guest');
    setGuestName(chosen);
    onChoose(chosen);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    choose(name);
  };
  return (
    <Dialog open size="s" onClose={() => choose('')} title={t('ما اسمك؟', 'What is your name?')}>
      <form className={s.form} onSubmit={submit}>
        <Field
          label={t('الاسم', 'Name')}
          hint={t('يظهر بجانب مؤشرك لمن يرسم معك.', 'People who draw with you see it next to your pointer.')}
          value={name}
          maxLength={MAX_GUEST_NAME}
          autoComplete="nickname"
          enterKeyHint="go"
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" variant={name.trim() ? 'primary' : 'plain'}>
          {name.trim() ? t('ابدأ الرسم', 'Start drawing') : t('تابع بلا اسم', 'Continue without a name')}
        </Button>
      </form>
    </Dialog>
  );
}
