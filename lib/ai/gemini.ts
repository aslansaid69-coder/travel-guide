import "server-only";
import { ApiError, GoogleGenAI, ThinkingLevel, Type, type Content, type FunctionDeclaration, type Part } from "@google/genai";
import { AiUnavailable } from "./errors";

/**
 * Google Gemini through the official Google Gen AI SDK (free tier key from aistudio.google.com).
 * Server-only: GEMINI_API_KEY never reaches the browser.
 */
export const geminiKey = () =>
  process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_AI_API_KEY || "";
export const geminiConfigured = () => !!geminiKey();

/**
 * Tried in order; a retired name (404) moves on to the next. Google retires model names for new
 * keys over time (2.5 → 3.x), so when every name here is gone we ask the API which Flash models
 * this key may use (see discoverModels) instead of failing.
 */
export const geminiModels = () =>
  [...new Set([working, process.env.GEMINI_MODEL, "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-2.5-flash"])].filter(
    (m): m is string => !!m,
  );
/** The model that last answered (tried first next time, per server instance). */
let working = "";
let discovered: string[] | null = null;

/** Ranks the key's own text models: Flash before Flash-Lite, newest version first; no preview/audio/image/embedding. */
export function rankFlashModels(models: { name?: string; supportedActions?: string[] }[]) {
  const version = (n: string) => Number(/gemini-(\d+(?:\.\d+)?)/.exec(n)?.[1] ?? 0);
  return models
    .filter((m) => (m.supportedActions ?? ["generateContent"]).includes("generateContent"))
    .map((m) => String(m.name || "").replace(/^models\//, ""))
    .filter((n) => /^gemini-[\d.]+-flash(-lite)?(-\d+)?$/.test(n) || /^gemini-flash(-lite)?-latest$/.test(n))
    .sort((a, b) => version(b) - version(a) || Number(a.includes("lite")) - Number(b.includes("lite")) || a.localeCompare(b));
}

async function discoverModels(): Promise<string[]> {
  if (discovered) return discovered;
  const found: { name?: string; supportedActions?: string[] }[] = [];
  const pager = await ai().models.list({ config: { pageSize: 100 } });
  for await (const m of pager) found.push(m);
  discovered = rankFlashModels(found).slice(0, 4);
  return discovered;
}

/** Fast, cheap answers: no thinking on 2.5; minimal thinking on 3.x (dropped if a model refuses it). */
const thinkingFor = (model: string, allowed: boolean) =>
  !allowed ? {} : model.includes("2.5") ? { thinkingConfig: { thinkingBudget: 0 } } : /gemini-[3-9]/.test(model) ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } } : {};

let client: { key: string; ai: GoogleGenAI } | null = null;
function ai() {
  const key = geminiKey();
  if (!key) throw new AiUnavailable(503, "Gemini is not configured (GEMINI_API_KEY).");
  if (client?.key !== key)
    client = {
      key,
      ai: new GoogleGenAI({
        apiKey: key,
        httpOptions: { timeout: 20_000, ...(process.env.GEMINI_BASE_URL ? { baseUrl: process.env.GEMINI_BASE_URL } : {}) },
      }),
    };
  return client.ai;
}

export type ToolHandler = (args: Record<string, unknown>) => Promise<unknown>;
export type GeminiTool = { declaration: FunctionDeclaration; run: ToolHandler };
export { Type };

const mask = (s: string) => s.replace(/(AIza|gsk_)[\w-]+/g, "***").replace(/\s+/g, " ").slice(0, 220);

function mapError(error: unknown, model: string): AiUnavailable {
  if (error instanceof AiUnavailable) return error;
  if (error instanceof ApiError) {
    const why = mask(error.message || "");
    if (error.status === 404) return new AiUnavailable(404, `Gemini model ${model} is not available. (${why})`);
    if (error.status === 429) return new AiUnavailable(429, `The free Gemini limit is reached for now. (${why})`);
    if (error.status === 400 || error.status === 401 || error.status === 403)
      return new AiUnavailable(503, `The Gemini key was rejected. Check GEMINI_API_KEY in Vercel. (${why})`);
    return new AiUnavailable(503, `Gemini is temporarily unavailable (HTTP ${error.status}).`);
  }
  return new AiUnavailable(503, "Gemini is unreachable right now.");
}

/**
 * One assistant turn: system instruction + history + the new message, with function calling.
 * The model may call our tools (database lookups) up to `maxRounds` times before answering.
 */
export async function geminiChat(opts: {
  system: string;
  history: { role: "user" | "assistant"; content: string }[];
  user: string;
  tools?: GeminiTool[];
  maxRounds?: number;
  temperature?: number;
  maxOutputTokens?: number;
}) {
  const contents: Content[] = [
    ...opts.history.map((m): Content => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    { role: "user", parts: [{ text: opts.user }] },
  ];
  const tools = opts.tools ?? [];
  const byName = new Map(tools.map((t) => [t.declaration.name, t]));
  const used: string[] = [];
  let input = 0,
    output = 0;
  let last: AiUnavailable | undefined;
  const tried = new Set<string>();
  const attempt = async (model: string, thinking: boolean) => {
    const turn = [...contents];
    for (let round = 0; round <= (opts.maxRounds ?? 3); round++) {
      const r = await ai().models.generateContent({
        model,
        contents: turn,
        config: {
          systemInstruction: opts.system,
          temperature: opts.temperature ?? 0.3,
          maxOutputTokens: opts.maxOutputTokens ?? 600,
          ...thinkingFor(model, thinking),
          ...(tools.length && round < (opts.maxRounds ?? 3) ? { tools: [{ functionDeclarations: tools.map((t) => t.declaration) }] } : {}),
          abortSignal: AbortSignal.timeout(20_000),
        },
      });
      input += r.usageMetadata?.promptTokenCount ?? 0;
      output += r.usageMetadata?.candidatesTokenCount ?? 0;
      const calls = r.functionCalls ?? [];
      if (!calls.length) {
        const text = (r.text ?? "").trim();
        if (!text) throw new AiUnavailable(503, "Gemini returned an empty answer.");
        return text;
      }
      turn.push(r.candidates?.[0]?.content ?? { role: "model", parts: calls.map((c): Part => ({ functionCall: c })) });
      const responses: Part[] = [];
      for (const c of calls.slice(0, 4)) {
        const tool = byName.get(c.name || "");
        used.push(c.name || "?");
        let result: unknown;
        try {
          result = tool ? await tool.run((c.args as Record<string, unknown>) || {}) : { error: "unknown tool" };
        } catch {
          result = { error: "lookup failed" };
        }
        responses.push({ functionResponse: { id: c.id, name: c.name, response: { result } } });
      }
      turn.push({ role: "user", parts: responses });
    }
    throw new AiUnavailable(503, "Gemini did not finish its answer.");
  };
  const tryModel = async (model: string) => {
    tried.add(model);
    try {
      return await attempt(model, true);
    } catch (error) {
      // A model that does not accept the thinking setting: retry once without it.
      if (error instanceof ApiError && error.status === 400 && /thinking/i.test(error.message || "")) return await attempt(model, false);
      throw error;
    }
  };
  const run = async (models: string[]) => {
    for (const model of models) {
      if (tried.has(model)) continue;
      try {
        const text = await tryModel(model);
        working = model;
        return { text, model, tools: used, usage: { input, output } };
      } catch (error) {
        last = mapError(error, model);
        if (model === working) working = "";
        if (last.status !== 404) throw last;
      }
    }
    return null;
  };
  const first = await run(geminiModels());
  if (first) return first;
  // Every known name is retired for this key: ask Google which Flash models it may use.
  const found = await discoverModels().catch((error: unknown) => {
    throw mapError(error, "models.list");
  });
  const second = await run(found);
  if (second) return second;
  throw last ?? new AiUnavailable(503, "Gemini is unavailable.");
}

/** Admin "Test AI connection" for Gemini: one tiny request, with the provider's reason on failure. */
export async function geminiDiagnose() {
  try {
    const r = await geminiChat({ system: "Reply with one word.", history: [], user: "Say OK", maxOutputTokens: 10 });
    return { provider: "Google Gemini (SDK)", model: r.model, ok: true, message: `Working. Reply: ${r.text.slice(0, 40)}` };
  } catch (error) {
    const e = mapError(error, geminiModels()[0]);
    return { provider: "Google Gemini (SDK)", model: geminiModels()[0], ok: false, message: e.message };
  }
}
