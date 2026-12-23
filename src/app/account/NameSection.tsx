'use client';

import { useState, type FormEvent } from 'react';
import { Button, Field, toast } from '@/components';
import { useI18n } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { ask } from '@/site/ask';
import { authMessage } from '@/site/auth-messages';
import { Section } from './Section';
import s from './account.module.css';

export function NameSection({ name: saved }: { name: string }) {
  const { t, lang } = useI18n();
  const [name, setName] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const next = name.trim();
    if (!next) return setProblem(t('اكتب اسمًا يعرفك به من يرى لوحاتك.', 'Enter a name people who see your boards will know.'));
    setBusy(true);
    const { failure } = await ask((options) => authClient.updateUser({ name: next }, options));
    setBusy(false);
    if (failure) toast(authMessage(failure, lang), { tone: 'error' });
    else toast(t('حُفظ الاسم', 'Name saved'), { tone: 'ok' });
  };

  return (
    <Section title={t('الاسم', 'Name')}>
      <form className={s.form} onSubmit={(e) => void save(e)}>
        <Field
          label={t('الاسم الظاهر', 'Display name')}
          hint={t('يظهر بجانب مؤشرك في اللوحات المشتركة', 'Shown next to your cursor on shared boards')}
          name="name"
          autoComplete="name"
          maxLength={80}
          value={name}
          error={problem}
          onChange={(e) => {
            setName(e.target.value);
            setProblem(null);
          }}
        />
        <div className={s.row}>
          <Button type="submit" busy={busy} disabled={name.trim() === saved}>
            {t('حفظ الاسم', 'Save the name')}
          </Button>
        </div>
      </form>
    </Section>
  );
}
