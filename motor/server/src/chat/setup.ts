// Which model the chat uses and its limits, from the server's environment. The key is read from REEL_AI_API_KEY only
// and never leaves the provider: it is not in the Config object, not in any answer, log line or event, and the
// engine's environment never inherits it (config.ts cleanEnv).
import { HttpError } from '../types.js';
import { geminiProvider } from './gemini.js';
import type { ChatProvider } from './provider.js';

/** Limits of the chat, from the environment (each has a default). */
export interface ChatLimits {
  /** tool steps (model calls that asked for tools) per turn */
  maxSteps: number;
  /** output tokens per model call */
  maxOutputTokens: number;
  /** tokens (in + out, every step summed) per turn: the loop stops past it */
  turnTokens: number;
  /** turns per user per hour */
  turnsPerHour: number;
  /** turns of the conversation kept (and sent back to the model) per project and user */
  historyTurns: number;
  /** longest message the user may send, characters */
  maxMessage: number;
  /** longest tool answer sent to the model, characters (longer ones are cut, the model is told) */
  maxToolChars: number;
}

const int = (v: string | undefined, d: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v !== '' ? Math.min(max, Math.max(min, Math.round(n))) : d;
};

export function chatLimits(env: NodeJS.ProcessEnv = process.env): ChatLimits {
  return {
    maxSteps: int(env.REEL_AI_MAX_STEPS, 20, 1, 40),
    maxOutputTokens: int(env.REEL_AI_MAX_OUTPUT_TOKENS, 16384, 256, 65536),
    turnTokens: int(env.REEL_AI_TURN_TOKENS, 400_000, 5_000, 2_000_000),
    turnsPerHour: int(env.REEL_AI_TURNS_PER_HOUR, 30, 1, 10_000),
    historyTurns: int(env.REEL_AI_HISTORY_TURNS, 6, 0, 30),
    maxMessage: 4000,
    maxToolChars: 12_000,
  };
}

/** The default model (measured 2026-10-30, docs/ROADMAP.md): the strongest one the key reaches, with low thinking
 *  (as good on the eval set as its default thinking, a third cheaper). REEL_AI_MODEL / REEL_AI_THINKING override. */
export const DEFAULT_MODELS: Record<string, string> = {
  gemini: 'gemini-4-argon',
  vertex: 'gemini-4-argon',
};
export const DEFAULT_THINKING = 'low';

/** Providers with an adapter today. */
export const PROVIDERS = ['gemini', 'vertex'] as const;
/** Providers the interface is ready for (named so the error says what is coming, not "unknown"). */
const PLANNED = ['anthropic', 'openai', 'openrouter'];

/** What the server has: no key -> null (the chat answers "not set up"). */
export function chatSetup(env: NodeJS.ProcessEnv = process.env): { provider: string; model: string; key: string } | null {
  const key = (env.REEL_AI_API_KEY ?? '').trim();
  if (!key) return null;
  const provider = (env.REEL_AI_PROVIDER ?? '').trim().toLowerCase() || 'gemini';
  const model = (env.REEL_AI_MODEL ?? '').trim() || DEFAULT_MODELS[provider] || '';
  return { provider, model, key };
}

/** The provider the environment names, or null without a key. A provider without an adapter is a clear error. */
export function providerFromEnv(env: NodeJS.ProcessEnv = process.env, fetchFn: typeof fetch = fetch): ChatProvider | null {
  const s = chatSetup(env);
  if (!s) return null;
  if (s.provider === 'gemini' || s.provider === 'vertex') {
    // thinking: REEL_AI_THINKING, else low for the default model, else the model's own default
    const thinking = (env.REEL_AI_THINKING ?? '').trim() || (s.model === DEFAULT_MODELS[s.provider] ? DEFAULT_THINKING : '');
    return geminiProvider({ key: s.key, model: s.model, vertex: s.provider === 'vertex', fetch: fetchFn, thinking });
  }
  if (PLANNED.includes(s.provider)) throw new HttpError(501, `the AI provider "${s.provider}" is not available yet on this server: use REEL_AI_PROVIDER=gemini or vertex`);
  throw new HttpError(500, `unknown AI provider "${s.provider}" (REEL_AI_PROVIDER): use gemini or vertex`);
}
