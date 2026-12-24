import { existsSync } from 'node:fs';
import type { NextConfig } from 'next';
import { UI_FONT_FILES, UI_FONT_FOLDER } from './src/app/ui-font/files';
import { publicUrl } from './src/pwa/public-url';

const dev = process.env.NODE_ENV !== 'production';

const csp = (ancestors: string) =>
  [
    "default-src 'self'",
    // Pages are static, so inline scripts cannot carry a per-request nonce.
    // WebAssembly decodes the pictures inside scanned PDF files, see src/export/open-pdf.ts.
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' data: blob:${dev ? ' ws:' : ''}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${ancestors}`,
  ].join('; ');

const hasUiFont = UI_FONT_FILES.every((name) => existsSync(`${UI_FONT_FOLDER}/${name}`));

const nextConfig: NextConfig = {
  turbopack: { resolveAlias: hasUiFont ? { '@/app/ui-font': './src/app/ui-font/thmanyah.ts' } : {} },
  // Vercel decides this by itself, and it changes the addresses of all files. Other builds
  // follow, so that the tests see what is live: public/sw.js looks for these addresses.
  ...(process.env.VERCEL ? {} : { supportsImmutableAssets: true }),
  serverExternalPackages: ['@libsql/client', 'libsql', '@napi-rs/canvas'],
  // Boards are drawn on the server too, see src/server/draw/studio.ts. It reads these by path.
  outputFileTracingIncludes: Object.fromEntries(
    ['/mcp', '/api/ticket/*'].map((route) => [route, ['./public/fonts/*.woff2', './src/server/draw/fonts/*']]),
  ),
  async rewrites() {
    // One static page opens every board, so the service worker needs one shell.
    return [{ source: '/d/:id', destination: '/draw' }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'geolocation=(), camera=(), microphone=()' },
        ],
      },
      { source: '/((?!embed/).*)', headers: [{ key: 'Content-Security-Policy', value: csp("'none'") }] },
      { source: '/embed/:path*', headers: [{ key: 'Content-Security-Policy', value: csp('*') }] },
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        ],
      },
      // The font of the interface is for this site alone. Vercel would let every other one use it.
      { source: '/_next/static/:file(.+\\.woff2)', headers: [{ key: 'Access-Control-Allow-Origin', value: publicUrl() }] },
      {
        source: '/fonts/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
          // The view of a board inside an AI app is a page of another site, and fonts need permission for that.
          { key: 'Access-Control-Allow-Origin', value: '*' },
        ],
      },
    ];
  },
};

export default nextConfig;
