/**
 * The address of the site for search engines and link previews. Unlike siteUrl()
 * of the server it never fails, because these files are made while building, and
 * a build has to work without any settings.
 */
export function publicUrl(): string {
  const { BETTER_AUTH_URL: url, VERCEL_PROJECT_PRODUCTION_URL: host } = process.env;
  return url ? new URL(url).origin : host ? `https://${host}` : 'http://localhost:3100';
}
