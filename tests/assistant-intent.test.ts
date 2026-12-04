import test from "node:test";
import assert from "node:assert/strict";
import { detectIntent } from "../lib/assistant/intent";

test("greetings in three languages", () => {
  for (const g of ["привет", "Привет!", "привет 👋", "Здравствуйте", "добрый день", "hello", "Hi there!", "hey", "Сәлем", "Сәлеметсіз бе", "салам"])
    assert.equal(detectIntent(g), "greeting", g);
});
test("a greeting with a real question is a travel question", () => {
  assert.equal(detectIntent("привет, сколько стоит тур на 3 места?"), "travel");
  assert.equal(detectIntent("hello, can you recommend a guide?"), "travel");
});
test("thanks and bye", () => {
  assert.equal(detectIntent("спасибо!"), "thanks");
  assert.equal(detectIntent("thank you"), "thanks");
  assert.equal(detectIntent("пока"), "bye");
});
test("travel vs off-topic", () => {
  assert.equal(detectIntent("сколько стоит тур на 3 места?"), "travel");
  assert.equal(detectIntent("посоветуй гида"), "travel");
  assert.equal(detectIntent("what's on this weekend?"), "offtopic");
  assert.equal(detectIntent("what concerts are on this weekend?"), "travel");
  assert.equal(detectIntent("напиши код на python для сортировки"), "offtopic");
  assert.equal(detectIntent("who won the world cup 2022"), "offtopic");
  assert.equal(detectIntent("Kolsai", true), "travel");
});
