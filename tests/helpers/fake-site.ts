import { buildSync } from 'esbuild';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A few pages in the shape of a Next.js deployment, with the real public/sw.js.
 * Unlike the app it can be deployed again, cut off or slowed down in the middle
 * of a test.
 */
export interface FakeSite {
  url: string;
  /** Every file name and page text carries it, like the hashes of a real build. */
  build: string;
  /** cut: connections fail. stuck: nothing ever answers. broken: status 500. */
  network: 'up' | 'cut' | 'stuck' | 'broken';
  /** Pages register the worker themselves, with src/pwa/worker.ts. window.pwa is that module. */
  live: boolean;
  /** Paths that answer 404. */
  missing: Set<string>;
  /** Paths that answer 500. */
  failing: Set<string>;
  /** Everything that was asked for, except the worker's own files. */
  requests: string[];
  close(): Promise<void>;
}

const PAGES = /^\/(?:|en|draw|boards|new|login|open|offline|account|d\/\w+|s\/\w+)$/;
const WORKER = new Set(['/sw.js', '/sw-build.js', '/_next/static/immutable/chunks/page.js']);

const pageScript = () =>
  buildSync({
    entryPoints: ['src/pwa/worker.ts'],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'pwa',
    define: { 'process.env.NODE_ENV': '"production"' },
  }).outputFiles[0].text;

const page = (name: string, { build, live }: FakeSite) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<link rel="stylesheet" href="/_next/static/immutable/chunks/${build}-style.css"><title>${name}</title></head>
<body data-page="${name}" data-build="${build}">
<script src="/_next/static/immutable/chunks/${build}-main.js"></script>
<script>self.__next_f=[[1,"3:I[\\"x\\",[\\"/_next/static/immutable/chunks/${build}-client.js\\"]]"]]</script>${live ? `<script src="/_next/static/immutable/chunks/page.js"></script><script>pwa.startWorker('${build}')</script>` : ''}</body></html>`;

export async function startFakeSite(): Promise<FakeSite> {
  const site: FakeSite = {
    url: '',
    build: 'one',
    network: 'up',
    live: false,
    missing: new Set(),
    failing: new Set(),
    requests: [],
    close: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };

  function answer(path: string, req: IncomingMessage, res: ServerResponse) {
    const send = (type: string, body: string | Buffer, headers = {}) =>
      res.writeHead(200, { 'Content-Type': type, ...headers }).end(body);
    if (path === '/sw.js') return send('text/javascript', readFileSync('public/sw.js'));
    if (path === '/sw-build.js') return send('text/javascript', `self.BUILD = '${site.build}';`);
    if (path === '/_next/static/immutable/chunks/page.js') return send('text/javascript', pageScript());
    if (site.missing.has(path)) return res.writeHead(404).end();
    if (site.failing.has(path)) return res.writeHead(500).end();
    if (path === '/moved') return res.writeHead(307, { Location: '/boards' }).end();
    if (req.headers.rsc) return send('text/x-component', 'page data');
    // Every page file is rewritten to the page that shows it, as in next.config.ts.
    if (PAGES.test(path)) return send('text/html', page(path.startsWith('/d/') ? '/draw' : path, site));
    // A deployment only has its own files.
    if (path.startsWith(`/_next/static/immutable/chunks/${site.build}-`)) {
      if (path.endsWith('.css')) return send('text/css', '@font-face{font-family:x;src:url(/fonts/hand.woff2)}');
      const lazy = path.endsWith('-main.js') ? `self.load=()=>["static/immutable/chunks/${site.build}-lazy.js","static/immutable/chunks/ghost.js"]` : '';
      return send('text/javascript', `${lazy};self.loaded=[...(self.loaded??[]),"${path}"]`);
    }
    if (path.startsWith('/fonts/') || path.startsWith('/icons/')) return send('application/octet-stream', 'bytes');
    if (/^\/api\/.*\/(?:files|thumb)/.test(path)) {
      const lasting = path.includes('/files/') || req.url?.includes('?v=');
      return send('image/png', `picture ${site.requests.length}`, { 'Cache-Control': lasting ? 'private, immutable' : 'no-cache' });
    }
    if (path.startsWith('/api/')) return send('application/json', JSON.stringify({ n: site.requests.length }));
    return res.writeHead(404).end();
  }

  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (!WORKER.has(path)) site.requests.push(path);
    if (site.network === 'cut') return void req.socket.destroy();
    if (site.network === 'stuck') return;
    if (site.network === 'broken') return void res.writeHead(500, { 'Content-Type': 'text/html' }).end('broken');
    answer(path, req, res);
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  site.url = `http://localhost:${(server.address() as AddressInfo).port}`;
  return site;
}
