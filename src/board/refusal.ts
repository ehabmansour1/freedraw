import type { Lang } from '@/engine/types';
import type { Refusal } from '@/sync/api';

/** Why something about a board did not work, for the dialogs that need the server. */
export function refusalText({ status, code }: Pick<Refusal, 'status' | 'code'>, lang: Lang): string {
  const t = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  if (status === 0) return t('لا يوجد اتصال بالإنترنت. حاول مرة أخرى عند عودته.', 'There is no connection. Try again when it is back.');
  if (status === 401) return t('انتهت جلستك. سجّل دخولك مرة أخرى.', 'Your session has ended. Sign in again.');
  if (status === 404) return t('هذه اللوحة ليست في حسابك بعد. انتظر حتى يكتمل رفعها ثم حاول مرة أخرى.', 'This board is not in your account yet. Wait until it is uploaded, then try again.');
  if (status === 429) return t('محاولات كثيرة في وقت قصير. انتظر دقيقة ثم حاول مرة أخرى.', 'Too many attempts. Wait a minute, then try again.');
  if (code === 'limit') return t('وصلت إلى الحد الأقصى من النسخ المسمّاة.', 'You have reached the limit of named versions.');
  return t('حدث خلل من جهتنا. حاول مرة أخرى بعد قليل.', 'Something went wrong on our side. Try again in a moment.');
}
