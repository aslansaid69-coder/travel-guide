/**
 * The free assistant (lib/assistant/run.ts): grounded Groq call against a local fake
 * OpenAI-compatible server, and the built-in FAQ fallback when AI is unavailable.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

type Body = { model: string; messages: { role: string; content: string }[] };
const requests: Body[] = [];
let status = 200;
/** Fake Gemini: the first configured model is "retired" (404); the fallback model answers. */
let geminiReject = false;
const geminiStatus = (model: string) => (geminiReject ? 400 : model === "gemini-retired" ? 404 : 200);

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString()) as Body;
}
const server = createServer(async (req, res) => {
  const b = await readBody(req);
  requests.push(b);
  const code = b.model.startsWith("gemini") ? geminiStatus(b.model) : status;
  res.writeHead(code, { "content-type": "application/json" });
  if (code === 400) return res.end(JSON.stringify([{ error: { message: "API key not valid. Please pass a valid API key. AIzaSyFAKE123" } }]));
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

test("Google Gemini key: answers alone, and takes over when Groq hits its free limit", async () => {
  const base = process.env.GROQ_BASE_URL;
  process.env.GEMINI_BASE_URL = base;
  process.env.GEMINI_MODEL = "gemini-retired";
  delete process.env.GROQ_API_KEY;
  process.env.GOOGLE_API_KEY = "test-google-key";
  status = 200;
  reply = "Kok Tobe is lovely at sunset. Approximate price only.";
  let d = done(await collect("How much is Kok Tobe for 2 people?"));
  assert.ok(d.tools.includes("gemini") && d.tools.includes("ai"), d.tools.join());
  assert.equal(requests.at(-1)!.model, "gemini-flash-latest", "a retired model falls through to the next one");
  process.env.GROQ_API_KEY = "test-key";
  status = 429;
  d = done(await collect("How much is Kok Tobe for 2 people?"));
  assert.ok(d.tools.includes("gemini"), "Groq limit → Gemini answers");
  delete process.env.GOOGLE_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.GEMINI_MODEL;
  status = 200;
});

test("admin AI test shows the provider's own reason and never echoes a key", async () => {
  const { aiDiagnose } = await import("../../lib/ai/groq");
  process.env.GEMINI_BASE_URL = process.env.GROQ_BASE_URL;
  process.env.GEMINI_API_KEY = "test-google-key";
  geminiReject = true;
  const [r] = await aiDiagnose();
  assert.equal(r.ok, false);
  assert.match(r.message, /Google Gemini says: API key not valid/);
  assert.doesNotMatch(r.message, /AIzaSyFAKE/);
  geminiReject = false;
  const [ok] = await aiDiagnose();
  assert.equal(ok.ok, true);
  delete process.env.GEMINI_API_KEY;
});
