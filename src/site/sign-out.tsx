'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';

/** Keeps the page as it is: it would send "a guest" to the sign-in form before `leave` takes effect. */
export const LEAVE = { disableSignal: true };

/** A real page load, so that nothing of the account stays in the memory of the tab. */
export const leave = () => location.replace('/');

/* It looks into the boards, which a menu on every page should not have to load. */
const SigningOut = dynamic(() => import('./SigningOut').then((m) => m.SigningOut), { ssr: false });

/** `start` signs out; the dialog has to be rendered next to whatever starts it. */
export function useSignOut() {
  const [leaving, setLeaving] = useState(false);
  return { start: () => setLeaving(true), dialog: leaving && <SigningOut onClose={() => setLeaving(false)} /> };
}
