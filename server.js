import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");
const PORT = Number(process.env.PORT) || 5177;
const MAX_CHARS = 30000;
// Lazy so the page still loads (and detection works) before a key is set.
let client;
const getClient = () => (client ??= new Anthropic());

const SYSTEM = `You edit sentences so they read like a careful human writer wrote them.
Rules:
- Keep the meaning, every fact, name, number, date, quote and claim exactly. Never add new facts.
- Keep the author's tone, register, tense and point of view. Match the surrounding text.
- Fix only what the listed reasons point at: stock wording, formulaic openers, "not just X but Y", trailing "-ing" commentary, habitual lists of three, em dashes, repeated openers.
- Prefer plain words and plain "is/has". Do not swap in rarer synonyms; no thesaurus words.
- Vary length naturally. A sentence may be split or merged with nothing else, but keep it within its slot.
- If a sentence is already fine, return it unchanged.
Return one rewrite per requested index.`;

const Output = z.object({
  rewrites: z.array(z.object({ index: z.number().int(), text: z.string() })),
});

const Body = z.object({
  sentences: z.array(z.string().max(2000)).max(600),
  flagged: z.array(z.object({ index: z.number().int().min(0), reasons: z.array(z.string().max(200)).max(10) })).min(1).max(200),
});

async function rewrite(body) {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN)
    throw Object.assign(new Error("No Anthropic API key. Put ANTHROPIC_API_KEY=... in .env and restart."), { status: 401 });
  const { sentences, flagged } = Body.parse(body);
  if (sentences.join(" ").length > MAX_CHARS) throw Object.assign(new Error(`Text over ${MAX_CHARS} characters`), { status: 413 });
  const wanted = new Set(flagged.filter((f) => f.index < sentences.length).map((f) => f.index));

  const doc = sentences.map((s, i) => `[${i}] ${s}`).join("\n");
  const asks = flagged
    .filter((f) => wanted.has(f.index))
    .map((f) => `[${f.index}] reasons: ${f.reasons.join("; ") || "reads machine-made"}`)
    .join("\n");

  const res = await getClient().beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: zodOutputFormat(Output) },
    system: SYSTEM,
    messages: [{
      role: "user",
      content: `Full text, one sentence per line, for context:\n<text>\n${doc}\n</text>\n\nRewrite only these sentences:\n${asks}`,
    }],
  });
  if (res.stop_reason === "refusal") throw Object.assign(new Error("Model declined this text"), { status: 422 });
  if (!res.parsed_output) throw new Error(`No usable output (stop_reason: ${res.stop_reason})`);

  // Trust boundary: keep only indexes we asked for.
  const rewrites = {};
  for (const r of res.parsed_output.rewrites) if (wanted.has(r.index) && r.text.trim()) rewrites[r.index] = r.text.trim();
  return { rewrites, usage: res.usage };
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

function send(res, status, data, type = "application/json") {
  res.writeHead(status, { "content-type": `${type}; charset=utf-8` });
  res.end(type === "application/json" ? JSON.stringify(data) : data);
}

http.createServer(async (req, res) => {
  try {
    if (req.method === "POST" && req.url === "/api/rewrite") {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 200000) return send(res, 413, { error: "Request too large" });
      }
      return send(res, 200, await rewrite(JSON.parse(raw)));
    }
    if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
    const url = new URL(req.url, "http://x").pathname;
    const file = path.normalize(path.join(PUBLIC, url === "/" ? "index.html" : url));
    if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: "Forbidden" });
    const ext = path.extname(file);
    send(res, 200, await readFile(file), TYPES[ext] || "application/octet-stream");
  } catch (err) {
    if (err.code === "ENOENT") return send(res, 404, { error: "Not found" });
    if (err instanceof z.ZodError || err instanceof SyntaxError) return send(res, 400, { error: "Bad request" });
    if (err instanceof Anthropic.AuthenticationError) return send(res, 401, { error: "Anthropic API key missing or invalid. Set ANTHROPIC_API_KEY in .env" });
    if (err instanceof Anthropic.RateLimitError) return send(res, 429, { error: "Rate limited, try again shortly" });
    if (err instanceof Anthropic.APIError) return send(res, 502, { error: `Claude API error ${err.status}: ${err.message}` });
    console.error(err);
    send(res, err.status || 500, { error: err.message || "Server error" });
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Humanizer on http://localhost:${PORT}`));
