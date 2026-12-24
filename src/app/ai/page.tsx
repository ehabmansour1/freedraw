import type { Metadata } from 'next';
import { publicUrl } from '@/pwa/public-url';
import { AiPage } from './AiPage';

export const metadata: Metadata = {
  title: 'اربط مساعدك الذكي',
  description: 'اربط Claude أو ChatGPT أو Cursor بلوحاتك في رسم حُر، واطلب منه أن يرسم ويعدّل ويشارك. Connect your AI assistant to your freedraw boards.',
  alternates: { canonical: '/ai' },
};

export default function Page() {
  return <AiPage url={`${publicUrl()}/mcp`} />;
}
