'use client';

import { useEffect, useState } from 'react';
import { accountState } from '@/sync/account';
import type { RecoveryState } from '@/server/recovery';
import { askRecovery } from './ask';
import { isCancelled, type AuthFailure } from './auth-messages';
import { noteReminder, recoveryKey } from './reminders';
import { useLoaded } from './use-loaded';
import { useRecentSignIn } from './useRecentSignIn';

/** The recovery code of the account: whether there is one, and making a new one. */
export function useRecovery() {
  const recent = useRecentSignIn();
  const { answer, reload } = useLoaded(() => askRecovery<RecoveryState>('GET'));
  const [code, setCode] = useState<string | null>(null);
  const state = answer?.data ?? null;
  /** Nothing but the password leads into the account. null as long as nobody knows. */
  const needed = state && state.createdAt === null && state.passkeys === 0;

  // Also when the code is made on the account page: the list of boards must not remind anybody then.
  useEffect(() => {
    const { account } = accountState();
    if (account && needed !== null) noteReminder(recoveryKey(account.id), needed);
  }, [needed]);

  return {
    state,
    needed,
    /** The new code, to be shown once with RecoveryCode. */
    code,
    done: () => {
      setCode(null);
      reload();
    },
    /** Resolves to what went wrong, or null. */
    make: async (): Promise<AuthFailure | null> => {
      const { data, failure } = await recent.run(() => askRecovery<{ code: string }>('POST', '', {}));
      if (data) setCode(data.code);
      return failure && !isCancelled(failure) ? failure : null;
    },
    /** Asks for the password when needed; has to be rendered. */
    dialog: recent.dialog,
  };
}
