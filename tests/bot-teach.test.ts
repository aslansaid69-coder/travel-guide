import test from "node:test";
import assert from "node:assert/strict";
import { answerIn, matchKnowledge, normalizeQuestion, type KnowledgeEntry } from "../lib/assistant/teach";

const entries: KnowledgeEntry[] = [
  { id: "k1", question: "Is there parking at Big Almaty Lake?", keywords: "parking, парковка, тұрақ", answer: { en: "Yes, paid parking 1000 ₸.", ru: "Да, платная парковка 1000 ₸.", kk: "" }, placeId: null },
  { id: "k2", question: "Do you offer airport transfer?", keywords: "airport, трансфер, аэропорт", answer: { en: "Yes, from 8000 ₸.", ru: "", kk: "" }, placeId: null },
];

test("taught answers match by keyword in any language", () => {
  assert.equal(matchKnowledge("Где парковка у озера?", entries)[0]?.id, "k1");
  assert.equal(matchKnowledge("How do I get from the airport?", entries)[0]?.id, "k2");
  assert.deepEqual(matchKnowledge("Tell me a joke", entries), []);
});

test("taught answers match by the example question words", () => {
  assert.equal(matchKnowledge("parking Big Almaty Lake", entries)[0]?.id, "k1");
});

test("missing translation falls back to English", () => {
  assert.equal(answerIn(entries[1], "ru"), "Yes, from 8000 ₸.");
  assert.equal(answerIn(entries[0], "ru"), "Да, платная парковка 1000 ₸.");
});

test("repeated questions group under one normalised key", () => {
  assert.equal(normalizeQuestion("Is there WiFi at Kok Tobe?"), normalizeQuestion("kok tobe wifi is there"));
});
