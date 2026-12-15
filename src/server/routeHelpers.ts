import type { NextRequest } from 'next/server';

import { getSessionUserId } from '@/lib/session-tokens';

/** Shared by the routes that store the counsellor's own data in our database. */

export const notSignedIn = () => Response.json({ error: 'Not signed in' }, { status: 401 });
export const notFound = () => Response.json({ error: 'Not found' }, { status: 404 });

/** The signed-in counsellor's id, or the 401 to send back. */
export async function requireUserId(
  req: NextRequest,
): Promise<{ userId: string } | { response: Response }> {
  const userId = await getSessionUserId(req);
  return userId ? { userId } : { response: notSignedIn() };
}

/**
 * The request's JSON parsed with `parse`, or the 400 to send back: `invalidError` when `parse`
 * returns null.
 */
export async function readBody<T>(
  req: NextRequest,
  parse: (body: unknown) => T | null,
  invalidError: string,
): Promise<{ value: T } | { response: Response }> {
  let value;
  try {
    value = parse(await req.json());
  } catch {
    return { response: Response.json({ error: 'Invalid JSON' }, { status: 400 }) };
  }
  if (value === null) return { response: Response.json({ error: invalidError }, { status: 400 }) };
  return { value };
}
