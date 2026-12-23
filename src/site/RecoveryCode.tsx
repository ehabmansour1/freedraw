'use client';

import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';
import { Button, confirmDialog, Dialog, SketchBox, toast } from '@/components';
import { useI18n } from '@/i18n';
import s from './RecoveryCode.module.css';

export interface RecoveryCodeProps {
  /** The code to show, or null while there is nothing to show. */
  code: string | null;
  email: string;
  onDone: () => void;
}

/** Shows a new recovery code, once. Leaving without having saved it asks first. */
export function RecoveryCode({ code, email, onDone }: RecoveryCodeProps) {
  const { t } = useI18n();
  const [saved, setSaved] = useState(false);

  const finish = () => {
    setSaved(false);
    onDone();
  };
  const leave = async () => {
    const sure =
      saved ||
      (await confirmDialog({
        title: t('هل حفظت الرمز؟', 'Did you save the code?'),
        text: t('لن نتمكن من عرضه مرة أخرى. يمكنك إنشاء رمز جديد متى أردت من صفحة حسابك.', 'It cannot be shown again. You can make a new one at any time on your account page.'),
        confirm: t('حفظته', 'I saved it'),
        cancel: t('العودة إلى الرمز', 'Back to the code'),
      }));
    if (sure) finish();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code!);
      setSaved(true);
      toast(t('نُسخ الرمز', 'Code copied'), { tone: 'ok' });
    } catch {
      toast(t('لم يسمح المتصفح بالنسخ. حدّد الرمز وانسخه بنفسك.', 'The browser did not allow copying. Select the code and copy it yourself.'), { tone: 'error' });
    }
  };
  const download = () => {
    const text = [
      t('رمز استرداد حسابك في رسم حُر', 'Recovery code of your freedraw account'),
      email,
      '',
      code,
      '',
      t('استخدمه من صفحة «نسيت كلمة المرور»:', 'Use it on the “Forgot your password” page:'),
      `${location.origin}/login?mode=recover`,
    ].join('\r\n');
    // The mark at the start tells Notepad that this is UTF-8.
    const url = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/plain;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: 'freedraw-recovery-code.txt' });
    link.click();
    // Some browsers start reading the file only after this turn.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setSaved(true);
  };

  return (
    <Dialog
      open={code !== null}
      onClose={() => void leave()}
      size="s"
      title={t('رمز الاسترداد', 'Recovery code')}
      footer={
        <Button variant="primary" icon={<Check />} onClick={finish}>
          {t('حفظت الرمز', 'I saved the code')}
        </Button>
      }
    >
      <div className={s.sheet}>
        <p>
          {t(
            'إن نسيت كلمة المرور فهذا الرمز يعيدك إلى حسابك. احفظه في مكان آمن، فلن نعرضه مرة أخرى.',
            'If you forget your password, this code brings you back in. Keep it somewhere safe: it will not be shown again.',
          )}
        </p>
        <SketchBox fill="#ffec99" fillStyle="solid" seed={11}>
          <div className={s.code} dir="ltr">
            {code}
          </div>
        </SketchBox>
        <div className={s.actions}>
          <Button icon={<Copy />} onClick={() => void copy()}>
            {t('نسخ الرمز', 'Copy the code')}
          </Button>
          <Button icon={<Download />} onClick={download}>
            {t('تنزيله كملف', 'Download file')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
