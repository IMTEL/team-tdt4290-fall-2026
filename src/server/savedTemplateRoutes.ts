import type { NextRequest } from 'next/server';

import { getDaos, type NewStoredTemplate, type StoredTemplate } from './dao';
import { databaseErrorResponse } from './errorResponse';
import { notFound, readBody, requireUserId } from './routeHelpers';

/** One kind of template the counsellor saves in our database, such as a stillingsmal. */
export type SavedTemplateKind<New, Saved> = TemplateKind<New, Saved> & {
  /** The stored templates' type. */
  type: string;
};

/**
 * What `savedTemplateRoutes` needs to know about a kind of template. A kind that spans several
 * stored types, like the interviewer templates (one per agent type), has no single `type`.
 */
export type TemplateKind<New, Saved> = {
  /** The template from a request body, or null if it is not valid. */
  parse: (body: unknown) => New | null;
  toStored: (template: New) => NewStoredTemplate;
  /** The template from what is stored, or null if it is of another type or the wrong shape. */
  fromStored: (stored: StoredTemplate) => Saved | null;
  /** The 400 message for a body `parse` rejects. Default 'Invalid template'. */
  invalidError?: string;
};

type Params = { params: Promise<{ templateId: string }> };

/** GET lists the logged-in counsellor's own templates of this kind, newest first; POST saves one. */
export function savedTemplateListRoutes<New, Saved>(kind: SavedTemplateKind<New, Saved>) {
  async function GET(req: NextRequest) {
    const user = await requireUserId(req);
    if ('response' in user) return user.response;

    try {
      const stored = await getDaos().templates.list(user.userId, kind.type);
      // One we can't read is left out, so it doesn't hide the others.
      const templates = stored.map(kind.fromStored).filter((template) => template !== null);
      return Response.json({ templates });
    } catch (error) {
      return databaseErrorResponse(error);
    }
  }

  async function POST(req: NextRequest) {
    const user = await requireUserId(req);
    if ('response' in user) return user.response;

    const body = await readBody(req, kind.parse, kind.invalidError ?? 'Invalid template');
    if ('response' in body) return body.response;

    try {
      const stored = await getDaos().templates.create(user.userId, kind.toStored(body.value));
      return Response.json({ template: kind.fromStored(stored) }, { status: 201 });
    } catch (error) {
      return databaseErrorResponse(error);
    }
  }

  return { GET, POST };
}

/**
 * GET, PUT and DELETE for one of the logged-in counsellor's own templates of this kind. The DAO
 * only finds the counsellor's own; these routes also check the type, so they never read, change or
 * delete a template of another kind.
 */
export function savedTemplateRoutes<New, Saved>(kind: TemplateKind<New, Saved>) {
  async function ownOfKind(userId: string, templateId: string): Promise<Saved | null> {
    const stored = await getDaos().templates.get(userId, templateId);
    return stored && kind.fromStored(stored);
  }

  async function GET(req: NextRequest, { params }: Params) {
    const user = await requireUserId(req);
    if ('response' in user) return user.response;

    const { templateId } = await params;

    try {
      const template = await ownOfKind(user.userId, templateId);
      return template ? Response.json({ template }) : notFound();
    } catch (error) {
      return databaseErrorResponse(error);
    }
  }

  async function PUT(req: NextRequest, { params }: Params) {
    const user = await requireUserId(req);
    if ('response' in user) return user.response;

    const body = await readBody(req, kind.parse, kind.invalidError ?? 'Invalid template');
    if ('response' in body) return body.response;

    const { templateId } = await params;

    try {
      if (!(await ownOfKind(user.userId, templateId))) return notFound();
      const stored = await getDaos().templates.update(
        user.userId,
        templateId,
        kind.toStored(body.value),
      );
      return stored ? Response.json({ template: kind.fromStored(stored) }) : notFound();
    } catch (error) {
      return databaseErrorResponse(error);
    }
  }

  async function DELETE(req: NextRequest, { params }: Params) {
    const user = await requireUserId(req);
    if ('response' in user) return user.response;

    const { templateId } = await params;

    try {
      if (!(await ownOfKind(user.userId, templateId))) return notFound();
      const deleted = await getDaos().templates.delete(user.userId, templateId);
      return deleted ? new Response(null, { status: 204 }) : notFound();
    } catch (error) {
      return databaseErrorResponse(error);
    }
  }

  return { GET, PUT, DELETE };
}
