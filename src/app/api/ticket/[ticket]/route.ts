import { waitUntil } from '@vercel/functions';
import { permitById, type Permit } from '@/server/connections';
import { HttpError } from '@/server/errors';
import { json, readBody, route } from '@/server/http';
import { MAX_BODY } from '@/server/limits';
import { addPicture, makeFile } from '@/server/mcp/files';
import { boxOf } from '@/server/mcp/outline';
import { makeBoard, openFile } from '@/server/mcp/make-board';
import { Problem } from '@/server/mcp/problem';
import { readTicket, type Errand } from '@/server/mcp/ticket';
import { boardLink } from '@/server/mcp/toolbox';
import { startWork, type Work } from '@/server/mcp/work';

/** Links that an AI app was given, see server/mcp/ticket.ts. */

type Params = { ticket: string };

export const maxDuration = 60;

async function open(text: string): Promise<{ work: Work; permit: Permit; errand: Errand }> {
  const ticket = readTicket(text);
  const permit = ticket && (await permitById(ticket.permit));
  if (!ticket || !permit) throw new HttpError(404, 'not_found');
  return { work: startWork(permit, (job) => waitUntil(job())), permit, errand: ticket.errand };
}

/** Whoever uses the link reads the answer, so it says in words what went wrong. */
async function explained(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Problem) return json({ error: error.message }, 422);
    if (error instanceof HttpError && error.code === 'too_large') return json({ error: TOO_LARGE }, 413);
    throw error;
  }
}

const TOO_LARGE = 'This link takes files up to 4 MB. Make a picture smaller first. A larger board file is opened on the website: "Add a drawing from a file" in the menu of a board.';

export const GET = route<Params>(
  ({ params }) => explained(async () => {
    const { work, errand } = await open(params.ticket);
    if (errand.do !== 'download') return json({ error: 'Send the file with PUT.' }, 405);
    const { file, name } = await makeFile(work, errand.board, errand.how);
    // As a stream, because the hosting refuses finished answers over 4.5 MB.
    return new Response(file.stream(), {
      headers: {
        'Content-Type': file.type,
        // Always a download: an exported page has scripts, and must not run as a part of this site.
        'Content-Disposition': `attachment; filename="freedraw${name.slice(name.lastIndexOf('.'))}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex',
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'private, no-store',
      },
    });
  }),
  { anonymous: true },
);

export const PUT = route<Params>(
  ({ req, params }) => explained(async () => {
    const { work, permit, errand } = await open(params.ticket);
    if (errand.do === 'download') return json({ error: 'This link is for downloading.' }, 405);
    if (!permit.canEdit) throw new HttpError(403, 'read_only');
    const bytes = await readBody(req, MAX_BODY);
    if (errand.do === 'picture') {
      const { el, notes } = await addPicture(work, errand.board, bytes, errand.how);
      return json({ id: el.id, box: boxOf(el), ...(notes.length && { notes }), link: boardLink(errand.board) });
    }
    const scene = await openFile(new TextDecoder().decode(bytes));
    const board = await makeBoard(work, errand.title ? { ...scene, title: errand.title } : scene);
    return json({ board, link: boardLink(board) });
  }),
  { anonymous: true },
);
