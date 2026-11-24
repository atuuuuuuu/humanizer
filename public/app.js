import { analyze, applyRewrites, numbers } from "./detector.js";

const $ = (id) => document.getElementById(id);
const input = $("input");
let current = null; // last analysis
let proposed = {}; // index -> rewritten sentence

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function showError(msg) {
  $("error").textContent = msg || "";
  $("error").hidden = !msg;
}

function render() {
  const text = input.value;
  current = analyze(text);
  const { score, level, burstiness, wordCount, sentences } = current;
  $("results").hidden = false;
  $("score").textContent = score;
  $("level").textContent = level;
  $("bar").style.width = `${score}%`;
  $("stats").innerHTML = `${wordCount} words · ${sentences.length} sentences<br>length variety ${burstiness == null ? "n/a" : burstiness.toFixed(2)}`;

  let html = "", pos = 0;
  for (const s of sentences) {
    html += esc(text.slice(pos, s.start));
    const body = esc(text.slice(s.start, s.end));
    html += s.flagged ? `<mark data-i="${s.index}" tabindex="0">${body}</mark>` : body;
    pos = s.end;
  }
  $("highlight").innerHTML = html + esc(text.slice(pos));
  const flagged = sentences.filter((s) => s.flagged);
  $("flagcount").textContent = `${flagged.length} flagged`;
  $("rewrite").disabled = flagged.length === 0;
  $("reasons").textContent = flagged.length ? "Tap a highlighted sentence to see why." : "Nothing flagged.";
}

function showReasons(mark) {
  document.querySelectorAll(".highlight mark.on").forEach((m) => m.classList.remove("on"));
  mark.classList.add("on");
  const s = current.sentences[mark.dataset.i];
  $("reasons").textContent = s.reasons.join(" · ");
}

$("highlight").addEventListener("click", (e) => e.target.closest("mark") && showReasons(e.target.closest("mark")));
$("highlight").addEventListener("keydown", (e) => e.key === "Enter" && e.target.matches("mark") && showReasons(e.target));

input.addEventListener("input", () => {
  const n = (input.value.match(/\S+/g) || []).length;
  $("count").textContent = `${n} words`;
});

$("analyze").addEventListener("click", () => {
  showError("");
  $("review").hidden = true;
  if (!input.value.trim()) return showError("Paste some text first.");
  render();
});

$("rewrite").addEventListener("click", async () => {
  showError("");
  const btn = $("rewrite");
  btn.disabled = true;
  btn.textContent = "Rewriting…";
  try {
    const flagged = current.sentences.filter((s) => s.flagged).map((s) => ({ index: s.index, reasons: s.reasons }));
    const res = await fetch("/api/rewrite", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sentences: current.sentences.map((s) => s.text), flagged }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    proposed = data.rewrites;
    renderReview();
  } catch (err) {
    showError(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Rewrite flagged";
  }
});

function renderReview() {
  const items = Object.entries(proposed).filter(([i, t]) => t !== current.sentences[i].text);
  $("review").hidden = false;
  $("reviewcount").textContent = `${items.length} changed`;
  $("diffs").innerHTML = items.map(([i, t]) => {
    const old = current.sentences[i].text;
    const lost = numbers(old).filter((n) => !numbers(t).includes(n));
    const warn = lost.length ? `<div class="warn">Check: number ${esc(lost.join(", "))} missing in rewrite</div>` : "";
    return `<div class="diff">
      <p class="old">${esc(old)}</p>
      <p class="new">${esc(t)}</p>${warn}
      <label><input type="checkbox" data-i="${i}" ${lost.length ? "" : "checked"}> Accept</label>
    </div>`;
  }).join("") || '<p class="muted">Claude kept every sentence as is.</p>';
}

function accepted() {
  const out = {};
  document.querySelectorAll("#diffs input:checked").forEach((c) => (out[c.dataset.i] = proposed[c.dataset.i]));
  return applyRewrites(input.value, current.sentences, out);
}

$("apply").addEventListener("click", () => {
  input.value = accepted();
  input.dispatchEvent(new Event("input"));
  $("review").hidden = true;
  render();
});

$("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(accepted());
    $("copy").textContent = "Copied";
    setTimeout(() => ($("copy").textContent = "Copy result"), 1500);
  } catch {
    showError("Clipboard blocked. Apply, then copy from the text box.");
  }
});
