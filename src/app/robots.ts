import type { MetadataRoute } from 'next';
import { publicUrl } from '@/pwa/public-url';

/**
 * Shared boards (/s/…) are not listed here on purpose: a crawler has to be able
 * to read the page to see that it must not be indexed, and messengers read it
 * for the link preview, together with its picture.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/', '/api/share/'],
      disallow: ['/api/', '/d/', '/draw', '/new', '/open', '/boards', '/account', '/connect', '/offline', '/embed/'],
    },
    sitemap: `${publicUrl()}/sitemap.xml`,
  };
}
