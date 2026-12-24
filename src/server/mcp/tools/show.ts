import { z } from 'zod';
import { frames } from '@/editor/actions/camera';
import { getEl } from '@/editor/store';
import type { Box } from '@/engine/types';
import { siteUrl } from '../../env';
import { chatPage, PAGE, VIEW_URI } from '../chat-view';
import { openDesk } from '../desk';
import { beginAt, pointAt, turnSlide } from '../live';
import { boxAround, sceneOn } from '../look';
import { boxOf, contentBox, slideTitle } from '../outline';
import { Problem } from '../problem';
import { addTool, boardLink, type Toolbox } from '../toolbox';
import { area, board, itemId, itemIds, lang, theme } from '../words';

const round = (box: Box) => [box.x, box.y, box.w, box.h].map(Math.round).join(',');

export function showing(box: Toolbox) {
  addTool(box, 'freedraw_show_board', {
    title: 'Show board to the person',
    description: [
      'Shows a board, or one place on it, to the person: inside the chat where the app can do that, and through a link that opens the board right there. If they have the board open and follow you, their view moves to the place as well, within some 8 seconds.',
      'as: "board" opens it normally, "presentation" ready to present its frames as slides, "video" with a film of the board being drawn, which one click saves as a file.',
    ].join('\n'),
    does: 'reads',
    quotes: true,
    input: z.strictObject({
      board,
      items: itemIds.optional().describe('Point at these items'),
      area: area.optional().describe('Point at this part'),
      as: z.enum(['board', 'presentation', 'video']).default('board'),
      language: lang.optional().describe('For the view inside the chat'),
      theme: theme.optional(),
    }),
    output: z.object({ title: z.string(), link: z.string() }),
    meta: { ui: { resourceUri: VIEW_URI }, 'openai/outputTemplate': VIEW_URI },
    async run({ board: id, items, area: part, as, language, theme: look }, work) {
      if (items && part) throw new Problem('Give either "items" or "area".');
      const desk = await openDesk(work, id);
      const scene = sceneOn(desk);
      const place = items ? boxAround(scene, items) : part;
      const query = new URLSearchParams({ ...(place && { look: round(place) }), ...(as !== 'board' && { as }) }).toString();
      const link = boardLink(id) + (query && `?${query}`);
      const seen = place ?? contentBox(desk.editor.getState());
      if (seen) await (as === 'presentation' ? beginAt(work, id, seen) : pointAt(work, id, seen, items));
      const page = await chatPage(id, scene, { lang: language ?? scene.settings.baseLang, theme: look ?? 'light', link, place });
      return { data: { title: scene.title || siteUrl(), link }, meta: { [PAGE]: page } };
    },
  });
}

const TURNS = ['next', 'back', 'first', 'last', 'end'] as const;

export function presenting(box: Toolbox) {
  addTool(box, 'freedraw_turn_slide', {
    title: 'Turn slide',
    description: [
      'Turns the slides of a presentation that the person has open, and lists the slides. It takes 2 to 8 seconds to arrive. The person starts the presentation themself: give them the link from freedraw_show_board with "as": "presentation".',
      'Slides are the frames of the board in reading order. Make one with freedraw_draw: a frame of 960 × 540 with a title, and the items of the slide with "in". Change their order with freedraw_arrange_items "in_order".',
    ].join('\n'),
    does: 'changes',
    quotes: true,
    input: z.strictObject({
      board,
      to: z.union([z.enum(TURNS), itemId]).optional().describe('next, back, first, last, end (closes the presentation), or the id of a frame. Left out, only the list comes back'),
    }),
    output: z.object({ slides: z.array(z.object({ id: z.string(), title: z.string(), box: z.array(z.number()) })), sent: z.string().optional(), link: z.string() }),
    async run({ board: id, to }, work) {
      const { editor } = await openDesk(work, id);
      const slides = frames(editor);
      const s = editor.getState();
      if (to !== undefined) {
        const own = (TURNS as readonly string[]).includes(to);
        const frame = own ? undefined : getEl(s, to);
        if (!own && frame?.type !== 'frame') throw new Problem(`There is no slide "${to}". The slides are: ${slides.map((f) => f.id).join(', ') || 'none, because this board has no frames'}.`);
        await turnSlide(work, id, to);
      }
      return {
        data: { slides: slides.map((f) => ({ id: f.id, title: slideTitle(f, s), box: boxOf(f) })), ...(to && { sent: to }), link: `${boardLink(id)}?as=presentation` },
      };
    },
  });
}
