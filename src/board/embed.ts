const escapeAttribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** HTML that shows a shared board in another website. `url` is its share link. */
export const embedCode = (url: string, title: string): string =>
  `<iframe src="${url.replace('/s/', '/embed/')}" title="${escapeAttribute(title || 'freedraw')}" width="100%" height="480" style="border:1px solid #dee2e6;border-radius:10px" loading="lazy" allowfullscreen></iframe>`;
