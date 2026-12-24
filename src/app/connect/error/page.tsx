import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { RefusedMessage } from '../RefusedMessage';

export const metadata: Metadata = { title: 'لم يكتمل الربط', robots: { index: false } };

/** Signing in with Google can fail in ways that leave no page to go back to. They end here too, but have nothing to do with apps. */
const SIGN_IN = new Set(['state_not_found', 'state_mismatch', 'invalid_callback_request', 'internal_server_error']);

export default async function Page({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  if (typeof error === 'string' && SIGN_IN.has(error)) redirect('/login');
  return <RefusedMessage />;
}
