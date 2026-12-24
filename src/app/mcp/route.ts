import { mcp } from '@/server/mcp/handler';

/** Where AI apps connect, see docs/ARCHITECTURE.md. */

/** Drawing a large board as a picture takes a while. */
export const maxDuration = 60;

// Reading and deleting sessions does not exist here, but only the handler can say so properly, and it asks for a sign-in first.
export { mcp as DELETE, mcp as GET, mcp as POST };
