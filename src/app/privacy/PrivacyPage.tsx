'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo, SketchBox } from '@/components';
import { formatDate, useI18n } from '@/i18n';
import { LangButton } from '@/site/LangButton';
import { usePageTitle } from '@/site/use-page-title';
import s from './privacy.module.css';

/** The day this text last changed. It describes what the code does, so both change together. */
const UPDATED = new Date('2026-12-24T12:00:00Z');

export function PrivacyPage() {
  const { t, lang } = useI18n();
  usePageTitle(t('الخصوصية', 'Privacy'));
  return (
    <div className={`paper ${s.page}`}>
      <header className={s.header}>
        <Link href="/" className={s.home}>
          <Logo size={34} />
        </Link>
        <LangButton />
      </header>

      <main className={s.sheet}>
        <h1 className={s.title}>{t('الخصوصية', 'Privacy')}</h1>
        <SketchBox status="done" seed={11} className={s.short}>
          <p>
            {t(
              'ما ترسمه ملكك. لا إعلانات ولا تتبّع ولا بيع للبيانات، وتستطيع حذف كل شيء متى شئت.',
              'What you draw is yours. No ads, no tracking, no selling of data, and you can delete everything whenever you like.',
            )}
          </p>
        </SketchBox>

        <Section title={t('إن رسمت بلا حساب', 'If you draw without an account')}>
          <p>
            {t(
              'تبقى لوحاتك في متصفحك على هذا الجهاز ولا تصل إلينا. إن محوت بيانات الموقع من المتصفح ضاعت معها، فاحفظ نسخة منها في ملف إن كانت مهمة.',
              'Your boards stay in the browser on this device and never reach us. Clearing the data of this site in your browser deletes them too, so export the ones that matter to a file.',
            )}
          </p>
        </Section>

        <Section title={t('إن أنشأت حسابًا', 'If you create an account')}>
          <p>{t('نحفظ على الخادم ما يلزم لتعمل لوحاتك على كل أجهزتك:', 'We keep on the server what it takes to have your boards on all your devices:')}</p>
          <ul>
            <li>
              {t(
                'بريدك واسمك. كلمة المرور ورمز الاسترداد لا نحفظهما كما هما، بل بصمة مشفّرة لا يمكن قراءتهما منها. إن دخلت بحساب Google وصلنا منه اسمك وبريدك.',
                'Your email and name. Your password and recovery code are stored only as hashes that cannot be turned back. If you sign in with Google, it gives us your name and email.',
              )}
            </li>
            <li>
              {t(
                'لوحاتك وصورها ونسخها السابقة. ما تمسحه من لوحة قد يبقى في نسخها السابقة إلى أن تحذف اللوحة نفسها.',
                'Your boards, their pictures and their earlier versions. Something you erase may remain in an earlier version until you delete the board itself.',
              )}
            </li>
            <li>
              {t(
                'مع كل جلسة دخول: عنوان الشبكة ونوع المتصفح، لحماية حسابك. تُحذف الجلسة عند تسجيل الخروج، وتنتهي وحدها بعد 60 يومًا بلا استخدام.',
                'With each sign-in: the network address and the browser, to protect your account. Signing out deletes them, and a session ends by itself after 60 days without use.',
              )}
            </li>
          </ul>
        </Section>

        <Section title={t('إن شاركت لوحة', 'If you share a board')}>
          <p>
            {t(
              'كل من لديه الرابط يستطيع فتح اللوحة، والتعديل عليها إن سمحت بذلك، من غير حساب. يرى اسمك، أو أول بريدك إن لم تكتب اسمًا، وصورة مصغّرة من اللوحة، ويستطيع تمرير الرابط إلى غيره. أوقف المشاركة فيتوقف الرابط فورًا، لكن من نسخ شيئًا قبل ذلك تبقى نسخته لديه.',
              'Anyone who has the link can open the board without an account, and edit it if you allowed that. They see your name, or the first part of your email if you gave none, and a small picture of the board, and can pass the link on. Stop sharing and the link stops working at once, but copies made before that stay with whoever made them.',
            )}
          </p>
          <p>
            {t(
              'من يعدّلون اللوحة معك في الوقت نفسه يرون اسمك ومكان مؤشرك.',
              'People who edit the board at the same time as you see your name and your pointer.',
            )}
          </p>
        </Section>

        <Section title={t('إن ربطت تطبيق ذكاء اصطناعي', 'If you connect an AI app')}>
          <p>
            {t(
              'لا يصل أي تطبيق إلى لوحاتك قبل أن تسمح له بنفسك. بعدها يقرأ لوحاتك أنت، ويعدّلها إن سمحت بذلك. ما يقرؤه يذهب إلى الشركة التي تشغّله وتسري عليه شروطها، فلا تربط إلا ما تثق به. لا نعطيه بريدك ولا كلمة مرورك.',
              'No app reaches your boards before you allow it yourself. After that it can read your own boards, and change them if you allowed that. What it reads goes to the company that runs it, under the terms of that company, so only connect what you trust. We do not give it your email or your password.',
            )}
          </p>
          <p>
            {t(
              'نحفظ اسم التطبيق وما سمحت به ومتى استُخدم آخر مرة. تفصله من صفحة الحساب فيتوقف فورًا، ومعه الروابط المؤقتة التي أخذها لتنزيل الملفات. ولا نرسل نحن لوحاتك إلى أي ذكاء اصطناعي.',
              'We keep the name of the app, what you allowed and when it was last used. Disconnect it on the account page and it stops at once, along with the temporary links it got for downloading files. We ourselves send your boards to no AI.',
            )}
          </p>
        </Section>

        <Section title={t('أين تُحفظ بياناتك', 'Where your data is')}>
          <p>
            {t(
              'الموقع مستضاف لدى Vercel، وقاعدة البيانات لدى Turso، ورسائل استعادة كلمة المرور يرسلها Resend. تعالج هذه الشركات البيانات لتشغيل الخدمة فقط، وقد تسجّل عناوين الشبكة لأغراض الحماية. لا تحمّل صفحاتنا شيئًا من مواقع أخرى، حتى الخطوط.',
              'The site is hosted by Vercel, the database by Turso, and password mail is sent by Resend. These companies handle the data only to run the service, and may log network addresses for security. Our pages load nothing from other sites, not even fonts.',
            )}
          </p>
          <p>
            {t(
              'تُنقل بياناتك مشفّرة، لكن اللوحات ليست مشفّرة من طرف إلى طرف: يقرأ الخادم نصوصها ليتيح لك البحث فيها. فلا تكتب في لوحة كلمة مرور أو سرًّا لا تريد أن يوجد خارج جهازك.',
              'Your data travels encrypted, but boards are not end-to-end encrypted: the server reads their text so that you can search it. Do not write passwords on a board, or secrets that must not leave your device.',
            )}
          </p>
          <p>
            {t(
              'نستخدم ملفات تعريف الارتباط لإبقائك داخل حسابك فقط، ويحفظ متصفحك اللغة والمظهر ونسخة من لوحاتك لتعمل بلا إنترنت.',
              'Cookies are used only to keep you signed in. Your browser keeps the language, the theme and a copy of your boards so that they work offline.',
            )}
          </p>
        </Section>

        <Section title={t('كيف تحذف كل شيء', 'How to delete everything')}>
          <ul>
            <li>
              {t(
                'لوحة واحدة: انقلها إلى سلة المهملات، ثم احذفها منها نهائيًا.',
                'One board: move it to the trash, then delete it from there for good.',
              )}
            </li>
            <li>
              {t('حسابك كله: من ', 'Your whole account: on the ')}
              <Link href="/account">{t('صفحة الحساب', 'account page')}</Link>
              {t(
                ' اختر حذف الحساب. تُحذف معه لوحاتك وصورها ونسخها وروابطها حالًا. وقد تبقى نسخة احتياطية لدى مزوّد قاعدة البيانات مدة قصيرة.',
                ' choose to delete it. Your boards, their pictures, versions and links are deleted with it, at once. A backup may remain with the database provider for a short time.',
              )}
            </li>
            <li>
              {t(
                'ما على هذا الجهاز: امحُ بيانات الموقع من إعدادات المتصفح.',
                'What is on this device: clear the data of this site in the settings of your browser.',
              )}
            </li>
          </ul>
        </Section>

        <p className={s.updated}>
          {t('آخر تحديث: ', 'Last updated: ')}
          <time dateTime="2026-12-24">{formatDate(UPDATED, lang)}</time>
        </p>
      </main>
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
