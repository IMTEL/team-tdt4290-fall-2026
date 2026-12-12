import { legalTemplateKind } from '@/server/legalTemplateMapper';
import { savedTemplateRoutes } from '@/server/savedTemplateRoutes';

/** One of the logged-in counsellor's own legal templates: read, replace or delete it. */
export const { GET, PUT, DELETE } = savedTemplateRoutes(legalTemplateKind);
