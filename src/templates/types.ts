import type { Bi, Scene } from '@/engine/types';

export type TemplateCategory = 'projects' | 'teaching' | 'planning' | 'ideas';

/** One entry of the template gallery. The drawing itself is loaded when it is needed. */
export interface Template {
  id: string;
  name: Bi;
  description: Bi;
  category: TemplateCategory;
  /** Makes the board, in the layout of its base language (Arabic). */
  build(): Promise<Scene>;
}
