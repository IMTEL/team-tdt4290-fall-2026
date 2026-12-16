import { ChatError } from '@/components/chat/sendToAgent';
import type { AgentTemplate } from '@/data/templates';
import type { AdvancedSettings } from '@/domain/advancedSettings';
import type { AgentTypeDefinition, AnswerSources, Answers } from '@/domain/agentTypes/types';
import { withBasePath } from '@/lib/basePath';

const GENERIC_ERROR = 'Noe gikk galt. Prøv igjen.';

async function postJson(url: string, body: unknown): Promise<Response> {
  try {
    return await fetch(withBasePath(url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (cause) {
    throw new ChatError('Fikk ikke kontakt med serveren. Sjekk nettverket og prøv igjen.', {
      cause,
    });
  }
}

/** The message to show for a failed response. Never the server's own text. */
function errorFor(res: Response): ChatError {
  if (res.status === 401) {
    return new ChatError('Du er logget ut. Logg inn på nytt for å fortsette.');
  }
  if (res.status === 504) {
    return new ChatError('Det tok for lang tid å få svar. Prøv igjen.');
  }
  if (res.status === 400) {
    return new ChatError('Agenten ble ikke godtatt. Sjekk navnet og de avanserte innstillingene.');
  }
  return new ChatError(GENERIC_ERROR);
}

/**
 * Saves the wizard's answers as a new agent owned by the logged-in counsellor, with the template
 * and profile the interviewer and job seeker came from. Without `advanced` the server uses the
 * default model, temperature, max tokens and built prompt. Without `avatar` (or with null) the
 * agent shows the default image.
 */
export async function saveConfiguredAgent(
  name: string,
  definition: AgentTypeDefinition,
  configuration: Answers,
  sources: AnswerSources = {},
  advanced?: AdvancedSettings,
  avatar?: string | null,
): Promise<string> {
  const res = await postJson('/api/agents', {
    name,
    type: definition.id,
    configuration,
    sources,
    advanced,
    avatar,
  });
  if (!res.ok) throw errorFor(res);

  const data = await res.json().catch(() => null);
  if (typeof data?.id !== 'string') throw new ChatError(GENERIC_ERROR);
  return data.id;
}

function isTemplate(value: unknown): value is AgentTemplate {
  if (typeof value !== 'object' || value === null) return false;
  const template = value as Record<string, unknown>;
  return (
    typeof template.id === 'string' &&
    typeof template.agentType === 'string' &&
    typeof template.title === 'string' &&
    typeof template.description === 'string' &&
    typeof template.persona === 'string' &&
    Array.isArray(template.focus) &&
    template.focus.every((item) => typeof item === 'string')
  );
}

/**
 * The templates the counsellor has saved for one agent type, newest first. Not the built-in ones.
 * Throws Error if they could not be loaded.
 */
export async function fetchSavedTemplates(
  agentType: string,
  signal?: AbortSignal,
): Promise<AgentTemplate[]> {
  const url = `/api/templates?agentType=${encodeURIComponent(agentType)}`;
  const res = await fetch(withBasePath(url), { cache: 'no-store', signal });
  if (!res.ok) throw new Error(`Could not load templates: ${res.status}`);

  const data = await res.json().catch(() => null);
  if (!Array.isArray(data?.templates) || !data.templates.every(isTemplate)) {
    throw new Error('Invalid templates from the server');
  }
  return data.templates;
}
