import { and, desc, eq } from 'drizzle-orm';
import { boardColumns, type Board } from '../access';
import { getDb } from '../db';
import { HttpError } from '../errors';
import { KEEP, SLACK_BYTES } from '../limits';
import { drawing, element, version } from '../schema';
import { leftoverStatements, makeRoom, recountStatement } from '../storage';
import { spareOf } from '../sync-read';
import { snapshotStatements } from '../versions';
import { Problem } from './problem';
import type { Work } from './work';

/** What an app deletes or redoes of the work of apps is kept as well, but not every time: a long clean-up would fill the history. */
const APPS_EVERY = 2 * 60_000;

/** Somebody else may keep the board at the same moment. */
const TRIES = 5;

/**
 * Before an app changes a board, the board as a person left it goes into the
 * history. So the person can always go back to what they had, however much apps
 * did. Without room for that, nothing may be changed either.
 *
 * The board knows where people left it (`personRev`). Several calls at the same
 * moment, and several apps, find that it has been kept already.
 */
export async function keepBefore(work: Work, { id }: Pick<Board, 'id'>, when: 'if-theirs' | 'sometimes' | 'always'): Promise<void> {
  const db = await getDb();
  const mine = and(eq(drawing.id, id), eq(drawing.ownerId, work.userId));
  let searched = false;
  for (let tries = 0; tries < TRIES; tries++) {
    const now = Date.now();
    // Read again each time, because the board may have changed since it was opened.
    const [[board], [last], [spare], rows] = await db.batch([
      db.select(boardColumns).from(drawing).where(mine),
      db.select({ id: version.id, rev: version.rev, at: version.createdAt, guard: version.guard }).from(version).where(eq(version.drawingId, id)).orderBy(desc(version.rev)).limit(1),
      spareOf(db, mine),
      db.select({ data: element.data }).from(element).where(and(eq(element.drawingId, id), eq(element.deleted, false))),
    ]);
    if (!board) throw new HttpError(404, 'not_found');
    if (!board.count) return;
    const theirs = board.personRev ?? board.rev;
    if (last?.rev === board.rev) {
      if (theirs === board.rev && !last.guard) await db.update(version).set({ guard: true }).where(eq(version.id, last.id));
      return;
    }
    const lost = (last?.rev ?? 0) < theirs;
    const recent = last && last.at > now - APPS_EVERY;
    if (!lost && (when === 'if-theirs' || (when === 'sometimes' && recent))) return;
    const statements = await snapshotStatements(db, board, rows, spare.bytes + SLACK_BYTES, now, lost);
    if (statements.length > 1) {
      const [first, ...rest] = [...statements, ...leftoverStatements(db, id, now, KEEP), recountStatement(db, id)];
      const [stored] = (await db.batch([first, ...rest])) as { rowsAffected: number }[];
      if (stored.rowsAffected) return;
      // Another version was made in between, perhaps of an older state.
      continue;
    }
    if (searched || !(await makeRoom(id))) {
      throw new Problem('Nothing was changed: there is no room to keep the board as it is in its history first. The person has to delete something, such as saved versions, pictures or old boards.');
    }
    searched = true;
  }
  throw new Problem('Others are changing this board right now. Read it again, then try once more.');
}
