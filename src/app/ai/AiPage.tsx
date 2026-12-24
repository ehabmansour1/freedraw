'use client';

import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CopyButton, LinkButton } from '@/components';
import { useI18n } from '@/i18n';
import { Footer } from '@/site/Footer';
import { Header } from '@/site/Header';
import { usePageTitle } from '@/site/use-page-title';
import { EXAMPLES, guidesFor, type AiAppGuide } from './apps';
import s from './ai.module.css';

/** How to let an AI app work on one's boards. */
export function AiPage({ url }: { url: string }) {
  const { t, lang } = useI18n();
  usePageTitle(t('اربط مساعدك الذكي', 'Connect your AI assistant'));
  return (
    <div className={`paper ${s.page}`}>
      <Header />
      <main className={s.sheet}>
        <h1 className={s.title}>{t('اربط مساعدك الذكي بلوحاتك', 'Connect your AI assistant to your boards')}</h1>
        <p className={s.lead}>
          {t(
            'اطلب من Claude أو ChatGPT أو غيرهما أن يرسم لك، فيعمل على لوحاتك هنا: ينشئها ويقرؤها ويعدّلها ويرتّبها ويشاركها. وتراه يرسم إن كانت اللوحة مفتوحة أمامك.',
            'Ask Claude, ChatGPT or another assistant to draw for you, and it works on your boards here: it creates them, reads them, changes, tidies and shares them. If the board is open in front of you, you see it draw.',
          )}
        </p>

        <Section title={t('العنوان', 'The address')}>
          <div className={s.copy}>
            <input className={s.url} readOnly dir="ltr" value={url} aria-label={t('عنوان الربط', 'Address for connecting')} onFocus={(e) => e.target.select()} />
            <CopyButton primary text={url} label={t('انسخ العنوان', 'Copy the address')} />
          </div>
        </Section>

        <Section title={t('اختر تطبيقك', 'Choose your app')}>
          <div className={s.apps}>
            {guidesFor(url).map((app, i) => (
              // One group: opening an app closes the one before. The text stays findable with Ctrl+F while it is closed.
              <details key={app.id} name="ai-app" className={s.app} open={i === 0}>
                <summary>{app.name || t('تطبيق آخر', 'Another app')}</summary>
                <Guide app={app} />
              </details>
            ))}
          </div>
        </Section>

        <Section title={t('ثم قل له مثلًا', 'Then say, for example')}>
          <ul className={s.examples}>
            {EXAMPLES.map((example) => (
              <li key={example.en}>{example[lang]}</li>
            ))}
          </ul>
        </Section>

        <Section title={t('وهو يعمل', 'While it works')}>
          <ul className={s.facts}>
            <li>
              {t(
                'افتح اللوحة، فيظهر عليها باسمه كأي شخص آخر. اضغط اسمه في الأعلى فتنتقل شاشتك إلى حيث يرسم أو يشير. يصل ما يفعله خلال ثوانٍ.',
                'Open the board and it appears there by name, like another person. Press its name at the top and your view goes where it draws or points. What it does arrives within seconds.',
              )}
            </li>
            <li>
              {t(
                'اطلب منه رابطًا جاهزًا للعرض أو لتسجيل فيديو من الرسم. تبدأ أنت بضغطة، ويقلّب هو الشرائح إن أردت.',
                'Ask it for a link that is ready to present, or to save the drawing as a video. You start it with one click, and it turns the slides if you like.',
              )}
            </li>
            <li>{t('في التطبيقات التي تعرض نوافذ تفاعلية، تظهر اللوحة داخل المحادثة نفسها.', 'Apps that can show interactive views show the board inside the chat itself.')}</li>
          </ul>
        </Section>

        <Section title={t('ما الذي يصل إليه؟', 'What can it reach?')}>
          <ul className={s.facts}>
            <li>{t('لوحاتك أنت فقط، بعد أن تسمح له. ويمكنك أن تسمح له بالقراءة دون التعديل.', 'Only your own boards, once you allow it. You can let it look without making changes.')}</li>
            <li>
              {t(
                'لا يستطيع حذف لوحة نهائيًا، ولا يصل إلى كلمة مرورك أو مفاتيحك. ما ينقله إلى سلة المهملات تسترجعه أنت.',
                'It cannot delete a board for good, and never reaches your password or passkeys. What it moves to the trash you can restore.',
              )}
            </li>
            <li>{t('قبل أن يغيّر ما رسمته أنت تُحفظ نسخة من اللوحة في سجلّها، فتعود إليها متى شئت.', 'Before it changes what you drew, the board as it was is kept in its history, so you can go back at any time.')}</li>
            <li>{t('ما يقرؤه يصل إلى الشركة التي تشغّل التطبيق، وتسري عليه شروطها.', 'What it reads goes to the company that runs the app, under the terms of that company.')}</li>
            <li>
              {t('تفصله في أي لحظة من ', 'Disconnect it at any moment on ')}
              <Link href="/account#apps">{t('صفحة حسابك', 'your account page')}</Link>
              .
            </li>
          </ul>
        </Section>
      </main>
      <Footer />
    </div>
  );
}

function Guide({ app }: { app: AiAppGuide }) {
  const { t, lang } = useI18n();
  return (
    <div className={s.guide}>
      {app.link && (
        <LinkButton variant="primary" icon={<ExternalLink />} href={app.link.href} {...(app.link.href.startsWith('https:') && { target: '_blank', rel: 'noreferrer' })}>
          {app.link.label[lang]}
        </LinkButton>
      )}
      {app.code && (
        <div className={s.command}>
          <pre dir="ltr">
            <code>{app.code.text}</code>
          </pre>
          <CopyButton text={app.code.text} label={app.code.label[lang]} name={t(`لتطبيق ${app.name}`, `for ${app.name}`)} />
        </div>
      )}
      <ol>
        {app.steps.map((step) => (
          <li key={step.en}>{step[lang]}</li>
        ))}
      </ol>
      {app.note && <p className={s.note}>{app.note[lang]}</p>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={s.section}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
