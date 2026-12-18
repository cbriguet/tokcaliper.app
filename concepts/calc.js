/* Tokcaliper's arithmetic, cut down for the concepts page.
   The same formulas and constants as the app's engine (TokcaliperCore, and
   prototype/engine.js in the app's repository), for a handful of models and
   machines. If the app's calibration changes, change it here too. */
(function (root) {
  var GiB = 1024 * 1024 * 1024;
  var C = {
    unifiedBudget: 0.75,          // macOS lets the GPU wire about three quarters
    discreteReserve: 0.8 * GiB,   // display and driver on a graphics card
    systemRamGBps: 80,            // where a card spills to
    bwEff: 0.80,                  // achieved share of peak bandwidth, not Apple
    appleBwEff: 0.66,             // measured on an M2 Max, December 2026
    appleMoeTokenOverhead: 0.0058,// seconds per token, mixture of experts on Apple
    appleMoePrefillFactor: 0.75,
    cpuTflops: 0.5                // prompt reading for spilled layers
  };

  var QUANTS = [
    { id: 'f16',     name: '16-bit',  long: 'F16, full precision', bpw: 16 },
    { id: 'q8_0',    name: '8-bit',   long: 'Q8_0',                bpw: 8.5 },
    { id: 'q6_k',    name: '6-bit',   long: 'Q6_K',                bpw: 6.57 },
    { id: 'q5_k_m',  name: '5-bit',   long: 'Q5_K_M',              bpw: 5.71 },
    { id: 'q4_k_m',  name: '4-bit',   long: 'Q4_K_M, the usual choice', bpw: 4.9 },
    { id: 'q3_k_m',  name: '3-bit',   long: 'Q3_K_M',              bpw: 4.0 },
    { id: 'iq2_xxs', name: '2-bit',   long: 'IQ2_XXS',             bpw: 2.38 }
  ];

  var MODELS = [
    { id: 'llama32-3b',  name: 'Llama 3.2 3B',  total: 3.21,  active: 3.21,  layers: 28,  kvHeads: 8,  headDim: 128 },
    { id: 'llama31-8b',  name: 'Llama 3.1 8B',  total: 8.03,  active: 8.03,  layers: 32,  kvHeads: 8,  headDim: 128 },
    { id: 'gemma3-27b',  name: 'Gemma 3 27B',   total: 27.4,  active: 27.4,  layers: 62,  kvHeads: 16, headDim: 128, globalLayers: 10, swaWindow: 1024 },
    { id: 'qwen3-30b',   name: 'Qwen3 30B-A3B', total: 30.5,  active: 3.34,  layers: 48,  kvHeads: 4,  headDim: 128 },
    { id: 'qwen3-32b',   name: 'Qwen3 32B',     total: 32.8,  active: 32.8,  layers: 64,  kvHeads: 8,  headDim: 128 },
    { id: 'llama33-70b', name: 'Llama 3.3 70B', total: 70.6,  active: 70.6,  layers: 80,  kvHeads: 8,  headDim: 128 },
    { id: 'gptoss-120b', name: 'gpt-oss 120B',  total: 116.8, active: 5.13,  layers: 36,  kvHeads: 8,  headDim: 64, globalLayers: 18, swaWindow: 128, maxBpw: 4.5 },
    { id: 'llama31-405b',name: 'Llama 3.1 405B',total: 406,   active: 406,   layers: 126, kvHeads: 8,  headDim: 128 }
  ];

  // One entry per machine and memory size.
  var MACHINES = [
    { id: 'm2pro-16',  name: 'Mac, M2 Pro, 16 GB',      apple: true,  unified: true,  gb: 16,  bw: 200,  tflops: 14,  mfu: 0.28 },
    { id: 'm2max-32',  name: 'Mac, M2 Max, 32 GB',      apple: true,  unified: true,  gb: 32,  bw: 400,  tflops: 27,  mfu: 0.28 },
    { id: 'm2max-64',  name: 'Mac, M2 Max, 64 GB',      apple: true,  unified: true,  gb: 64,  bw: 400,  tflops: 27,  mfu: 0.28 },
    { id: 'm4max-36',  name: 'Mac, M4 Max, 36 GB',      apple: true,  unified: true,  gb: 36,  bw: 410,  tflops: 34,  mfu: 0.28 },
    { id: 'm4max-64',  name: 'Mac, M4 Max, 64 GB',      apple: true,  unified: true,  gb: 64,  bw: 546,  tflops: 34,  mfu: 0.28 },
    { id: 'm4max-128', name: 'Mac, M4 Max, 128 GB',     apple: true,  unified: true,  gb: 128, bw: 546,  tflops: 34,  mfu: 0.28 },
    { id: 'm3ultra-256', name: 'Mac, M3 Ultra, 256 GB', apple: true,  unified: true,  gb: 256, bw: 819,  tflops: 57,  mfu: 0.28 },
    { id: 'm5ultra-96',  name: 'Mac, M5 Ultra, 96 GB',  apple: true,  unified: true,  gb: 96,  bw: 1228, tflops: 88,  mfu: 0.28 },
    { id: 'm5ultra-512', name: 'Mac, M5 Ultra, 512 GB', apple: true,  unified: true,  gb: 512, bw: 1228, tflops: 88,  mfu: 0.28 },
    { id: '3090',  name: 'PC, RTX 3090, 24 GB',  apple: false, unified: false, gb: 24, bw: 936,  tflops: 71,  mfu: 0.45 },
    { id: '4090',  name: 'PC, RTX 4090, 24 GB',  apple: false, unified: false, gb: 24, bw: 1008, tflops: 165, mfu: 0.45 },
    { id: '5090',  name: 'PC, RTX 5090, 32 GB',  apple: false, unified: false, gb: 32, bw: 1792, tflops: 210, mfu: 0.45 },
    { id: 'spark-128', name: 'DGX Spark, 128 GB', apple: false, unified: true, gb: 128, bw: 273, tflops: 125, mfu: 0.35 },
    { id: 'strix-128', name: 'Ryzen AI Max+ 395, 128 GB', apple: false, unified: true, gb: 128, bw: 256, tflops: 50, mfu: 0.25 }
  ];

  var WORKLOADS = [
    { id: 'chat',      name: 'Chat',          floor: 5,  good: 15, ttft: 3 },
    { id: 'longform',  name: 'Writing',       floor: 8,  good: 20, ttft: 10 },
    { id: 'agent',     name: 'Agents',        floor: 15, good: 40, ttft: 5 },
    { id: 'code',      name: 'Coding',        floor: 20, good: 50, ttft: 1 },
    { id: 'reasoning', name: 'Reasoning',     floor: 25, good: 60, ttft: 5 }
  ];

  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; }

  function bitsFor(model, bpw) { return model.maxBpw ? Math.min(bpw, model.maxBpw) : bpw; }

  /* Tokens of KV held, summed over layers; sliding-window layers stop at their window. */
  function kvTokenLayers(model, ctx) {
    if (!model.globalLayers) return model.layers * ctx;
    return model.globalLayers * ctx + (model.layers - model.globalLayers) * Math.min(ctx, model.swaWindow);
  }

  function memory(model, bpw, ctx, kvBytes) {
    var b = bitsFor(model, bpw);
    var weights = model.total * 1e9 * b / 8;
    var activeWeights = model.active * 1e9 * b / 8;
    var kv = 2 * model.kvHeads * model.headDim * kvTokenLayers(model, ctx) * kvBytes;
    var runtime = 0.05 * weights + 0.5 * GiB;
    return { weights: weights, activeWeights: activeWeights, kv: kv, runtime: runtime, total: weights + kv + runtime, bits: b };
  }

  function budget(machine) {
    return machine.unified ? machine.gb * GiB * C.unifiedBudget : machine.gb * GiB - C.discreteReserve;
  }

  function evaluate(model, machine, bpw, ctx, kvBytes, prompt) {
    var mem = memory(model, bpw, ctx, kvBytes);
    var b = budget(machine);
    var ratio = mem.total / b;
    var verdict = ratio <= 0.85 ? 'fits' : ratio <= 1 ? 'tight' : 'over';
    var onDevice = Math.max(0, Math.min(1, (b - mem.kv - mem.runtime) / mem.weights));
    var moe = model.moe || model.active < model.total;
    var bw = machine.bw * 1e9 * (machine.apple ? C.appleBwEff : C.bwEff);
    var tps = 0, swap = false, f = 1;
    if (verdict !== 'over') {
      tps = 1 / ((mem.activeWeights + mem.kv) / bw + (machine.apple && moe ? C.appleMoeTokenOverhead : 0));
    } else if (machine.unified) {
      swap = true;
    } else {
      f = onDevice;
      tps = 1 / ((f * mem.activeWeights + mem.kv) / bw + (1 - f) * mem.activeWeights / (C.systemRamGBps * 1e9 * C.bwEff));
    }
    if (verdict === 'over') f = onDevice;   // as the app: spilled layers read the prompt on the CPU
    var flops = 2 * model.active * 1e9;
    var factor = machine.apple && moe ? C.appleMoePrefillFactor : 1;
    var prefill = 1 / (f * flops / (machine.tflops * 1e12 * machine.mfu * factor) + (1 - f) * flops / (C.cpuTflops * 1e12));
    return { mem: mem, budget: b, ratio: ratio, verdict: verdict, onDevice: f, swap: swap,
             tps: tps, prefill: prefill, ttft: prompt / prefill };
  }

  /* The app's verdict for one kind of work, from a writing speed and a first-token wait. */
  function rate(w, tps, ttft) {
    if (!(tps > 0)) return 'notViable';
    if (tps < w.floor * 0.6 || ttft > w.ttft * 6) return 'notViable';
    if (tps < w.floor || ttft > w.ttft * 3) return 'painful';
    if (tps < w.good || ttft > w.ttft) return 'usable';
    return 'comfortable';
  }

  /* Qwen3 30B-A3B split into the part every token uses and its 128 experts,
     solved from its two published counts: 30.5B in all, 3.34B with 8 experts. */
  var EXPERT_B = (30.5 - 3.34) / 120, SHARED_B = 30.5 - 128 * EXPERT_B;
  function moeModel(activeExperts) {
    var m = byId(MODELS, 'qwen3-30b');
    // moe: true keeps the routing cost at every setting, so 128 of 128 is not a different kind of model.
    return { id: 'moe', name: 'Qwen3 30B-A3B', moe: true, total: m.total, active: SHARED_B + activeExperts * EXPERT_B,
             layers: m.layers, kvHeads: m.kvHeads, headDim: m.headDim };
  }

  var api = { GiB: GiB, C: C, QUANTS: QUANTS, MODELS: MODELS, MACHINES: MACHINES, WORKLOADS: WORKLOADS,
              byId: byId, memory: memory, budget: budget, evaluate: evaluate, rate: rate, moeModel: moeModel,
              kvTokenLayers: kvTokenLayers, SHARED_B: SHARED_B, EXPERT_B: EXPERT_B };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TC = api;
})(this);
