/*
 * Playground: case study reveal ("cases").
 * Off by default. The playground host toggles `pg-cases` on <html> (panel or `?pg=cases`) and loads this file.
 * Cards replay on re-entry and shortly after any param change. Console: window.PlaygroundCases.replay()
 */
(function () {
  'use strict';

  var ID = 'cases';
  var NS = 'http://www.w3.org/2000/svg';
  var root = document.documentElement;
  var reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  var PARAMS = [
    { key: 'stagger', label: 'Stagger delay', type: 'range', min: 0, max: 1000, step: 10, unit: 'ms', default: 240 },
    { key: 'distance', label: 'Slide distance', type: 'range', min: 0, max: 200, step: 2, unit: 'px', default: 56 },
    { key: 'cardDuration', label: 'Card fade/slide duration', type: 'range', min: 100, max: 2000, step: 20, unit: 'ms', default: 800 },
    {
      key: 'style', label: 'Liquid style', type: 'select', default: 'goo',
      options: [
        { value: 'goo', label: 'Gooey blobs' },
        { value: 'ripple', label: 'Ripple (displacement)' },
        { value: 'pour', label: 'Pour (rising fill)' },
        { value: 'none', label: 'None (plain fade)' }
      ]
    },
    { key: 'liquidDuration', label: 'Liquid duration', type: 'range', min: 300, max: 4000, step: 50, unit: 'ms', default: 1500 },
    { key: 'textDelay', label: 'Title delay (after card starts)', type: 'range', min: 0, max: 3000, step: 25, unit: 'ms', default: 700 },
    { key: 'tagDelay', label: 'Tags delay (after title)', type: 'range', min: 0, max: 1500, step: 25, unit: 'ms', default: 200 },
    {
      key: 'replay', label: 'Replay', type: 'select', default: 'reentry',
      options: [
        { value: 'reentry', label: 'On every re-entry' },
        { value: 'once', label: 'Once per page load' }
      ]
    }
  ];

  var params = {};
  PARAMS.forEach(function (p) { params[p.key] = p.default; });
  var defaults = JSON.parse(JSON.stringify(params));

  var active = false;
  var grid = null;
  var cards = [];
  var states = [];
  var observer = null;
  var lastSlot = -Infinity;
  var uid = 0;
  var tuneTimer = null;
  var enabledAt = 0;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function reduced() { return !!(reduceMQ && reduceMQ.matches); }

  function svgEl(name, attrs, parent) {
    var node = document.createElementNS(NS, name);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  }

  function coerce(id, value) {
    var def = PARAMS.filter(function (p) { return p.key === id; })[0];
    if (!def) return undefined;
    if (def.type === 'range') {
      var n = parseFloat(value);
      return isNaN(n) ? params[id] : clamp(n, def.min, def.max);
    }
    if (def.type === 'select') {
      var ok = def.options.some(function (o) { return o.value === value; });
      return ok ? value : params[id];
    }
    return value;
  }

  function applyVars() {
    if (!grid) return;
    grid.style.setProperty('--pgc-distance', params.distance + 'px');
    grid.style.setProperty('--pgc-card-dur', params.cardDuration + 'ms');
    grid.style.setProperty('--pgc-text-delay', params.textDelay + 'ms');
    grid.style.setProperty('--pgc-tag-delay', (params.textDelay + params.tagDelay) + 'ms');
    grid.classList.toggle('pgc--liquid', params.style !== 'none');
  }

  /* ---------- Liquid styles: each returns an update(t) for t in [0, 1] ---------- */

  function gooFilter(defs, id, w, h, strength) {
    var f = svgEl('filter', {
      id: id, filterUnits: 'userSpaceOnUse',
      x: -w * 0.5, y: -h * 0.5, width: w * 2, height: h * 2,
      'color-interpolation-filters': 'sRGB'
    }, defs);
    svgEl('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: strength, result: 'blur' }, f);
    svgEl('feColorMatrix', {
      in: 'blur', mode: 'matrix',
      values: '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9'
    }, f);
    return f;
  }

  var LIQUID = {
    // Metaball droplets fly in from around the frame, swell and merge until they fill it.
    goo: function (svg, defs, image, w, h, id) {
      var min = Math.min(w, h);
      var cover = Math.hypot(w, h) / 2 + min * 0.15;
      gooFilter(defs, id + '-f', w, h, Math.max(6, min * 0.07));
      var mask = svgEl('mask', { id: id + '-m', maskUnits: 'userSpaceOnUse', x: -w, y: -h, width: w * 3, height: h * 3 }, defs);
      var g = svgEl('g', { filter: 'url(#' + id + '-f)', fill: '#fff' }, mask);
      var blobs = [];
      var count = 9;
      for (var i = 0; i < count; i++) {
        var angle = (i / count) * Math.PI * 2 + rand(-0.3, 0.3);
        var dist = Math.max(w, h) * rand(0.45, 0.8);
        var tx = w * rand(0.2, 0.8);
        var ty = h * rand(0.2, 0.8);
        blobs.push({
          node: svgEl('circle', { cx: 0, cy: 0, r: 0 }, g),
          sx: tx + Math.cos(angle) * dist,
          sy: ty + Math.sin(angle) * dist,
          tx: tx, ty: ty,
          r: min * rand(0.12, 0.24),
          start: rand(0, 0.3),
          span: rand(0.4, 0.55),
          wobble: rand(0, Math.PI * 2)
        });
      }
      var core = svgEl('circle', { cx: w / 2, cy: h / 2, r: 0 }, g);
      image.setAttribute('mask', 'url(#' + id + '-m)');
      svg.appendChild(image);

      return function (t) {
        blobs.forEach(function (b) {
          var p = clamp((t - b.start) / b.span, 0, 1);
          var e = easeOutCubic(p);
          var sway = Math.sin(p * Math.PI * 2 + b.wobble) * min * 0.04 * (1 - p);
          b.node.setAttribute('cx', (lerp(b.sx, b.tx, e) + sway).toFixed(2));
          b.node.setAttribute('cy', (lerp(b.sy, b.ty, e) - sway).toFixed(2));
          b.node.setAttribute('r', (b.r * Math.sqrt(p)).toFixed(2));
        });
        var c = easeInOutCubic(clamp((t - 0.35) / 0.65, 0, 1));
        core.setAttribute('r', (cover * c).toFixed(2));
      };
    },

    // The image arrives wildly displaced by fractal noise that settles to rest.
    ripple: function (svg, defs, image, w, h, id) {
      var min = Math.min(w, h);
      var f = svgEl('filter', {
        id: id + '-f', filterUnits: 'userSpaceOnUse',
        x: -w * 0.25, y: -h * 0.25, width: w * 1.5, height: h * 1.5,
        'color-interpolation-filters': 'sRGB'
      }, defs);
      var turb = svgEl('feTurbulence', {
        type: 'fractalNoise', baseFrequency: '0.02', numOctaves: 2,
        seed: Math.round(rand(1, 999)), result: 'noise'
      }, f);
      var disp = svgEl('feDisplacementMap', {
        in: 'SourceGraphic', in2: 'noise', scale: 0,
        xChannelSelector: 'R', yChannelSelector: 'G'
      }, f);
      image.setAttribute('filter', 'url(#' + id + '-f)');
      image.setAttribute('opacity', '0');
      svg.appendChild(image);
      var maxScale = min * 0.55;
      var baseFreq = 4.5 / min;

      return function (t) {
        var settle = 1 - easeOutCubic(t);
        disp.setAttribute('scale', (maxScale * settle).toFixed(2));
        var fx = baseFreq * (1 + settle * 1.5);
        turb.setAttribute('baseFrequency', fx.toFixed(5) + ' ' + (fx * 1.6).toFixed(5));
        image.setAttribute('opacity', easeOutCubic(clamp(t / 0.45, 0, 1)).toFixed(3));
        if (t >= 1) image.removeAttribute('filter');
      };
    },

    // Droplets fall into a wavy pool that rises from the bottom and fills the frame.
    pour: function (svg, defs, image, w, h, id) {
      var min = Math.min(w, h);
      var blur = Math.max(5, min * 0.05);
      gooFilter(defs, id + '-f', w, h, blur);
      var mask = svgEl('mask', { id: id + '-m', maskUnits: 'userSpaceOnUse', x: -w, y: -h, width: w * 3, height: h * 3 }, defs);
      var g = svgEl('g', { filter: 'url(#' + id + '-f)', fill: '#fff' }, mask);
      var pool = svgEl('path', { d: '' }, g);
      var drops = [];
      for (var i = 0; i < 6; i++) {
        drops.push({
          node: svgEl('circle', { cx: 0, cy: 0, r: 0 }, g),
          x: w * rand(0.1, 0.9),
          r: min * rand(0.05, 0.1),
          start: rand(0, 0.5),
          span: rand(0.25, 0.4)
        });
      }
      image.setAttribute('mask', 'url(#' + id + '-m)');
      svg.appendChild(image);
      var phase = rand(0, Math.PI * 2);
      var top = -blur * 4;
      var bottom = h + blur * 4;

      return function (t) {
        var fill = easeInOutCubic(t);
        var level = lerp(bottom, top, fill);
        var amp = min * 0.07 * Math.sin(Math.PI * Math.min(1, t * 1.15));
        var steps = 24;
        var d = 'M ' + (-w * 0.1).toFixed(1) + ' ' + bottom.toFixed(1);
        for (var s = 0; s <= steps; s++) {
          var x = -w * 0.1 + (w * 1.2 * s) / steps;
          var y = level + Math.sin((x / w) * Math.PI * 3 + phase + t * 9) * amp;
          d += ' L ' + x.toFixed(1) + ' ' + y.toFixed(1);
        }
        d += ' L ' + (w * 1.1).toFixed(1) + ' ' + bottom.toFixed(1) + ' Z';
        pool.setAttribute('d', d);

        drops.forEach(function (dr) {
          var p = clamp((t - dr.start) / dr.span, 0, 1);
          var y = lerp(-dr.r * 2, level, p * p);
          dr.node.setAttribute('cx', dr.x.toFixed(1));
          dr.node.setAttribute('cy', y.toFixed(1));
          dr.node.setAttribute('r', (p > 0 && p < 1 ? dr.r * (1 - p * 0.35) : 0).toFixed(2));
        });
      };
    }
  };

  /* ---------- Per-card lifecycle ---------- */

  function cancel(st) {
    if (st.timer) clearTimeout(st.timer);
    if (st.raf) cancelAnimationFrame(st.raf);
    if (st.svg && st.svg.parentNode) st.svg.parentNode.removeChild(st.svg);
    st.timer = st.raf = st.svg = null;
  }

  function finishLiquid(st) {
    if (st.svg && st.svg.parentNode) st.svg.parentNode.removeChild(st.svg);
    st.svg = null;
    st.raf = null;
    st.card.classList.add('pgc-done');
  }

  function runLiquid(st) {
    var mock = st.card.querySelector('.case-card__mock');
    var img = mock && mock.querySelector('img');
    var factory = LIQUID[params.style];
    var w = mock ? mock.offsetWidth : 0;
    var h = mock ? mock.offsetHeight : 0;
    if (!factory || !img || !w || !h) { st.card.classList.add('pgc-done'); return; }

    var id = 'pgc' + (++uid);
    var svg = svgEl('svg', {
      class: 'pgc-liquid-svg', viewBox: '0 0 ' + w + ' ' + h,
      preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false'
    });
    var defs = svgEl('defs', {}, svg);
    var image = svgEl('image', {
      href: img.currentSrc || img.src, x: 0, y: 0, width: w, height: h,
      preserveAspectRatio: 'xMidYMid slice'
    });
    var update = factory(svg, defs, image, w, h, id);
    update(0);
    mock.appendChild(svg);
    st.svg = svg;

    var duration = params.liquidDuration;
    var t0 = null;
    function frame(now) {
      if (t0 === null) t0 = now;
      var t = clamp((now - t0) / duration, 0, 1);
      update(t);
      if (t < 1) st.raf = requestAnimationFrame(frame);
      else finishLiquid(st);
    }
    st.raf = requestAnimationFrame(frame);
  }

  function play(st) {
    cancel(st);
    st.played = true;
    st.card.classList.add('pgc-in');
    if (params.style === 'none') st.card.classList.add('pgc-done');
    else runLiquid(st);
  }

  function reset(st) {
    cancel(st);
    st.played = false;
    st.card.classList.add('pgc-reset');
    st.card.classList.remove('pgc-in', 'pgc-done');
    void st.card.offsetWidth;
    st.card.classList.remove('pgc-reset');
  }

  function schedule(st) {
    if (st.timer) return;
    var now = performance.now();
    var slot = Math.max(now, lastSlot + params.stagger);
    lastSlot = slot;
    st.timer = setTimeout(function () { st.timer = null; play(st); }, slot - now);
  }

  function onIntersect(entries) {
    entries
      .map(function (e) { return { e: e, st: states[cards.indexOf(e.target)] }; })
      .filter(function (x) { return x.st; })
      .sort(function (a, b) { return a.st.index - b.st.index; })
      .forEach(function (x) {
        var st = x.st;
        st.visible = x.e.isIntersecting;
        if (st.visible) {
          if (!st.played) schedule(st);
        } else if (params.replay === 'reentry' && (st.played || st.timer)) {
          reset(st);
        }
      });
  }

  function replayNow() {
    if (!active || reduced()) return;
    lastSlot = -Infinity;
    states.forEach(reset);
    states.forEach(function (st) { if (st.visible) schedule(st); });
  }

  function showAllStatic() {
    states.forEach(function (st) {
      cancel(st);
      st.played = true;
      st.card.classList.add('pgc-in', 'pgc-done');
    });
  }

  function startObserving() {
    if (observer) observer.disconnect();
    if (reduced()) {
      grid.classList.add('pgc--reduced');
      showAllStatic();
      return;
    }
    grid.classList.remove('pgc--reduced');
    observer = new IntersectionObserver(onIntersect, { rootMargin: '0px 0px -12% 0px', threshold: 0 });
    cards.forEach(function (c) { observer.observe(c); });
  }

  function enable() {
    if (active) return;
    grid = document.querySelector('.case-studies__grid');
    if (!grid) return;
    active = true;
    enabledAt = performance.now();
    cards = [].slice.call(grid.querySelectorAll('.case-card'));
    states = cards.map(function (card, i) {
      return { card: card, index: i, played: false, visible: false, timer: null, raf: null, svg: null };
    });
    lastSlot = -Infinity;
    applyVars();
    grid.classList.add('pgc');
    startObserving();
  }

  function disable() {
    if (!active) return;
    active = false;
    if (observer) observer.disconnect();
    observer = null;
    states.forEach(function (st) {
      cancel(st);
      st.card.classList.remove('pgc-in', 'pgc-done', 'pgc-reset');
    });
    grid.classList.remove('pgc', 'pgc--liquid', 'pgc--reduced');
    ['--pgc-distance', '--pgc-card-dur', '--pgc-text-delay', '--pgc-tag-delay'].forEach(function (v) {
      grid.style.removeProperty(v);
    });
    states = [];
    cards = [];
  }

  function set(id, value) {
    if (!(id in params)) return;
    var next = coerce(id, value);
    var changed = next !== params[id];
    params[id] = next;
    if (!active) return;
    applyVars();
    // The host replays saved params right after onToggle(true); don't restart the reveal for those.
    if (!changed || id === 'replay' || performance.now() - enabledAt < 200) return;
    // Replay visible cards shortly after tuning stops so each change can be judged.
    clearTimeout(tuneTimer);
    tuneTimer = setTimeout(replayNow, 350);
  }

  function onParam(a, b) {
    if (a && typeof a === 'object') {
      Object.keys(a).forEach(function (k) { set(k, a[k]); });
    } else {
      set(a, b);
    }
  }

  if (reduceMQ) {
    var onReduceChange = function () { if (active) startObserving(); };
    if (reduceMQ.addEventListener) reduceMQ.addEventListener('change', onReduceChange);
    else if (reduceMQ.addListener) reduceMQ.addListener(onReduceChange);
  }

  window.PlaygroundCases = {
    enable: enable,
    disable: disable,
    replay: replayNow,
    set: set,
    get: function () { return JSON.parse(JSON.stringify(params)); },
    defaults: defaults,
    params: PARAMS
  };

  var definition = {
    id: ID,
    label: 'Case study reveal',
    params: PARAMS,
    onToggle: function (on) { if (on) enable(); else disable(); },
    onParam: onParam
  };
  if (window.Playground && typeof window.Playground.register === 'function') {
    window.Playground.register(definition);
  } else {
    (window.__pgQueue = window.__pgQueue || []).push(definition);
  }

  function init() {
    if (root.classList.contains('pg-cases')) enable();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
