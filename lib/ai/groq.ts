import "server-only";
import { boundedBody } from "@/lib/updates/body";
import { HttpError } from "@/lib/hub/security";

/**
 * Free AI providers behind one OpenAI-compatible chat call. Server-only: keys never reach the browser.
 * - Groq (Llama): GROQ_API_KEY, optional GROQ_MODEL.
 * - Google Gemini (AI Studio free tier): GEMINI_API_KEY (or GOOGLE_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY),
 *   optional GEMINI_MODEL. Uses Google's OpenAI-compatible endpoint.
 * Providers are tried in order; if one is down, rate-limited or rejects the key, the next one answers.
 * If all fail, callers fall back to the built-in site bot.
 */
type Provider = { id: "groq" | "gemini"; name: string; key: string; base: string; models: string[] };

const geminiKey = () =>
  process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_AI_API_KEY || "";

export const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-flash-latest";

export function aiProviders(): Provider[] {
  const list: Provider[] = [];
  if (process.env.GROQ_API_KEY)
    list.push({
      id: "groq",
      name: "Groq",
      key: process.env.GROQ_API_KEY,
      base: process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1",
      models: [GROQ_MODEL],
    });
  const g = geminiKey();
  if (g)
    list.push({
      id: "gemini",
      name: "Google Gemini",
      key: g,
      base: process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai",
      // A retired model name answers 404; then the next one is tried.
      models: [...new Set([GEMINI_MODEL, "gemini-flash-latest", "gemini-2.5-flash"])],
    });
  return list;
}

export const aiConfigured = () => aiProviders().length > 0;
/** Human label of the configured AI, e.g. "Google Gemini · gemini-flash-latest". */
export const aiLabel = () =>
  aiProviders()
    .map((p) => `${p.name} · ${p.models[0]}`)
    .join(" → ") || "not configured";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type AiProviderId = Provider["id"];

export class AiUnavailable extends HttpError {}

type Opts = { json?: boolean; maxTokens?: number; temperature?: number; timeoutMs?: number };

async function callOnce(p: Provider, model: string, messages: ChatMessage[], opts: Opts) {
  let response: Response;
  try {
    response = await fetch(`${p.base}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${p.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: opts.maxTokens ?? 900,
        temperature: opts.temperature ?? 0.4,
        ...(opts.json ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 20000),
      cache: "no-store",
    });
  } catch {
    throw new AiUnavailable(503, `${p.name} is unreachable right now.`);
  }
  if (response.status === 404) throw new AiUnavailable(404, `${p.name} model ${model} is not available.`);
  if (response.status === 429) throw new AiUnavailable(429, "The free AI limit is reached for now. Please try again later.");
  if (response.status === 400 || response.status === 401 || response.status === 403)
    throw new AiUnavailable(503, `The ${p.name} key was rejected. Check it in Vercel → Environment Variables.`);
  if (!response.ok) throw new AiUnavailable(503, `${p.name} is temporarily unavailable.`);
  const data = JSON.parse(await boundedBody(response, 200_000)) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = data.choices?.[0]?.message?.content?.trim() || "";
  if (!text) throw new AiUnavailable(503, "The AI returned an empty answer.");
  return {
    text,
    provider: p.id,
    usage: { input: data.usage?.prompt_tokens ?? 0, output: data.usage?.completion_tokens ?? 0 },
  };
}

/** One chat completion from the first free provider that answers. */
export async function aiChat(messages: ChatMessage[], opts: Opts = {}) {
  const providers = aiProviders();
  if (!providers.length)
    throw new AiUnavailable(
      503,
      "AI is not configured: add a free GROQ_API_KEY (console.groq.com) or GEMINI_API_KEY (aistudio.google.com) in Vercel.",
    );
  let last: AiUnavailable | undefined;
  for (const p of providers)
    for (const model of p.models) {
      try {
        return await callOnce(p, model, messages, opts);
      } catch (error) {
        if (!(error instanceof AiUnavailable)) throw error;
        last = error;
        if (error.status !== 404) break; // only a missing model tries the next model of the same provider
      }
    }
  throw last ?? new AiUnavailable(503, "The AI service is temporarily unavailable.");
}

/** Back-compat name used across the codebase. */
export const groqChat = aiChat;
