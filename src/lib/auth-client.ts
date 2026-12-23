import { passkeyClient } from '@better-auth/passkey/client';
import { createAuthClient } from 'better-auth/react';

/** Talks to /api/auth on the same site. For components in the browser. */
export const authClient = createAuthClient({ plugins: [passkeyClient()] });

export const { useSession, signIn, signUp, signOut } = authClient;

export type SessionUser = typeof authClient.$Infer.Session.user;
