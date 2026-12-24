import type { Lang } from '@/engine/types';
import type { Refusal } from '@/sync/api';

/** Why something about a board did not work, for the dialogs that need the server. */
export function refusalText({ status, code }: Pick<Refusal, 'status' | 'code'>, lang: Lang): string {
  const t = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  if (status === 0) return t('لا يوجد اتصال بالإنترنت. حاول مرة أخرى عند عودته.', 'There is no connection. Try again when it is back.');
  if (status === 401) return t('انتهت جلستك. سجّل دخولك مرة أخرى.', 'Your session has ended. Sign in again.');
  if (status === 404) return t('هذه اللوحة ليست في حسابك بعد. انتظر حتى يكتمل رفعها ثم حاول مرة أخرى.', 'This board is not in your account yet. Wait until it is uploaded, then try again.');
  if (status === 429) return t('محاولات كثيرة في وقت قصير. انتظر بضع دقائق ثم حاول مرة أخرى.', 'Too many attempts. Wait a few minutes, then try again.');
  if (code === 'limit') {
    return t(
      'لا مكان لنسخة أخرى: بلغت اللوحة حدها من النسخ المسمّاة أو من المساحة. على صاحب اللوحة أن يحذف نسخة أو شيئًا لا يحتاجه أولًا.',
      'There is no room for another version: the board has reached its limit of named versions or of storage. Its owner has to delete a version or something else first.',
    );
  }
  return t('حدث خلل من جهتنا. حاول مرة أخرى بعد قليل.', 'Something went wrong on our side. Try again in a moment.');
}
