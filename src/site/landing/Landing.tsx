'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { LinkButton } from '@/components/Button';
import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { Footer } from '@/site/Footer';
import { Header } from '@/site/Header';
import { usePageTitle } from '@/site/use-page-title';
import { useAccount } from '@/sync/account';
import { Near } from './Near';
import s from './Landing.module.css';

/* The words come with the page. Everything drawn needs the engine and follows. */
const HeroBoard = dynamic(() => import('./HeroBoard').then((m) => m.HeroBoard), { ssr: false });
const Mirror = dynamic(() => import('./Mirror').then((m) => m.Mirror), { ssr: false });
const ShapePad = dynamic(() => import('./Practice').then((m) => m.ShapePad), { ssr: false });
const ReedPad = dynamic(() => import('./Practice').then((m) => m.ReedPad), { ssr: false });
const Statuses = dynamic(() => import('./Statuses').then((m) => m.Statuses), { ssr: false });
const Sharing = dynamic(() => import('./Sharing').then((m) => m.Sharing), { ssr: false });
const Assistant = dynamic(() => import('./Assistant').then((m) => m.Assistant), { ssr: false });
const TemplateStrip = dynamic(() => import('@/site/TemplateStrip').then((m) => m.TemplateStrip), { ssr: false });

/** The home page, the same in both languages: a sheet of paper one can draw on, then what else the paper can do. */
export function Landing({ title }: { title: Record<Lang, string> }) {
  const { t, lang } = useI18n();
  usePageTitle(title[lang], { whole: true });
  const { account } = useAccount();
  return (
    <div className={`paper ${s.page}`}>
      <Header home />
      <main>
        <section className={s.hero}>
          <div className={s.pitch}>
            <h1>{t('سبورة عربية بخط اليد', 'A hand-drawn board that speaks Arabic')}</h1>
            <p>
              {t(
                'ارسم مخططاتك وخرائط عملك وملاحظاتك على ورق منقّط، بالعربية من اليمين إلى اليسار، ثم شاركها برابط.',
                'Sketch processes, maps and notes on dotted paper, in Arabic and in English, and share them with a link.',
              )}
            </p>
            <div className={s.start}>
              <LinkButton href="/new" prefetch={false} variant="primary" size="l">
                {t('ابدأ الرسم', 'Start drawing')}
              </LinkButton>
              {account ? (
                <LinkButton href="/boards" prefetch={false} size="l">
                  {t('لوحاتي', 'My boards')}
                </LinkButton>
              ) : (
                <LinkButton href="/login" prefetch={false} size="l">
                  {t('سجّل دخولك', 'Sign in')}
                </LinkButton>
              )}
            </div>
            <p className={s.free}>{t('مجانية ومفتوحة المصدر، ولا تحتاج حسابًا.', 'Free and open source. No account needed.')}</p>
          </div>
          <div className={s.sheet}>
            <HeroBoard />
          </div>
        </section>

        <section className={s.split}>
          <Words title={t('لوحة واحدة بلغتين', 'One board, two languages')}>
            {t(
              'اكتب النص بالعربية والإنجليزية، ثم بدّل لغة اللوحة. تنقلب كلها: الأشكال والأسهم واتجاه القراءة.',
              'Write each text in Arabic and in English, then switch the board. All of it turns around: shapes, arrows and the direction you read.',
            )}
          </Words>
          <Near className={s.mirror}>
            <Mirror />
          </Near>
        </section>

        <section className={s.hands}>
          <div className={s.shapes}>
            <Words title={t('ارسم وتوقف، يعتدل الشكل', 'Draw, rest, and it straightens')}>
              {t('ارسم دائرة أو مربعًا أو سهمًا، وأبقِ القلم مكانه نصف ثانية.', 'Draw a circle, a square or an arrow, and keep the pen still for half a second.')}
            </Words>
            <Near className={s.shapePad}>
              <ShapePad />
            </Near>
          </div>
          <div className={s.reed}>
            <Words title={t('قلم قصبة للخط العربي', 'A reed pen for Arabic letters')}>
              {t('رأس مشطوف يغلظ ويرقّ مع اتجاه يدك، على ورق مسطّر للحروف. اكتب تحت الكلمة وقارن.', 'A slanted nib, thick and thin with the direction of your hand, on paper ruled for letters. Write under the word and compare.')}
            </Words>
            <Near className={s.reedPad}>
              <ReedPad />
            </Near>
          </div>
        </section>

        <section className={s.lanes}>
          <Words title={t('المخطط يقول أين وصلتم', 'The diagram says where you are')}>
            {t('مسار لكل فريق، وحالة لكل خطوة بلون القلم. اضغط أي خطوة لتغيّر حالتها.', 'A lane for each team and a pencil colour for each status. Press any step to change its status.')}
          </Words>
          <Near className={s.stage}>
            <Statuses />
          </Near>
        </section>

        <section className={s.plain}>
          <h2>{t('ثم تصل إلى الجميع', 'Then it reaches everyone')}</h2>
          <Near className={s.sharing}>
            <Sharing />
          </Near>
        </section>

        <section className={s.split}>
          <Words
            title={t('قلها، ويرسمها مساعدك الذكي', 'Say it, and your AI assistant draws it')}
            action={
              <LinkButton href="/ai" prefetch={false}>
                {t('اربط مساعدك', 'Connect your assistant')}
              </LinkButton>
            }
          >
            {t(
              'اربط Claude أو ChatGPT بلوحاتك مرة واحدة، ثم اطلب منه أن يرسم أو يعدّل أو يرتّب. تراه يعمل على لوحتك المفتوحة، وتبقى اللوحة كما كانت في سجلّ النسخ.',
              'Connect Claude or ChatGPT to your boards once, then ask it to draw, change or tidy. You see it work on your open board, and the board as it was stays in the version history.',
            )}
          </Words>
          <Near className={s.assistant}>
            <Assistant />
          </Near>
        </section>

        <section className={s.plain}>
          <h2>{t('أو ابدأ من رسم جاهز', 'Or begin with a ready drawing')}</h2>
          <Near className={s.templates}>
            <TemplateStrip large />
          </Near>
        </section>

        <section className={s.last}>
          <h2>{t('الورقة جاهزة', 'The paper is ready')}</h2>
          <LinkButton href="/new" prefetch={false} variant="primary" size="l">
            {t('ابدأ الرسم', 'Start drawing')}
          </LinkButton>
        </section>
      </main>
      <Footer />
    </div>
  );
}

function Words({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={s.words}>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
