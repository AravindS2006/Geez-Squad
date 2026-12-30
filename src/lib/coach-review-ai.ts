import 'server-only';
import { ApiError } from './security';
import {
  REVIEW_DRAFT_CONSENT_VERSION,
  assertDeidentifiedPayload,
  normalizeAiDraftResponse,
  type CoachAiStatus,
  type CoachReviewDraft,
  type DeidentifiedReviewPayload,
} from './coach-review';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';
const AI_TIMEOUT_MS = 15_000;

function resolveAiConfig(env: Readonly<Record<string, string | undefined>> = process.env): {
  apiKey: string;
  baseUrl: string;
  model: string;
} | null {
  const apiKey = env.COACH_AI_API_KEY?.trim();
  if (!apiKey) return null;
  const rawBase = env.COACH_AI_BASE_URL?.trim() || DEFAULT_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(rawBase);
  } catch {
    return null;
  }
  const isLoopback =
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === 'localhost' ||
    parsed.hostname === '[::1]';
  if (
    parsed.protocol !== 'https:' &&
    !(parsed.protocol === 'http:' && isLoopback && env.NODE_ENV !== 'production')
  ) {
    return null;
  }
  const model = env.COACH_AI_MODEL?.trim() || DEFAULT_MODEL;
  return {
    apiKey,
    baseUrl: rawBase.replace(/\/+$/, ''),
    model,
  };
}

/**
 * Returns only whether optional AI drafting is configured — never returns keys, URLs, or secrets.
 */
export function coachAiStatus(
  env: Readonly<Record<string, string | undefined>> = process.env,
): CoachAiStatus {
  return {
    configured: resolveAiConfig(env) !== null,
    consentVersion: REVIEW_DRAFT_CONSENT_VERSION,
  };
}

const SYSTEM_PROMPT = [
  'You are a fitness studio coaching assistant helping a human coach draft a weekly review.',
  'You receive ONLY deidentified aggregate training and self-reported recovery metrics for "Member".',
  'Rules:',
  '- Do NOT diagnose, prescribe medical advice, or claim clinical accuracy.',
  '- Do NOT assume a missing workout or check-in means a missed session or lack of effort.',
  '- Do NOT claim any workout plan was assigned automatically; every suggestion requires coach approval.',
  '- Keep tone supportive, concise, practical, and evidence-grounded.',
  '- Return ONLY a valid JSON object matching exactly these keys:',
  '  { "summary": string, "observations": string[], "suggestedReply": string, "nextSteps": string[] }',
  '- Address the member warmly without inventing a name (use "Hi there" or neutral phrasing).',
].join('\n');

/**
 * Calls the studio's configured OpenAI-compatible chat completions endpoint with a strictly
 * deidentified aggregate payload. Throws ApiError on misconfiguration or upstream failure
 * without leaking credentials or raw provider payloads.
 */
export async function generateDeidentifiedAiDraft(
  payload: DeidentifiedReviewPayload,
  options: {
    forbiddenTokens?: string[];
    env?: Readonly<Record<string, string | undefined>>;
    fetchImpl?: typeof fetch;
    now?: Date;
  } = {},
): Promise<CoachReviewDraft> {
  const config = resolveAiConfig(options.env ?? process.env);
  if (!config) {
    throw new ApiError(
      503,
      'Optional AI drafting is not configured for this studio. Use the local evidence draft instead.',
      'COACH_AI_NOT_CONFIGURED',
    );
  }

  // Re-verify zero PII immediately before egress.
  try {
    assertDeidentifiedPayload(payload, options.forbiddenTokens);
  } catch {
    throw new ApiError(
      400,
      'This draft payload failed the deidentification safety check and was not sent.',
      'DEIDENTIFICATION_FAILED',
    );
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  let response: Response;
  try {
    response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.3,
        max_tokens: 700,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: JSON.stringify({
              instruction:
                'Draft a concise coaching weekly review from these deidentified metrics.',
              metrics: payload,
            }),
          },
        ],
      }),
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(
      502,
      'Could not reach the configured AI drafting service. Use the local evidence draft instead.',
      'COACH_AI_UNAVAILABLE',
    );
  }

  if (!response.ok) {
    throw new ApiError(
      502,
      'The configured AI drafting service returned an error. Use the local evidence draft instead.',
      'COACH_AI_UPSTREAM_ERROR',
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(
      502,
      'The AI drafting service returned unreadable JSON.',
      'COACH_AI_INVALID',
    );
  }

  const content = (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]
    ?.message?.content;
  if (typeof content !== 'string') {
    throw new ApiError(502, 'The AI drafting service returned an empty draft.', 'COACH_AI_INVALID');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(content);
  } catch {
    throw new ApiError(
      502,
      'The AI drafting service returned malformed draft JSON.',
      'COACH_AI_INVALID',
    );
  }

  try {
    return normalizeAiDraftResponse(parsedJson, {
      windowDays: payload.windowDays,
      focus: payload.focus,
      now: options.now,
    });
  } catch {
    throw new ApiError(502, 'The AI draft did not match the safety schema.', 'COACH_AI_INVALID');
  }
}
