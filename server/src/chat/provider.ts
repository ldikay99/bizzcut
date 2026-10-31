// The model behind the editor's AI chat, behind one small interface: a provider takes the conversation so far (in a
// neutral shape), the tool declarations and the limits, runs ONE model step (streaming its text) and answers with the
// text, the tool calls it wants and the tokens it used. The agent loop (chat/agent.ts) runs the tools and calls it
// again. Gemini (the Gemini API, or Vertex AI express mode) is implemented (chat/gemini.ts); other providers plug in
// through chat/setup.ts.

/** A tool the model may call: name, what it does, its arguments as JSON Schema. */
export interface ToolDecl {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  /** the provider's call id, or one we made up (`c1`, `c2`...) */
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolOutcome {
  id: string;
  name: string;
  /** what the tool answered (parsed JSON, or text) */
  result: unknown;
  isError: boolean;
  /** images the tool answered with (a still frame), base64 */
  images?: { mimeType: string; data: string }[];
}

/** One message of the conversation in the provider-neutral shape. */
export type ChatMessage =
  /** `images`: pictures the user attached to this message (the model sees them) */
  | { role: 'user'; text: string; images?: { mimeType: string; data: string }[] }
  /** `native`: the provider's own record of this step (e.g. Gemini parts with their thought signatures), sent back as
   *  it came when the same turn goes on */
  | { role: 'assistant'; text: string; calls?: ToolCall[]; native?: unknown }
  | { role: 'tool'; outcomes: ToolOutcome[] };

export interface Usage {
  input: number;
  output: number;
  total: number;
  /** input tokens the provider served from its cache (billed at a lower rate), when it says */
  cached?: number;
}

export interface StepRequest {
  system: string;
  messages: ChatMessage[];
  tools: ToolDecl[];
  /** none = the model must answer in text (the tools stay declared so earlier calls still make sense) */
  toolChoice?: 'auto' | 'none' | 'any';
  maxOutputTokens: number;
  signal: AbortSignal;
  /** each piece of text as it streams in */
  onText?: (delta: string) => void;
}

export interface StepResult {
  text: string;
  calls: ToolCall[];
  usage: Usage;
  /** why the model stopped: stop, max_tokens, safety, other */
  finish: string;
  native?: unknown;
}

/** A research call: the web (search) and pages or a video the user linked, answered in text with its sources. */
export interface GroundRequest {
  /** what to find out */
  prompt: string;
  /** pages to read (url context) */
  urls?: string[];
  /** a video to watch (a YouTube url) */
  video?: string;
  /** search the web (default true when no video) */
  search?: boolean;
  signal: AbortSignal;
}

export interface GroundResult {
  text: string;
  sources: { title?: string; url: string }[];
  usage: Usage;
  model: string;
}

export interface ChatProvider {
  readonly name: string;
  readonly model: string;
  step(req: StepRequest): Promise<StepResult>;
  /** research with the provider's own web search / url reading / video understanding (absent = not available) */
  ground?(req: GroundRequest): Promise<GroundResult>;
}

/** A provider error the user can read: what happened and what to do, never the key or the raw answer. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public code: 'auth' | 'quota' | 'unavailable' | 'bad_request' | 'network' | 'aborted',
    public status?: number,
  ) {
    super(message);
  }
}
