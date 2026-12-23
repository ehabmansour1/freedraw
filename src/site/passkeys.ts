'use client';

import { useCallback, useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import { authClient, signIn } from '@/lib/auth-client';
import { ask, type Answer } from './ask';
import type { AuthFailure } from './auth-messages';

/** Passkeys in the browser: what this device can do, and telling its password manager about changes. */

interface Support {
  /** This device can make a passkey and offer it again. */
  create: boolean;
  /** The browser can list passkeys in the menu of the email field. */
  autofill: boolean;
}

const NONE: Support = { create: false, autofill: false };
let support = NONE;
let asked: Promise<Support> | undefined;

function findSupport(): Promise<Support> {
  asked ??= (async () => {
    if (typeof PublicKeyCredential === 'undefined') return NONE;
    // Safari before 17.4 and others without the summary answer the two questions one by one.
    const [create, autofill] = await Promise.all([
      PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.() ?? false,
      PublicKeyCredential.isConditionalMediationAvailable?.() ?? false,
    ]);
    const known = await PublicKeyCredential.getClientCapabilities?.();
    return {
      create: known?.passkeyPlatformAuthenticator ?? create,
      autofill: known?.conditionalGet ?? autofill,
    };
  })()
    .catch(() => NONE)
    .then((found) => (support = found));
  return asked;
}

const subscribe = (changed: () => void) => {
  let live = true;
  void findSupport().then(() => live && changed());
  return () => {
    live = false;
  };
};

export const usePasskeySupport = () => useSyncExternalStore(subscribe, () => support, () => NONE);

/**
 * With `autofill` the browser waits quietly and offers saved passkeys while
 * the person fills in the email field. Pressing the button ends that wait.
 */
export async function signInWithPasskey({ autofill = false } = {}): Promise<Answer<unknown>> {
  let used: string | undefined;
  const answer = await ask(async (options) => {
    const result = await signIn.passkey({ autoFill: autofill, returnWebAuthnResponse: true }, options);
    if ('webauthn' in result) used = result.webauthn.response.id;
    return result;
  });
  // A passkey that was removed from the account should not be offered again.
  if (used && answer.failure?.code === 'PASSKEY_NOT_FOUND') await retirePasskey(used);
  return answer;
}

/** What the server says about a passkey the person really picked. */
const REFUSED = new Set(['PASSKEY_NOT_FOUND', 'AUTHENTICATION_FAILED', 'CHALLENGE_NOT_FOUND']);

/**
 * Offers saved passkeys in the menu of the email field while `on`. The answer
 * is null after signing in. Any other ceremony ends the offer; the returned
 * function starts it again. Trouble before a passkey was picked stays silent,
 * because the person has not asked for anything yet.
 */
export function usePasskeyAutofill(on: boolean, onAnswer: (refused: AuthFailure | null) => void): () => void {
  const { autofill } = usePasskeySupport();
  const [round, setRound] = useState(0);
  const again = useCallback(() => setRound((n) => n + 1), []);
  const answer = useEffectEvent(onAnswer);
  const offer = on && autofill;

  useEffect(() => {
    if (!offer) return;
    let live = true;
    void signInWithPasskey({ autofill: true }).then(({ failure }) => {
      if (!live) return;
      if (!failure) return answer(null);
      if (!REFUSED.has(failure.code ?? '')) return;
      answer(failure);
      again();
    });
    return () => {
      live = false;
    };
  }, [offer, round, again]);

  return again;
}

/** Not in the DOM types yet, and not in Firefox. */
interface Signals {
  signalUnknownCredential?(o: { rpId: string; credentialId: string }): Promise<void>;
}

/** Asks the password manager to drop a passkey that no longer opens anything. */
export async function retirePasskey(credentialId: string): Promise<void> {
  const api = typeof PublicKeyCredential === 'undefined' ? null : (PublicKeyCredential as Signals);
  if (!api?.signalUnknownCredential) return;
  try {
    // The domain passkeys belong to is the server's word, not the address bar's.
    const { data } = await authClient.$fetch<{ rpId: string }>('/passkey/generate-authenticate-options', { method: 'GET' });
    if (data) await api.signalUnknownCredential({ rpId: data.rpId, credentialId });
  } catch {
    // Only a courtesy: the server has forgotten the passkey either way.
  }
}
