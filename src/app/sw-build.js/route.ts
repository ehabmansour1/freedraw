import { buildId } from '@/pwa/build-id';

export const dynamic = 'force-static';

/**
 * Imported by public/sw.js. That file is the same in every deployment; this one
 * is not, which is how browsers notice that there is a new version.
 */
export function GET() {
  return new Response(`self.BUILD = ${JSON.stringify(buildId())};\n`, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    },
  });
}
