import { getAuth } from '@/server/auth';
import { serverError } from '@/server/http';

/** Better Auth answers everything itself, except failures nobody expected. */
async function handler(req: Request): Promise<Response> {
  try {
    return await (await getAuth()).handler(req);
  } catch (error) {
    return serverError(req, error);
  }
}

export { handler as GET, handler as POST };
