/**
 * The free assistant (lib/assistant/run.ts): grounded Groq call against a local fake
 * OpenAI-compatible server, and the built-in FAQ fallback when AI is unavailable.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

type Body = { model: string; messages: { role: string; content: string }[] };
type GeminiBody = {
  contents: { role: string; parts: { text?: string; functionCall?: unknown; functionResponse?: { name: string; response: { result: unknown } } }[] }[];
  systemInstruction?: { parts: { text: string }[] };
  tools?: { functionDeclarations: { name: string }[] }[];
  generationConfig?: { temperature?: number; maxOutputTokens?: number; thinkingConfig?: { thinkingBudget?: number; thinkingLevel?: string } };
};
const requests: Body[] = [];
const geminiRequests: { model: string; url: string; body: GeminiBody }[] = [];
let status = 200;
/** Fake Gemini (native API used by the Google Gen AI SDK). A "retired" model answers 404. */
let geminiReject = false;
/** Model names that answer 404 ("no longer available to new users"). */
const retired = new Set(["gemini-retired"]);
/** What GET /models returns (the key's own model list). */
let modelList: { name: string; supportedActions: string[] }[] = [];
/** Models that refuse a thinking setting with HTTP 400. */
const noThinking = new Set<string>();
let geminiLimit = false;
/** When set, Gemini first asks to call this tool, then answers with `reply`. */
let geminiToolCall: { name: string; args: Record<string, unknown> } | null = null;

async function readJson(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString() || "{}");
}
const server = createServer(async (req, res) => {
  const body = await readJson(req);
  if (req.method === "GET" && /\/models(\?|$)/.test(req.url || "")) {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ models: modelList }));
  }
  const gm = /\/models\/([^/:]+):generateContent/.exec(req.url || "");
  if (gm) {
    const model = gm[1];
    geminiRequests.push({ model, url: req.url || "", body });
    const send = (code: number, payload: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(payload));
    };
    if (geminiReject) return send(400, { error: { code: 400, message: "API key not valid. Please pass a valid API key. AIzaSyFAKE123", status: "INVALID_ARGUMENT" } });
    if (geminiLimit) return send(429, { error: { code: 429, message: "Resource has been exhausted", status: "RESOURCE_EXHAUSTED" } });
    if (retired.has(model)) return send(404, { error: { code: 404, message: `This model models/${model} is no longer available to new users.`, status: "NOT_FOUND" } });
    if (noThinking.has(model) && (body as GeminiBody).generationConfig?.thinkingConfig)
      return send(400, { error: { code: 400, message: "Thinking level is not supported for this model.", status: "INVALID_ARGUMENT" } });
    const answered = (body as GeminiBody).contents.some((c) => c.parts.some((p) => p.functionResponse));
    if (geminiToolCall && !answered)
      return send(200, { candidates: [{ content: { role: "model", parts: [{ functionCall: geminiToolCall }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 5 } });
    return send(200, { candidates: [{ content: { role: "model", parts: [{ text: reply }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 60, candidatesTokenCount: 12 } });
  }
  const b = body as Body;
  requests.push(b);
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify({ choices: [{ message: { content: reply } }], usage: { prompt_tokens: 50, completion_tokens: 9 } }));
});

test.before(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  process.env.GROQ_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.after(() => server.close());

let reply = "Kok Tobe is lovely at sunset. Approximate price only.";

async function collect(userText: string, lang: "en" | "ru" | "kk" = "en", mode: "bot" | "ai" = "ai") {
  const { runAssistant } = await import("../../lib/assistant/run");
  const { assistantSettingsSchema } = await import("../../lib/assistant/settings");
  const events = [];
  for await (const e of runAssistant({ history: [], userText, lang, settings: assistantSettingsSchema.parse({ mode }) })) events.push(e);
  return events;
}
const done = (events: Awaited<ReturnType<typeof collect>>) => events.find((e) => e.type === "done") as { text: string; tools: string[] };
const sqlOf = async () => (await import("../../lib/db")).database();

test("AI answer is grounded in our places and the estimate engine", async () => {
  process.env.GROQ_API_KEY = "test-key";
  status = 200;
  const d = done(await collect("How much is Kok Tobe for 3 people?"));
  assert.match(d.text, /Kok Tobe/);
  assert.ok(d.tools.includes("estimate") && d.tools.includes("groq") && d.tools.includes("ai"));
  const system = requests.at(-1)!.messages[0].content;
  assert.match(system, /"id":"kok-tobe"/, "matching place sent as DATA");
  assert.match(system, /"travellers":3/, "estimate for the stated group size");
  assert.match(system, /Never invent/);
  assert.match(system, /\[\[NO_INFO\]\]/, "AI is told how to report missing information");
});

test("free limit hit (429) falls back to the built-in answer with real prices", async () => {
  status = 429;
  const d = done(await collect("Сколько стоит Кок-Тобе?", "en"));
  assert.ok(d.tools.includes("current-site-bot"));
  assert.match(d.text, /Из нашего каталога/, "answers in the traveller's language");
  assert.match(d.text, /₸|цена не найдена/);
});

test("unknown question: honest 'no info', queued once for the admin with a counter", async () => {
  delete process.env.GROQ_API_KEY;
  const sql = await sqlOf();
  await sql`DELETE FROM assistant_unanswered`;
  await sql`DELETE FROM assistant_knowledge`;
  const d = done(await collect("Do you rent snowboards for children?", "en", "bot"));
  assert.match(d.text, /no information about that/);
  assert.ok(d.tools.includes("no-info"));
  await collect("do you rent children snowboards", "en", "bot");
  await new Promise((r) => setTimeout(r, 200));
  const rows = await sql`SELECT question,asked_count,status FROM assistant_unanswered`;
  assert.equal(rows.length, 1);
  assert.equal(Number(rows[0].asked_count), 2);
});

test("AI saying [[NO_INFO]] is replaced by the honest reply and queued", async () => {
  process.env.GROQ_API_KEY = "test-key";
  status = 200;
  reply = "[[NO_INFO]]";
  const d = done(await collect("Есть ли в Медеу камера хранения?", "ru"));
  reply = "Kok Tobe is lovely at sunset. Approximate price only.";
  assert.match(d.text, /пока нет информации/);
  await new Promise((r) => setTimeout(r, 200));
  const sql = await sqlOf();
  assert.ok((await sql`SELECT 1 FROM assistant_unanswered WHERE question ILIKE '%камера хранения%'`).length);
});

test("admin teaches an answer: question closes and the bot uses it in every language", async () => {
  delete process.env.GROQ_API_KEY;
  const { saveKnowledge } = await import("../../lib/assistant/teach-store");
  const sql = await sqlOf();
  const open = (await sql`SELECT id FROM assistant_unanswered WHERE question ILIKE '%snowboard%' AND status='open'`)[0];
  await saveKnowledge(
    { question: "Do you rent snowboards?", keywords: "snowboard, сноуборд", answerEn: "Yes — Shymbulak rental, from 8 000 ₸ a day (checked Dec 2026).", answerRu: "Да — прокат на Шымбулаке, от 8 000 ₸ в день.", unansweredId: String(open.id) },
    "it-admin",
  );
  assert.equal((await sql`SELECT status FROM assistant_unanswered WHERE id=${String(open.id)}`)[0].status, "answered");
  const en = done(await collect("Can I rent a snowboard?", "en", "bot"));
  assert.match(en.text, /Shymbulak rental/);
  assert.ok(en.tools.includes("taught"));
  const ru = done(await collect("Где взять сноуборд?", "ru", "bot"));
  assert.match(ru.text, /прокат на Шымбулаке/);
  await assert.rejects(saveKnowledge({ question: "Empty?", answerEn: "" }, "it-admin"), /at least one language/);
});

test("greetings get a greeting back without any AI call, in the user's language", async () => {
  process.env.GEMINI_API_KEY = "test-google-key";
  process.env.GEMINI_BASE_URL = process.env.GROQ_BASE_URL;
  const before = geminiRequests.length;
  const ru = done(await collect("привет", "en"));
  assert.match(ru.text, /^Привет! 👋 Я помощник сайта/);
  assert.deepEqual(ru.tools, ["smalltalk"]);
  const en = done(await collect("Hello!", "ru"));
  assert.match(en.text, /^Hi! 👋/);
  assert.equal(done(await collect("спасибо", "ru")).tools[0], "smalltalk");
  assert.equal(geminiRequests.length, before, "no AI quota used for small talk");
  delete process.env.GEMINI_API_KEY;
});

test("Gemini (official SDK): system instruction, history, low temperature, token limit, and tool calls into our database", async () => {
  process.env.GEMINI_API_KEY = "test-google-key";
  process.env.GEMINI_BASE_URL = process.env.GROQ_BASE_URL;
  process.env.GEMINI_MODEL = "gemini-retired";
  reply = "Тур на Кок-Тобе для 2 человек — примерно от … ₸. Цена ориентировочная.";
  geminiToolCall = { name: "estimate_tour", args: { placeIds: ["kok-tobe"], adults: 2 } };
  const { runAssistant } = await import("../../lib/assistant/run");
  const { assistantSettingsSchema } = await import("../../lib/assistant/settings");
  const events = [];
  for await (const e of runAssistant({
    history: [
      { role: "user", content: "Хочу на Кок-Тобе" },
      { role: "assistant", content: "Отличный выбор!" },
    ],
    userText: "сколько стоит тур на 3 места?",
    lang: "ru",
    settings: assistantSettingsSchema.parse({ mode: "ai" }),
  }))
    events.push(e);
  const d = done(events);
  geminiToolCall = null;
  assert.ok(d.tools.includes("gemini") && d.tools.includes("estimate_tour"), d.tools.join());
  const calls = geminiRequests.slice(-3);
  assert.equal(calls[0].model, "gemini-retired");
  assert.equal(calls[1].model, "gemini-3.5-flash", "retired model → next model");
  assert.equal(calls[1].body.generationConfig!.thinkingConfig!.thinkingLevel, "MINIMAL", "3.x: minimal thinking for fast answers");
  const first = calls[1].body;
  assert.match(first.systemInstruction!.parts[0].text, /travel assistant of the "Almaty, with love" website/);
  assert.match(first.systemInstruction!.parts[0].text, /Reply in: Russian/);
  assert.match(first.systemInstruction!.parts[0].text, /"id":"kok-tobe"/, "place index from our DB");
  assert.equal(first.generationConfig!.temperature, 0.3);
  assert.equal(first.generationConfig!.maxOutputTokens, 600);
  assert.deepEqual(first.contents.map((c) => c.role), ["user", "model", "user"], "conversation history is passed");
  assert.ok(first.tools![0].functionDeclarations.some((f) => f.name === "search_places"));
  const second = calls[2].body;
  const fr = second.contents.at(-1)!.parts[0].functionResponse!;
  assert.equal(fr.name, "estimate_tour");
  assert.match(JSON.stringify(fr.response.result), /approximateTotal/, "the tool answered from our pricing engine");
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
  reply = "Kok Tobe is lovely at sunset. Approximate price only.";
});

test("every known Gemini name retired: the key's own model list is used (newest Flash, no preview/embedding)", async () => {
  process.env.GEMINI_API_KEY = "test-google-key";
  process.env.GEMINI_BASE_URL = process.env.GROQ_BASE_URL;
  const { geminiModels, geminiChat, rankFlashModels } = await import("../../lib/ai/gemini");
  for (const m of geminiModels()) retired.add(m);
  modelList = [
    { name: "models/text-embedding-004", supportedActions: ["embedContent"] },
    { name: "models/gemini-9.0-flash", supportedActions: ["generateContent"] },
    { name: "models/gemini-9.1-flash-lite", supportedActions: ["generateContent"] },
    { name: "models/gemini-9.1-flash", supportedActions: ["generateContent"] },
    { name: "models/gemini-9.1-flash-image-preview", supportedActions: ["generateContent"] },
  ];
  assert.deepEqual(rankFlashModels(modelList), ["gemini-9.1-flash", "gemini-9.1-flash-lite", "gemini-9.0-flash"]);
  noThinking.add("gemini-9.1-flash");
  reply = "Hello from the newest Flash.";
  const r = await geminiChat({ system: "s", history: [], user: "hi" });
  assert.equal(r.model, "gemini-9.1-flash");
  assert.equal(r.text, "Hello from the newest Flash.");
  const last = geminiRequests.at(-1)!;
  assert.equal(last.model, "gemini-9.1-flash");
  assert.equal(last.body.generationConfig?.thinkingConfig, undefined, "a model that refuses thinking is retried without it");
  // The working model is remembered and tried first next time.
  assert.equal(geminiModels()[0], "gemini-9.1-flash");
  const before = geminiRequests.length;
  await geminiChat({ system: "s", history: [], user: "hi again" });
  assert.deepEqual(geminiRequests.slice(before).map((x) => x.model), ["gemini-9.1-flash", "gemini-9.1-flash"], "straight to the working model (thinking retry included)");
  for (const m of [...retired]) if (m !== "gemini-retired") retired.delete(m);
  noThinking.clear();
  reply = "Kok Tobe is lovely at sunset. Approximate price only.";
  delete process.env.GEMINI_API_KEY;
});

test("Gemini rate limit → Groq answers; both down → built-in answer, never an error", async () => {
  process.env.GEMINI_API_KEY = "test-google-key";
  process.env.GEMINI_BASE_URL = process.env.GROQ_BASE_URL;
  process.env.GROQ_API_KEY = "test-key";
  geminiLimit = true;
  status = 200;
  let d = done(await collect("How much is Kok Tobe for 2 people?"));
  assert.ok(d.tools.includes("groq"), d.tools.join());
  status = 429;
  d = done(await collect("How much is Kok Tobe for 2 people?"));
  assert.ok(d.tools.includes("current-site-bot"), d.tools.join());
  assert.match(d.text, /Kok/);
  geminiLimit = false;
  status = 200;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
});

test("off-topic question without AI: polite redirect, and the team is NOT notified", async () => {
  const sql = await sqlOf();
  const before = Number((await sql`SELECT count(*)::int AS n FROM assistant_unanswered`)[0].n);
  const d = done(await collect("напиши код на python для сортировки", "ru", "bot"));
  assert.match(d.text, /помогаю только с поездками/);
  assert.ok(d.tools.includes("offtopic"));
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(Number((await sql`SELECT count(*)::int AS n FROM assistant_unanswered`)[0].n), before);
});

test("admin AI test shows the provider's own reason and never echoes a key", async () => {
  const { aiDiagnose } = await import("../../lib/ai/groq");
  process.env.GEMINI_BASE_URL = process.env.GROQ_BASE_URL;
  process.env.GEMINI_API_KEY = "test-google-key";
  geminiReject = true;
  const [r] = await aiDiagnose();
  assert.equal(r.ok, false);
  assert.match(r.message, /API key not valid/);
  assert.doesNotMatch(r.message, /AIzaSyFAKE/);
  geminiReject = false;
  const [ok] = await aiDiagnose();
  assert.equal(ok.ok, true, ok.message);
  delete process.env.GEMINI_API_KEY;
});
