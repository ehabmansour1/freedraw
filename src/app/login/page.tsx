import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginFrame } from './LoginFrame';
import { LoginPage } from './LoginPage';

export const metadata: Metadata = {
  title: 'تسجيل الدخول',
  description: 'سجّل دخولك أو أنشئ حسابًا في رسم حُر لتجد لوحاتك على كل أجهزتك.',
  robots: { index: false },
};

/** The address says which form to show, so the server can only send the empty sheet. */
export default function Page() {
  return (
    <Suspense fallback={<LoginFrame />}>
      <LoginPage />
    </Suspense>
  );
}
