// Gemini as the chat's model: the Gemini API (generativelanguage.googleapis.com, REEL_AI_PROVIDER=gemini, default) or
// Vertex AI express mode (aiplatform.googleapis.com, REEL_AI_PROVIDER=vertex). Both take the same body; one model step
// is a streamed `streamGenerateContent` (server-sent events), so the user sees the answer as it is written.
// Gemini 3 models sign their tool calls (`thoughtSignature`): the parts of a step are sent back exactly as they came
// while the same turn goes on (ChatMessage.native).
import { ProviderError, type ChatMessage, type ChatProvider, type GroundRequest, type GroundResult, type StepRequest, type StepResult, type ToolCall, type ToolDecl } from './provider.js';

type Part = Record<string, unknown> & {
  text?: string;
  thought?: boolean;
  functionCall?: { id?: string; name?: string; args?: Record<string, unknown> };
};
interface Content {
  role: 'user' | 'model';
  parts: Part[];
}

const BASES = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models',
  vertex: 'https://aiplatform.googleapis.com/v1/publishers/google/models',
};

/** Longest one model step may take (a stream that stalls is stopped). */
export const STEP_TIMEOUT_MS = 180_000;

/** Call ids we made up (the API did not give one): never sent back as an id. */
const LOCAL_ID = 'local-';

/** JSON Schema keys Gemini's `parametersJsonSchema` takes; everything else is dropped (zod extras, `$schema`). */
const SCHEMA_KEYS = new Set(['type', 'format', 'title', 'description', 'enum', 'items', 'minItems', 'maxItems', 'minimum', 'maximum', 'anyOf', 'properties', 'additionalProperties', 'required']);

/** A tool's JSON Schema in the subset Gemini accepts. */
export function geminiSchema(s: unknown): Record<string, unknown> {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return {};
  const src = s as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (k === 'oneOf' && Array.isArray(v)) out.anyOf = v.map(geminiSchema);
    else if (k === 'const' && (typeof v === 'string' || typeof v === 'number')) out.enum = [v];
    else if (!SCHEMA_KEYS.has(k)) continue;
    else if (k === 'properties' && v && typeof v === 'object') out.properties = Object.fromEntries(Object.entries(v).map(([p, x]) => [p, geminiSchema(x)]));
    else if (k === 'items') out.items = Array.isArray(v) ? geminiSchema(v[0]) : geminiSchema(v);
    else if (k === 'anyOf' && Array.isArray(v)) out.anyOf = v.map(geminiSchema);
    else if (k === 'additionalProperties') {
      if (v && typeof v === 'object') out.additionalProperties = geminiSchema(v);
    } else if ((k === 'maxItems' && typeof v === 'number' && v > 100) || ((k === 'maximum' || k === 'minimum') && typeof v === 'number' && Math.abs(v) > 1e9)) {
      // a large array or number bound makes Gemini refuse the declaration when every step must call a tool
      // (constrained decoding, mode ANY); the tool still validates it
      continue;
    } else if (k === 'enum' && Array.isArray(v)) {
      const vals = v.filter((x) => typeof x === 'string' || typeof x === 'number');
      if (vals.length) out.enum = vals;
    } else if (k === 'type' && Array.isArray(v)) {
      // ["string", "null"] -> anyOf of each type
      const types = v.filter((t): t is string => typeof t === 'string');
      if (types.length === 1) out.type = types[0];
      else if (types.length) out.anyOf = types.map((t) => ({ type: t }));
    } else out[k] = v;
  }
  if (Array.isArray(out.required) && out.properties && typeof out.properties === 'object') {
    out.required = (out.required as unknown[]).filter((r) => typeof r === 'string' && r in (out.properties as object));
  }
  return out;
}

function declaration(t: ToolDecl) {
  return { name: t.name, description: t.description, parametersJsonSchema: geminiSchema(t.parameters) };
}

/** The conversation as Gemini contents. */
export function geminiContents(messages: ChatMessage[]): Content[] {
  const out: Content[] = [];
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', parts: [...(m.images ?? []).map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.data } })), { text: m.text }] });
    else if (m.role === 'assistant') {
      if (Array.isArray(m.native) && m.native.length) out.push({ role: 'model', parts: m.native as Part[] });
      else {
        const parts: Part[] = [];
        if (m.text) parts.push({ text: m.text });
        for (const c of m.calls ?? []) parts.push({ functionCall: { ...(c.id.startsWith(LOCAL_ID) ? {} : { id: c.id }), name: c.name, args: c.args } });
        if (parts.length) out.push({ role: 'model', parts });
      }
    } else {
      const parts: Part[] = m.outcomes.map((o) => ({
        functionResponse: {
          ...(o.id.startsWith(LOCAL_ID) ? {} : { id: o.id }),
          name: o.name,
          response: o.isError ? { error: o.result } : { result: o.result },
        },
      }));
      for (const o of m.outcomes) for (const img of o.images ?? []) parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
      out.push({ role: 'user', parts });
    }
  }
  return out;
}

/** The message of a refused request, without the key (or anything that looks like one). */
function readable(text: string, key: string): string {
  let msg = text;
  try {
    const j = JSON.parse(text) as { error?: { message?: string } } | { error?: { message?: string } }[];
    const e = Array.isArray(j) ? j[0]?.error : j.error;
    if (e?.message) msg = e.message;
  } catch {
    /* plain text */
  }
  return msg.split(key).join('[key]').replace(/\bAQ\.[\w.-]{10,}|\bAIza[\w-]{20,}/g, '[key]').replace(/\s+/g, ' ').slice(0, 300);
}

function httpError(status: number, text: string, key: string, model: string): ProviderError {
  const why = readable(text, key);
  if (status === 401 || status === 403) return new ProviderError(`the AI provider refused the key (${status}): check REEL_AI_API_KEY and that it may use ${model}. ${why}`, 'auth', status);
  if (status === 404) return new ProviderError(`the AI model "${model}" was not found (404): set REEL_AI_MODEL. ${why}`, 'bad_request', status);
  if (status === 429) return new ProviderError(`the AI provider is busy or the key is out of quota (429): wait a minute and try again. ${why}`, 'quota', status);
  if (status >= 500) return new ProviderError(`the AI provider is not answering right now (${status}): try again in a moment.`, 'unavailable', status);
  return new ProviderError(`the AI provider refused the request (${status}): ${why}`, 'bad_request', status);
}

/** Server-sent events of a response body, one parsed `data:` object at a time. Safari-safe (no async iteration). */
async function readEvents(body: ReadableStream<Uint8Array>, onData: (obj: unknown) => void): Promise<void> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const flush = (block: string) => {
    const data = block
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).replace(/^ /, ''))
      .join('\n');
    if (!data.trim() || data.trim() === '[DONE]') return;
    onData(JSON.parse(data));
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      flush(block);
    }
  }
  buf += dec.decode();
  if (buf.trim()) flush(buf);
}

/** The research model: one with Google Search grounding, url context and video understanding. */
export const RESEARCH_MODEL = 'gemini-3.8-flash';

/** A grounded answer: its text and the pages it used (search results, read urls). */
export function groundedAnswer(j: unknown): { text: string; sources: { title?: string; url: string }[]; usage: { input: number; output: number; total: number } } {
  const r = (j ?? {}) as {
    candidates?: { content?: { parts?: Part[] }; groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] }; urlContextMetadata?: { urlMetadata?: { retrievedUrl?: string; urlRetrievalStatus?: string }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number };
  };
  const c = r.candidates?.[0];
  const text = (c?.content?.parts ?? []).filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('').trim();
  const sources: { title?: string; url: string }[] = [];
  for (const g of c?.groundingMetadata?.groundingChunks ?? []) if (g.web?.uri) sources.push({ ...(g.web.title ? { title: g.web.title } : {}), url: g.web.uri });
  for (const u of c?.urlContextMetadata?.urlMetadata ?? []) if (u.retrievedUrl && !/ERROR|UNSAFE|PAYWALL/.test(String(u.urlRetrievalStatus ?? ''))) sources.push({ url: u.retrievedUrl });
  const u = r.usageMetadata ?? {};
  const input = u.promptTokenCount ?? 0;
  const output = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
  return { text, sources: sources.slice(0, 12), usage: { input, output, total: u.totalTokenCount ?? input + output } };
}

export function geminiProvider(o: { key: string; model: string; vertex?: boolean; fetch?: typeof fetch; thinking?: string; researchModel?: string }): ChatProvider {
  const doFetch = o.fetch ?? fetch;
  const base = o.vertex ? BASES.vertex : BASES.gemini;
  const thinking = o.thinking ?? process.env.REEL_AI_THINKING?.trim();
  // (an empty thinking level = the model's own default)
  const researchModel = o.researchModel ?? (process.env.REEL_AI_RESEARCH_MODEL?.trim() || RESEARCH_MODEL);
  return {
    name: o.vertex ? 'vertex' : 'gemini',
    model: o.model,
    async ground(req: GroundRequest): Promise<GroundResult> {
      const urls = (req.urls ?? []).slice(0, 20);
      const parts: Part[] = [];
      if (req.video) parts.push({ fileData: { fileUri: req.video, mimeType: 'video/mp4' } });
      parts.push({ text: [req.prompt, urls.length ? `Pages to read:\n${urls.join('\n')}` : ''].filter(Boolean).join('\n\n') });
      const tools: Record<string, unknown>[] = [];
      if (!req.video && req.search !== false) tools.push({ googleSearch: {} });
      if (!req.video && urls.length) tools.push({ urlContext: {} });
      const body = {
        contents: [{ role: 'user', parts }],
        ...(tools.length ? { tools } : {}),
        generationConfig: { maxOutputTokens: 4096, ...(req.video ? { mediaResolution: 'MEDIA_RESOLUTION_LOW' } : {}) },
      };
      let res: Response;
      try {
        res = await doFetch(`${base}/${encodeURIComponent(researchModel)}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': o.key },
          body: JSON.stringify(body),
          signal: AbortSignal.any([req.signal, AbortSignal.timeout(STEP_TIMEOUT_MS)]),
        });
      } catch (err) {
        if (req.signal.aborted) throw new ProviderError('stopped', 'aborted');
        throw new ProviderError(`could not reach the AI provider: ${readable(String((err as Error)?.message ?? err), o.key)}`, 'network');
      }
      if (!res.ok) throw httpError(res.status, await res.text().catch(() => ''), o.key, researchModel);
      const a = groundedAnswer(await res.json());
      return { ...a, model: researchModel };
    },
    async step(req: StepRequest): Promise<StepResult> {
      const body = {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: geminiContents(req.messages),
        ...(req.tools.length ? { tools: [{ functionDeclarations: req.tools.map(declaration) }], toolConfig: { functionCallingConfig: { mode: req.toolChoice === 'none' ? 'NONE' : req.toolChoice === 'any' ? 'ANY' : 'AUTO' } } } : {}),
        generationConfig: { maxOutputTokens: req.maxOutputTokens, ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}) },
      };
      // a step that never ends (a stalled stream) stops after STEP_TIMEOUT, like the user's stop button
      const timeout = AbortSignal.timeout(STEP_TIMEOUT_MS);
      const signal = AbortSignal.any([req.signal, timeout]);
      const late = () => timeout.aborted && !req.signal.aborted;
      let res: Response;
      try {
        res = await doFetch(`${base}/${encodeURIComponent(o.model)}:streamGenerateContent?alt=sse`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': o.key },
          body: JSON.stringify(body),
          signal,
        });
      } catch (err) {
        if (late()) throw new ProviderError(`the AI did not answer within ${STEP_TIMEOUT_MS / 1000} s: try again`, 'unavailable');
        if (req.signal.aborted) throw new ProviderError('stopped', 'aborted');
        throw new ProviderError(`could not reach the AI provider: ${readable(String((err as Error)?.message ?? err), o.key)}`, 'network');
      }
      if (!res.ok || !res.body) throw httpError(res.status, await res.text().catch(() => ''), o.key, o.model);

      const parts: Part[] = [];
      const calls: ToolCall[] = [];
      let text = '';
      let finish = 'stop';
      let usage: StepResult['usage'] = { input: 0, output: 0, total: 0 };
      try {
        await readEvents(res.body, (chunk) => {
          const c = chunk as {
            error?: { message?: string; code?: number };
            candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
            usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; totalTokenCount?: number; cachedContentTokenCount?: number };
            promptFeedback?: { blockReason?: string };
          };
          if (c.error) throw httpError(c.error.code ?? 500, JSON.stringify(c), o.key, o.model);
          if (c.promptFeedback?.blockReason) finish = 'safety';
          const cand = c.candidates?.[0];
          for (const p of cand?.content?.parts ?? []) {
            if (p.functionCall?.name) {
              calls.push({ id: p.functionCall.id || `${LOCAL_ID}${calls.length + 1}`, name: p.functionCall.name, args: p.functionCall.args ?? {} });
              parts.push(p);
            } else if (typeof p.text === 'string' && !p.thought) {
              if (p.text) {
                text += p.text;
                req.onText?.(p.text);
              }
              parts.push(p);
            } else if (!p.thought || p.thoughtSignature) parts.push(p);
          }
          const fr = cand?.finishReason;
          if (fr) finish = fr === 'STOP' ? 'stop' : fr === 'MAX_TOKENS' ? 'max_tokens' : /SAFETY|BLOCK|PROHIBITED|SPII|RECITATION/.test(fr) ? 'safety' : fr.toLowerCase();
          const u = c.usageMetadata;
          if (u) {
            const input = u.promptTokenCount ?? 0;
            const output = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
            usage = { input, output, total: u.totalTokenCount ?? input + output, ...(u.cachedContentTokenCount ? { cached: u.cachedContentTokenCount } : {}) };
          }
        });
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        if (late()) throw new ProviderError(`the AI did not answer within ${STEP_TIMEOUT_MS / 1000} s: try again`, 'unavailable');
        if (req.signal.aborted) throw new ProviderError('stopped', 'aborted');
        throw new ProviderError(`the AI answer was cut off: ${readable(String((err as Error)?.message ?? err), o.key)}`, 'network');
      }
      return { text, calls, usage, finish, native: parts };
    },
  };
}
