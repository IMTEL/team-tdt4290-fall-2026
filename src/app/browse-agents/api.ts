import type { AdvancedSettings } from '@/domain/advancedSettings';
import type { AnswerSources, Answers } from '@/domain/agentTypes/types';
import type { Agent } from '@/lib/types';
import { withBasePath } from '@/lib/basePath';

const GENERIC_ERROR = 'Noe gikk galt. Prøv igjen.';

// Only the list sends these, so an agent may come without them. The update answer does not.
const LIST_FIELDS = [
  'avatar',
  'type',
  'typeLabel',
  'stilling',
  'bransje',
  'vanskelighetsgrad',
  'intervjuer',
  'intervjutype',
  'intervjuerMal',
] as const;

function isAgent(value: unknown): value is Agent {
  if (typeof value !== 'object' || value === null) return false;
  const agent = value as Record<string, unknown>;
  return (
    typeof agent.id === 'string' &&
    typeof agent.name === 'string' &&
    typeof agent.description === 'string' &&
    typeof agent.lastUpdated === 'string' &&
    typeof agent.llmModel === 'string' &&
    (typeof agent.temperature === 'number' || agent.temperature === null) &&
    (typeof agent.maxTokens === 'number' || agent.maxTokens === null) &&
    typeof agent.prompt === 'string' &&
    (agent.isPublished === undefined || typeof agent.isPublished === 'boolean') &&
    isOptionalText(agent.publicName) &&
    isOptionalText(agent.publicDescription) &&
    LIST_FIELDS.every((field) => isOptionalText(agent[field]))
  );
}

/** True for text, null, or a missing field. */
function isOptionalText(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

/**
 * Loads the signed-in counsellor's agents. The cookie goes with the request, and `no-store`
 * means an agent saved a moment ago is in the list. Throws Error with a Norwegian message.
 */
export async function fetchAgents(): Promise<Agent[]> {
  let res: Response;
  try {
    res = await fetch(withBasePath('/api/agents'), { cache: 'no-store' });
  } catch (cause) {
    throw new Error(GENERIC_ERROR, { cause });
  }
  if (!res.ok) throw new Error(GENERIC_ERROR);

  const data = await res.json().catch(() => null);
  if (!data || !Array.isArray(data.agents) || !data.agents.every(isAgent)) {
    throw new Error(GENERIC_ERROR);
  }
  return data.agents;
}

/** The Norwegian message for a failed save. Never the server's own text. */
function saveErrorMessage(status: number): string {
  if (status === 401) return 'Du er logget ut. Logg inn på nytt og prøv igjen.';
  if (status === 400) return 'Endringene ble ikke godtatt. Sjekk feltene og prøv igjen.';
  if (status === 404) return 'Fant ikke agenten. Den kan ha blitt slettet.';
  if (status === 504) return 'Det tok for lang tid å få svar. Prøv igjen.';
  if (status === 403) return 'Bare eieren kan slette agenten.';
  return GENERIC_ERROR;
}

/** The Norwegian message for a failed edit. Never the server's own text. */
function editErrorMessage(status: number): string {
  if (status === 403) return 'Bare eieren kan endre en publisert agent.';
  return saveErrorMessage(status);
}

/**
 * Calls one of our agent routes. Throws Error with a Norwegian message if the server can't be
 * reached, or with `errorMessage(status)` if it answers with an error.
 */
async function send(
  url: string,
  init: RequestInit,
  errorMessage: (status: number) => string = saveErrorMessage,
): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(withBasePath(url), init);
  } catch (cause) {
    throw new Error('Fikk ikke kontakt med serveren. Sjekk nettverket og prøv igjen.', { cause });
  }
  if (!res.ok) throw new Error(errorMessage(res.status));
  return res;
}

function withJson(method: 'POST' | 'PUT', body: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

const agentUrl = (id: string, path = '') => `/api/agents/${encodeURIComponent(id)}${path}`;

/**
 * Saves a new name, new answers, their sources, new advanced settings and a new avatar for an
 * agent, and returns the updated agent. Without `advanced` the agent keeps the settings it has,
 * and without `avatar` it keeps its avatar. `null` gives it the default image.
 * Throws Error with a Norwegian message that can be shown as it is.
 */
export async function updateAgent(
  id: string,
  name: string,
  answers: Answers,
  sources: AnswerSources = {},
  advanced?: AdvancedSettings,
  avatar?: string | null,
): Promise<Agent> {
  const res = await send(
    agentUrl(id),
    withJson('PUT', { name, answers, sources, advanced, avatar }),
    editErrorMessage,
  );

  const data = await res.json().catch(() => null);
  if (!isAgent(data?.agent)) throw new Error(GENERIC_ERROR);
  return data.agent;
}

/**
 * Saves a new agent made from another agent, with the name, answers, advanced settings and avatar
 * from the clone form, and returns the new agent's id. Without `advanced` the clone gets the
 * original's settings, and without `avatar` the original's avatar. The original is not changed.
 * Throws Error with a Norwegian message that can be shown as it is.
 */
export async function cloneAgent(
  id: string,
  name: string,
  answers: Answers,
  sources: AnswerSources = {},
  advanced?: AdvancedSettings,
  avatar?: string | null,
): Promise<string> {
  const res = await send(
    agentUrl(id, '/clone'),
    withJson('POST', { name, answers, sources, advanced, avatar }),
  );

  const data = await res.json().catch(() => null);
  if (typeof data?.id !== 'string') throw new Error(GENERIC_ERROR);
  return data.id;
}

export type Publication = { isPublished: boolean; publicName: string; publicDescription: string };

/** The Norwegian message for a failed publish or hide. Never the server's own text. */
function publishErrorMessage(status: number): string {
  if (status === 403) return 'Bare eieren kan publisere eller gjemme agenten.';
  if (status === 400)
    return 'Navnet eller beskrivelsen ble ikke godtatt. Sjekk feltene og prøv igjen.';
  return saveErrorMessage(status);
}

async function sendPublication(id: string, init: RequestInit): Promise<Publication> {
  const res = await send(agentUrl(id, '/publish'), init, publishErrorMessage);

  const data = await res.json().catch(() => null);
  const publication = data?.publication;
  if (
    typeof publication?.isPublished !== 'boolean' ||
    typeof publication.publicName !== 'string' ||
    typeof publication.publicDescription !== 'string'
  ) {
    throw new Error(GENERIC_ERROR);
  }
  return publication;
}

/**
 * Makes an agent available in The Candidate, with the name and short description its users see.
 * Throws Error with a Norwegian message that can be shown as it is.
 */
export async function publishAgent(
  id: string,
  publicName: string,
  publicDescription: string,
): Promise<Publication> {
  return sendPublication(id, withJson('POST', { publicName, publicDescription }));
}

/** Hides an agent from The Candidate. Throws Error with a Norwegian message. */
export async function unpublishAgent(id: string): Promise<Publication> {
  return sendPublication(id, { method: 'DELETE' });
}

/** Deletes an agent */
export async function deleteAgent(id: string): Promise<void> {
  await send(agentUrl(id), { method: 'DELETE' });
}
