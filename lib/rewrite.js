import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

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

export async function rewrite(body) {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN)
    throw Object.assign(new Error("No Anthropic API key. Set ANTHROPIC_API_KEY (.env locally, or Vercel env vars, then redeploy)."), { status: 401 });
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

// Maps any error to [status, message] for both the local server and the Vercel function.
export function errorStatus(err) {
  if (err instanceof z.ZodError || err instanceof SyntaxError) return [400, "Bad request"];
  if (err instanceof Anthropic.AuthenticationError) return [401, "Anthropic API key invalid"];
  if (err instanceof Anthropic.RateLimitError) return [429, "Rate limited, try again shortly"];
  if (err instanceof Anthropic.APIError) return [502, `Claude API error ${err.status}: ${err.message}`];
  console.error(err);
  return [err.status || 500, err.message || "Server error"];
}
