import { legalTemplateKind } from '@/server/legalTemplateMapper';
import { savedTemplateListRoutes } from '@/server/savedTemplateRoutes';

/**
 * The logged-in counsellor's own legal templates, not the built-in ones: GET lists them, newest
 * first; POST saves one.
 */
export const { GET, POST } = savedTemplateListRoutes(legalTemplateKind);
