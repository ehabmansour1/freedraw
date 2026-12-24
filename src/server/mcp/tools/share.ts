import { z } from 'zod';
import { restoreVersion } from '@/board/restore';
import { embedCode } from '@/board/embed';
import { linkIn } from '@/board/link-lang';
import { openBoard } from '../../access';
import { siteUrl } from '../../env';
import { HttpError } from '../../errors';
import { MAX_NAMED_BY_APPS } from '../../limits';
import { shareBoard } from '../../share';
import { listVersions, saveVersion } from '../../versions';
import { qrPicture } from '../../draw/qr';
import { notInTrash, openDesk, saveDesk } from '../desk';
import { knownItems, sceneOn } from '../look';
import { Problem } from '../problem';
import { download, giveTicket } from '../ticket';
import { addTool, boardLink, type Toolbox } from '../toolbox';
import { versionContent } from '../versions';
import { countSharing, countVersion } from '../work';
import { board, lang, versionId } from '../words';

const kept = z.object({ id: z.string(), name: z.string().nullable(), items: z.number(), saved: z.string() });

export function fetching(box: Toolbox) {
  addTool(box, 'freedraw_list_versions', {
    title: 'List versions',
    description: 'Lists the history of a board, newest first. Versions without a name were kept automatically, among others right before an AI app changed what somebody else had drawn. Look at one with freedraw_see_board. Deleting a named one is left to the person, on the website.',
    does: 'reads',
    quotes: true,
    input: z.strictObject({ board, limit: z.int().min(1).max(100).default(30), offset: z.int().min(0).default(0) }),
    output: z.object({ versions: z.array(kept), total: z.number(), has_more: z.boolean(), next_offset: z.number().optional() }),
    async run({ board: id, limit, offset }, work) {
      const { board: b } = await openBoard(id, work.who, 'owner');
      const all = await listVersions(b.id);
      const more = offset + limit < all.length;
      const versions = all.slice(offset, offset + limit).map((v) => ({ id: v.id, name: v.name, items: v.count, saved: new Date(v.createdAt).toISOString() }));
      return { data: { versions, total: all.length, has_more: more, ...(more && { next_offset: offset + limit }) } };
    },
  });

  addTool(box, 'freedraw_download_board', {
    title: 'Download board',
    description: [
      'Makes a link that downloads a board as a file. It works for an hour, for anyone who has it, and always gives the board as it is then.',
      'png is a picture, pdf is for printing, svg for design programs, html a page of its own that shows both languages and works offline, freedraw the file that this app opens again.',
    ].join('\n'),
    does: 'reads',
    input: z.strictObject({
      board,
      ...download.shape,
      language: lang.optional().describe('Language to show; html has both and starts with this one'),
      transparent: z.boolean().optional().describe('Without the paper behind the drawing; for png and svg'),
      items: download.shape.items.describe('Only these items; a frame brings everything in it'),
      scale: download.shape.scale.describe('Pixels per board unit for png and pdf, 2 by default'),
      one_page_per_frame: z.boolean().optional().describe('For pdf: a page for every frame, in reading order'),
    }),
    output: z.object({ download_link: z.string(), expires: z.string() }),
    async run({ board: id, ...how }, work) {
      const { board: b } = await openBoard(id, work.who, 'owner');
      notInTrash(b);
      if (!b.count) throw new Problem('This board is empty.');
      // Whoever opens the link later could not do anything about it.
      if (how.items) knownItems(sceneOn(await openDesk(work, id)), how.items);
      const { link, expires } = giveTicket(work.permit.id, { do: 'download', board: id, how });
      return { data: { download_link: link, expires } };
    },
  });
}

export function sharing(box: Toolbox) {
  addTool(box, 'freedraw_share_board', {
    title: 'Share board',
    description: [
      'Turns the share link of a board on or off. Whoever has the link can open the board without an account: "view" only lets them look, "edit" lets them draw too, "off" closes the link for good.',
      'Returns the link and the code that shows the board in a website. Without "mode" nothing changes: then it only tells how the board is shared now. Only share what the person asked to share.',
    ].join('\n'),
    does: 'opens',
    input: z.strictObject({
      board,
      mode: z.enum(['view', 'edit', 'off']).optional(),
      new_link: z.boolean().default(false).describe('Make a new link, so that the old one stops working'),
      language: lang.optional().describe('Open the board in this language'),
      qr_code: z.boolean().default(false).describe('Also return a picture of the QR code of the link'),
    }),
    output: z.object({ sharing: z.enum(['view', 'edit', 'off']), link: z.string().optional(), embed_code: z.string().optional() }),
    async run({ board: id, mode, new_link, language, qr_code }, work) {
      const { board: now } = await openBoard(id, work.who, 'owner');
      // Closing the link is always possible. Until the board is back, it leads nowhere anyway.
      if (mode !== 'off') notInTrash(now);
      if (new_link && (mode ?? now.shareMode) === 'off') throw new Problem('This board is not shared, so there is no link to renew. Give "mode": "view" or "edit".');
      const change = mode !== undefined || new_link;
      if (change) await countSharing(work);
      const { shareToken, shareMode, title } = change ? await shareBoard(id, work.who, { mode: mode ?? now.shareMode, rotate: new_link }) : now;
      if (!shareToken || shareMode === 'off') return { data: { sharing: shareMode } };
      const link = linkIn(`${siteUrl()}/s/${shareToken}`, language);
      return {
        data: { sharing: shareMode, link, embed_code: embedCode(link, title) },
        ...(qr_code && { blocks: [{ type: 'image' as const, data: await qrPicture(link), mimeType: 'image/png' }] }),
      };
    },
  });

  addTool(box, 'freedraw_save_version', {
    title: 'Save version',
    description: 'Keeps the board as it is now in its history, under a name. Named versions stay until the person deletes them.',
    does: 'adds',
    input: z.strictObject({ board, name: z.string().trim().min(1).max(120) }),
    output: z.object({ version: kept }),
    async run({ board: id, name }, work) {
      const { board: b } = await openBoard(id, work.who, 'owner');
      if (!b.count) throw new Problem('This board is empty, so there is nothing to keep.');
      await countVersion(work);
      const v = await saveVersion(b, name, MAX_NAMED_BY_APPS).catch((error: unknown) => {
        if (!(error instanceof HttpError) || error.code !== 'limit') throw error;
        throw new Problem(`There is no room for another version. Apps can keep ${MAX_NAMED_BY_APPS} with a name on one board; the person can delete some in the history of the board.`);
      });
      return { data: { version: { id: v.id, name: v.name, items: v.count, saved: new Date(v.createdAt).toISOString() } } };
    },
  });

  addTool(box, 'freedraw_restore_version', {
    title: 'Restore version',
    description: 'Makes a board look like an older version again. The present state goes into the history first, so this can be undone the same way.',
    does: 'sets',
    input: z.strictObject({ board, version: versionId.describe('Id from freedraw_list_versions') }),
    output: z.object({ items: z.number(), link: z.string() }),
    async run({ board: id, version }, work) {
      const [desk, content] = await Promise.all([openDesk(work, id), openBoard(id, work.who, 'owner').then(() => versionContent(id, version))]);
      notInTrash(desk.board);
      restoreVersion(desk.editor, content);
      await saveDesk(work, desk, 'always');
      return { data: { items: content.elements.length, link: boardLink(id) } };
    },
  });
}
