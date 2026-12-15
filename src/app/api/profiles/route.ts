import type { NextRequest } from 'next/server';

import { getDaos } from '@/server/dao';
import { databaseErrorResponse } from '@/server/errorResponse';
import { fromStoredProfile, parseNewProfile, toStoredProfile } from '@/server/profileMapper';
import { readBody, requireUserId } from '@/server/routeHelpers';

/** Lists the logged-in counsellor's job seeker profiles, most recently changed first. Nobody else can see them. */
export async function GET(req: NextRequest) {
  const user = await requireUserId(req);
  if ('response' in user) return user.response;

  try {
    const profiles = (await getDaos().profiles.list(user.userId)).map(fromStoredProfile);
    return Response.json({ profiles });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/** Saves a new job seeker profile, owned by the logged-in counsellor. Returns it with its id. */
export async function POST(req: NextRequest) {
  const user = await requireUserId(req);
  if ('response' in user) return user.response;

  const body = await readBody(req, parseNewProfile, 'Invalid profile');
  if ('response' in body) return body.response;

  try {
    const stored = await getDaos().profiles.create(user.userId, toStoredProfile(body.value));
    return Response.json({ profile: fromStoredProfile(stored) }, { status: 201 });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
