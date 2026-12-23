import type { Lang } from '@/engine/types';
import { waitTime } from './count';

/** What went wrong while signing in or changing an account, for people. */

export interface AuthFailure {
  /** Code of Better Auth, of the passkey plugin, of WebAuthn or of our own recovery routes. */
  code?: string;
  status?: number;
  /** Seconds, when too many tries were made. */
  wait?: number;
}

type Say = readonly [ar: string, en: string];

const WRONG_LOGIN: Say = [
  'البريد أو كلمة المرور غير صحيحة. تأكد منهما وحاول مرة أخرى.',
  'The email or the password is not right. Check both and try again.',
];
const WRONG_PASSWORD: Say = ['كلمة المرور الحالية غير صحيحة.', 'The current password is not right.'];
const TAKEN: Say = ['لهذا البريد حساب بالفعل. سجّل دخولك به.', 'This email already has an account. Sign in with it.'];
const SHORT: Say = ['كلمة المرور قصيرة: اكتب 8 أحرف على الأقل.', 'The password is too short: use at least 8 characters.'];
const BAD_EMAIL: Say = ['اكتب بريدًا صحيحًا، مثل name@example.com', 'Enter a full email address, like name@example.com'];
const AGAIN: Say = ['لأمان حسابك، سجّل دخولك من جديد ثم أعد المحاولة.', 'To keep your account safe, sign in again and retry.'];
const OLD_LINK: Say = ['انتهت صلاحية هذا الرابط أو استُخدم من قبل. اطلب رابطًا جديدًا.', 'This link has expired or was already used. Ask for a new one.'];
const PASSKEY_AGAIN: Say = ['لم نتمكن من التحقق من مفتاح المرور. حاول مرة أخرى أو استخدم كلمة المرور.', 'The passkey could not be checked. Try again or use your password.'];
const PASSKEY_UNKNOWN: Say = ['مفتاح المرور هذا غير مرتبط بأي حساب هنا. استخدم كلمة المرور.', 'This passkey does not belong to an account here. Use your password.'];
const PASSKEY_KNOWN: Say = ['لهذا الجهاز مفتاح مرور محفوظ في حسابك بالفعل.', 'This device already has a passkey for your account.'];
const GOOGLE: Say = ['لم يكتمل الدخول بحساب Google. حاول مرة أخرى.', 'Signing in with Google did not finish. Try again.'];
const OFFLINE: Say = ['لا يوجد اتصال بالإنترنت. تحقق منه وحاول مرة أخرى.', 'You are offline. Check the connection and try again.'];
const UNKNOWN: Say = ['حدث خطأ غير متوقع. حاول مرة أخرى بعد قليل.', 'Something went wrong. Try again in a moment.'];

const SAY: Record<string, Say> = {
  INVALID_EMAIL_OR_PASSWORD: WRONG_LOGIN,
  INVALID_USER: WRONG_LOGIN,
  USER_NOT_FOUND: WRONG_LOGIN,
  CREDENTIAL_ACCOUNT_NOT_FOUND: ['ليس لحسابك كلمة مرور بعد. أنشئ رمز استرداد ثم اختر به كلمة مرور.', 'Your account has no password yet. Make a recovery code and choose one with it.'],
  INVALID_PASSWORD: WRONG_PASSWORD,
  INVALID_EMAIL: BAD_EMAIL,
  VALIDATION_ERROR: ['تأكد من البيانات المكتوبة وحاول مرة أخرى.', 'Check what you entered and try again.'],
  PASSWORD_TOO_SHORT: SHORT,
  PASSWORD_TOO_LONG: ['كلمة المرور طويلة جدًا: 128 حرفًا على الأكثر.', 'The password is too long: 128 characters at most.'],
  USER_ALREADY_EXISTS: TAKEN,
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: TAKEN,
  EMAIL_NOT_VERIFIED: ['أكّد بريدك أولًا من الرسالة التي وصلتك.', 'Confirm your email first with the message we sent.'],
  INVALID_TOKEN: OLD_LINK,
  TOKEN_EXPIRED: OLD_LINK,
  RESET_PASSWORD_DISABLED: ['الاسترداد بالبريد غير متاح هنا. استخدم رمز الاسترداد.', 'Recovery by email is not available here. Use your recovery code.'],
  SESSION_EXPIRED: AGAIN,
  SESSION_NOT_FRESH: AGAIN,
  SESSION_REQUIRED: AGAIN,
  UNAUTHORIZED: AGAIN,
  unauthorized: AGAIN,
  INVALID_ORIGIN: ['افتح رسم حُر من عنوانه الأصلي ثم حاول مرة أخرى.', 'Open freedraw at its own address and try again.'],

  PROVIDER_NOT_FOUND: GOOGLE,
  OAUTH_LINK_ERROR: GOOGLE,
  FAILED_TO_GET_USER_INFO: GOOGLE,
  USER_EMAIL_NOT_FOUND: GOOGLE,
  account_not_linked: ['لهذا البريد حساب بكلمة مرور. سجّل دخولك بها.', 'This email has an account with a password. Sign in with it.'],
  access_denied: ['لم تكمل الدخول بحساب Google. يمكنك المحاولة مرة أخرى أو استخدام بريدك.', 'You did not finish signing in with Google. Try again or use your email.'],

  PASSKEY_NOT_FOUND: PASSKEY_UNKNOWN,
  AUTHENTICATION_FAILED: PASSKEY_AGAIN,
  CHALLENGE_NOT_FOUND: ['مضى وقت طويل على هذه الصفحة. حاول بمفتاح المرور مرة أخرى.', 'This page was open for too long. Try the passkey once more.'],
  FAILED_TO_VERIFY_REGISTRATION: ['لم يُحفظ مفتاح المرور. حاول مرة أخرى.', 'The passkey was not saved. Try again.'],
  YOU_ARE_NOT_ALLOWED_TO_REGISTER_THIS_PASSKEY: AGAIN,
  FAILED_TO_UPDATE_PASSKEY: ['لم يتغيّر اسم المفتاح. حاول مرة أخرى.', 'The name of the passkey did not change. Try again.'],
  PREVIOUSLY_REGISTERED: PASSKEY_KNOWN,
  ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED: PASSKEY_KNOWN,
  ERROR_AUTHENTICATOR_MISSING_DISCOVERABLE_CREDENTIAL_SUPPORT: ['هذا المفتاح لا يدعم الدخول بلا كلمة مرور. جرّب جهازًا آخر.', 'This key cannot sign in without a password. Try another device.'],
  ERROR_AUTHENTICATOR_MISSING_USER_VERIFICATION_SUPPORT: ['فعّل قفل الشاشة على جهازك أولًا، ثم أضف مفتاح المرور.', 'Turn on the screen lock of your device first, then add the passkey.'],
  ERROR_INVALID_DOMAIN: ['مفاتيح المرور تعمل على العنوان الأصلي للموقع فقط.', 'Passkeys only work at the main address of the site.'],
  ERROR_INVALID_RP_ID: ['مفاتيح المرور تعمل على العنوان الأصلي للموقع فقط.', 'Passkeys only work at the main address of the site.'],

  wrong_code: ['البريد أو رمز الاسترداد غير صحيح. الرمز 20 حرفًا ورقمًا.', 'The email or the recovery code is not right. The code has 20 letters and digits.'],
};

/** Closing the passkey window is a choice, not a mistake: nothing needs to be said. */
export const isCancelled = ({ code }: AuthFailure) => code === 'AUTH_CANCELLED' || code === 'ERROR_CEREMONY_ABORTED' || code === 'REGISTRATION_CANCELLED';

export function authMessage(failure: AuthFailure, lang: Lang): string {
  const say = (text: Say) => text[lang === 'ar' ? 0 : 1];
  if (failure.status === 429) {
    const wait = failure.wait ? waitTime(failure.wait, lang) : null;
    if (!wait) return say(['محاولات كثيرة متتالية. انتظر قليلًا ثم حاول مرة أخرى.', 'Too many tries in a row. Wait a little and try again.']);
    return say([`محاولات كثيرة متتالية. انتظر ${wait} ثم حاول مرة أخرى.`, `Too many tries in a row. Wait ${wait} and try again.`]);
  }
  const known = failure.code ? SAY[failure.code] : undefined;
  if (known) return say(known);
  // A request that never got an answer has no status.
  return say(failure.status ? UNKNOWN : OFFLINE);
}
