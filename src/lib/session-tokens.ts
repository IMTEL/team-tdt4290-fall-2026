import type { NextRequest } from 'next/server';
import { getToken, type JWT } from 'next-auth/jwt';
import { hasExpired, refreshSession } from '@/lib/auth-options';

/** Reads the decrypted NextAuth cookie. Server-side only. */
export function getSessionJwt(req: NextRequest): Promise<JWT | null> {
  return getToken({ req, secret: process.env.NEXTAUTH_SECRET });
}

/**
 * Returns the token RAGdoll accepts as Bearer for the signed-in user (Keycloak's ID token), or
 * null. Server-side only.
 *
 * `getToken` only decodes the cookie and never runs the `jwt` callback, so an expired ID token is
 * refreshed here. A route handler cannot update the cookie, so the new token is only used
 * for this request; the SessionProvider's regular polling stores a fresh one in the cookie.
 */
export async function getSessionToken(req: NextRequest): Promise<string | null> {
  return validIdToken(await getSessionJwt(req));
}

/**
 * The signed-in counsellor's Keycloak user id (`sub`), or null. Our own database stores it as the
 * owner of their templates, profiles and settings. Server-side only.
 *
 * The id comes from the session cookie, which is encrypted with NEXTAUTH_SECRET, so the browser
 * can't change it. It only counts while the session is valid by the same rules as
 * `getSessionToken`, so a counsellor whose Keycloak session has ended is not let in here either.
 */
export async function getSessionUserId(req: NextRequest): Promise<string | null> {
  const token = await getSessionJwt(req);
  if (!token?.sub || !(await validIdToken(token))) return null;
  return token.sub;
}

/** The session's ID token, refreshed if it has expired, or null if the session is over. */
async function validIdToken(token: JWT | null): Promise<string | null> {
  if (!token?.idToken) return null;
  if (!hasExpired(token.idTokenExpiry)) return token.idToken;
  if (hasExpired(token.refreshTokenExpiry)) return null;

  try {
    return (await refreshSession(token)).idToken ?? null;
  } catch {
    return null;
  }
}
