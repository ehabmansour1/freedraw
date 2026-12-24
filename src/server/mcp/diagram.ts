import { layoutDiagram, parseDiagram } from '@/diagram';
import type { Lang, Scene } from '@/engine/types';
import { openStudio } from '../draw/studio';
import { Problem } from './problem';

export const ABOUT_DIAGRAMS = [
  'One statement per line; Arabic and English work the same:',
  '# Title',
  'Request -> Approval : after review   (arrow with a label; a chain a -> b -> c works, and "then" or ثم between two steps is an arrow, too)',
  'Request <~ Approval   (dashed arrow back to an earlier step)',
  'Is it complete?   (a question becomes a diamond; its answers follow indented:)',
  '  yes -> Buy',
  '  no ~> Request   (both languages: لا | No ~> Request)',
  'Buy [in progress]   (status: done, ready, in progress, blocked)',
  'Purchasing:   (a lane; its steps follow indented)',
  'شراء | Buy   (both languages)',
  'Lines without any arrow become steps in their order, or a mind map when they are indented. Simple Mermaid flowcharts work too. A step or a label holds 300 characters.',
].join('\n');

/** The drawing of a text, and what could not be understood. */
export async function diagramScene(text: string, lang: Lang): Promise<{ scene: Scene; notes: string[] }> {
  await openStudio();
  const { diagram, errors } = parseDiagram(text);
  const notes = errors.slice(0, 20).map(({ line, message }) => `Line ${line}: ${message.en}`);
  for (const { id, title } of diagram.nodes.filter((n) => n.shape === 'diamond').slice(0, 10)) {
    if (!diagram.edges.some((e) => e.from === id)) notes.push(`The question "${title.ar || title.en}" leads nowhere. Below it, write a line like: yes -> next step`);
  }
  if (!diagram.nodes.length) throw new Problem(['No steps were found in this text.', ...notes].join('\n'));
  return { scene: layoutDiagram(diagram, { lang }), notes };
}
