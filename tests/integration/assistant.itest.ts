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

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString()) as Body;
}
const server = createServer(async (req, res) => {
  requests.push(await readBody(req));
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify({ choices: [{ message: { content: "Kok Tobe is lovely at sunset. Approximate price only." } }], usage: { prompt_tokens: 50, completion_tokens: 9 } }));
});

test.before(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  process.env.GROQ_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.after(() => server.close());

async function collect(userText: string, lang: "en" | "ru" | "kk" = "en") {
  const { runAssistant } = await import("../../lib/assistant/run");
  const { assistantSettingsSchema } = await import("../../lib/assistant/settings");
  const events = [];
  for await (const e of runAssistant({ history: [], userText, lang, settings: assistantSettingsSchema.parse({}) })) events.push(e);
  return events;
}
const done = (events: Awaited<ReturnType<typeof collect>>) => events.find((e) => e.type === "done") as { text: string; tools: string[] };

test("AI answer is grounded in our places and the estimate engine", async () => {
  process.env.GROQ_API_KEY = "test-key";
  status = 200;
  const events = await collect("How much is Kok Tobe for 3 people?");
  const d = done(events);
  assert.match(d.text, /Kok Tobe/);
  assert.deepEqual(d.tools, ["search", "estimate", "groq"]);
  const system = requests.at(-1)!.messages[0].content;
  assert.match(system, /"id":"kok-tobe"/, "matching place sent as DATA");
  assert.match(system, /"travellers":3/, "estimate for the stated group size");
  assert.match(system, /Never invent/);
});

test("free limit hit (429) falls back to the built-in answer with real prices", async () => {
  status = 429;
  const d = done(await collect("Сколько стоит Кок-Тобе?", "en"));
  assert.ok(d.tools.includes("faq"));
  assert.match(d.text, /Из нашего каталога/, "answers in the traveller's language");
  assert.match(d.text, /₸|price not found/);
});

test("no key: FAQ answers general questions and never throws", async () => {
  delete process.env.GROQ_API_KEY;
  const d = done(await collect("How do I pay by card?"));
  assert.match(d.text, /Stripe/);
  const none = done(await collect("zzzz qqqq"));
  assert.match(none.text, /\/build/);
});
