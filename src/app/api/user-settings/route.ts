import type { NextRequest } from 'next/server';

import { getDaos, type UserSettings } from '@/server/dao';
import { databaseErrorResponse } from '@/server/errorResponse';
import { readBody, requireUserId } from '@/server/routeHelpers';

/** The logged-in counsellor's settings for this app. Empty if none are saved. */
export async function GET(req: NextRequest) {
  const user = await requireUserId(req);
  if ('response' in user) return user.response;

  try {
    return Response.json({ settings: await getDaos().userSettings.get(user.userId) });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/** `settings` from the body, if it is a JSON object. */
function parseSettings(body: unknown): UserSettings | null {
  const settings = (body as { settings?: unknown } | null)?.settings;
  return typeof settings === 'object' && settings !== null && !Array.isArray(settings)
    ? (settings as UserSettings)
    : null;
}

/**
 * Replaces the logged-in counsellor's settings. Any JSON object is accepted, up to
 * MAX_SETTINGS_BYTES (413 if larger).
 */
export async function PUT(req: NextRequest) {
  const user = await requireUserId(req);
  if ('response' in user) return user.response;

  const body = await readBody(req, parseSettings, 'Invalid settings');
  if ('response' in body) return body.response;

  try {
    return Response.json({ settings: await getDaos().userSettings.save(user.userId, body.value) });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
