import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { rewrite } from "../lib/rewrite.js";

test("without an API key, rewrite runs the claude CLI and keeps only requested indexes", async () => {
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_AUTH_TOKEN;
  delete process.env.VERCEL;
  process.env.CLAUDE_BIN = fileURLToPath(new URL("./fixtures/fake-claude.js", import.meta.url));
  const out = await rewrite({ sentences: ["Fine.", "It plays a pivotal role."], flagged: [{ index: 1, reasons: ["stock wording"] }] });
  assert.deepEqual(out.rewrites, { 1: "plain" });
});
