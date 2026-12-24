import { confirmDialog, toast } from '@/components';
import type { Lang } from '@/engine/types';
import type { I18n } from '@/i18n';
import { BOARDS_OBJECT, counted, type Counted } from '@/site/count';
import { DEVICE, keyOf, refreshAccount } from '@/sync/account';
import { claimDeviceBoards, deviceBoards } from '@/sync/boards';
import { DeviceVault, getBoard } from '@/sync/idb';
import { startOver } from '@/sync/replica';
import { resumeMove } from '@/sync/upload';

/** Boards drawn without an account, and whose they are once somebody signs in. */

const UNNAMED: Counted = {
  ar: ['لوحة بلا عنوان', 'لوحتان بلا عنوان', 'لوحات بلا عنوان', 'لوحة بلا عنوان'],
  en: ['untitled board', 'untitled boards'],
};
/** More titles than this would make a question of it that nobody reads. */
const NAMED = 4;

/** «خطة السفر»، «ملاحظات»، ولوحتان بلا عنوان. Each title is isolated: they can be in either language. */
export function namesOf(titles: readonly string[], lang: Lang): string {
  const [open, close] = lang === 'ar' ? ['«', '»'] : ['“', '”'];
  const named = titles.filter((title) => title.trim());
  const rest = Math.max(0, named.length - NAMED);
  const parts = named.slice(0, NAMED).map((title) => `\u2068${open}${title.trim()}${close}\u2069`);
  if (rest) parts.push(lang === 'ar' ? `${rest} غيرها` : `${rest} more`);
  if (named.length < titles.length) parts.push(counted(titles.length - named.length, lang, UNNAMED));
  const last = parts.pop()!;
  if (!parts.length) return last;
  return lang === 'ar' ? `${parts.join('، ')} و${last}` : `${parts.join(', ')} and ${last}`;
}

/**
 * Takes one guest board into the account and leaves the others alone. False when
 * that is not possible now. It says on the board where it is going, as moving all
 * of them does, and an interrupted move goes on from there.
 */
export async function bringBoard(id: string): Promise<boolean> {
  const { account, expired } = await refreshAccount();
  if (!account || expired) return false;
  const key = keyOf(DEVICE, id);
  try {
    const board = await getBoard(key);
    if (!board) return false;
    if (board.claim?.user !== account.id) {
      const vault = new DeviceVault(key);
      if (board.claim) await vault.resendFiles();
      await vault.update('all', (slice) => {
        // An earlier try with another account left half of the board there. This account gets all of it.
        if (board.claim) startOver(slice);
        slice.setBoard({ claim: { user: account.id, id } });
      });
    }
    await resumeMove();
    return !(await getBoard(key));
  } catch {
    // The device refuses to store anything more. The board stays as it is.
    return false;
  }
}

/** An account that was made only now, as opposed to one somebody comes back to. Both times are the server's. */
const MOMENT = 30_000;
export const isNewAccount = ({ user, session }: { user: { createdAt: Date | string }; session: { createdAt: Date | string } }) =>
  new Date(session.createdAt).getTime() - new Date(user.createdAt).getTime() < MOMENT;

export interface Arrival {
  /** Whoever makes an account here is the one who drew here. */
  isNew: boolean;
  /** The guest board somebody signed in from: they want it in their account. */
  meant?: string;
}

/**
 * After signing in: takes the boards drawn here along. On a shared computer they
 * may be somebody else's, so people who had an account before are asked first.
 * After a no the boards stay on the device as they were.
 */
export async function welcomeBoards({ lang, t }: Pick<I18n, 'lang' | 't'>, { isNew, meant }: Arrival): Promise<void> {
  // What is drawn from now on belongs to the account, so the device has to know it before the next page opens.
  await refreshAccount();
  let moved = 0;
  if (isNew) moved = await claimDeviceBoards().catch(() => 0);
  else {
    if (meant && (await bringBoard(meant))) moved++;
    const others = (await deviceBoards()).filter(({ id }) => id !== meant);
    if (others.length && (await isTheirs(others.map(({ title }) => title), { lang, t }))) moved += await claimDeviceBoards().catch(() => 0);
  }
  if (moved) toast(t(`نقلنا ${counted(moved, 'ar', BOARDS_OBJECT)} إلى حسابك`, `Moved ${counted(moved, 'en', BOARDS_OBJECT)} to your account`), { tone: 'ok' });
}

function isTheirs(titles: string[], { lang, t }: Pick<I18n, 'lang' | 't'>): Promise<boolean> {
  const one = titles.length === 1;
  const names = namesOf(titles, lang);
  return confirmDialog({
    title: one ? t('هل هذه اللوحة لك؟', 'Is this board yours?') : t('هل هذه اللوحات لك؟', 'Are these boards yours?'),
    // Arabic uses the same words for one board and for several.
    text: t(
      `رُسمت على هذا الجهاز دون حساب: ${names}. إن كانت لك نقلناها إلى حسابك، وإلا بقيت على هذا الجهاز كما هي.`,
      `Drawn on this device without an account: ${names}. ${one ? 'If it is yours, we move it to your account. If not, it stays on this device as it is.' : 'If they are yours, we move them to your account. If not, they stay on this device as they are.'}`,
    ),
    confirm: t('نعم، انقلها إلى حسابي', one ? 'Yes, move it to my account' : 'Yes, move them to my account'),
    cancel: t('لا، اتركها هنا', one ? 'No, leave it here' : 'No, leave them here'),
    careful: true,
  });
}
