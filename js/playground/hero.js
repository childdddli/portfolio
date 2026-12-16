/* Playground idea: liquid hero blobs.
   While html.pg-hero is set, the hero blobs are redrawn here (same SVGs, colors,
   sizing and drift as js/main.js) so they can pop into droplets when the cursor
   hits them and gather back like water.
   Below 1024px the original floating blobs stay; skim and burst are desktop only. */
(function () {
  'use strict';

  var ID = 'hero';
  var ACTIVE_CLASS = 'pg-hero';
  var root = document.documentElement;

  var params = {
    effect: 'skim',
    droplets: 4,
    regather: 1.8,
    goo: 25,
    hitRadius: 80
  };

  var spec = {
    id: ID,
    label: 'Hero · liquid blobs',
    params: [
      {
        key: 'effect', label: 'Effect', type: 'select', default: params.effect,
        options: [
          { value: 'skim', label: 'Skim (soft)' },
          { value: 'burst', label: 'Burst' }
        ]
      },
      { key: 'droplets', label: 'Droplets', type: 'range', min: 3, max: 16, step: 1, default: params.droplets },
      { key: 'regather', label: 'Regather (s)', type: 'range', min: 0.3, max: 3, step: 0.1, default: params.regather },
      { key: 'goo', label: 'Gooeyness', type: 'range', min: 0, max: 40, step: 1, default: params.goo },
      { key: 'hitRadius', label: 'Hit radius (px)', type: 'range', min: 0, max: 80, step: 2, default: params.hitRadius }
    ],
    onToggle: function () { sync(); },
    onParam: function (key, value) { setParam(key, value); }
  };

  function registerSpec() {
    if (window.Playground && typeof window.Playground.register === 'function') {
      window.Playground.register(spec);
    } else {
      (window.__pgQueue = window.__pgQueue || []).push(spec);
    }
  }

  var hero = document.getElementById('hero');
  if (!hero) {
    spec.onToggle = null;
    spec.onParam = null;
    registerSpec();
    return;
  }

  // Same model as js/main.js, drawn 20% smaller on desktop where the blobs are interactive.
  var ACCENT_RGB = [[235, 0, 255], [0, 41, 255], [0, 133, 255], [0, 255, 255]];
  var BLOB_ALPHAS = [0.28, 0.28, 0.28, 0.28];

  function syncBlobTheme() {
    var cs = getComputedStyle(root);
    for (var i = 0; i < ACCENT_RGB.length; i++) {
      var rgb = cs.getPropertyValue('--color-blob-rgb-' + (i + 1)).trim();
      var alpha = parseFloat(cs.getPropertyValue('--color-blob-alpha-' + (i + 1)));
      if (rgb) {
        var parts = rgb.split(',');
        if (parts.length === 3) {
          ACCENT_RGB[i] = [parseInt(parts[0], 10), parseInt(parts[1], 10), parseInt(parts[2], 10)];
        }
      }
      if (!isNaN(alpha)) BLOB_ALPHAS[i] = alpha;
    }
    root.style.setProperty('--pg-hero-blob-alpha', String(BLOB_ALPHAS[0]));
  }
  var DESKTOP_RADIUS_SCALE = 0.8;
  var MIN_RADIUS_PX = 80;
  var MAX_RADIUS_PX = 240;
  var MIN_RADIUS_FRAC = 0.12;
  var MAX_RADIUS_FRAC = 0.22;
  var WAYPOINT_DURATION_MIN = 2500;
  var WAYPOINT_DURATION_MAX = 5500;
  var HOVER_SCALE = 1.04;
  var HOVER_LERP = 0.08;
  var BLOB_SVG_SIZE = 100;

  var BURST_MS = 170;
  var CORE_MIN = 0.62;
  var SKIM_DRIFT_MS = 750;
  var SKIM_CORE_MIN = 0.9;
  var SKIM_SPAWN_MS = 70;
  var SKIM_MIN_SPEED = 0.12;
  var FADE_IN_MS = 120;
  var FADE_OUT_MAX_MS = 280;
  var SAMPLE_STEP = 8;
  var TAP_SLOP_PX = 10;
  var TAP_MAX_MS = 500;

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mobileLayout = window.matchMedia('(max-width: 64rem)');

  var shapes = [];
  var shapesPromise = null;
  var probe = document.createElement('canvas').getContext('2d');

  var baseCanvas = null;
  var baseCtx = null;
  var gooCanvases = [];
  var gooCtxs = [];
  var defs = null;
  var blurNode = null;

  var running = false;
  var rafId = 0;
  var inView = true;
  var io = null;
  var width = 0;
  var height = 0;
  var pad = 0;
  var blobs = [];
  var pointer = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0, mouse: false };
  var tap = null;

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }
  function clamp01(t) {
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }
  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }
  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function setParam(key, value) {
    if (key === 'effect') {
      params.effect = value === 'burst' ? 'burst' : 'skim';
      return;
    }
    var n = parseFloat(value);
    if (!(key in params) || isNaN(n)) return;
    params[key] = n;
    if (key === 'goo') applyGoo();
  }

  // ---------- Shapes ----------

  function loadShapes() {
    if (shapesPromise) return shapesPromise;
    var jobs = [];
    for (var i = 1; i <= 4; i++) {
      jobs.push(
        fetch('images/blobs/blob-' + i + '.svg')
          .then(function (r) { return r.text(); })
          .then(function (text) {
            var doc = new DOMParser().parseFromString(text, 'image/svg+xml');
            var svg = doc.querySelector('svg');
            var pathEl = doc.querySelector('path');
            if (!svg || !pathEl) return null;
            var vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
            return analyzeShape(new Path2D(pathEl.getAttribute('d')), vb[2] || 600, vb[3] || 600);
          })
          .catch(function () { return null; })
      );
    }
    shapesPromise = Promise.all(jobs).then(function (list) { shapes = list; });
    return shapesPromise;
  }

  // Grid-samples the path once: bounding box, centroid and interior points
  // (droplets are seeded from those, so they start hidden inside the blob).
  function analyzeShape(path, w, h) {
    var pts = [];
    var edge = [];
    var sx = 0, sy = 0;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (var y = 0; y <= h; y += SAMPLE_STEP) {
      for (var x = 0; x <= w; x += SAMPLE_STEP) {
        if (!probe.isPointInPath(path, x, y)) continue;
        pts.push(x, y);
        // Edge samples with an outward normal, for skim droplets to peel from.
        var nx = 0, ny = 0;
        if (!probe.isPointInPath(path, x + SAMPLE_STEP, y)) nx += 1;
        if (!probe.isPointInPath(path, x - SAMPLE_STEP, y)) nx -= 1;
        if (!probe.isPointInPath(path, x, y + SAMPLE_STEP)) ny += 1;
        if (!probe.isPointInPath(path, x, y - SAMPLE_STEP)) ny -= 1;
        if (nx || ny) {
          var nl = Math.hypot(nx, ny);
          edge.push(x, y, nx / nl, ny / nl);
        }
        sx += x; sy += y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    var count = pts.length / 2 || 1;
    return {
      path: path,
      cx: sx / count,
      cy: sy / count,
      r: Math.min(maxX - minX, maxY - minY) / 2 || 100,
      pts: pts,
      edge: edge
    };
  }

  // ---------- Blobs (same model as js/main.js) ----------

  function blobRadiusForViewport(w, h) {
    var side = Math.min(w, h);
    var r = side * rand(MIN_RADIUS_FRAC, MAX_RADIUS_FRAC);
    r = Math.max(MIN_RADIUS_PX, Math.min(MAX_RADIUS_PX, r));
    return r * DESKTOP_RADIUS_SCALE;
  }

  function pickNextWaypoint(blob, now) {
    var r = blob.radius;
    blob.wx0 = blob.x;
    blob.wy0 = blob.y;
    blob.wx1 = rand(r, Math.max(r, width - r));
    blob.wy1 = rand(r, Math.max(r, height - r));
    blob.wt0 = now;
    blob.wdur = rand(WAYPOINT_DURATION_MIN, WAYPOINT_DURATION_MAX);
  }

  function initBlobs() {
    var now = performance.now();
    blobs = [];
    for (var i = 0; i < 4; i++) {
      var r = blobRadiusForViewport(width, height);
      var blob = {
        index: i,
        radius: r,
        x: rand(r, Math.max(r, width - r)),
        y: rand(r, Math.max(r, height - r)),
        hover: 0,
        inside: false,
        pop: null
      };
      pickNextWaypoint(blob, now);
      blobs.push(blob);
    }
  }

  function updateBlob(blob, now) {
    var dx = pointer.x - blob.x;
    var dy = pointer.y - blob.y;
    var target = dx * dx + dy * dy <= blob.radius * blob.radius ? 1 : 0;
    blob.hover += (target - blob.hover) * HOVER_LERP;

    var t = Math.min(1, (now - blob.wt0) / blob.wdur);
    t = t * t * (3 - 2 * t);
    blob.x = blob.wx0 + (blob.wx1 - blob.wx0) * t;
    blob.y = blob.wy0 + (blob.wy1 - blob.wy0) * t;
    if (t >= 1) pickNextWaypoint(blob, now);
  }

  function blobScale(blob) {
    return ((blob.radius * 2) / BLOB_SVG_SIZE) * (1 + (HOVER_SCALE - 1) * blob.hover);
  }

  // Viewport point -> blob's SVG units.
  function toLocal(blob, x, y) {
    var s = blobScale(blob);
    return { x: (x - blob.x) / s + BLOB_SVG_SIZE / 2, y: (y - blob.y) / s + BLOB_SVG_SIZE / 2, s: s };
  }

  function hitBlob(blob, x, y) {
    var shape = shapes[blob.index];
    if (!shape) return false;
    var p = toLocal(blob, x, y);
    if (probe.isPointInPath(shape.path, p.x, p.y)) return true;
    if (params.hitRadius <= 0) return false;
    probe.lineWidth = (params.hitRadius * 2) / p.s;
    return probe.isPointInStroke(shape.path, p.x, p.y);
  }

  function topBlobAt(x, y) {
    for (var i = blobs.length - 1; i >= 0; i--) {
      if (hitBlob(blobs[i], x, y)) return blobs[i];
    }
    return null;
  }

  // ---------- Pop / regather ----------

  function regatherMs() {
    return Math.max(100, params.regather * 1000);
  }

  // Minimum droplet radius (SVG units) that survives the goo threshold;
  // smaller circles blur below 50% alpha and vanish.
  function minDropRadius(blob) {
    return (Math.max(0, params.goo) * 1.6) / blobScale(blob);
  }

  function interiorPointNear(shape, hx, hy, maxDist) {
    var pts = shape.pts;
    var count = pts.length / 2;
    for (var tries = 0; tries < 24 && count; tries++) {
      var k = Math.floor(Math.random() * count) * 2;
      if (Math.hypot(pts[k] - hx, pts[k + 1] - hy) < maxDist) return { x: pts[k], y: pts[k + 1] };
    }
    return { x: hx, y: hy };
  }

  function pushDroplet(pop, d) {
    pop.droplets.push(d);
    var end = d.t0 + d.out + d.back;
    if (end > pop.end) pop.end = end;
  }

  // The live blobs are much larger than the hero, so droplets splash out
  // around the point of impact (which is on screen) rather than the centroid.
  function addBurst(blob, hit, now) {
    var shape = shapes[blob.index];
    var n = Math.max(1, Math.round(params.droplets));
    var R = shape.r;
    var minR = minDropRadius(blob);
    for (var i = 0; i < n; i++) {
      var s = interiorPointNear(shape, hit.x, hit.y, R * 0.5);
      var ox = s.x - shape.cx, oy = s.y - shape.cy;
      var ol = Math.hypot(ox, oy) || 1;
      var a = rand(0, Math.PI * 2);
      var dx = ox / ol + 0.9 * Math.cos(a);
      var dy = oy / ol + 0.9 * Math.sin(a);
      var dl = Math.hypot(dx, dy) || 1;
      var dist = R * rand(0.2, 0.55);
      pushDroplet(blob.pop, {
        sx: s.x, sy: s.y,
        bx: s.x + (dx / dl) * dist,
        by: s.y + (dy / dl) * dist,
        r: Math.max(minR, R * (0.45 / Math.sqrt(n)) * rand(0.6, 1.3)),
        t0: now, out: BURST_MS, back: regatherMs(),
        delay: rand(0, 0.18),
        phase: rand(0, Math.PI * 2),
        wobble: 0.05
      });
    }
  }

  // Indices (into shape.edge, stride 4) of the edge samples nearest a point.
  function nearestEdges(shape, x, y, k) {
    var e = shape.edge;
    var best = [];
    for (var i = 0; i < e.length; i += 4) {
      var d = (e[i] - x) * (e[i] - x) + (e[i + 1] - y) * (e[i + 1] - y);
      if (best.length < k || d < best[best.length - 1].d) {
        best.push({ i: i, d: d });
        best.sort(function (a, b) { return a.d - b.d; });
        if (best.length > k) best.pop();
      }
    }
    return best;
  }

  // Droplets peel off the nearest stretch of surface, outward and along the
  // pointer's path, like a finger skimming water, then drift slowly back.
  function addSkim(blob, hit, now, count) {
    var shape = shapes[blob.index];
    var R = shape.r;
    var minR = minDropRadius(blob);
    var speed = Math.hypot(pointer.vx, pointer.vy);
    var vx = speed > 0.01 ? pointer.vx / speed : 0;
    var vy = speed > 0.01 ? pointer.vy / speed : 0;
    var reach = 0.8 + Math.min(1, speed) * 0.6;
    var near = nearestEdges(shape, hit.x, hit.y, 8);
    blob.pop.lastSpawn = now;
    // Deep inside a blob there is no surface to skim.
    if (near.length && near[0].d > R * R * 0.2) return;
    for (var i = 0; i < count; i++) {
      var r = Math.max(minR, R * rand(0.14, 0.22));
      var sx, sy, nx, ny;
      if (near.length) {
        var k = near[Math.floor(Math.random() * near.length)].i;
        nx = shape.edge[k + 2];
        ny = shape.edge[k + 3];
        sx = shape.edge[k] - nx * r * 0.6;
        sy = shape.edge[k + 1] - ny * r * 0.6;
      } else {
        var s = interiorPointNear(shape, hit.x, hit.y, R * 0.2);
        sx = s.x; sy = s.y;
        var ol = Math.hypot(sx - shape.cx, sy - shape.cy) || 1;
        nx = (sx - shape.cx) / ol;
        ny = (sy - shape.cy) / ol;
      }
      var a = Math.atan2(ny + vy * 0.8, nx + vx * 0.8) + rand(-0.45, 0.45);
      var dist = R * rand(0.14, 0.3) * reach;
      pushDroplet(blob.pop, {
        sx: sx, sy: sy,
        bx: sx + Math.cos(a) * dist,
        by: sy + Math.sin(a) * dist,
        r: r,
        t0: now, out: SKIM_DRIFT_MS * rand(0.8, 1.2), back: regatherMs(),
        delay: rand(0, 0.1),
        phase: rand(0, Math.PI * 2),
        wobble: 0.025
      });
    }
  }

  function startPop(blob, x, y) {
    var shape = shapes[blob.index];
    if (!shape || blob.pop || reducedMotion.matches) return;
    var now = performance.now();
    var hit = toLocal(blob, x, y);
    blob.pop = {
      mode: params.effect === 'burst' ? 'burst' : 'skim',
      t0: now,
      end: now,
      lastSpawn: now,
      droplets: []
    };
    if (blob.pop.mode === 'burst') addBurst(blob, hit, now);
    else addSkim(blob, hit, now, Math.max(1, Math.ceil(params.droplets / 2)));
  }

  function fadeOutMs() {
    return Math.min(FADE_OUT_MAX_MS, regatherMs() * 0.35);
  }

  function inFadeOut(pop, now) {
    return now >= pop.end - fadeOutMs();
  }

  // 0 while the goo layer owns the blob, 1 once the crisp base shape does.
  // Crossfading both ends hides the edge change from the goo threshold.
  function baseMix(pop, now) {
    var fin = 1 - clamp01((now - pop.t0) / FADE_IN_MS);
    var fo = fadeOutMs();
    var fout = clamp01((now - (pop.end - fo)) / fo);
    return Math.max(fin, fout);
  }

  function skimMore(blob, now) {
    var pop = blob.pop;
    if (pop.mode !== 'skim' || inFadeOut(pop, now)) return;
    if (now - pop.lastSpawn < SKIM_SPAWN_MS) return;
    if (pop.droplets.length >= Math.max(1, Math.round(params.droplets)) * 3) return;
    if (Math.hypot(pointer.vx, pointer.vy) < SKIM_MIN_SPEED) return;
    addSkim(blob, toLocal(blob, pointer.x, pointer.y), now, 1);
  }

  function dropletAt(d, now, R) {
    var lt = now - d.t0;
    if (lt < d.out) {
      var p = easeOutCubic(clamp01(lt / d.out));
      return { x: d.sx + (d.bx - d.sx) * p, y: d.sy + (d.by - d.sy) * p, r: d.r, dip: p, q: 0 };
    }
    var q = clamp01((lt - d.out) / d.back);
    var qi = easeInOutCubic(clamp01((q - d.delay) / (1 - d.delay)));
    var wob = R * d.wobble * Math.sin(q * Math.PI * 2 + d.phase) * (1 - qi);
    return {
      x: d.bx + (d.sx - d.bx) * qi + wob,
      y: d.by + (d.sy - d.by) * qi - wob,
      r: d.r * (1 - 0.35 * qi),
      dip: 1 - qi,
      q: q
    };
  }

  function drawPop(blob, now, ctx) {
    var shape = shapes[blob.index];
    var pop = blob.pop;
    var s = blobScale(blob);
    var rgb = ACCENT_RGB[blob.index];

    var drops = [];
    var dip = 0;
    for (var i = 0; i < pop.droplets.length; i++) {
      var st = dropletAt(pop.droplets[i], now, shape.r);
      drops.push(st);
      if (st.dip > dip) dip = st.dip;
    }

    var core, jiggle;
    if (pop.mode === 'burst') {
      var t = now - pop.t0;
      var p = t < BURST_MS ? easeOutCubic(t / BURST_MS) : 1;
      var q = t < BURST_MS ? 0 : clamp01((t - BURST_MS) / regatherMs());
      core = t < BURST_MS ? 1 - (1 - CORE_MIN) * p : CORE_MIN + (1 - CORE_MIN) * easeInOutCubic(q);
      jiggle = 0.06 * Math.sin(q * Math.PI * 3) * (1 - q);
    } else {
      core = 1 - (1 - SKIM_CORE_MIN) * dip;
      jiggle = 0.02 * Math.sin((now - pop.t0) / 180) * dip;
    }

    ctx.save();
    ctx.translate(pad + blob.x, pad + blob.y);
    ctx.scale(s, s);
    ctx.translate(-BLOB_SVG_SIZE / 2, -BLOB_SVG_SIZE / 2);
    ctx.fillStyle = 'rgb(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ')';

    ctx.save();
    ctx.translate(shape.cx, shape.cy);
    ctx.scale(core * (1 + jiggle), core * (1 - jiggle));
    ctx.translate(-shape.cx, -shape.cy);
    ctx.fill(shape.path);
    ctx.restore();

    for (var j = 0; j < drops.length; j++) {
      ctx.beginPath();
      ctx.arc(drops[j].x, drops[j].y, drops[j].r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBase(blob, alpha) {
    var shape = shapes[blob.index];
    if (!shape || alpha <= 0) return;
    var s = blobScale(blob);
    var rgb = ACCENT_RGB[blob.index];
    baseCtx.save();
    baseCtx.translate(blob.x, blob.y);
    baseCtx.scale(s, s);
    baseCtx.translate(-BLOB_SVG_SIZE / 2, -BLOB_SVG_SIZE / 2);
    baseCtx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + alpha + ')';
    baseCtx.fill(shape.path);
    baseCtx.restore();
  }

  // ---------- Rendering ----------

  function frame(now) {
    rafId = 0;
    if (!running) return;

    pointer.vx *= 0.85;
    pointer.vy *= 0.85;

    baseCtx.clearRect(0, 0, width, height);
    for (var i = 0; i < blobs.length; i++) {
      var blob = blobs[i];
      updateBlob(blob, now);

      if (pointer.mouse) {
        var inside = hitBlob(blob, pointer.x, pointer.y);
        if (!blob.pop) {
          var moving = Math.hypot(pointer.vx, pointer.vy) >= SKIM_MIN_SPEED;
          if (inside && (!blob.inside || (params.effect !== 'burst' && moving))) {
            startPop(blob, pointer.x, pointer.y);
          }
        } else if (inside) {
          skimMore(blob, now);
        }
        blob.inside = inside;
      }

      // Ending here, before the base draw, keeps the blob on screen this frame.
      if (blob.pop && now >= blob.pop.end) blob.pop = null;

      var mix = blob.pop ? baseMix(blob.pop, now) : 1;
      drawBase(blob, BLOB_ALPHAS[blob.index] * mix);
    }

    // One filtered layer per blob so colors never bleed into each other.
    for (var j = 0; j < blobs.length; j++) {
      var b = blobs[j];
      var canvas = gooCanvases[j];
      var ctx = gooCtxs[j];
      if (!b.pop) {
        if (!canvas.hidden) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          canvas.hidden = true;
          canvas.style.opacity = '';
        }
        continue;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawPop(b, now, ctx);
      // Over-composites with the base layer to a steady per-blob alpha.
      var f = baseMix(b.pop, now);
      var blobAlpha = BLOB_ALPHAS[b.index];
      canvas.style.opacity = String(1 - (1 - blobAlpha) / (1 - blobAlpha * f));
      canvas.hidden = false;
    }

    schedule();
  }

  function schedule() {
    if (running && inView && !rafId) rafId = requestAnimationFrame(frame);
  }

  function resize(force) {
    var rect = hero.getBoundingClientRect();
    var w = Math.max(1, rect.width);
    var h = Math.max(1, rect.height);
    var widthChanged = Math.abs(w - width) > 1;
    var heightChanged = Math.abs(h - height) > 1;
    width = w;
    height = h;
    var dpr = window.devicePixelRatio || 1;
    baseCanvas.width = Math.round(w * dpr);
    baseCanvas.height = Math.round(h * dpr);
    baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sizeGoo();
    // Mobile URL-bar show/hide only changes height; keep blobs in place then.
    if (force || widthChanged || (heightChanged && !blobs.length)) initBlobs();
  }

  function sizeGoo() {
    pad = Math.ceil(params.goo * 3) + 4;
    root.style.setProperty('--pg-hero-pad', pad + 'px');
    gooCanvases.forEach(function (c) {
      c.width = Math.round(width + pad * 2);
      c.height = Math.round(height + pad * 2);
    });
  }

  function applyGoo() {
    if (blurNode) blurNode.setAttribute('stdDeviation', String(Math.max(0, params.goo)));
    if (gooCanvases && gooCanvases.length) sizeGoo();
  }

  function build() {
    if (baseCanvas) return;
    var ns = 'http://www.w3.org/2000/svg';
    defs = document.createElementNS(ns, 'svg');
    defs.setAttribute('class', 'pg-hero__defs');
    defs.setAttribute('aria-hidden', 'true');
    defs.setAttribute('focusable', 'false');
    defs.innerHTML =
      '<filter id="pg-hero-goo" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
      '<feGaussianBlur in="SourceGraphic" stdDeviation="' + params.goo + '"/>' +
      // Threshold the blurred alpha at 0.5 so straight edges stay put and
      // nearby droplets fuse.
      '<feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -12"/>' +
      '</filter>';
    blurNode = defs.querySelector('feGaussianBlur');

    baseCanvas = document.createElement('canvas');
    baseCanvas.className = 'pg-hero__layer pg-hero__base';
    baseCanvas.setAttribute('aria-hidden', 'true');

    var anchor = document.getElementById('hero-bg');
    var ref = anchor ? anchor.nextSibling : hero.firstChild;
    hero.insertBefore(defs, ref);
    hero.insertBefore(baseCanvas, ref);
    baseCtx = baseCanvas.getContext('2d');
    for (var i = 0; i < ACCENT_RGB.length; i++) {
      var c = document.createElement('canvas');
      c.className = 'pg-hero__layer pg-hero__goo';
      c.setAttribute('aria-hidden', 'true');
      c.hidden = true;
      hero.insertBefore(c, ref);
      gooCanvases.push(c);
      gooCtxs.push(c.getContext('2d'));
    }
    syncBlobTheme();
  }

  function teardown() {
    if (!baseCanvas) return;
    [defs, baseCanvas].concat(gooCanvases).forEach(function (el) {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    });
    defs = baseCanvas = baseCtx = blurNode = null;
    gooCanvases = [];
    gooCtxs = [];
    root.style.removeProperty('--pg-hero-pad');
    root.style.removeProperty('--pg-hero-blob-alpha');
  }

  // ---------- Input ----------

  function localPoint(e) {
    var rect = hero.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onPointerMove(e) {
    if (e.pointerType !== 'mouse') return;
    var p = localPoint(e);
    var t = e.timeStamp || performance.now();
    if (pointer.mouse && pointer.t) {
      var dt = Math.max(1, t - pointer.t);
      pointer.vx = pointer.vx * 0.5 + ((p.x - pointer.x) / dt) * 0.5;
      pointer.vy = pointer.vy * 0.5 + ((p.y - pointer.y) / dt) * 0.5;
    }
    pointer.t = t;
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.mouse = true;
  }

  function onPointerLeave(e) {
    if (e.pointerType !== 'mouse') return;
    pointer.x = pointer.y = -1e4;
    pointer.vx = pointer.vy = 0;
    pointer.t = 0;
    pointer.mouse = false;
    blobs.forEach(function (b) { b.inside = false; });
  }

  function onPointerDown(e) {
    if (e.target.closest && e.target.closest('a, button, input, select, textarea, label')) return;
    var p = localPoint(e);
    if (e.pointerType === 'mouse') {
      var b = topBlobAt(p.x, p.y);
      if (b) startPop(b, p.x, p.y);
      return;
    }
    tap = { x: p.x, y: p.y, t: performance.now() };
  }

  function onPointerUp(e) {
    if (e.pointerType === 'mouse' || !tap) return;
    var p = localPoint(e);
    var t = tap;
    tap = null;
    if (Math.hypot(p.x - t.x, p.y - t.y) > TAP_SLOP_PX || performance.now() - t.t > TAP_MAX_MS) return;
    var b = topBlobAt(p.x, p.y);
    if (b) startPop(b, p.x, p.y);
  }

  function onPointerCancel() {
    tap = null;
  }

  function onResize() {
    if (running) resize(false);
  }

  // ---------- Lifecycle ----------

  function start() {
    if (running) return;
    running = true;
    build();
    loadShapes().then(function () {
      if (!running) return;
      resize(true);
      hero.classList.add('pg-hero--on');
      schedule();
    });
    hero.addEventListener('pointermove', onPointerMove);
    hero.addEventListener('pointerleave', onPointerLeave);
    hero.addEventListener('pointerdown', onPointerDown);
    hero.addEventListener('pointerup', onPointerUp);
    hero.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('resize', onResize);
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(function (entries) {
        inView = entries[entries.length - 1].isIntersecting;
        schedule();
      });
      io.observe(hero);
    }
  }

  function stop() {
    if (!running) return;
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    hero.classList.remove('pg-hero--on');
    hero.removeEventListener('pointermove', onPointerMove);
    hero.removeEventListener('pointerleave', onPointerLeave);
    hero.removeEventListener('pointerdown', onPointerDown);
    hero.removeEventListener('pointerup', onPointerUp);
    hero.removeEventListener('pointercancel', onPointerCancel);
    window.removeEventListener('resize', onResize);
    if (io) io.disconnect();
    io = null;
    inView = true;
    blobs = [];
    width = height = 0;
    // Let the crossfade back to the original blobs finish before removing ours.
    setTimeout(function () { if (!running) teardown(); }, 450);
  }

  // Reduced motion and viewports under 1024px leave the original floating blobs.
  function sync() {
    var interactive = root.classList.contains(ACTIVE_CLASS) && !reducedMotion.matches && !mobileLayout.matches;
    if (interactive) start();
    else stop();
  }

  syncBlobTheme();
  var blobScheme = window.matchMedia('(prefers-color-scheme: dark)');
  if (blobScheme.addEventListener) blobScheme.addEventListener('change', syncBlobTheme);
  else if (blobScheme.addListener) blobScheme.addListener(syncBlobTheme);

  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['class'] });
  if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', sync);
  else if (reducedMotion.addListener) reducedMotion.addListener(sync);
  if (mobileLayout.addEventListener) mobileLayout.addEventListener('change', sync);
  else if (mobileLayout.addListener) mobileLayout.addListener(sync);
  // Registered last: the host calls onToggle(true) synchronously when active.
  registerSpec();
  sync();
})();
