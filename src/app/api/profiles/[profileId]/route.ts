import type { NextRequest } from 'next/server';

import { getDaos } from '@/server/dao';
import { databaseErrorResponse } from '@/server/errorResponse';
import { fromStoredProfile, parseNewProfile, toStoredProfile } from '@/server/profileMapper';
import { notFound, readBody, requireUserId } from '@/server/routeHelpers';

type Params = { params: Promise<{ profileId: string }> };

/** One of the logged-in counsellor's profiles. Another counsellor's is not found. */
export async function GET(req: NextRequest, { params }: Params) {
  const user = await requireUserId(req);
  if ('response' in user) return user.response;

  const { profileId } = await params;

  try {
    const stored = await getDaos().profiles.get(user.userId, profileId);
    return stored ? Response.json({ profile: fromStoredProfile(stored) }) : notFound();
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/** Replaces one of the logged-in counsellor's profiles and returns it. */
export async function PUT(req: NextRequest, { params }: Params) {
  const user = await requireUserId(req);
  if ('response' in user) return user.response;

  const body = await readBody(req, parseNewProfile, 'Invalid profile');
  if ('response' in body) return body.response;

  const { profileId } = await params;

  try {
    const stored = await getDaos().profiles.update(
      user.userId,
      profileId,
      toStoredProfile(body.value),
    );
    return stored ? Response.json({ profile: fromStoredProfile(stored) }) : notFound();
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/** Deletes one of the logged-in counsellor's profiles. Another counsellor's is not found. */
export async function DELETE(req: NextRequest, { params }: Params) {
  const user = await requireUserId(req);
  if ('response' in user) return user.response;

  const { profileId } = await params;

  try {
    const deleted = await getDaos().profiles.delete(user.userId, profileId);
    return deleted ? new Response(null, { status: 204 }) : notFound();
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
