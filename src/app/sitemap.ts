import type { MetadataRoute } from 'next';
import { publicUrl } from '@/pwa/public-url';

/** Only the pages that are the same for everybody. */
export default function sitemap(): MetadataRoute.Sitemap {
  const site = publicUrl();
  const languages = { ar: `${site}/`, en: `${site}/en`, 'x-default': `${site}/` };
  return [
    { url: `${site}/`, alternates: { languages }, priority: 1 },
    { url: `${site}/en`, alternates: { languages }, priority: 0.8 },
    { url: `${site}/ai`, priority: 0.6 },
    { url: `${site}/privacy`, priority: 0.3 },
  ];
}
