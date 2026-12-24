import { textDir } from '@/engine/text';

/** The addition is in the language of the title, whatever language the page has. */
export const copyTitle = (title: string) =>
  title && (textDir(title, 'ar') === 'rtl' ? `${title} (نسخة)` : `${title} (copy)`);
