import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { database } from "@/lib/db";
import { HttpError } from "@/lib/hub/security";
import { normalizeQuestion, type KnowledgeEntry } from "./teach";
import type { Lang } from "./faq";

const id = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 20)}`;

type Row = Record<string, unknown>;
const toEntry = (r: Row): KnowledgeEntry => ({
  id: String(r.id),
  question: String(r.question),
  keywords: String(r.keywords || ""),
  answer: { en: String(r.answer_en || ""), ru: String(r.answer_ru || ""), kk: String(r.answer_kk || "") },
  placeId: r.place_id ? String(r.place_id) : null,
});

/** Active taught answers (small table; matched in memory on every question). */
export async function activeKnowledge(): Promise<KnowledgeEntry[]> {
  try {
    const rows = await database()`SELECT id,question,keywords,answer_en,answer_ru,answer_kk,place_id FROM assistant_knowledge WHERE active ORDER BY updated_at DESC LIMIT 500`;
    return rows.map(toEntry);
  } catch {
    return [];
  }
}

/** Taught facts attached to specific places (price notes, parking, tips…). */
export async function knowledgeForPlaces(placeIds: string[]): Promise<KnowledgeEntry[]> {
  if (!placeIds.length) return [];
  try {
    const rows = await database()`SELECT id,question,keywords,answer_en,answer_ru,answer_kk,place_id FROM assistant_knowledge WHERE active AND place_id = ANY(${placeIds}::text[]) LIMIT 20`;
    return rows.map(toEntry);
  } catch {
    return [];
  }
}

/** Queues a question the bot could not answer; repeats increase the counter. Never throws. */
export async function recordUnanswered(question: string, language: Lang, conversationId?: string) {
  const normalized = normalizeQuestion(question) || question.toLowerCase().slice(0, 300);
  try {
    await database()`INSERT INTO assistant_unanswered(id,question,normalized,language,conversation_id)
      VALUES(${id("uq")},${question.slice(0, 1000)},${normalized},${language},${conversationId || null})
      ON CONFLICT (normalized) WHERE status='open'
      DO UPDATE SET asked_count=assistant_unanswered.asked_count+1,last_asked_at=now(),question=EXCLUDED.question`;
  } catch {
    // the answer still goes out even if logging fails
  }
}

const text = (max: number) => z.string().trim().max(max).default("");
export const knowledgeInput = z
  .object({
    id: z.string().regex(/^kn_[a-z0-9]{20}$/).optional().or(z.literal("").transform(() => undefined)),
    question: z.string().trim().min(3, "Write the question travellers ask.").max(300),
    keywords: text(400),
    answerEn: text(2000),
    answerRu: text(2000),
    answerKk: text(2000),
    placeId: text(120),
    active: z.boolean().default(true),
    unansweredId: text(40),
  })
  .refine((v) => v.answerEn || v.answerRu || v.answerKk, { message: "Write the answer in at least one language.", path: ["answerEn"] });

/** Creates or updates a taught answer; closes the unanswered question it answers. */
export async function saveKnowledge(raw: unknown, actorId: string) {
  const v = knowledgeInput.parse(raw);
  const sql = database();
  const placeId = v.placeId || null;
  if (placeId && !(await sql`SELECT 1 FROM hub_catalog WHERE id=${placeId}`).length) throw new HttpError(400, "Unknown place.");
  const key = v.id || id("kn");
  await sql`INSERT INTO assistant_knowledge(id,question,keywords,answer_en,answer_ru,answer_kk,place_id,active,created_by)
    VALUES(${key},${v.question},${v.keywords},${v.answerEn},${v.answerRu},${v.answerKk},${placeId},${v.active},${actorId})
    ON CONFLICT(id) DO UPDATE SET question=EXCLUDED.question,keywords=EXCLUDED.keywords,answer_en=EXCLUDED.answer_en,
      answer_ru=EXCLUDED.answer_ru,answer_kk=EXCLUDED.answer_kk,place_id=EXCLUDED.place_id,active=EXCLUDED.active,updated_at=now()`;
  if (v.unansweredId)
    await sql`UPDATE assistant_unanswered SET status='answered',knowledge_id=${key} WHERE id=${v.unansweredId}`;
  return key;
}

export async function deleteKnowledge(entryId: string) {
  const rows = await database()`DELETE FROM assistant_knowledge WHERE id=${z.string().regex(/^kn_[a-z0-9]{20}$/).parse(entryId)} RETURNING id`;
  if (!rows.length) throw new HttpError(404, "Answer not found.");
}

export async function dismissUnanswered(questionId: string) {
  const rows = await database()`UPDATE assistant_unanswered SET status='dismissed' WHERE id=${z.string().regex(/^uq_[a-z0-9]{20}$/).parse(questionId)} RETURNING id`;
  if (!rows.length) throw new HttpError(404, "Question not found.");
}
