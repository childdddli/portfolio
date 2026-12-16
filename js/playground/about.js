(function () {
  'use strict';

  var root = document.documentElement;
  var reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var RGB = [[235, 0, 255], [0, 41, 255], [0, 133, 255]];
  var paper = 'rgba(255,255,255,0.88)';

  function parseHexColor(hex) {
    var h = String(hex || '').trim().replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function syncTheme() {
    var cs = getComputedStyle(root);
    var nextPaper = cs.getPropertyValue('--color-canvas-paper').trim();
    if (nextPaper) paper = nextPaper;
    for (var i = 0; i < RGB.length; i++) {
      var rgb = parseHexColor(cs.getPropertyValue('--color-accent-' + (i + 1) + '-solid'));
      if (rgb) RGB[i] = rgb;
    }
  }
  var CONCEPTS = ['hybrid', 'goo', 'modular', 'field', 'morph'];
  var SHAPES = ['active', 'rest'];
  var TRIGGERS = ['auto', 'scroll', 'hover'];
  var TAU = Math.PI * 2;
  var GOLDEN = 2.39996;

  var state = { concept: 'hybrid', shape: 'active', speed: 100, intensity: 60, trigger: 'hover' };
  var boxes = [];
  var active = false;
  var visible = true;
  var raf = 0;
  var last = 0;
  var T = 0;
  var sectionObserver = null;
  var resizeObserver = null;

  /* ---------- helpers ---------- */

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeOutBack(t) {
    t = clamp(t, 0, 1);
    var c = 1.4;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mulberry(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function reduced() { return !!(reduceMQ && reduceMQ.matches); }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function polarPath(ctx, cx, cy, rFn, steps) {
    steps = steps || 96;
    ctx.beginPath();
    for (var i = 0; i <= steps; i++) {
      var a = (i / steps) * TAU;
      var r = rFn(a);
      var x = cx + Math.cos(a) * r;
      var y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function squircleR(a, half) {
    var c = Math.abs(Math.cos(a));
    var s = Math.abs(Math.sin(a));
    return half * Math.pow(Math.pow(c, 6) + Math.pow(s, 6), -1 / 6);
  }

  // Low-res metaball field, thresholded and upscaled: the same liquid edge the hero blobs have.
  function metaballs(b, ctx, w, h, balls, c, alpha) {
    var res = clamp(Math.round(w * b.dpr / 1.5), 32, balls.length > 30 ? 120 : 170);
    if (!b.off || b.off.width !== res) {
      b.off = document.createElement('canvas');
      b.off.width = b.off.height = res;
      b.offCtx = b.off.getContext('2d');
      b.img = b.offCtx.createImageData(res, res);
    }
    var d = b.img.data;
    var sx = res / w;
    var sy = res / h;
    var n = balls.length;
    var bx = new Float32Array(n);
    var by = new Float32Array(n);
    var br = new Float32Array(n);
    for (var k = 0; k < n; k++) {
      bx[k] = balls[k].x * sx;
      by[k] = balls[k].y * sy;
      br[k] = balls[k].r * balls[k].r * sx * sy;
    }
    var a255 = alpha * 255;
    var i = 0;
    for (var y = 0; y < res; y++) {
      var py = y + 0.5;
      for (var x = 0; x < res; x++) {
        var px = x + 0.5;
        var f = 0;
        for (k = 0; k < n; k++) {
          var dx = px - bx[k];
          var dy = py - by[k];
          f += br[k] / (dx * dx + dy * dy + 0.001);
        }
        var t = clamp((f - 0.93) / 0.14, 0, 1);
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
        d[i + 3] = t * t * (3 - 2 * t) * a255;
        i += 4;
      }
    }
    b.offCtx.putImageData(b.img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(b.off, 0, 0, w, h);
  }

  function flowAngle(x, y, t) {
    return Math.sin(x * 2.1 + t * 0.35) * Math.cos(y * 2.7 - t * 0.25) * TAU +
      Math.sin((x + y) * 1.3 + t * 0.2) * Math.PI;
  }

  function sim(b, kind, init) {
    if (!b.sim || b.sim.kind !== kind) {
      b.sim = { kind: kind };
      if (init) init(b.sim);
    }
    return b.sim;
  }

  /* ---------- concept: goo (liquid metaballs) ---------- */

  function gooSystem(b, ctx, w, h, p, k) {
    var cx = w / 2;
    var cy = h / 2;
    var cell = w / 4.1;
    var balls = [];
    var nodes = [];
    for (var i = 0; i < 9; i++) {
      var gx = (i % 3) - 1;
      var gy = Math.floor(i / 3) - 1;
      var pi = ease((p * 1.5 - (i / 8) * 0.5) / 1);
      var a = i * GOLDEN + T * 0.55;
      var rr = w * (0.05 + 0.1 * (0.5 + 0.5 * Math.sin(T * 0.8 + i * 1.7))) * (0.6 + 0.6 * k);
      var x = lerp(cx + Math.cos(a) * rr, cx + gx * cell, pi);
      var y = lerp(cy + Math.sin(a) * rr, cy + gy * cell, pi);
      var r = lerp(w * 0.12, w * 0.072, pi) * (1 + 0.07 * k * Math.sin(T * 2 + i));
      balls.push({ x: x, y: y, r: r });
      nodes.push([x, y]);
    }
    var linkA = clamp((p - 0.55) / 0.45, 0, 1) * 0.55;
    if (linkA > 0.01) {
      ctx.strokeStyle = rgba(RGB[0], linkA);
      ctx.lineWidth = Math.max(1, w / 90);
      ctx.beginPath();
      for (i = 0; i < 9; i++) {
        if (i % 3 < 2) { ctx.moveTo(nodes[i][0], nodes[i][1]); ctx.lineTo(nodes[i + 1][0], nodes[i + 1][1]); }
        if (i < 6) { ctx.moveTo(nodes[i][0], nodes[i][1]); ctx.lineTo(nodes[i + 3][0], nodes[i + 3][1]); }
      }
      ctx.stroke();
    }
    metaballs(b, ctx, w, h, balls, RGB[0], 0.72);
  }

  function gooExperience(b, ctx, w, h, p, k, dt) {
    var cx = w / 2;
    var cy = h / 2;
    var s = sim(b, 'goo-exp', function (o) {
      o.chain = [];
      for (var i = 0; i < 6; i++) o.chain.push({ x: cx, y: cy });
    });
    var lx = lerp(cx, cx + b.px * w * 0.32, p);
    var ly = lerp(cy, cy + b.py * h * 0.32, p);
    var balls = [{ x: cx, y: cy, r: w * lerp(0.15, 0.11, p) }];
    var trail = Math.round(2 + 4 * k);
    for (var i = 0; i < s.chain.length; i++) {
      var tgt = i === 0 ? { x: lx, y: ly } : s.chain[i - 1];
      var f = dt > 0 ? 1 - Math.exp(-dt * (16 - i * 2)) : 1;
      s.chain[i].x += (tgt.x - s.chain[i].x) * f;
      s.chain[i].y += (tgt.y - s.chain[i].y) * f;
      if (i < trail) {
        balls.push({ x: s.chain[i].x, y: s.chain[i].y, r: w * (0.13 - i * 0.017) * (0.75 + 0.25 * p) });
      }
    }
    metaballs(b, ctx, w, h, balls, RGB[1], 0.68);
  }

  function gooGenerative(b, ctx, w, h, p, k) {
    var cx = w / 2;
    var cy = h / 2;
    var N = 13;
    var balls = [{ x: cx, y: cy, r: w * 0.12 * (1 + 0.05 * Math.sin(T * 1.6)) }];
    for (var i = 1; i < N; i++) {
      var si = ease((p * 1.25 - ((i - 1) / (N - 1)) * 0.9) / 0.35);
      if (si <= 0) continue;
      var a = i * GOLDEN + T * 0.25 + Math.sin(T * 0.7 + i) * 0.2 * k;
      var dist = w * 0.098 * Math.sqrt(i) * (0.88 + 0.12 * Math.sin(T * 1.1 + i * 0.9)) * si;
      balls.push({
        x: cx + Math.cos(a) * dist,
        y: cy + Math.sin(a) * dist,
        r: w * (0.074 - i * 0.0024) * Math.sqrt(si) * (0.85 + 0.3 * k)
      });
    }
    metaballs(b, ctx, w, h, balls, RGB[2], 0.72);
  }

  /* ---------- concept: modular (assemble + depth + growth) ---------- */

  var LAYOUT = [[0, 0, 2, 2], [2, 0, 1, 1], [3, 0, 1, 1], [2, 1, 2, 1], [0, 2, 1, 2], [1, 2, 2, 1], [3, 2, 1, 2], [1, 3, 1, 1], [2, 3, 1, 1]];

  function modSystem(b, ctx, w, h, p, k) {
    var pad = w * 0.14;
    var g = (w - pad * 2) / 4;
    var gap = g * 0.14;
    var rng = mulberry(31 + b.idx);
    for (var i = 0; i < LAYOUT.length; i++) {
      var L = LAYOUT[i];
      var a0 = rng() * TAU;
      var rot0 = (rng() - 0.5) * 1.6 * k;
      var ti = clamp(p * 1.6 - (i / LAYOUT.length) * 0.6, 0, 1);
      var e = easeOutBack(ti);
      var eo = ease(ti);
      var tw = L[2] * g - gap;
      var th = L[3] * g - gap;
      var tcx = pad + L[0] * g + gap / 2 + tw / 2;
      var tcy = pad + L[1] * g + gap / 2 + th / 2;
      var fly = w * (0.3 + 0.35 * k);
      var breathe = Math.sin(T * 1.4 + i) * w * 0.004 * k * eo;
      var x = lerp(tcx + Math.cos(a0) * fly, tcx, e);
      var y = lerp(tcy + Math.sin(a0) * fly, tcy, e) + breathe;
      var sc = lerp(0.35, 1, e);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(lerp(rot0, 0, eo));
      ctx.scale(sc, sc);
      ctx.fillStyle = rgba(RGB[0], lerp(0.3, i === 0 ? 0.75 : 0.55, eo));
      roundRect(ctx, -tw / 2, -th / 2, tw, th, lerp(Math.min(tw, th) / 2, g * 0.2, eo));
      ctx.fill();
      ctx.restore();
    }
  }

  function blobR(a, base, amp, t, seed) {
    return base * (1 +
      amp * 0.55 * Math.sin(2 * a + t * 0.9 + seed) +
      amp * 0.35 * Math.sin(3 * a - t * 0.7 + seed * 2) +
      amp * 0.2 * Math.sin(5 * a + t * 1.3 + seed * 3));
  }

  function modExperience(b, ctx, w, h, p, k) {
    var depth = (0.3 + 0.7 * p) * (0.4 + 0.9 * k);
    var tilt = 14 * depth;
    b.el.style.transform = 'perspective(700px) rotateX(' + (-b.py * tilt).toFixed(2) + 'deg) rotateY(' +
      (b.px * tilt).toFixed(2) + 'deg) scale(' + (1 + 0.03 * p).toFixed(3) + ')';
    var cx = w / 2;
    var cy = h / 2;
    var ox = b.px * w * depth;
    var oy = b.py * h * depth;

    if (state.concept !== 'hybrid') {
      ctx.fillStyle = rgba(RGB[1], 0.28);
      polarPath(ctx, cx - ox * 0.05, cy - oy * 0.05, function (a) { return blobR(a, w * 0.33, 0.14, T, 1); });
      ctx.fill();
    }

    var cw = w * 0.52;
    var ch = h * 0.36;
    var mx = cx - cw / 2 + ox * 0.07;
    var my = cy - ch / 2 + oy * 0.07;
    ctx.save();
    ctx.shadowColor = rgba(RGB[1], 0.25 * p);
    ctx.shadowBlur = w * 0.08 * p;
    ctx.shadowOffsetY = w * 0.02 * p;
    ctx.fillStyle = paper;
    roundRect(ctx, mx, my, cw, ch, w * 0.05);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = rgba(RGB[1], 0.32);
    var lh = Math.max(2, h * 0.03);
    roundRect(ctx, mx + cw * 0.12, my + ch * 0.22, cw * 0.55, lh, lh / 2); ctx.fill();
    roundRect(ctx, mx + cw * 0.12, my + ch * 0.42, cw * 0.72, lh, lh / 2); ctx.fill();
    roundRect(ctx, mx + cw * 0.12, my + ch * 0.62, cw * 0.4, lh, lh / 2); ctx.fill();

    ctx.fillStyle = rgba(RGB[1], 0.85);
    ctx.beginPath();
    ctx.arc(mx + cw * 0.86 + ox * 0.08, my + ch * 0.95 + oy * 0.08, w * 0.065, 0, TAU);
    ctx.fill();

    if (p > 0.01) {
      var gx = cx + b.px * w * 0.45;
      var gy = cy + b.py * h * 0.45;
      var grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, w * 0.5);
      grad.addColorStop(0, 'rgba(255,255,255,' + (0.35 * p).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
  }

  function modGenerative(b, ctx, w, h, p, k) {
    var s = sim(b, 'mod-gen', function (o) { o.seed = 7 + b.idx; o.armed = false; });
    if (p > 0.6) s.armed = true;
    if (s.armed && p < 0.04) { s.seed = (s.seed * 1664525 + 1013904223) >>> 0; s.armed = false; }
    var rng = mulberry(s.seed);
    var maxDepth = 6;
    var unit = w / 224;
    var tips = [];
    ctx.strokeStyle = rgba(RGB[2], 0.7);
    ctx.lineCap = 'square';

    function grow(x, y, ang, len, d) {
      var sway = Math.sin(T * 1.2 + d * 0.8) * 0.035 * k * d;
      var a = ang + sway;
      var x2 = x + Math.cos(a) * len;
      var y2 = y + Math.sin(a) * len;
      var g = clamp(p * (maxDepth + 1.4) - d, 0, 1);
      if (g > 0) {
        ctx.lineWidth = Math.max(1, unit * 5 * (1 - d / 9));
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(lerp(x, x2, g), lerp(y, y2, g));
        ctx.stroke();
      }
      var n = d < 1 ? 2 : (rng() < 0.15 + 0.3 * k ? 3 : 2);
      var spread = 0.32 + rng() * 0.28;
      var shrink = 0.66 + rng() * 0.14;
      if (d >= maxDepth) {
        if (g >= 1) tips.push([x2, y2]);
        return;
      }
      for (var j = 0; j < n; j++) {
        grow(x2, y2, a + (j - (n - 1) / 2) * spread * (n === 3 ? 0.9 : 1.2), len * shrink, d + 1);
      }
    }
    grow(w / 2, h * 0.92, -Math.PI / 2, h * 0.24, 0);

    var budA = clamp(p * (maxDepth + 1.4) - (maxDepth + 0.4), 0, 1);
    if (budA > 0) {
      ctx.fillStyle = rgba(RGB[2], 0.75 * budA);
      for (var i = 0; i < tips.length; i++) {
        ctx.beginPath();
        ctx.arc(tips[i][0], tips[i][1], unit * (3 + 3 * k) * (0.85 + 0.15 * Math.sin(T * 2 + i)), 0, TAU);
        ctx.fill();
      }
    }
  }

  /* ---------- concept: field (particles) ---------- */

  function areaScale(w) { return clamp(w / 224, 0.45, 1.3); }

  function fieldSystem(b, ctx, w, h, p, k, dt) {
    var n = Math.round((24 + 60 * k) * areaScale(w));
    var s = sim(b, 'field-sys-' + n, function (o) {
      var rng = mulberry(11 + b.idx);
      o.parts = [];
      for (var i = 0; i < n; i++) {
        o.parts.push({
          o: rng() < 0.5 ? 0 : 1,
          lane: 1 + Math.floor(rng() * 4),
          s: rng(),
          v: (0.06 + rng() * 0.12) * (rng() < 0.5 ? -1 : 1),
          x: rng() * w, y: rng() * h,
          a: rng() * TAU
        });
      }
    });
    var lineA = 0.22 * p;
    if (lineA > 0.01) {
      ctx.strokeStyle = rgba(RGB[0], lineA);
      ctx.lineWidth = Math.max(1, w / 224);
      ctx.beginPath();
      for (var l = 1; l <= 4; l++) {
        ctx.moveTo(0, l * h / 5); ctx.lineTo(w, l * h / 5);
        ctx.moveTo(l * w / 5, 0); ctx.lineTo(l * w / 5, h);
      }
      ctx.stroke();
      var ns = w * 0.035;
      for (var gx = 1; gx <= 4; gx++) {
        for (var gy = 1; gy <= 4; gy++) {
          var pulse = 0.5 + 0.5 * Math.sin(T * 2.2 + gx * 1.3 + gy * 0.7);
          ctx.fillStyle = rgba(RGB[0], (0.2 + 0.4 * pulse) * p);
          roundRect(ctx, gx * w / 5 - ns / 2, gy * h / 5 - ns / 2, ns, ns, ns * 0.3);
          ctx.fill();
        }
      }
    }
    var size = Math.max(1.6, w * 0.018);
    ctx.fillStyle = rgba(RGB[0], 0.85);
    for (var i = 0; i < s.parts.length; i++) {
      var q = s.parts[i];
      q.s = (q.s + q.v * dt + 1) % 1;
      q.a += (Math.sin(T * 1.7 + i) * 2.4) * dt;
      q.x += Math.cos(q.a) * w * 0.12 * dt;
      q.y += Math.sin(q.a) * h * 0.12 * dt;
      if (q.x < 0 || q.x > w) { q.a = Math.PI - q.a; q.x = clamp(q.x, 0, w); }
      if (q.y < 0 || q.y > h) { q.a = -q.a; q.y = clamp(q.y, 0, h); }
      var lx = q.o === 0 ? q.s * w : q.lane * w / 5;
      var ly = q.o === 0 ? q.lane * h / 5 : q.s * h;
      var e = ease(p * 1.3 - (i / s.parts.length) * 0.3);
      var x = lerp(q.x, lx, e);
      var y = lerp(q.y, ly, e);
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
  }

  function fieldExperience(b, ctx, w, h, p, k) {
    var cols = 9;
    var sp = w / (cols + 1);
    var ptx = w / 2 + b.px * w * 0.4;
    var pty = h / 2 + b.py * h * 0.4;
    var sigma = w * 0.22;
    var balls = [];
    for (var gy = 1; gy <= cols; gy++) {
      for (var gx = 1; gx <= cols; gx++) {
        var x = gx * sp;
        var y = gy * sp;
        var dx = x - ptx;
        var dy = y - pty;
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        var f = Math.exp(-(d * d) / (sigma * sigma)) * p * (0.5 + 0.8 * k);
        balls.push({
          x: x + (dx / d) * f * w * 0.05,
          y: y + (dy / d) * f * w * 0.05,
          r: w * 0.011 * (1 + 3.2 * f)
        });
      }
    }
    metaballs(b, ctx, w, h, balls, RGB[1], 0.8);
  }

  function astroid(t, R) {
    var c = Math.cos(t);
    var s = Math.sin(t);
    return [R * c * c * c, R * s * s * s];
  }

  function fieldGenerative(b, ctx, w, h, p, k, dt) {
    var n = Math.round((90 + 170 * k) * areaScale(w));
    var s = sim(b, 'field-gen-' + n, function (o) {
      var rng = mulberry(5 + b.idx);
      o.parts = [];
      for (var i = 0; i < n; i++) {
        var small = i % 4 === 0;
        var tt = rng() * TAU;
        var pt = astroid(tt, small ? w * 0.13 : w * 0.34);
        o.parts.push({
          x: rng() * w, y: rng() * h,
          tx: (small ? w * 0.76 : w * 0.46) + pt[0],
          ty: (small ? h * 0.24 : h * 0.54) + pt[1]
        });
      }
    });
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,' + (dt > 0 ? (1 - Math.exp(-dt * 7)).toFixed(3) : 1) + ')';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    var pe = ease(p);
    var size = Math.max(1.2, w * 0.011);
    var pull = dt > 0 ? 1 - Math.exp(-dt * 4.5) : 1;
    ctx.fillStyle = rgba(RGB[2], 0.85);
    for (var i = 0; i < s.parts.length; i++) {
      var q = s.parts[i];
      var a = flowAngle(q.x / w, q.y / h, T);
      var v = w * 0.28 * (1 - pe) + w * 0.02 * k * pe;
      q.x += Math.cos(a) * v * dt + (q.tx - q.x) * pull * pe;
      q.y += Math.sin(a) * v * dt + (q.ty - q.y) * pull * pe;
      if (pe < 0.5) {
        if (q.x < 0) q.x += w; else if (q.x > w) q.x -= w;
        if (q.y < 0) q.y += h; else if (q.y > h) q.y -= h;
      }
      ctx.fillRect(q.x - size / 2, q.y - size / 2, size, size);
    }
  }

  /* ---------- concept: morph (the card itself turns liquid) ---------- */

  // Per-block blob the card melts into: four even lobes, a lean toward the cursor, drifting harmonics.
  function blobShape(b, w, k) {
    if (b.idx === 0) {
      var rot = T * 0.15;
      return function (a) {
        return w * 0.37 * (1 + 0.12 * (0.5 + k) * Math.cos(4 * (a - rot)) + 0.03 * Math.sin(3 * a + T * 1.4));
      };
    }
    if (b.idx === 1) {
      var ap = Math.atan2(b.py, b.px);
      var m = clamp(Math.sqrt(b.px * b.px + b.py * b.py) * 1.6, 0, 1);
      return function (a) {
        var lean = Math.pow(Math.max(0, Math.cos(a - ap)), 3) * m;
        return w * 0.35 * (1 + 0.035 * Math.sin(3 * a + T)) + w * 0.13 * (0.4 + 0.6 * k) * lean;
      };
    }
    var amp = 0.1 * (0.5 + k);
    return function (a) { return blobR(a, w * 0.36, amp, T, 0.3); };
  }

  function shapeMix(pe) { return state.shape === 'rest' ? 1 - pe : pe; }

  function morphCard(b, ctx, w, h, pe, k) {
    var half = w / 2;
    var rb = blobShape(b, w, k);
    var m = shapeMix(pe);
    ctx.fillStyle = rgba(RGB[b.idx], 0.2);
    polarPath(ctx, w / 2, h / 2, function (a) { return lerp(squircleR(a, half), rb(a), m); }, 128);
    ctx.fill();
    return m;
  }

  function morphSystem(b, ctx, w, h, p, k) {
    var pe = ease(p);
    morphCard(b, ctx, w, h, pe, k);
    var sp = w * 0.17;
    var sz = w * 0.09;
    ctx.fillStyle = rgba(RGB[0], 0.55);
    for (var i = 0; i < 9; i++) {
      var gx = (i % 3) - 1;
      var gy = Math.floor(i / 3) - 1;
      var wob = pe * w * 0.012 * k;
      var x = w / 2 + gx * sp + Math.sin(T * 1.6 + i) * wob;
      var y = h / 2 + gy * sp + Math.cos(T * 1.3 + i) * wob;
      roundRect(ctx, x - sz / 2, y - sz / 2, sz, sz, lerp(sz * 0.18, sz / 2, pe));
      ctx.fill();
    }
  }

  function morphExperience(b, ctx, w, h, p, k) {
    var pe = ease(p);
    morphCard(b, ctx, w, h, pe, k);
    var hx = w / 2 + b.px * w * 0.22 * pe;
    var hy = h / 2 + b.py * h * 0.22 * pe;
    ctx.fillStyle = rgba(RGB[1], 0.5);
    ctx.beginPath();
    ctx.arc(hx, hy, w * lerp(0.1, 0.12, pe), 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba(RGB[1], 0.35);
    ctx.lineWidth = Math.max(1, w / 112);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.2, 0, TAU);
    ctx.stroke();
  }

  function morphGenerative(b, ctx, w, h, p, k) {
    var pe = ease(p);
    var amp = 0.1 * (0.5 + k);
    morphCard(b, ctx, w, h, pe, k);
    var layers = [[0.6, 0.35, 2.1], [0.32, 0.6, 4.7]];
    for (var i = 0; i < layers.length; i++) {
      var L = layers[i];
      ctx.fillStyle = rgba(RGB[2], L[1]);
      polarPath(ctx, w / 2, h / 2, function (a) {
        return lerp(w * 0.36 * L[0], blobR(a, w * 0.36 * L[0], amp * 1.6, T * 1.3, L[2]), pe);
      });
      ctx.fill();
    }
  }

  /* ---------- concept: hybrid (card morph shell, assemble + depth content) ---------- */

  var MODULAR = [modSystem, modExperience, modGenerative];
  // Content inset while the card is a blob; the tree's wide canopy needs the most room.
  var HYBRID_FIT = [[0.72, 0.5], [0.8, 0.5], [0.6, 0.44]];

  function hybrid(b, ctx, w, h, p, k, dt) {
    var m = morphCard(b, ctx, w, h, ease(p), k);
    // On hover the blocks rest fully assembled and replay the build each time they are entered.
    var cp = p;
    if (state.trigger === 'hover') {
      var on = b.hover || b.tap;
      if (on && !b.replayOn) b.replay = 0;
      b.replayOn = on;
      b.replay = Math.min(1, (b.replay == null ? 1 : b.replay) + dt * 0.7);
      cp = b.replay;
    }
    var fit = HYBRID_FIT[b.idx];
    ctx.save();
    ctx.clip();
    var s = lerp(1, fit[0], m);
    var oy = lerp(h / 2, h * fit[1], m);
    ctx.translate(w / 2, h / 2);
    ctx.scale(s, s);
    ctx.translate(-w / 2, -oy);
    MODULAR[b.idx](b, ctx, w, h, cp, k, dt);
    ctx.restore();
  }

  var RENDER = {
    hybrid: [hybrid, hybrid, hybrid],
    goo: [gooSystem, gooExperience, gooGenerative],
    modular: [modSystem, modExperience, modGenerative],
    field: [fieldSystem, fieldExperience, fieldGenerative],
    morph: [morphSystem, morphExperience, morphGenerative]
  };

  /* ---------- boxes ---------- */

  function setPointer(b, e) {
    var r = b.el.getBoundingClientRect();
    b.tx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    b.ty = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    b.pinned = true;
  }

  function mountBox(el, idx) {
    var canvas = document.createElement('canvas');
    canvas.className = 'pg-about__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    el.appendChild(canvas);
    var b = {
      el: el, canvas: canvas, ctx: canvas.getContext('2d'), idx: idx,
      w: 0, h: 0, dpr: 1, act: 0, hover: false, tap: false,
      px: 0, py: 0, tx: 0, ty: 0, pinned: false, sim: null
    };
    b.handlers = {
      pointerenter: function (e) { if (e.pointerType !== 'touch') { b.hover = true; setPointer(b, e); kick(); } },
      pointerleave: function (e) { if (e.pointerType !== 'touch') { b.hover = false; b.pinned = false; } },
      pointermove: function (e) { setPointer(b, e); },
      pointerdown: function (e) { if (e.pointerType === 'touch') { b.tap = !b.tap; setPointer(b, e); kick(); } }
    };
    Object.keys(b.handlers).forEach(function (ev) { el.addEventListener(ev, b.handlers[ev]); });
    return b;
  }

  function unmountBox(b) {
    Object.keys(b.handlers).forEach(function (ev) { b.el.removeEventListener(ev, b.handlers[ev]); });
    if (b.canvas.parentNode) b.canvas.parentNode.removeChild(b.canvas);
    b.el.style.transform = '';
  }

  function sizeBox(b) {
    var r = b.el.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, r.width);
    var h = Math.max(1, r.height);
    if (w === b.w && h === b.h && dpr === b.dpr) return;
    b.w = w; b.h = h; b.dpr = dpr;
    b.canvas.width = Math.round(w * dpr);
    b.canvas.height = Math.round(h * dpr);
    b.sim = null;
  }

  function scrollProgress(b) {
    var r = b.el.getBoundingClientRect();
    var vh = window.innerHeight || 1;
    return clamp((vh - r.top) / (vh * 0.5 + r.height * 0.5), 0, 1);
  }

  function autoCycle(b) {
    var c = (T * 0.14 + b.idx * 0.11) % 1;
    if (c < 0.4) return ease(c / 0.4);
    if (c < 0.78) return 1;
    return 1 - ease((c - 0.78) / 0.22);
  }

  function step(b, dt) {
    var sp = state.speed / 100;
    if (state.trigger === 'auto') {
      b.act = autoCycle(b);
    } else {
      var target = state.trigger === 'scroll' ? scrollProgress(b) : (b.hover || b.tap ? 1 : 0);
      var rate = state.trigger === 'scroll' ? 7 : 3.2 * sp;
      b.act += (target - b.act) * (1 - Math.exp(-dt * rate));
    }
    if (!b.pinned) {
      if (state.trigger === 'hover') { b.tx = 0; b.ty = 0; }
      else { b.tx = 0.6 * Math.sin(T * 0.9 + b.idx * 1.7); b.ty = 0.45 * Math.sin(T * 1.3 + b.idx * 2.3); }
    }
    var f = 1 - Math.exp(-dt * 8);
    b.px += (b.tx - b.px) * f;
    b.py += (b.ty - b.py) * f;
  }

  function draw(b, dt) {
    var fn = RENDER[state.concept][b.idx];
    if (!fn) return;
    var ctx = b.ctx;
    ctx.setTransform(b.dpr, 0, 0, b.dpr, 0, 0);
    if (fn !== fieldGenerative) ctx.clearRect(0, 0, b.w, b.h);
    if (!((state.concept === 'modular' || state.concept === 'hybrid') && b.idx === 1)) b.el.style.transform = '';
    fn(b, ctx, b.w, b.h, clamp(b.act, 0, 1), clamp(state.intensity / 100, 0, 1), dt);
  }

  function drawStatic() {
    T = 2;
    boxes.forEach(function (b) {
      b.act = 1; b.px = 0; b.py = 0; b.sim = null;
      b.ctx.setTransform(1, 0, 0, 1, 0, 0);
      b.ctx.clearRect(0, 0, b.canvas.width, b.canvas.height);
      for (var i = 0; i < 90; i++) draw(b, 1 / 60);
      b.el.style.transform = '';
    });
  }

  function frame(now) {
    raf = 0;
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    var sdt = dt * state.speed / 100;
    T += sdt;
    boxes.forEach(function (b) { step(b, dt); draw(b, sdt); });
    if (shouldRun()) raf = requestAnimationFrame(frame);
  }

  function shouldRun() { return active && visible && !reduced() && boxes.length > 0; }

  function kick() {
    if (!active) return;
    if (reduced()) { drawStatic(); return; }
    if (shouldRun() && !raf) { last = 0; raf = requestAnimationFrame(frame); }
  }

  function syncAttrs() {
    root.setAttribute('data-pg-about-concept', state.concept);
    root.setAttribute('data-pg-about-trigger', state.trigger);
  }

  function enable() {
    if (active) return;
    var els = document.querySelectorAll('.about__specialty-box');
    if (!els.length) return;
    active = true;
    syncTheme();
    syncAttrs();
    boxes = Array.prototype.map.call(els, mountBox);
    boxes.forEach(sizeBox);
    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(function () { boxes.forEach(sizeBox); if (reduced()) drawStatic(); });
      boxes.forEach(function (b) { resizeObserver.observe(b.el); });
    }
    var section = document.getElementById('about');
    if (section && 'IntersectionObserver' in window) {
      sectionObserver = new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        kick();
      }, { rootMargin: '120px 0px' });
      sectionObserver.observe(section);
    }
    kick();
  }

  function disable() {
    if (!active) return;
    active = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (resizeObserver) resizeObserver.disconnect();
    if (sectionObserver) sectionObserver.disconnect();
    resizeObserver = sectionObserver = null;
    boxes.forEach(unmountBox);
    boxes = [];
    root.removeAttribute('data-pg-about-concept');
    root.removeAttribute('data-pg-about-trigger');
  }

  function sync() {
    if (root.classList.contains('pg-about')) enable(); else disable();
  }

  function setParam(key, value) {
    if (key === 'concept' && CONCEPTS.indexOf(value) > -1) {
      state.concept = value;
      boxes.forEach(function (b) { b.sim = null; b.el.style.transform = ''; });
    } else if (key === 'trigger' && TRIGGERS.indexOf(value) > -1) {
      state.trigger = value;
    } else if (key === 'shape' && SHAPES.indexOf(value) > -1) {
      state.shape = value;
    } else if (key === 'speed' || key === 'intensity') {
      var n = parseFloat(value);
      if (!isFinite(n)) return;
      state[key] = n;
    } else {
      return;
    }
    if (active) { syncAttrs(); kick(); }
  }

  // Direct links for previews without the panel, e.g. ?pg=about&about-concept=field&about-trigger=hover
  try {
    var q = new URLSearchParams(window.location.search);
    ['concept', 'shape', 'speed', 'intensity', 'trigger'].forEach(function (key) {
      var v = q.get('about-' + key);
      if (v !== null) setParam(key, v);
    });
  } catch (err) { /* old browsers: keep defaults */ }

  if (reduceMQ) {
    var onMotionChange = function () { if (active) { if (reduced()) { if (raf) cancelAnimationFrame(raf); raf = 0; } kick(); } };
    if (reduceMQ.addEventListener) reduceMQ.addEventListener('change', onMotionChange);
    else if (reduceMQ.addListener) reduceMQ.addListener(onMotionChange);
  }

  var schemeMQ = window.matchMedia('(prefers-color-scheme: dark)');
  function onScheme() {
    syncTheme();
    if (active && reduced()) drawStatic();
  }
  if (schemeMQ.addEventListener) schemeMQ.addEventListener('change', onScheme);
  else if (schemeMQ.addListener) schemeMQ.addListener(onScheme);

  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['class'] });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync);
  else sync();

  var spec = {
    id: 'about',
    label: 'About blocks',
    params: [
      {
        key: 'concept', label: 'Concept', type: 'select', default: state.concept,
        options: [
          { value: 'hybrid', label: 'Morph + assemble' },
          { value: 'goo', label: 'Liquid goo' },
          { value: 'modular', label: 'Assemble + depth' },
          { value: 'field', label: 'Particle field' },
          { value: 'morph', label: 'Card morph' }
        ]
      },
      {
        key: 'shape', label: 'Card shape (morph concepts)', type: 'select', default: state.shape,
        options: [
          { value: 'active', label: 'Melts into blob when active' },
          { value: 'rest', label: 'Blob at rest, firms into card' }
        ]
      },
      {
        key: 'trigger', label: 'Trigger', type: 'select', default: state.trigger,
        options: [
          { value: 'auto', label: 'Auto loop' },
          { value: 'scroll', label: 'Scroll' },
          { value: 'hover', label: 'Hover / tap' }
        ]
      },
      { key: 'speed', label: 'Speed', type: 'range', min: 25, max: 250, step: 5, default: state.speed },
      { key: 'intensity', label: 'Intensity', type: 'range', min: 0, max: 100, step: 1, default: state.intensity }
    ],
    onToggle: function (on) { if (on) enable(); else disable(); },
    onParam: setParam
  };

  if (window.Playground && typeof window.Playground.register === 'function') {
    window.Playground.register(spec);
  } else {
    (window.__pgQueue = window.__pgQueue || []).push(spec);
  }
})();
