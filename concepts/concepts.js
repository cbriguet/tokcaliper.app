/* The eight widgets on the concepts page. All arithmetic is in calc.js. */
(function () {
  'use strict';
  var T = window.TC, GiB = T.GiB;
  var $ = function (id) { return document.getElementById(id); };
  var Q4 = 4.9;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function gb(bytes) { var g = bytes / GiB; return g < 100 ? g.toFixed(1) : Math.round(g).toLocaleString('en-US'); }
  function num(x, d) { return x.toLocaleString('en-US', { maximumFractionDigits: d === undefined ? 1 : d }); }
  function tps(x) { return x >= 10 ? Math.round(x).toString() : x.toFixed(1); }
  function secs(s) {
    if (!isFinite(s)) return 'never';
    if (s < 0.1) return 'under 0.1 s';
    if (s < 1) return s.toFixed(1) + ' s';
    if (s < 90) return Math.round(s) + ' s';
    if (s < 5400) return (s / 60).toFixed(s < 600 ? 1 : 0) + ' min';
    return (s / 3600).toFixed(1) + ' h';
  }
  function logMap(v, lo, hi) { return lo * Math.pow(hi / lo, v / 100); }
  function radio(name) { var r = document.querySelector('input[name="' + name + '"]:checked'); return r ? parseFloat(r.value) : null; }
  /* Set a slider's visible output and what a screen reader announces, from one string. */
  function say(id, text) { $(id + '-o').textContent = text; $(id).setAttribute('aria-valuetext', text); }
  function on(ids, fn) {
    ids.forEach(function (id) {
      var els = document.querySelectorAll('#' + id + ', input[name="' + id + '"]');
      for (var i = 0; i < els.length; i++) els[i].addEventListener('input', fn);
    });
    fn();
  }
  var CTX = [1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072];
  function ctxLabel(t) {
    var what = t <= 1024 ? 'a few paragraphs' : t <= 4096 ? 'a short article' : t <= 8192 ? 'a long article' :
      t <= 16384 ? 'a long report' : t <= 32768 ? 'a short book' : t <= 65536 ? 'half a novel' : 'a novel';
    return what + ', ' + (t / 1024) + 'k tokens';
  }
  function chip(cls, text) { return '<span class="chip ' + cls + '">' + text + '</span>'; }
  function row(label, val, extra) { return '<div><span>' + label + '</span><span><b>' + val + '</b>' + (extra ? ' <span style="color:var(--text-dim)">' + extra + '</span>' : '') + '</span></div>'; }
  var LEVEL = { comfortable: 'Comfortable', usable: 'Usable', painful: 'Painful', notViable: 'Not viable' };

  /* 1. Tokens: a paragraph written at the chosen speed, with a reader moving at 5.5 tokens a second. */
  (function () {
    var text = 'Running a model on your own computer keeps your words on your machine. It works offline, costs nothing per question, and you choose which model to trust. The catch is hardware: the model has to fit in memory, and it has to write fast enough that waiting for it does not feel like a chore. That is what this page is about.';
    var pieces = [];
    text.split(/(?=\s)/).forEach(function (w) {
      var core = w.replace(/^\s/, ''), lead = w.length > core.length ? ' ' : '';
      var m = core.match(/^([A-Za-z]+)(.*)$/);
      if (m && m[1].length > 7) { var cut = Math.ceil(m[1].length / 2); pieces.push(lead + m[1].slice(0, cut), m[1].slice(cut)); if (m[2]) pieces.push(m[2]); }
      else if (m && m[2]) pieces.push(lead + m[1], m[2]);
      else pieces.push(w);
    });
    var box = $('tk-stream'), writer = null, reader = null, w = 0, r = 0, started = false;
    function speed() { return Math.max(1, Math.round(logMap(+$('tk-speed').value, 1, 100))); }
    function stop() { clearInterval(writer); clearInterval(reader); writer = reader = null; }
    function mark() {
      var spans = box.children;
      for (var i = 0; i < spans.length; i++) spans[i].className = i === r ? 'eye' : '';
    }
    function play() {
      stop(); box.innerHTML = ''; w = 0; r = 0; started = true;
      writer = setInterval(function () {
        if (w >= pieces.length) { clearInterval(writer); return; }
        var sp = document.createElement('span'); sp.textContent = pieces[w++]; box.appendChild(sp); mark();
      }, 1000 / speed());
      reader = setInterval(function () {
        if (r < w - 1) { r++; mark(); }
        else if (w >= pieces.length) { clearInterval(reader); }
      }, 1000 / 5.5);
    }
    function show() {
      var s = speed();
      say('tk-speed', s + ' tokens a second');
      $('tk-big').innerHTML = s + '<small>tokens a second</small>';
      var words = s * 0.75;
      $('tk-sub').textContent = 'about ' + num(words, words < 10 ? 1 : 0) + ' words a second, ' +
        (s < 5 ? 'slower than you read' : s <= 6 ? 'about as fast as you read' : s < 15 ? 'a little faster than you read' : 'far faster than you read') + '.';
    }
    $('tk-speed').addEventListener('input', show);
    $('tk-speed').addEventListener('change', function () { if (started) play(); });
    $('tk-play').addEventListener('click', function () { $('tk-play').textContent = 'Play again'; play(); });
    show();
    if (!reduce && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (e) { if (e[0].isIntersecting && !started) { $('tk-play').textContent = 'Play again'; play(); io.disconnect(); } }, { threshold: 0.6 });
      io.observe(box);
    }
  })();

  /* 2. Model size, on a fixed axis of memory sizes. */
  (function () {
    var QUALITY = { '16': 'The original, as published.', '8.5': 'Practically the same as the original.', '6.57': 'Very close to the original.',
      '5.71': 'Close to the original; a good choice when it fits.', '4.9': 'A small loss in quality. What most people run.',
      '4': 'Noticeably worse, more so for small models.', '2.38': 'Much worse. A last resort.' };
    var BOXES = [ { n: '16 GB Mac', gb: 16, u: true }, { n: '24 GB graphics card', gb: 24, u: false }, { n: '32 GB card', gb: 32, u: false },
      { n: '64 GB Mac', gb: 64, u: true }, { n: '128 GB Mac', gb: 128, u: true }, { n: '512 GB Mac', gb: 512, u: true } ];
    var LO = 1, HI = 1000;
    function pos(g) { return 100 * Math.log(Math.max(g, LO) / LO) / Math.log(HI / LO); }
    $('sz-ticks').innerHTML = [1, 4, 16, 64, 256, 1000].map(function (g) {
      return '<span style="left:' + pos(g).toFixed(1) + '%">' + (g === 1000 ? '1,000 GB' : g) + '</span>';
    }).join('');
    on(['sz-model', 'sz-bits'], function () {
      var m = T.byId(T.MODELS, $('sz-model').value), b = radio('sz-bits');
      var q = T.QUANTS.filter(function (x) { return x.bpw === b; })[0];
      var mem = T.memory(m, b, 8192, 2), full = T.memory(m, 16, 8192, 2).weights;
      var fullName = m.maxBpw ? 'published' : '16-bit';
      var capped = mem.bits < b;
      $('sz-big').innerHTML = gb(mem.weights) + '<small>GB</small>';
      $('sz-sub').textContent = num(m.total, 1) + ' billion numbers × ' + num(mem.bits, 2) + ' bits each' +
        (capped ? ': it is published at about ' + m.maxBpw + ' bits, so asking for more does not make it bigger' : ' (' + q.long.replace(', the usual choice', '') + ')');
      $('sz-fill').style.width = pos(mem.weights / GiB).toFixed(1) + '%';
      var native = capped || b === 16 || (m.maxBpw && Math.abs(mem.bits - m.maxBpw) < 0.01);
      $('sz-quality').textContent = Math.round(100 * mem.weights / full) + '% of its ' + fullName + ' size. ' + (native ? 'The original, as published.' : QUALITY[String(b)]);
      $('sz-fits').innerHTML = BOXES.map(function (x) {
        var budget = x.u ? x.gb * GiB * T.C.unifiedBudget : x.gb * GiB - T.C.discreteReserve;
        return '<span class="' + (mem.total <= budget ? 'yes' : 'no') + '">' + x.n + '</span>';
      }).join('');
    });
  })();

  /* 3. Conversation memory, on a scale fixed for each model. */
  (function () {
    on(['kv-model', 'kv-ctx', 'kv-prec'], function () {
      var m = T.byId(T.MODELS, $('kv-model').value), ctx = CTX[+$('kv-ctx').value], kvb = radio('kv-prec');
      var mem = T.memory(m, Q4, ctx, kvb);
      var top = Math.max(T.memory(m, Q4, 131072, 2).kv, mem.weights);
      say('kv-ctx', ctxLabel(ctx));
      $('kv-notes').style.width = (100 * mem.kv / top).toFixed(1) + '%';
      $('kv-mark').style.left = (100 * mem.weights / top).toFixed(1) + '%';
      $('kv-model-b').style.width = (100 * mem.weights / top).toFixed(1) + '%';
      $('kv-notes-v').textContent = gb(mem.kv) + ' GB';
      $('kv-model-v').textContent = gb(mem.weights) + ' GB';
      var r = mem.kv / mem.weights;
      $('kv-cap').textContent = (r >= 1 ? 'The notes are ' + num(r, 1) + ' times the size of the model.'
        : 'The notes are ' + Math.max(1, Math.round(100 * r)) + '% of the size of the model.') + ' The upright line is where they would outgrow it.';
    });
  })();

  /* 4. Will it fit? Drawn to the machine's whole memory, always. */
  (function () {
    on(['ft-model', 'ft-mach', 'ft-bits', 'ft-ctx'], function () {
      var m = T.byId(T.MODELS, $('ft-model').value), mc = T.byId(T.MACHINES, $('ft-mach').value);
      var ctx = CTX[+$('ft-ctx').value];
      say('ft-ctx', ctxLabel(ctx));
      var e = T.evaluate(m, mc, radio('ft-bits'), ctx, 2, 2000), mem = e.mem;
      var whole = mc.gb * GiB, left = whole;
      function seg(id, x) { var w = Math.max(0, Math.min(x, left)); left -= w; $(id).style.width = (100 * w / whole).toFixed(2) + '%'; }
      seg('ft-w', mem.weights); seg('ft-kv', mem.kv); seg('ft-rt', mem.runtime);
      $('ft-line').style.left = (100 * e.budget / whole).toFixed(2) + '%';
      $('ft-locked').style.left = mc.unified ? (100 * e.budget / whole).toFixed(2) + '%' : '100%';
      var flag = $('ft-stack').querySelector('.over-flag'); if (flag) flag.remove();
      if (mem.total > whole) { var f = document.createElement('span'); f.className = 'over-flag'; f.textContent = '+' + gb(mem.total - whole) + ' GB'; $('ft-stack').appendChild(f); }
      $('ft-stack').setAttribute('aria-label', 'Needs ' + gb(mem.total) + ' GB; ' + gb(e.budget) + ' GB usable of ' + mc.gb + ' GB');
      $('ft-scale').innerHTML = [0, 0.25, 0.5, 0.75, 1].map(function (f) { return '<span>' + Math.round(f * mc.gb) + (f === 1 ? ' GB' : '') + '</span>'; }).join('');
      $('ft-chip').innerHTML = chip(e.verdict, e.verdict);
      var share = mc.unified ? 'the ' + gb(e.budget) + ' GB the graphics chip may use, of ' + mc.gb + ' GB' : 'the card\'s ' + gb(e.budget) + ' GB';
      var tail;
      if (e.verdict === 'fits') tail = '. Room to spare.';
      else if (e.verdict === 'tight') tail = '. It runs, with ' + gb(e.budget - mem.total) + ' GB to spare.';
      else if (!mc.unified) tail = '. The rest spills to slower memory: see <a href="#offload">5</a>.';
      else if (mem.total <= whole) tail = '. Part of it would run on the main processor, much slower, unless you raise the limit (see "For the curious").';
      else tail = '. More than the whole Mac: it would swap to disk and be unusable.';
      $('ft-sub').innerHTML = 'needs ' + gb(mem.total) + ' GB of ' + share + tail;
    });
  })();

  /* 5. Spilling over. */
  (function () {
    on(['sp-model', 'sp-card', 'sp-bits'], function () {
      var m = T.byId(T.MODELS, $('sp-model').value), mc = T.byId(T.MACHINES, $('sp-card').value), b = radio('sp-bits');
      var e = T.evaluate(m, mc, b, 8192, 2, 2000);
      var ideal = T.evaluate(m, { id: 'big', apple: false, unified: false, gb: 4096, bw: mc.bw, tflops: mc.tflops, mfu: mc.mfu }, b, 8192, 2, 2000);
      var onCard = e.verdict === 'over' ? e.onDevice : 1;
      var desk = onCard * e.mem.weights, cab = (1 - onCard) * e.mem.weights;
      $('sp-desk').style.width = (100 * onCard).toFixed(1) + '%';
      $('sp-cab').style.width = (100 * (1 - onCard)).toFixed(1) + '%';
      $('sp-desk-t').textContent = gb(desk) + ' GB of the model, ' + Math.round(100 * onCard) + '%';
      $('sp-cab-t').textContent = cab > 0 ? gb(cab) + ' GB, ' + Math.round(100 * (1 - onCard)) + '%' : 'empty: it all fits on the card';
      $('sp-out').innerHTML =
        row('Writing speed', tps(e.tps) + ' tokens a second', cab > 0 ? '(' + tps(ideal.tps) + ' if it all fit)' : '') +
        row('Wait for the first word, 3-page question', secs(e.ttft), cab > 0 ? '(' + secs(ideal.ttft) + ' if it all fit)' : '');
    });
  })();

  /* 6. Reading and writing: two machines on one clock. */
  var lastA = null;
  (function () {
    on(['pd-model', 'pd-mach', 'pd-mach2', 'pd-q', 'pd-a'], function () {
      var m = T.byId(T.MODELS, $('pd-model').value);
      var q = Math.round(logMap(+$('pd-q').value, 30, 32000) / 10) * 10 || 30, a = Math.round(logMap(+$('pd-a').value, 20, 2000) / 10) * 10;
      var qw = q * 0.75;
      say('pd-q', q < 200 ? 'a chat message, ' + q + ' tokens' : qw < 500 ? 'a few paragraphs, ' + num(q, 0) + ' tokens' : 'about ' + num(Math.round(qw / 500), 0) + ' page' + (qw >= 750 ? 's' : '') + ', ' + num(q, 0) + ' tokens');
      say('pd-a', (a <= 300 ? 'a paragraph or two, ' : a <= 900 ? 'about a page, ' : 'a few pages, ') + num(a, 0) + ' tokens');
      var ctx = Math.max(8192, q + a);
      var runs = ['pd-mach', 'pd-mach2'].map(function (id) {
        var mc = T.byId(T.MACHINES, $(id).value), e = T.evaluate(m, mc, Q4, ctx, 2, q);
        return { mc: mc, e: e, write: e.tps > 0 ? a / e.tps : Infinity };
      });
      var span = Math.max.apply(null, runs.map(function (x) { return x.e.swap ? 0 : x.e.ttft + x.write; })) || 1;
      runs.forEach(function (x, i) {
        var s = i ? 'b' : 'a';
        $('pd-n' + s).textContent = x.mc.name;
        if (x.e.swap) {
          $('pd-r' + s).style.width = '0'; $('pd-w' + s).style.width = '0';
          $('pd-l' + s).innerHTML = 'Too big for the graphics chip\'s share of this machine: see <a href="#budget">4</a>.';
          return;
        }
        $('pd-r' + s).style.width = (100 * x.e.ttft / span).toFixed(2) + '%';
        $('pd-w' + s).style.width = (100 * x.write / span).toFixed(2) + '%';
        $('pd-l' + s).innerHTML = 'first word in <b>' + secs(x.e.ttft) + '</b>, then ' + tps(x.e.tps) + ' tokens a second; done after ' + secs(x.e.ttft + x.write) +
          (x.e.verdict === 'over' ? '. It no longer fits on the card and spills: see <a href="#offload">5</a>.' : '');
      });
      lastA = runs[0].e.swap ? null : { tps: runs[0].e.tps, ttft: runs[0].e.ttft };
    });
  })();

  /* 7. Experts. */
  (function () {
    var grid = $('mo-grid'), order = [], seed = 7;
    for (var i = 0; i < 128; i++) { order.push(i); grid.appendChild(document.createElement('i')); }
    for (var j = 127; j > 0; j--) { seed = (seed * 9301 + 49297) % 233280; var k = Math.floor(seed / 233280 * (j + 1)); var t = order[j]; order[j] = order[k]; order[k] = t; }
    var cells = grid.children, macs = ['m2max-64', '5090'];
    on(['mo-n'], function () {
      var n = +$('mo-n').value, m = T.moeModel(n);
      say('mo-n', n + ' of 128' + (n === 8 ? ', as in the real model' : n === 128 ? ', a regular model' : ''));
      grid.setAttribute('aria-label', n + ' of 128 experts working');
      for (var i = 0; i < 128; i++) cells[i].className = '';
      for (var j = 0; j < n; j++) cells[order[j]].className = 'on';
      var mem = T.memory(m, Q4, 8192, 2);
      $('mo-mem').textContent = gb(mem.weights) + ' GB';
      $('mo-read').style.width = (100 * mem.activeWeights / mem.weights).toFixed(1) + '%';
      $('mo-read-v').textContent = gb(mem.activeWeights) + ' GB';
      $('mo-out').innerHTML = macs.map(function (id) {
        var mc = T.byId(T.MACHINES, id), e = T.evaluate(m, mc, Q4, 8192, 2, 2000);
        return row(mc.name, tps(e.tps) + ' tokens a second');
      }).join('');
    });
  })();

  /* 8. Fast enough. */
  (function () {
    function show() {
      var s = +$('fe-tps').value, w = logMap(+$('fe-ttft').value, 0.2, 120);
      w = w < 1 ? Math.round(w * 10) / 10 : Math.round(w);
      say('fe-tps', s + ' tokens a second');
      say('fe-ttft', secs(w));
      $('fe-out').innerHTML = T.WORKLOADS.map(function (wl) {
        var lv = T.rate(wl, s, w);
        return '<div><span>' + wl.name + ' <span style="color:var(--text-dim);font-size:.8125rem">comfortable from ' + wl.good + ' tokens a second, a wait under ' + wl.ttft + ' s</span></span>' + chip(lv, LEVEL[lv]) + '</div>';
      }).join('');
    }
    on(['fe-tps', 'fe-ttft'], show);
    $('fe-from').addEventListener('click', function () {
      if (!lastA) return;
      $('fe-tps').value = Math.max(1, Math.min(100, Math.round(lastA.tps)));
      var v = 100 * Math.log(Math.max(0.2, Math.min(120, lastA.ttft)) / 0.2) / Math.log(600);
      $('fe-ttft').value = Math.round(v);
      show();
    });
  })();
})();
