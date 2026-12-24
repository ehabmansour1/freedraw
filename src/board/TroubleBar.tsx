'use client';

import { Info, TriangleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button, cx, toast } from '@/components';
import type { EditorEnv } from '@/editor/env';
import type { Editor } from '@/editor/store';
import { useI18n } from '@/i18n';
import { counted } from '@/site/count';
import type { SyncHandle, SyncState, Trouble } from '@/sync/session';
import { PICTURES } from './nouns';
import { wholeScene } from './whole-scene';
import s from './board.module.css';

type Help = 'retry' | 'download' | 'sign-in' | 'copy' | 'reload';

interface Message {
  text: [ar: string, en: string];
  help: Help[];
  /** Work may be lost when the page is closed. */
  urgent?: true;
}

const ELEMENTS = (n: number): [string, string] => [n === 1 ? 'عنصر واحد' : n === 2 ? 'عنصران' : n < 11 ? `${n} عناصر` : `${n} عنصرًا`, n === 1 ? 'one element' : `${n} elements`];

export function messageOf(trouble: Trouble, { place, role }: Pick<SyncState, 'place' | 'role'>): Message | null {
  switch (trouble.kind) {
    case 'storage':
      return trouble.alone
        ? {
            text: [
              'هذا المتصفح لا يحفظ ما ترسمه الآن، ولوحتك موجودة في هذه الصفحة فقط. نزّل نسخة منها قبل إغلاق الصفحة.',
              'This browser is not storing what you draw, so your board exists on this page only. Download a copy before you close it.',
            ],
            help: ['download', 'retry'],
            urgent: true,
          }
        : {
            text:
              place === 'link'
                ? [
                    'لا مساحة على هذا الجهاز لحفظ هذه اللوحة. كل شيء محفوظ في اللوحة المشتركة، لكنها لن تُفتح هنا بلا اتصال.',
                    'There is no room on this device for this board. Everything is saved in the shared board, but it will not open here without a connection.',
                  ]
                : [
                    'لا مساحة على هذا الجهاز لحفظ لوحتك. هي محفوظة في حسابك، لكنها لن تُفتح هنا بلا اتصال.',
                    'There is no room on this device for your board. It is safe in your account, but it will not open here without a connection.',
                  ],
            help: ['retry'],
          };
    case 'newer':
      return { text: ['صدر إصدار أحدث من رسم حُر. أعد تحميل الصفحة لتكمل الحفظ.', 'There is a newer version of freedraw. Reload the page to go on saving.'], help: ['download', 'reload'], urgent: true };
    case 'signed_out':
      return {
        text: ['انتهت جلستك. ما ترسمه محفوظ على هذا الجهاز، ويُرفع إلى حسابك بعد أن تسجّل دخولك.', 'Your session has ended. What you draw is kept on this device and goes to your account after you sign in.'],
        help: ['sign-in', 'download'],
      };
    case 'gone':
      if (role === 'view') return { text: ['توقفت مشاركة هذه اللوحة. ما تراه آخر نسخة وصلت إليك.', 'This board is no longer shared. You are looking at the last version you received.'], help: [] };
      return place === 'link'
        ? { text: ['توقفت مشاركة هذه اللوحة. ما ترسمه الآن يبقى عندك فقط.', 'This board is no longer shared. What you draw now stays with you only.'], help: ['copy', 'download'] }
        : { text: ['حُذفت هذه اللوحة من مكان آخر. احفظها لوحةً جديدة إن أردت الاحتفاظ بها.', 'This board was deleted somewhere else. Save it as a new board to keep it.'], help: ['copy', 'download'], urgent: true };
    case 'read_only':
      return { text: ['أصبح الرابط للمشاهدة فقط، ولم تصل آخر تغييراتك إلى اللوحة.', 'The link now allows viewing only, and your last changes did not reach the board.'], help: ['copy', 'download'] };
    case 'no_room':
      return {
        text: ['بلغ حسابك الحد الأقصى من اللوحات، وهذه محفوظة على هذا الجهاز فقط. احذف لوحات لا تحتاجها ثم حاول مرة أخرى.', 'Your account is full, so this board is only on this device. Delete boards you do not need, then try again.'],
        help: ['retry', 'download'],
      };
    case 'full': {
      const [ar, en] = ELEMENTS(trouble.count);
      return { text: [`امتلأت اللوحة أو امتلأ حسابك. ${ar} مما رسمته على هذا الجهاز فقط. احذف ما لا تحتاجه ثم حاول مرة أخرى. اللوحات التي في المهملات تُحسب حتى تحذفها نهائيًا، والصور المحذوفة تُخلي مكانها بعد يوم.`, `The board or your account is full: ${en} you drew stay on this device only. Delete what you do not need, then try again. Boards in the trash count until you delete them for good, and deleted pictures make room after a day.`], help: ['retry', 'download'] };
    }
    case 'invalid': {
      const [ar, en] = ELEMENTS(trouble.count);
      return { text: [`تعذّر رفع ${ar} من هذه اللوحة. الباقي محفوظ، وما لم يُرفع موجود على هذا الجهاز.`, `Could not upload ${en} of this board. The rest is saved, and what is missing is still on this device.`], help: ['retry', 'download'] };
    }
    case 'busy':
      return { text: ['تغييرات كثيرة في وقت قصير. كل ما ترسمه محفوظ على هذا الجهاز ويُرفع بعد قليل.', 'Many changes in a short time. Everything is kept on this device and will be sent in a moment.'], help: [] };
    case 'server':
      return { text: ['لا يستجيب الخادم الآن. كل ما ترسمه محفوظ على هذا الجهاز، ونعيد المحاولة تلقائيًا.', 'The server is not answering. Everything is kept on this device, and we keep trying.'], help: ['retry'] };
  }
}

export interface TroubleBarProps {
  editor: Editor;
  handle: SyncHandle;
  sync: SyncState;
  env: EditorEnv;
}

/** Stays until the trouble is over and offers what helps against it. */
export function TroubleBar({ editor, handle, sync, env }: TroubleBarProps) {
  const { t } = useI18n();
  const [trying, setTrying] = useState(false);
  const [packing, setPacking] = useState(false);
  const message = sync.trouble && messageOf(sync.trouble, sync);
  if (!message) return null;

  const retry = async () => {
    setTrying(true);
    await handle.flush();
    setTrying(false);
  };
  const download = async () => {
    setPacking(true);
    try {
      const [files, { scene, missing }] = await Promise.all([import('@/export'), wholeScene(editor, env)]);
      files.download(files.exportFile(scene), scene.title || t('لوحة', 'Board'));
      if (missing) {
        toast(t(`الملف ناقص: تنقصه ${counted(missing, 'ar', PICTURES)} من صور اللوحة.`, `The file is incomplete: ${counted(missing, 'en', PICTURES)} of the board could not be fetched.`), { tone: 'error' });
      }
    } catch {
      toast(t('تعذّر تجهيز الملف. حاول مرة أخرى.', 'The file could not be made. Try again.'), { tone: 'error' });
    }
    setPacking(false);
  };
  const BUTTONS: Record<Help, ReactNode> = {
    retry: <Button key="retry" busy={trying} onClick={() => void retry()}>{t('المحاولة مرة أخرى', 'Try again')}</Button>,
    download: <Button key="download" busy={packing} onClick={() => void download()}>{t('تنزيل نسخة', 'Download a copy')}</Button>,
    'sign-in': <Button key="sign-in" onClick={env.signIn}>{t('تسجيل الدخول', 'Sign in')}</Button>,
    copy: <Button key="copy" onClick={env.duplicate}>{t('حفظها لوحةً جديدة', 'Save as a new board')}</Button>,
    reload: <Button key="reload" onClick={() => location.reload()}>{t('إعادة التحميل', 'Reload')}</Button>,
  };

  return (
    <aside className={cx(s.trouble, message.urgent && s.urgent)} role={message.urgent ? 'alert' : 'status'}>
      {message.urgent ? <TriangleAlert aria-hidden="true" /> : <Info aria-hidden="true" />}
      <p>{t(...message.text)}</p>
      {message.help.length > 0 && <div className={s.actions}>{message.help.map((help) => BUTTONS[help])}</div>}
    </aside>
  );
}
