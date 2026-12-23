'use client';

import { KeyRound, Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button, confirmDialog, Dialog, Field, IconButton, toast } from '@/components';
import { formatDate, useI18n } from '@/i18n';
import { authClient } from '@/lib/auth-client';
import { ask } from '@/site/ask';
import { authMessage, isCancelled, type AuthFailure } from '@/site/auth-messages';
import { deviceName } from '@/site/device-name';
import { retirePasskey, usePasskeySupport } from '@/site/passkeys';
import { useLoaded } from '@/site/use-loaded';
import { useRecentSignIn } from '@/site/useRecentSignIn';
import { Section } from './Section';
import s from './account.module.css';

export function PasskeySection() {
  const { t, lang } = useI18n();
  const support = usePasskeySupport();
  const recent = useRecentSignIn();
  const { answer, reload } = useLoaded(() => ask((options) => authClient.passkey.listUserPasskeys({}, options)));
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const keys = answer?.data ?? [];

  const refuse = (failure: AuthFailure) => {
    if (!isCancelled(failure)) toast(authMessage(failure, lang), { tone: 'error' });
  };
  const nameOf = (key: { name?: string | null }) => key.name || t('مفتاح مرور', 'Passkey');

  const add = async () => {
    setBusy(true);
    const { failure } = await recent.run(() => ask((options) => authClient.passkey.addPasskey({ name: deviceName(navigator.userAgent, lang) }, options)));
    setBusy(false);
    if (failure) return refuse(failure);
    toast(t('أُضيف مفتاح المرور. ادخل به في المرة القادمة بلا كلمة مرور.', 'Passkey added. Next time you can sign in without a password.'), { tone: 'ok' });
    reload();
  };
  const remove = async (key: { id: string; name?: string | null; credentialID: string }) => {
    const sure = await confirmDialog({
      title: t(`حذف «${nameOf(key)}»؟`, `Remove “${nameOf(key)}”?`),
      text: t('لن تتمكن من الدخول بهذا المفتاح بعد حذفه.', 'You will no longer be able to sign in with this passkey.'),
      confirm: t('حذف المفتاح', 'Remove the passkey'),
      danger: true,
    });
    if (!sure) return;
    const { failure } = await ask((options) => authClient.passkey.deletePasskey({ id: key.id }, options));
    if (failure) return refuse(failure);
    toast(t('حُذف مفتاح المرور', 'Passkey removed'));
    reload();
    await retirePasskey(key.credentialID);
  };

  return (
    <Section title={t('مفاتيح المرور', 'Passkeys')}>
      <p className={s.quiet}>
        {t('ادخل ببصمتك أو وجهك أو قفل جهازك بدلًا من كلمة المرور.', 'Sign in with your fingerprint, your face or the lock of your device instead of a password.')}
      </p>
      {answer?.failure && <p className={s.error}>{authMessage(answer.failure, lang)}</p>}
      {keys.length > 0 && (
        <ul className={s.list}>
          {keys.map((key) => (
            <li key={key.id} className={s.item}>
              <KeyRound aria-hidden="true" />
              <div className={s.what}>
                <strong>{nameOf(key)}</strong>
                <span>
                  {t('أُضيف في', 'Added')} {formatDate(new Date(key.createdAt), lang)}
                  {key.backedUp && ` · ${t('متزامن بين أجهزتك', 'synced between your devices')}`}
                </span>
              </div>
              <IconButton label={t(`تغيير اسم «${nameOf(key)}»`, `Rename “${nameOf(key)}”`)} icon={<Pencil />} onClick={() => setRenaming({ id: key.id, name: nameOf(key) })} />
              <IconButton label={t(`حذف «${nameOf(key)}»`, `Remove “${nameOf(key)}”`)} icon={<Trash2 />} onClick={() => void remove(key)} />
            </li>
          ))}
        </ul>
      )}
      {support.create ? (
        <Button icon={<KeyRound />} busy={busy} onClick={() => void add()}>
          {t('إضافة مفتاح مرور', 'Add a passkey')}
        </Button>
      ) : (
        <p className={s.quiet}>{t('هذا المتصفح لا يستطيع إنشاء مفتاح مرور على هذا الجهاز.', 'This browser cannot make a passkey on this device.')}</p>
      )}
      <Dialog open={renaming !== null} onClose={() => setRenaming(null)} size="s" title={t('اسم مفتاح المرور', 'Name of the passkey')}>
        {renaming && (
          <RenameForm
            passkey={renaming}
            onDone={() => {
              setRenaming(null);
              reload();
            }}
          />
        )}
      </Dialog>
      {recent.dialog}
    </Section>
  );
}

function RenameForm({ passkey, onDone }: { passkey: { id: string; name: string }; onDone: () => void }) {
  const { t, lang } = useI18n();
  const [name, setName] = useState(passkey.name);
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    const { failure } = await ask((options) => authClient.passkey.updatePasskey({ id: passkey.id, name: name.trim() }, options));
    setBusy(false);
    setFailure(failure);
    if (!failure) onDone();
  };

  return (
    <form className={s.form} onSubmit={(e) => void save(e)}>
      <Field
        label={t('الاسم', 'Name')}
        hint={t('مثل: جوال العمل', 'Like: work phone')}
        autoFocus
        required
        maxLength={60}
        autoComplete="off"
        value={name}
        error={failure && authMessage(failure, lang)}
        onChange={(e) => setName(e.target.value)}
      />
      <Button type="submit" variant="primary" busy={busy}>
        {t('حفظ الاسم', 'Save the name')}
      </Button>
    </form>
  );
}
