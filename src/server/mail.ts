import { mailKeys } from './env';

const TIMEOUT = 10_000;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const button = (url: string, label: string) =>
  `<p style="margin:20px 0"><a href="${escapeHtml(url)}" style="background:#1864ab;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;display:inline-block">${label}</a></p>`;

/** Arabic first, English under it: the server does not know the reader's language. */
function resetMail(url: string) {
  return {
    subject: 'إعادة تعيين كلمة المرور في رسم حُر · Reset your freedraw password',
    html: `<div style="font-family:Tahoma,Arial,sans-serif;font-size:16px;line-height:1.7;color:#1e1e1e;max-width:520px;margin:auto">
<div dir="rtl" lang="ar" style="text-align:right">
<p>مرحبًا،</p>
<p>طُلبت إعادة تعيين كلمة المرور لحسابك في رسم حُر. الرابط صالح لساعة واحدة.</p>
${button(url, 'اختيار كلمة مرور جديدة')}
<p>إن لم تطلب ذلك فتجاهل هذه الرسالة، ولن يتغير شيء.</p>
</div>
<hr style="border:0;border-top:1px solid #dee2e6;margin:28px 0">
<div dir="ltr" lang="en" style="text-align:left">
<p>Hello,</p>
<p>Someone asked to reset the password of your freedraw account. The link works for one hour.</p>
${button(url, 'Choose a new password')}
<p>If it was not you, ignore this message and nothing will change.</p>
</div></div>`,
    text: `طُلبت إعادة تعيين كلمة المرور لحسابك في رسم حُر. الرابط صالح لساعة واحدة:\n${url}\nإن لم تطلب ذلك فتجاهل هذه الرسالة.\n\nSomeone asked to reset the password of your freedraw account. The link works for one hour:\n${url}\nIf it was not you, ignore this message.`,
  };
}

/** Sends through the Resend API. The error names the status only, never the address or the link. */
export async function sendResetMail(to: string, url: string): Promise<void> {
  const keys = mailKeys();
  if (!keys) throw new Error('Mail is not set up: RESEND_API_KEY and MAIL_FROM are needed.');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${keys.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: keys.from, to: [to], ...resetMail(url) }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}.`);
}
