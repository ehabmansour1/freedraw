'use client';

import { useSyncExternalStore } from 'react';
import { authClient } from '@/lib/auth-client';

/**
 * Whose boards this device shows. The last account is remembered, so its boards
 * open without a connection, and also after the session has run out: then the
 * person has to sign in again, but nothing disappears.
 */
export interface Account {
  id: string;
  name: string;
}

export interface AccountState {
  account: Account | null;
  /** The server no longer knows the session; sign in again to go on syncing. */
  expired: boolean;
}

const KEY = 'account';
const GUEST: AccountState = { account: null, expired: false };

let state: AccountState | undefined;
const listeners = new Set<() => void>();

function read(): AccountState {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (value && typeof value === 'object' && 'id' in value && 'name' in value) {
      return { account: { id: String(value.id), name: String(value.name) }, expired: false };
    }
  } catch {
    // Damaged or blocked storage counts as "nobody signed in".
  }
  return GUEST;
}

export function accountState(): AccountState {
  if (typeof window === 'undefined') return GUEST;
  return (state ??= read());
}

function change(next: AccountState) {
  const now = accountState();
  if (now.expired === next.expired && now.account?.id === next.account?.id && now.account?.name === next.account?.name) return;
  state = next;
  try {
    if (next.account) localStorage.setItem(KEY, JSON.stringify(next.account));
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: known until the page closes.
  }
  listeners.forEach((fn) => fn());
}

let asking: Promise<AccountState> | undefined;

/** Asks the server who is signed in. Without a connection the remembered account stays. */
export function refreshAccount(): Promise<AccountState> {
  asking ??= authClient
    .getSession()
    .then(({ data, error }) => {
      if (data) change({ account: { id: data.user.id, name: data.user.name }, expired: false });
      else if (!error) change({ ...accountState(), expired: accountState().account !== null });
    })
    .catch(() => {
      // No connection: nothing new is known.
    })
    .then(() => {
      asking = undefined;
      return accountState();
    });
  return asking;
}

/** A request was refused although an account is remembered. */
export const sessionEnded = () => {
  if (accountState().account) change({ ...accountState(), expired: true });
};

export const forgetAccount = () => change(GUEST);

let watching = false;

export function onAccountChange(fn: () => void): () => void {
  if (!watching) {
    watching = true;
    // Signing in or out in this tab, and in another one.
    authClient.$store.listen('$sessionSignal', () => void refreshAccount());
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY && e.key !== null) return;
      state = undefined;
      listeners.forEach((listener) => listener());
    });
    // The session may have ended since the last visit, or begun without this page noticing.
    void refreshAccount();
  }
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export const useAccount = (): AccountState => useSyncExternalStore(onAccountChange, accountState, () => GUEST);

/* ------------------------------------------------------------------- scopes */

/** Boards drawn without an account. */
export const DEVICE = 'device';
/** First part of every key in the device database. */
export const scopeOf = (account: Account | null) => (account ? `user:${account.id}` : DEVICE);
export const linkScope = (token: string) => `link:${token}`;
export const keyOf = (scope: string, id: string) => `${scope}/${id}`;

/* --------------------------------------------------------------- guest name */

const GUEST_NAME = 'guest-name';
export const MAX_GUEST_NAME = 40;

/** Name a guest of a shared board chose, or null. */
export function guestName(): string | null {
  try {
    return localStorage.getItem(GUEST_NAME) || null;
  } catch {
    return null;
  }
}

export function setGuestName(name: string) {
  try {
    localStorage.setItem(GUEST_NAME, name.trim().slice(0, MAX_GUEST_NAME));
  } catch {
    // Private mode: the name lasts as long as the board is open.
  }
}
