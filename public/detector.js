// Heuristic style detector. Runs in the browser and in Node tests.
// These are style signals, not proof of authorship: human text trips them too.

const PHRASES = [
  "delve", "delves", "delving", "tapestry", "testament", "pivotal", "crucial", "intricate",
  "interplay", "meticulous", "meticulously", "vibrant", "boasts", "bolster", "bolstered",
  "garner", "foster", "fostering", "showcase", "showcasing", "align with", "aligns with",
  "enhance", "enhancing", "landscape", "seamless", "seamlessly", "robust", "leverage",
  "leveraging", "realm", "navigate the", "ever-evolving", "underscores", "underscore",
  "highlights the importance", "it's important to note", "it is important to note",
  "it is worth noting", "it's worth noting", "plays a vital role", "plays a key role",
  "plays a crucial role", "plays a pivotal role", "serves as", "stands as", "in today's",
  "fast-paced", "game-changer", "unlock", "unleash", "embark", "elevate", "holistic",
  "nuanced", "multifaceted", "indelible", "enduring legacy", "deeply rooted",
  "setting the stage", "marks a shift", "focal point", "in summary", "in conclusion",
];
const PHRASE_RE = new RegExp(
  `\\b(${PHRASES.map((p) => p.replace(/[-']/g, (c) => `\\${c}`)).join("|")})\\b`,
  "gi",
);
const OPENER_RE =
  /^(additionally|furthermore|moreover|in conclusion|overall|ultimately|importantly|notably|in summary|consequently|in essence|that said|indeed)\b/i;
const PARALLEL_RE = /\b(not (just|only|merely)\b.{1,80}\bbut\b|isn't just\b|is not just\b)/i;
const ING_TAIL_RE =
  /, (highlighting|showcasing|underscoring|emphasizing|reflecting|ensuring|fostering|demonstrating|illustrating|making it)\b/i;
const TRIPLE_RE = /\b\w+, \w+,? and \w+\b/i;

const WEIGHTS = { phrase: 1, opener: 1, parallel: 1.5, ingTail: 1, triple: 0.5, dash: 0.5, repeatStart: 0.75 };
export const FLAG_AT = 1.5;

// Splits into sentences with character offsets so rewrites can be put back in place.
export function splitSentences(text) {
  const out = [];
  const re = /[^.!?\n]+(?:[.!?]+["')\]]*|$)/g;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const body = raw.trim();
    if (body) out.push({ text: body, start: m.index + lead, end: m.index + lead + body.length });
    if (m[0] === "") re.lastIndex++;
  }
  return out;
}

const words = (s) => s.match(/[A-Za-z0-9'’-]+/g) || [];

export function numbers(s) {
  return (s.match(/\d[\d,.]*%?/g) || []).map((n) => n.replace(/[.,]$/, ""));
}

export function analyze(text) {
  const sentences = splitSentences(text);
  let prevStart = "";
  const scored = sentences.map((s, i) => {
    const reasons = [];
    let score = 0;
    const phrases = [...new Set((s.text.match(PHRASE_RE) || []).map((p) => p.toLowerCase()))];
    if (phrases.length) {
      score += WEIGHTS.phrase * phrases.length;
      reasons.push(`stock wording: ${phrases.join(", ")}`);
    }
    if (OPENER_RE.test(s.text)) { score += WEIGHTS.opener; reasons.push("formulaic transition opener"); }
    if (PARALLEL_RE.test(s.text)) { score += WEIGHTS.parallel; reasons.push('"not just X but Y" pattern'); }
    if (ING_TAIL_RE.test(s.text)) { score += WEIGHTS.ingTail; reasons.push('trailing "-ing" commentary'); }
    if (TRIPLE_RE.test(s.text)) { score += WEIGHTS.triple; reasons.push("list of three"); }
    const dashes = (s.text.match(/—/g) || []).length;
    if (dashes) { score += WEIGHTS.dash * dashes; reasons.push("em dash"); }
    const first = (words(s.text)[0] || "").toLowerCase();
    if (i > 0 && first && first === prevStart) { score += WEIGHTS.repeatStart; reasons.push(`same opener as previous ("${first}")`); }
    prevStart = first;
    return { ...s, index: i, score, reasons, flagged: score >= FLAG_AT };
  });

  // Burstiness: humans vary sentence length more. Coefficient of variation of word counts.
  const lens = scored.map((s) => words(s.text).length).filter((n) => n > 0);
  const mean = lens.reduce((a, b) => a + b, 0) / (lens.length || 1);
  const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / (lens.length || 1));
  const burstiness = lens.length > 2 ? sd / mean : null;

  const wordCount = words(text).length;
  const signalDensity = scored.reduce((a, s) => a + s.score, 0) / Math.max(1, wordCount / 100);
  const flaggedShare = scored.filter((s) => s.flagged).length / (scored.length || 1);
  // shortcut: hand-tuned blend, recalibrate against a labeled human/AI sample before trusting numbers.
  const flat = burstiness === null ? 0 : Math.max(0, Math.min(1, (0.55 - burstiness) / 0.35));
  const score = Math.round(100 * Math.min(1, 0.45 * flaggedShare + 0.35 * Math.min(1, signalDensity / 4) + 0.2 * flat));

  return {
    score,
    level: score >= 60 ? "high" : score >= 30 ? "medium" : "low",
    burstiness,
    wordCount,
    sentences: scored,
  };
}

// Replace sentence spans with accepted rewrites, back to front so offsets stay valid.
export function applyRewrites(text, sentences, rewrites) {
  let out = text;
  for (let i = sentences.length - 1; i >= 0; i--) {
    const s = sentences[i];
    if (rewrites[i] != null) out = out.slice(0, s.start) + rewrites[i] + out.slice(s.end);
  }
  return out;
}
