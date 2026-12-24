import type { Peer, SaveStatus } from '@/editor/store';
import type { Role, ShareMode } from './types';

/** How saving goes, in one place, so that every tab and every message says the same. */

/** Reasons to stop sending until something changes. */
export type Stop =
  /** The session ran out. */
  | 'signed_out'
  /** Deleted, or the link was turned off. */
  | 'gone'
  /** The link only allows looking now, and there are changes. */
  | 'read_only'
  /** The account has no room for another board. */
  | 'no_room';

export interface NetState {
  reach: 'ok' | 'offline' | 'busy' | 'server';
  stop: Stop | null;
  /** Something here has not reached the server. */
  unsent: boolean;
  refused: { invalid: number; limit: number };
  role: Role;
  shareMode: ShareMode;
  /** See SyncResponse.assisted. */
  assisted: boolean;
  peers: Peer[];
}

export type Trouble =
  /** This device takes no more data: the drawing is in the memory of this page only. */
  | { kind: 'storage'; alone: boolean }
  /** Another tab runs a newer version of the app. */
  | { kind: 'newer' }
  | { kind: Stop }
  /** The board has all the elements it can hold. */
  | { kind: 'full'; count: number }
  | { kind: 'invalid'; count: number }
  | { kind: 'busy' }
  | { kind: 'server' };

export interface SyncState {
  /** device: a board without an account. link: somebody else's board. */
  place: 'device' | 'account' | 'link';
  role: Role;
  shareMode: ShareMode;
  trouble: Trouble | null;
}

export type DeviceState = 'ok' | 'lost' | 'newer';

export function troubleOf(net: NetState, device: DeviceState, hasServer: boolean): Trouble | null {
  // Readers have nothing to lose.
  if (net.role === 'view' && !net.unsent) return net.stop === 'gone' ? { kind: 'gone' } : null;
  if (device === 'newer') return { kind: 'newer' };
  if (device === 'lost') return { kind: 'storage', alone: !hasServer || net.unsent };
  if (net.stop) return { kind: net.stop };
  if (net.refused.limit) return { kind: 'full', count: net.refused.limit };
  if (net.refused.invalid) return { kind: 'invalid', count: net.refused.invalid };
  if (net.reach === 'busy' || net.reach === 'server') return { kind: net.reach };
  return null;
}

/** The word in the bar of the editor. */
export function saveStatus(net: NetState, device: DeviceState, hasServer: boolean): SaveStatus {
  const trouble = troubleOf(net, device, hasServer);
  if (trouble?.kind === 'storage') return trouble.alone ? 'error' : 'saved';
  if (trouble && trouble.kind !== 'busy') return 'error';
  if (!hasServer) return 'local';
  if (net.reach === 'offline') return 'offline';
  return net.unsent ? 'saving' : 'saved';
}
