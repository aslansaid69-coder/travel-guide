import "server-only";
import { boundedBody } from "@/lib/updates/body";
import { HttpError } from "@/lib/hub/security";

/**
 * Groq free tier (OpenAI-compatible chat API, Llama models). Server-only: the key
 * (GROQ_API_KEY) never reaches the browser. GROQ_MODEL overrides the default model.
 */
export const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
export const aiConfigured = () => !!process.env.GROQ_API_KEY;

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export class AiUnavailable extends HttpError {}

export async function groqChat(
  messages: ChatMessage[],
  opts: { json?: boolean; maxTokens?: number; temperature?: number; timeoutMs?: number } = {},
) {
  if (!process.env.GROQ_API_KEY)
    throw new AiUnavailable(503, "AI is not configured: add the free GROQ_API_KEY in Vercel (console.groq.com → API Keys).");
  let response: Response;
  try {
    response = await fetch(`${process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1"}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages,
        max_tokens: opts.maxTokens ?? 900,
        temperature: opts.temperature ?? 0.4,
        ...(opts.json ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 20000),
      cache: "no-store",
    });
  } catch {
    throw new AiUnavailable(503, "The AI service is unreachable right now.");
  }
  if (response.status === 429) throw new AiUnavailable(429, "The free AI limit is reached for now. Please try again later.");
  if (response.status === 401 || response.status === 403) throw new AiUnavailable(503, "The AI key was rejected. Check GROQ_API_KEY.");
  if (!response.ok) throw new AiUnavailable(503, "The AI service is temporarily unavailable.");
  const data = JSON.parse(await boundedBody(response, 200_000)) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = data.choices?.[0]?.message?.content?.trim() || "";
  if (!text) throw new AiUnavailable(503, "The AI returned an empty answer.");
  return { text, usage: { input: data.usage?.prompt_tokens ?? 0, output: data.usage?.completion_tokens ?? 0 } };
}
