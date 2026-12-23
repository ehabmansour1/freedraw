import { publicConfig } from '@/server/env';

/** Built once with the deployment: new variables need a new deployment anyway. */
export function GET() {
  return Response.json(publicConfig());
}
