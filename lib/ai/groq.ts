import "server-only";
import { boundedBody } from "@/lib/updates/body";
import { AiUnavailable } from "./errors";
import { geminiConfigured, geminiDiagnose, geminiModels } from "./gemini";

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

export const aiConfigured = () => aiProviders().length > 0 || geminiConfigured();
/** Human label of the configured AI, e.g. "Google Gemini · gemini-2.5-flash → Groq · llama…". */
export const aiLabel = () =>
  [
    ...(geminiConfigured() ? [`Google Gemini · ${geminiModels()[0]}`] : []),
    ...aiProviders()
      .filter((p) => p.id === "groq")
      .map((p) => `${p.name} · ${p.models[0]}`),
  ].join(" → ") || "not configured";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type AiProviderId = Provider["id"];

export { AiUnavailable };

type Opts = { json?: boolean; maxTokens?: number; temperature?: number; timeoutMs?: number; only?: Provider["id"][] };

async function providerReason(response: Response) {
  try {
    const raw = await boundedBody(response, 20_000);
    const j = JSON.parse(raw) as { error?: { message?: string } | string } | { error?: { message?: string } }[];
    const e = Array.isArray(j) ? j[0]?.error : j.error;
    const msg = typeof e === "string" ? e : e?.message || "";
    // Never echo anything that looks like a key back.
    return msg.replace(/(AIza|gsk_)[\w-]+/g, "***").replace(/\s+/g, " ").slice(0, 220);
  } catch {
    return "";
  }
}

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
  if (!response.ok) {
    // Keep the provider's own short reason ("API key not valid", "API not enabled…") for the admin test.
    const reason = await providerReason(response);
    const tail = reason ? ` (${p.name} says: ${reason})` : "";
    if (response.status === 404) throw new AiUnavailable(404, `${p.name} model ${model} is not available.${tail}`);
    if (response.status === 429) throw new AiUnavailable(429, `The free AI limit is reached for now.${tail}`);
    if (response.status === 400 || response.status === 401 || response.status === 403)
      throw new AiUnavailable(503, `The ${p.name} key was rejected. Check it in Vercel → Environment Variables.${tail}`);
    throw new AiUnavailable(503, `${p.name} is temporarily unavailable (HTTP ${response.status}).${tail}`);
  }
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
  const providers = aiProviders().filter((p) => !opts.only || opts.only.includes(p.id));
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

/** Admin "Test AI connection": one tiny request per configured provider, with the provider's reason on failure. */
export async function aiDiagnose() {
  const out: { provider: string; model: string; ok: boolean; message: string }[] = [];
  if (geminiConfigured()) out.push(await geminiDiagnose());
  for (const p of aiProviders().filter((x) => x.id === "groq")) {
    let done = false;
    for (const model of p.models) {
      try {
        const r = await callOnce(p, model, [{ role: "user", content: "Reply with the single word OK." }], { maxTokens: 5, timeoutMs: 15000 });
        out.push({ provider: p.name, model, ok: true, message: `Working. Reply: ${r.text.slice(0, 40)}` });
        done = true;
        break;
      } catch (error) {
        const e = error instanceof AiUnavailable ? error : new AiUnavailable(503, "Unexpected error.");
        if (e.status === 404) continue;
        out.push({ provider: p.name, model, ok: false, message: e.message });
        done = true;
        break;
      }
    }
    if (!done) out.push({ provider: p.name, model: p.models.join(", "), ok: false, message: "None of the model names is available for this key." });
  }
  return out;
}
