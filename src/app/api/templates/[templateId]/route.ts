import { savedTemplateRoutes } from '@/server/savedTemplateRoutes';
import { agentTemplateKind } from '@/server/templateMapper';

/**
 * One of the logged-in counsellor's own interviewer templates: read, replace or delete it. A
 * template of another kind (a stillingsmal, a lovverk, ...) is not found here.
 */
export const { GET, PUT, DELETE } = savedTemplateRoutes(agentTemplateKind);
