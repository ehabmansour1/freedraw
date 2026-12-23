let asked = false;

/**
 * Asks the browser to keep this site's data when the disk fills up. Call it
 * after the first real save: browsers judge by use, and Firefox asks the person,
 * who by then knows what there is to keep.
 */
export async function keepStorage(): Promise<void> {
  if (asked) return;
  asked = true;
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* not supported or not allowed: the boards are stored all the same */
  }
}

/** Name of the cache in public/sw.js that holds the pictures of boards. */
const PICTURES = 'pictures';

/** Call after signing out: pictures of the account's boards must not stay on this device. */
export async function forgetPictures(): Promise<void> {
  if ('caches' in window) await caches.delete(PICTURES);
}
