'use client';

import { Bot } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, confirmDialog, LinkButton, toast } from '@/components';
import { formatAgo, formatDate, useI18n } from '@/i18n';
import { askApi } from '@/site/ask';
import { authMessage } from '@/site/auth-messages';
import { useLoaded } from '@/site/use-loaded';
import type { Connection } from '@/sync/types';
import { Section } from './Section';
import s from './account.module.css';

const ANCHOR = 'apps';

/** AI apps that may work on the boards of this account. */
export function AppsSection() {
  const { t, lang } = useI18n();
  const { answer, reload } = useLoaded(() => askApi<{ items: Connection[] }>('GET', '/api/connections'));
  const [busy, setBusy] = useState<string | null>(null);
  const place = useRef<HTMLDivElement>(null);
  const apps = answer?.data?.items ?? [];

  // The page fills in after it opened, so the browser cannot follow the link here by itself.
  const loaded = answer !== null;
  useEffect(() => {
    if (loaded && location.hash === `#${ANCHOR}`) place.current?.scrollIntoView({ block: 'center' });
  }, [loaded]);

  const nameOf = (app: Connection) => app.name || t('تطبيق بلا اسم', 'An app without a name');
  const about = (app: Connection) => [
    app.canEdit ? t('يرى ويعدّل', 'Sees and changes') : t('يرى فقط', 'Only looks'),
    ...(app.site ? [app.site] : []),
    ...(app.local ? [t('على أحد أجهزتك', 'on one of your devices')] : []),
    app.usedAt ? `${t('آخر استخدام', 'last used')} ${formatAgo(app.usedAt, lang)}` : `${t('رُبط في', 'connected')} ${formatDate(new Date(app.createdAt), lang)}`,
  ];

  const disconnect = async (app: Connection) => {
    const sure = await confirmDialog({
      title: t(`فصل «${nameOf(app)}»؟`, `Disconnect “${nameOf(app)}”?`),
      text: t('لن يصل إلى لوحاتك بعد الآن. ما رسمه يبقى، ويمكنك ربطه من جديد.', 'It will not reach your boards any more. What it drew stays, and you can connect it again.'),
      confirm: t('فصل التطبيق', 'Disconnect the app'),
      danger: true,
    });
    if (!sure) return;
    setBusy(app.id);
    const { failure } = await askApi('DELETE', '/api/connections', { id: app.id });
    setBusy(null);
    if (failure) return void toast(authMessage(failure, lang), { tone: 'error' });
    toast(t('فُصل التطبيق', 'The app is disconnected'));
    reload();
  };

  return (
    <Section title={t('المساعدات الذكية', 'AI assistants')} anchor={ANCHOR}>
      <div ref={place} className={s.quiet}>
        {t('اربط Claude أو ChatGPT أو غيرهما ليرسم على لوحاتك ويعدّلها حين تطلب منه.', 'Connect Claude, ChatGPT or another assistant, and it draws on your boards when you ask it to.')}
      </div>
      {answer?.failure && <p className={s.error}>{authMessage(answer.failure, lang)}</p>}
      {apps.length > 0 && (
        <ul className={s.list}>
          {apps.map((app) => (
            <li key={app.id} className={s.item}>
              <Bot aria-hidden="true" />
              <div className={s.what}>
                <strong>
                  <bdi>{nameOf(app)}</bdi>
                </strong>
                <span>{about(app).join(' · ')}</span>
              </div>
              <Button variant="ghost" busy={busy === app.id} onClick={() => void disconnect(app)}>
                {t('فصل', 'Disconnect')}
                <span className="sr-only"> {nameOf(app)}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <LinkButton href="/ai">{t('كيف أربط مساعدًا؟', 'How to connect one')}</LinkButton>
    </Section>
  );
}
