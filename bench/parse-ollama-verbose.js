// Reads what `ollama run --verbose` prints after each reply, for the paste
// path on tokcaliper.app/bench/submit (and the same check in the Worker).
// Draft, 2026-12-18.
//
// The person runs the three standard prompts and pastes everything; each
// block of stats becomes one run, and the medians are the result, exactly as
// tokcaliper_bench.py computes them. Durations are Go's format: 3.3s, 850ms, 1m2.5s.

export function parseOllamaVerbose(text) {
  const runs = [];
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(total duration|load duration|prompt eval count|prompt eval duration|prompt eval rate|eval count|eval duration|eval rate):\s*(.+?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2];
    if (key === "total duration" || !cur) { cur = {}; runs.push(cur); }
    if (key.endsWith("count")) cur[key] = parseInt(val, 10);
    else if (key.endsWith("rate")) cur[key] = parseFloat(val);
    else cur[key] = goDuration(val);
  }
  const usable = runs
    .filter(r => r["prompt eval count"] > 0 && r["eval rate"] > 0 && r["prompt eval rate"] > 0)
    .map(r => ({
      promptTokens: r["prompt eval count"],
      prefillTPS: r["prompt eval rate"],
      decodeTPS: r["eval rate"],
      // Prompt processing only: the first run also loads the model (13 s on Christophe's
      // first live paste, 2026-12-19), which is a cold start, not time to first token.
      ttftSeconds: r["prompt eval duration"] ?? null,
    }));
  // Only the long standard prompts count; a short "hello" run pasted by mistake is ignored.
  const long = usable.filter(r => r.promptTokens > 2000);
  const problems = [];
  if (long.length < 3) problems.push(`found ${long.length} of the 3 standard runs`);
  for (const k of ["decodeTPS", "prefillTPS"]) {
    const v = long.map(r => r[k]);
    if (v.length && (Math.max(...v) - Math.min(...v)) / median(v) > 0.15)
      problems.push(`${k} varies by more than 15% between runs`);
  }
  // The same prompt twice would hit Ollama's prompt cache and inflate prefill.
  if (long.some(r => r.promptTokens < 100)) problems.push("a prompt was served from the cache");
  return {
    runs: long.length,
    decodeTPS: round2(median(long.map(r => r.decodeTPS))),
    prefillTPS: round2(median(long.map(r => r.prefillTPS))),
    ttftSeconds: round2(median(long.map(r => r.ttftSeconds))),
    promptTokens: Math.round(median(long.map(r => r.promptTokens)) ?? 0) || null,
    problems,
  };
}

function goDuration(s) {
  let total = 0, any = false;
  for (const [, n, unit] of s.matchAll(/([\d.]+)(h|ms|µs|us|ns|m|s)/g)) {
    any = true;
    total += parseFloat(n) * { h: 3600, m: 60, s: 1, ms: 1e-3, "µs": 1e-6, us: 1e-6, ns: 1e-9 }[unit];
  }
  return any ? total : null;
}
function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const round2 = x => x == null ? null : Math.round(x * 100) / 100;
