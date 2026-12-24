'use client';

import { Check, Copy, RefreshCw, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, confirmDialog, Dialog, LinkButton, Segmented, Spinner, Tabs, toast } from '@/components';
import type { Lang } from '@/engine/types';
import { useI18n } from '@/i18n';
import { loginPath } from '@/site/next-path';
import { useAccount } from '@/sync/account';
import type { Refusal } from '@/sync/api';
import { changeShare, knownShare, readShare, type Share } from '@/sync/server-side';
import type { ShareMode } from '@/sync/types';
import { bringBoard } from './guest-boards';
import { linkIn } from './link-lang';
import { qrCode, qrPath } from './qr';
import { refusalText } from './refusal';
import s from './share.module.css';

export interface ShareDialogProps {
  /** A BoardItem fits. Without a token the dialog asks for it. */
  board: { id: string; title: string; place: 'device' | 'account'; shareMode: ShareMode; shareToken?: string | null };
  onClose: () => void;
  /** Sends the board first, so that the link opens what is on the screen. */
  prepare?: () => Promise<void>;
  /** Opens the sign-in form here instead of on its own page. */
  signIn?: () => void;
  /** The link opens something else now. */
  onChange?: () => void;
}

/** Who may open a board through its link, and the ways to pass the link on. */
export function ShareDialog({ board, onClose, prepare, signIn, onChange }: ShareDialogProps) {
  const { t } = useI18n();
  const [moved, setMoved] = useState(false);
  return (
    <Dialog open onClose={onClose} title={t('مشاركة اللوحة', 'Share the board')}>
      {board.place === 'device' && !moved ? (
        <NeedsAccount
          boardId={board.id}
          signIn={signIn}
          onMoved={() => setMoved(true)}
          guest={t(
            'هذه اللوحة على جهازك فقط، ولا يصل إليها الرابط. سجّل دخولك لتنتقل إلى حسابك، ثم شاركها مع من تريد.',
            'This board is only on your device, where a link cannot reach it. Sign in to move it to your account, then share it with anyone.',
          )}
          member={t(
            'هذه اللوحة على هذا الجهاز فقط، ولا يصل إليها الرابط. انقلها إلى حسابك، ثم شاركها مع من تريد.',
            'This board is only on this device, where a link cannot reach it. Move it to your account, then share it with anyone.',
          )}
        />
      ) : (
        <Sharing board={board} prepare={prepare} onChange={onChange} />
      )}
    </Dialog>
  );
}

interface NeedsAccountProps {
  boardId: string;
  signIn?: () => void;
  onMoved?: () => void;
  /** What an account is good for here. */
  guest: string;
  /** The same for somebody who is signed in and left the board on the device, or found it there. */
  member: string;
}

/** For everything that is kept in an account. */
export function NeedsAccount({ boardId, signIn, onMoved, guest, member }: NeedsAccountProps) {
  const { t } = useI18n();
  const { account, expired } = useAccount();
  const [busy, setBusy] = useState(false);

  const move = async () => {
    setBusy(true);
    const moved = await bringBoard(boardId);
    setBusy(false);
    if (moved) onMoved?.();
    else toast(t('تعذّر نقل اللوحة إلى حسابك. تحقق من اتصالك ومن أن حسابك لم يبلغ الحد الأقصى من اللوحات، ثم حاول مرة أخرى.', 'The board could not be moved to your account. Check the connection, and that your account has not reached its limit of boards, then try again.'), { tone: 'error' });
  };

  const words = t('تسجيل الدخول', 'Sign in');
  const inside = account !== null && !expired;
  return (
    <div className={s.account}>
      <p>{inside ? member : guest}</p>
      {inside ? (
        <Button variant="primary" busy={busy} onClick={() => void move()}>{t('نقلها إلى حسابي', 'Move it to my account')}</Button>
      ) : signIn ? (
        <Button variant="primary" onClick={signIn}>{words}</Button>
      ) : (
        <LinkButton variant="primary" href={loginPath('in', `/d/${boardId}`)}>{words}</LinkButton>
      )}
    </div>
  );
}

function Sharing({ board, prepare, onChange }: Pick<ShareDialogProps, 'board' | 'prepare' | 'onChange'>) {
  const { t, lang } = useI18n();
  const [share, setShare] = useState<Share>({ mode: board.shareMode, token: board.shareToken ?? null });
  const [refused, setRefused] = useState<Refusal | null>(null);
  /** Shown at once; the server confirms it a moment later. */
  const [wanted, setWanted] = useState<ShareMode | null>(null);
  /** 'own': the one the board was drawn in, or the one a reader has switched it to. */
  const [opensIn, setOpensIn] = useState<Lang | 'own'>('own');
  /** Quick clicks are sent one after the other, and only the last answer counts. */
  const queue = useRef({ last: 0, before: Promise.resolve() as Promise<unknown> });
  const { id } = board;

  useEffect(() => {
    let live = true;
    void (async () => {
      const known = await knownShare(id);
      if (live && known?.token) setShare(known);
      const answer = await readShare(id);
      if (!live) return;
      if (answer.ok) setShare(answer.data);
      // A board that is still on its way has no link yet, and that is all there is to know.
      else if (answer.status !== 404) setRefused(answer);
    })();
    return () => {
      live = false;
    };
  }, [id]);

  const change = async (mode: ShareMode, rotate?: true) => {
    setWanted(mode);
    setRefused(null);
    const turn = ++queue.current.last;
    const request = queue.current.before.then(async () => {
      await prepare?.();
      return changeShare(id, { mode, rotate });
    });
    queue.current.before = request;
    const answer = await request;
    if (turn !== queue.current.last) return;
    setWanted(null);
    if (!answer.ok) return setRefused(answer);
    setShare(answer.data);
    onChange?.();
    if (rotate) toast(t('الرابط الجديد جاهز، والقديم لم يعد يعمل', 'The new link is ready, and the old one no longer works'), { tone: 'ok' });
  };

  const rotate = async () => {
    const sure = await confirmDialog({
      title: t('إنشاء رابط جديد؟', 'Make a new link?'),
      text: t(
        'يتوقف الرابط الحالي فورًا، ولن يفتح اللوحة من وصله من قبل حتى ترسل إليه الجديد.',
        'The current link stops working at once. People who have it cannot open the board until you send them the new one.',
      ),
      confirm: t('إنشاء رابط جديد', 'Make a new link'),
      danger: true,
    });
    if (sure) await change(share.mode, true);
  };

  const mode = wanted ?? share.mode;
  const url = share.token && mode !== 'off' ? linkIn(`${location.origin}/s/${share.token}`, opensIn === 'own' ? undefined : opensIn) : null;
  return (
    <div className={s.sharing}>
      <Segmented<ShareMode>
        showLabel
        label={t('أي شخص معه الرابط', 'Anyone with the link')}
        value={mode}
        onChange={(next) => next !== mode && void change(next)}
        options={[
          { value: 'off', label: t('لا يفتحها', 'has no access') },
          { value: 'view', label: t('يشاهد', 'can view') },
          { value: 'edit', label: t('يعدّل', 'can edit') },
        ]}
      />
      <p className={s.note} aria-live="polite">
        {refused ? (
          <span className={s.wrong}>{refusalText(refused, lang)}</span>
        ) : wanted === 'off' ? (
          // Never says that a board is private before it is.
          t('جارٍ إيقاف الرابط…', 'Stopping the link…')
        ) : mode === 'off' ? (
          t('اللوحة لك وحدك.', 'Only you can open the board.')
        ) : mode === 'view' ? (
          t('كل من يصله الرابط يرى اللوحة وما يُضاف إليها، حتى بدون حساب.', 'Whoever gets the link sees the board and everything added to it, even without an account.')
        ) : (
          t('كل من يصله الرابط يرى اللوحة ويغيّر فيها، حتى بدون حساب.', 'Whoever gets the link sees the board and can change it, even without an account.')
        )}
      </p>
      {url && (
        <Segmented<Lang | 'own'>
          showLabel
          label={t('تُفتح اللوحة', 'The board opens in')}
          value={opensIn}
          onChange={setOpensIn}
          options={[
            { value: 'own', label: t('بلغتها', 'its own language') },
            { value: 'ar', label: t('بالعربية', 'Arabic') },
            { value: 'en', label: t('بالإنجليزية', 'English') },
          ]}
        />
      )}
      {mode !== 'off' &&
        (url ? (
          <Tabs
            label={t('طرق المشاركة', 'Ways to share')}
            tabs={[
              { id: 'link', label: t('الرابط', 'Link'), panel: <LinkPanel url={url} title={board.title} /> },
              { id: 'qr', label: t('رمز QR', 'QR code'), panel: <QrPanel url={url} /> },
              { id: 'embed', label: t('داخل موقع', 'In a website'), panel: <EmbedPanel url={url} title={board.title} /> },
            ]}
          />
        ) : (
          !refused && (
            <div className={s.wait}>
              <Spinner label={t('جارٍ تحضير الرابط', 'Getting the link ready')} />
            </div>
          )
        ))}
      {url && (
        <Button variant="ghost" className={s.rotate} icon={<RefreshCw />} busy={wanted !== null} onClick={() => void rotate()}>
          {t('إنشاء رابط جديد وإيقاف هذا', 'Make a new link and stop this one')}
        </Button>
      )}
    </div>
  );
}

const COPIED_FOR = 2_500;

function CopyButton({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(0);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(0), COPIED_FOR);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(Date.now());
    } catch {
      toast(t('لم يسمح المتصفح بالنسخ. حدّد النص وانسخه بنفسك.', 'The browser did not allow copying. Select the text and copy it yourself.'), { tone: 'error' });
    }
  };
  return (
    <Button variant={primary ? 'primary' : 'plain'} icon={copied ? <Check /> : <Copy />} onClick={() => void copy()}>
      <span aria-live="polite">{copied ? t('نُسخ', 'Copied') : label}</span>
    </Button>
  );
}

function LinkPanel({ url, title }: { url: string; title: string }) {
  const { t } = useI18n();
  const text = title ? t(`لوحة «${title}»`, `Board “${title}”`) : t('لوحة على رسم حُر', 'A board on freedraw');
  const q = encodeURIComponent;
  const ways = [
    { name: t('واتساب', 'WhatsApp'), href: `https://wa.me/?text=${q(`${text}\n${url}`)}` },
    { name: t('تيليجرام', 'Telegram'), href: `https://t.me/share/url?url=${q(url)}&text=${q(text)}` },
    { name: 'X', href: `https://x.com/intent/post?text=${q(text)}&url=${q(url)}` },
    { name: t('البريد', 'Email'), href: `mailto:?subject=${q(text)}&body=${q(url)}` },
  ];
  // Closing the share sheet without a choice is not a failure.
  const native = () => void navigator.share({ title: text, url }).catch(() => undefined);
  return (
    <div className={s.panel}>
      <div className={s.copy}>
        <input className={s.url} readOnly dir="ltr" value={url} aria-label={t('رابط اللوحة', 'Link to the board')} onFocus={(e) => e.currentTarget.select()} />
        <CopyButton text={url} label={t('نسخ الرابط', 'Copy link')} primary />
      </div>
      <div className={s.ways}>
        {typeof navigator.share === 'function' && (
          <Button icon={<Share2 />} onClick={native}>{t('عبر تطبيق', 'Through an app')}</Button>
        )}
        {ways.map(({ name, href }) => (
          <LinkButton key={href} href={href} target="_blank" rel="noopener noreferrer" prefetch={false}>
            {name}
          </LinkButton>
        ))}
      </div>
    </div>
  );
}

/** Empty squares around the code, which readers need to find it. */
const QUIET = 4;

function QrPanel({ url }: { url: string }) {
  const { t } = useI18n();
  const code = qrCode(url);
  const size = code.length + QUIET * 2;
  return (
    <div className={s.qr}>
      <svg viewBox={`${-QUIET} ${-QUIET} ${size} ${size}`} role="img" aria-label={t('رمز QR يفتح اللوحة', 'QR code that opens the board')} shapeRendering="crispEdges">
        <path d={`M${-QUIET} ${-QUIET}h${size}v${size}h-${size}z`} fill="#fff" />
        <path d={qrPath(code)} fill="#1e1e1e" />
      </svg>
      <p>{t('وجّه كاميرا الهاتف إلى الرمز لتفتح اللوحة عليه. يصلح للعرض على الشاشة وللطباعة.', 'Point a phone camera at the code to open the board there. It works on a screen and in print.')}</p>
    </div>
  );
}

const escapeAttribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function EmbedPanel({ url, title }: { url: string; title: string }) {
  const { t } = useI18n();
  const src = url.replace('/s/', '/embed/');
  const code = `<iframe src="${src}" title="${escapeAttribute(title || 'freedraw')}" width="100%" height="480" style="border:1px solid #dee2e6;border-radius:10px" loading="lazy" allowfullscreen></iframe>`;
  return (
    <div className={s.panel}>
      <p className={s.note}>{t('الصق هذا في صفحة موقعك. تظهر اللوحة فيها للمشاهدة فقط.', 'Paste this into a page of your website. The board shows up there for viewing only.')}</p>
      <textarea className={s.code} readOnly dir="ltr" rows={4} value={code} aria-label={t('رمز التضمين', 'Embed code')} onFocus={(e) => e.currentTarget.select()} />
      <CopyButton text={code} label={t('نسخ الرمز', 'Copy code')} primary />
    </div>
  );
}
