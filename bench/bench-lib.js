// Shared by the submit page and the Worker: Ollama tags for catalogue models,
// mapping a script upload to catalogue ids, and the physics checks.
// Draft, 2026-12-18. Reads catalogue.json in the app's own format.

// Ollama's default tag for each catalogue model (Q4_K_M unless noted).
export const OLLAMA_TAGS = {
  "qwen3-4b": "qwen3:4b", "llama32-3b": "llama3.2:3b", "gemma3-4b": "gemma3:4b",
  "llama31-8b": "llama3.1:8b", "qwen3-8b": "qwen3:8b", "mistral-7b": "mistral:7b",
  "qwen3-14b": "qwen3:14b", "gemma3-12b": "gemma3:12b", "mistral-24b": "mistral-small:24b",
  "gemma3-27b": "gemma3:27b", "qwen3-32b": "qwen3:32b", "gptoss-20b": "gpt-oss:20b",
  "qwen3-30b": "qwen3:30b-a3b", "mixtral-8x7": "mixtral:8x7b", "gptoss-120b": "gpt-oss:120b",
  "llama33-70b": "llama3.3:70b", "qwen25-72b": "qwen2.5:72b", "llama31-405b": "llama3.1:405b",
};

// Models whose replies start with thinking; the flag keeps every run's output comparable.
export const THINKS = new Set(["qwen3-4b", "qwen3-8b", "qwen3-14b", "qwen3-32b", "qwen3-30b"]);

// The test prompt is built in the shell itself, so nothing is downloaded: a
// one-line request and 150 identical inventory lines, ~2,700 tokens. Each run
// starts with a different document number, so Ollama's prompt cache cannot
// reuse a previous run. tokcaliper_bench.py sends byte-for-byte the same text.
// Works in zsh (macOS default) and bash.
export function command(modelID, tag) {
  const t = tag || OLLAMA_TAGS[modelID] || "MODEL";
  const think = THINKS.has(modelID) ? " --think=false" : "";
  return `for i in 1 2 3; do { echo "Document $i. Read this inventory log and summarise the patterns you see in a few sentences."; ` +
    `for n in {0..149}; do echo "Item $n: the river stone harbor lantern copper meadow signal winter orchard."; done; } ` +
    `| ollama run ${t} --verbose${think}; done`;
}

// A tokcaliper_bench.py upload names things as Ollama and the OS do; find the catalogue ids.
export function mapScriptUpload(body, cat) {
  const tag = (body.model?.tag || "").toLowerCase();
  let model = null, best = 0;
  for (const [id, t] of Object.entries(OLLAMA_TAGS)) {
    // Longest matching prefix wins, so qwen3:30b-a3b-q4_K_M is not taken for qwen3:3…
    if ((tag === t || tag.startsWith(t + "-") || tag.startsWith(t + "-instruct")) && t.length > best) {
      model = id; best = t.length;
    }
  }
  const q = (body.model?.quantization || "").toLowerCase();
  const quant = cat.quantizations.some(x => x.id === q) ? q : null;

  const hw = body.hardware || {};
  let device = null;
  const gpus = hw.gpus || [];
  if (gpus.length) {
    const m = gpus[0].name?.match(/RTX\s*(\d{4})|\b(A100|H100)\b/i);
    if (m) {
      const base = (m[1] || m[2]).toLowerCase();
      device = gpus.length >= 2 && cat.devices.some(d => d.id === `${base}x2`) ? `${base}x2` : base;
    }
  } else {
    const m = (hw.chip || "").match(/Apple (M\d) ?(Pro|Max|Ultra)?/i);
    if (m) device = (m[1] + (m[2] || "")).toLowerCase();
    else if (/Ryzen AI Max\+? 395/i.test(hw.chip || "")) device = "strix";
  }
  if (!cat.devices.some(d => d.id === device)) device = null;
  return { model, quant, device };
}

// Physics. Decode cannot beat reading the active weights once per token at
// the memory's peak bandwidth; prefill cannot beat the chip's peak compute.
// Returns { reject } for the impossible, { flag } for the merely unlikely.
export function physics(cat, ids, memoryGB, r) {
  const model = cat.models.find(m => m.id === ids.model);
  const quant = cat.quantizations.find(q => q.id === ids.quant);
  const device = cat.devices.find(d => d.id === ids.device);
  if (!model || !quant || !device) return {};
  const bits = Math.min(quant.bitsPerWeight, model.maxBitsPerWeight ?? Infinity);
  const bytesPerToken = model.activeParams * 1e9 * bits / 8;
  // On unified memory nothing can be offloaded: weights larger than the memory cannot have run.
  const weights = model.totalParams * 1e9 * bits / 8;
  if (device.isUnified && memoryGB && weights > memoryGB * 1e9)
    return { reject: `${model.name} at ${quant.label} (${(weights / 1e9).toFixed(0)} GB) does not fit in ${memoryGB} GB` };
  const mem = device.memory.find(m => m.gb === memoryGB);
  const bw = (mem?.bandwidthGBps ?? device.bandwidthGBps) * 1e9;
  const decodeCeiling = bw / bytesPerToken;
  const prefillCeiling = device.tflops * 1e12 / (2 * model.activeParams * 1e9);
  if (r.decodeTPS > decodeCeiling * 1.05)
    return { reject: `decode ${r.decodeTPS} is above what ${device.name} can read (${decodeCeiling.toFixed(0)} tok/s at most)` };
  if (r.prefillTPS > prefillCeiling * 1.1)
    return { reject: `prefill ${r.prefillTPS} is above ${device.name}'s peak compute (${prefillCeiling.toFixed(0)} tok/s at most)` };
  // The engine's efficiency, without the per-token overhead or the KV reads: a generous estimate.
  const eff = device.vendor === "Apple" ? 0.66 : 0.8;
  if (r.decodeTPS < decodeCeiling * eff * 0.3)
    return { flag: "decode under 30% of the estimate (offloading, or the wrong machine picked?)" };
  return {};
}
