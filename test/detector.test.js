import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, applyRewrites, splitSentences, numbers } from "../public/detector.js";

const AI = `In today's fast-paced world, technology plays a pivotal role in our lives. Additionally, it fosters seamless communication, highlighting its importance. It is not just a tool, but a testament to human ingenuity. Furthermore, it enhances productivity, creativity, and collaboration. Moreover, we must delve into its intricate landscape.`;
const HUMAN = `I bought the bike on a Tuesday. Rain. The shop guy said the brakes were fine, and I believed him for about two hours, until the hill behind the library proved otherwise and I ended up in a hedge. Lesson learned.`;

test("splitSentences keeps offsets that map back to the text", () => {
  const t = "One. Two?  Three!\nFour";
  for (const s of splitSentences(t)) assert.equal(t.slice(s.start, s.end), s.text);
  assert.deepEqual(splitSentences(t).map((s) => s.text), ["One.", "Two?", "Three!", "Four"]);
});

test("AI-style text scores high, plain human text scores low", () => {
  const a = analyze(AI), h = analyze(HUMAN);
  assert.ok(a.score >= 60, `AI score ${a.score}`);
  assert.ok(h.score < 30, `human score ${h.score}`);
  assert.ok(a.sentences.filter((s) => s.flagged).length >= 4);
  assert.equal(h.sentences.filter((s) => s.flagged).length, 0);
});

test("applyRewrites replaces only chosen sentences", () => {
  const t = "Alpha one. Beta two. Gamma three.";
  const s = splitSentences(t);
  assert.equal(applyRewrites(t, s, { 1: "B2." }), "Alpha one. B2. Gamma three.");
});

test("numbers extracts figures for the fact check", () => {
  assert.deepEqual(numbers("Sales rose 12% to $3,400 in 2024."), ["12%", "3,400", "2024"]);
});

test("empty input does not throw", () => {
  assert.equal(analyze("").score, 0);
});
