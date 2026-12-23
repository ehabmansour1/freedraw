/**
 * The service worker answers this address, see receive() in public/sw.js. Only
 * when somebody cleared the site's data does a share arrive here: what was
 * shared is not read, and the page explains that nothing came through.
 */
export function POST() {
  return new Response(null, { status: 303, headers: { Location: '/open?shared' } });
}
