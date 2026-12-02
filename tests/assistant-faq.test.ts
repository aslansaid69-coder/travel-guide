import test from "node:test";
import assert from "node:assert/strict";
import { bestFaq, detectLang, rankPlaces, wantsPrice } from "../lib/assistant/faq";

test("detectLang picks Kazakh, Russian or English from the message", () => {
  assert.equal(detectLang("Қанша тұрады?", "en"), "kk");
  assert.equal(detectLang("Сколько стоит тур?", "en"), "ru");
  assert.equal(detectLang("How much is a tour?", "ru"), "en");
  assert.equal(detectLang("123", "ru"), "ru");
});

test("bestFaq answers booking, payment and price questions", () => {
  assert.equal(bestFaq("How do I pay by card?")?.id, "payment");
  assert.equal(bestFaq("Сколько стоит?")?.id, "price");
  assert.equal(bestFaq("qwerty")?.id, undefined);
  assert.ok(wantsPrice("сколько стоит Чарын"));
});

test("rankPlaces matches names in any language and ignores noise", () => {
  const places = [
    { id: "charyn", name: "Charyn Canyon", nameRu: "Чарынский каньон", nameKk: "Шарын шатқалы", category: "nature", description: "" },
    { id: "kok-tobe", name: "Kok Tobe", nameRu: "Кок-Тобе", nameKk: "Көктөбе", category: "activity", description: "Hill with city views" },
  ];
  assert.deepEqual(rankPlaces("сколько стоит Чарынский каньон", places).map((p) => p.id), ["charyn"]);
  assert.deepEqual(rankPlaces("Kok Tobe tickets", places).map((p) => p.id), ["kok-tobe"]);
  assert.deepEqual(rankPlaces("hello", places), []);
  // Everyday words never pick a place: "can" is not "Canyon", "with" is not in a name.
  assert.deepEqual(rankPlaces("Can I rent a drone with a pilot for a wedding shoot?", places), []);
  assert.deepEqual(rankPlaces("Can you help me?", places), []);
  assert.deepEqual(rankPlaces("charyn canyon tour", places).map((p) => p.id), ["charyn"]);
});
