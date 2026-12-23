'use client';

import { useState } from 'react';
import type { RecoveryState } from '@/server/recovery';
import { askRecovery } from './ask';
import { isCancelled, type AuthFailure } from './auth-messages';
import { useLoaded } from './use-loaded';
import { useRecentSignIn } from './useRecentSignIn';

/** The recovery code of the account: whether there is one, and making a new one. */
export function useRecovery() {
  const recent = useRecentSignIn();
  const { answer, reload } = useLoaded(() => askRecovery<RecoveryState>('GET'));
  const [code, setCode] = useState<string | null>(null);

  return {
    state: answer?.data ?? null,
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
