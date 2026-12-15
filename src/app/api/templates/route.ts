import type { NextRequest } from 'next/server';

import { getTemplateAgentType, listTemplateAgentTypes } from '@/domain/agentTypes/registry';
import { getDaos } from '@/server/dao';
import { databaseErrorResponse } from '@/server/errorResponse';
import { readBody, requireUserId } from '@/server/routeHelpers';
import { fromStoredTemplate, parseNewTemplate, toStoredTemplate } from '@/server/templateMapper';

/**
 * Lists the templates the logged-in counsellor has saved, for one agent type with
 * `?agentType=<id>`, or for every type templates can be made for. Not the built-in ones.
 */
export async function GET(req: NextRequest) {
  const user = await requireUserId(req);
  if ('response' in user) return user.response;

  const agentType = req.nextUrl.searchParams.get('agentType');
  const definitions = agentType ? [getTemplateAgentType(agentType)] : listTemplateAgentTypes();
  if (definitions.some((definition) => !definition)) {
    return Response.json({ error: 'Unknown agent type' }, { status: 400 });
  }

  try {
    // An agent type's id is its templates' type.
    const lists = await Promise.all(
      definitions.map((definition) => getDaos().templates.list(user.userId, definition!.id)),
    );
    // Skip templates with content we can't read, instead of failing the whole list.
    const templates = lists
      .flat()
      .map(fromStoredTemplate)
      .filter((template) => template !== null);
    return Response.json({ templates });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/** Saves a new template for an agent type, owned by the logged-in counsellor. Returns it with its id. */
export async function POST(req: NextRequest) {
  const user = await requireUserId(req);
  if ('response' in user) return user.response;

  const body = await readBody(req, parseNewTemplate, 'Invalid template');
  if ('response' in body) return body.response;

  try {
    const stored = await getDaos().templates.create(user.userId, toStoredTemplate(body.value));
    return Response.json({ template: fromStoredTemplate(stored) }, { status: 201 });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
