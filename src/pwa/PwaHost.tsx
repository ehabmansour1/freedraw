import { buildId } from './build-id';
import { PwaClient } from './PwaClient';

/** Mount once in the root layout: service worker, update message and install sheet. */
export function PwaHost() {
  return <PwaClient build={buildId()} />;
}
