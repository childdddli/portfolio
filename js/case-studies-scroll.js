/* Homepage case-study scroll: one open row at a time, collapsed rows splash their cover on hover. */
(function () {
  'use strict';

  var root = document.querySelector('.case-studies');
  if (!root) return;

  var track = root.querySelector('.case-studies__track');
  var stage = root.querySelector('.case-studies__stage');
  var frame = root.querySelector('.case-studies__frame');
  var visual = root.querySelector('.case-studies__visual');
  var shotImg = visual && visual.querySelector('.case-studies__shot img');
  var rows = Array.prototype.slice.call(root.querySelectorAll('.case-study'));
  if (!track || !stage || !frame || !visual || !rows.length) return;

  var COUNT = rows.length;
  /* Scroll per study, in viewport heights. */
  var STEP_VH = 0.9;
  /* Extra hold at the end so the finished list reads before the section scrolls away. */
  var OUTRO = 0.7;
  /* Share of a study's step spent revealing tags + cover, and where collapsing starts. */
  var REVEAL_END = 0.22;
  var FOLD_START = 0.72;

  var reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var narrowMQ = window.matchMedia ? window.matchMedia('(max-width: 48rem)') : null;

  var hovered = null;
  var held = null;
  var raf = 0;

  function flat() {
    return !!((reduceMQ && reduceMQ.matches) || (narrowMQ && narrowMQ.matches));
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function setRow(row, state, fold, reveal, peek) {
    row.classList.remove('is-open', 'is-collapsed', 'is-next', 'is-later');
    row.classList.add(state);
    row.style.setProperty('--fold', String(fold));
    row.style.setProperty('--reveal', String(reveal));
    if (peek == null) row.style.removeProperty('--peek');
    else row.style.setProperty('--peek', String(peek));
  }

  function progress() {
    var travel = Math.max(1, track.offsetHeight - stage.offsetHeight);
    return clamp(-track.getBoundingClientRect().top / travel, 0, 1);
  }

  function applyScroll(p) {
    var units = p * (COUNT + OUTRO);
    var done = units >= COUNT;
    stage.classList.toggle('is-story', p > 0 && !done);
    held = null;

    if (done) {
      rows.forEach(function (row) { setRow(row, 'is-collapsed', 1, 0); });
      return;
    }

    var index = Math.floor(units);
    var local = units - index;
    /* The first study arrives already open so the section never lands on a bare title. */
    var reveal = index === 0 ? 1 : clamp(local / REVEAL_END, 0, 1);
    var fold = clamp((local - FOLD_START) / (1 - FOLD_START), 0, 1);

    rows.forEach(function (row, i) {
      if (i < index) setRow(row, 'is-collapsed', 1, 0);
      else if (i === index) setRow(row, 'is-open', fold, reveal);
      else if (i === index + 1) setRow(row, 'is-next', 0, 0, 0.3 + 0.5 * fold);
      else setRow(row, 'is-later', 0, 0);
    });

    if (reveal > 0.5 && fold < 0.5) held = rows[index];
  }

  function applyFlat() {
    stage.classList.remove('is-story');
    held = null;
    rows.forEach(function (row) { setRow(row, 'is-collapsed', 1, 0); });
  }

  function placeVisual(row) {
    var frameRect = frame.getBoundingClientRect();
    var rowRect = row.getBoundingClientRect();
    var h = visual.offsetHeight;
    var center = rowRect.top - frameRect.top + rowRect.height / 2;
    var top = clamp(center - h / 2, 0, Math.max(0, frame.clientHeight - h * 0.85));
    visual.style.setProperty('--visual-top', Math.round(top) + 'px');
  }

  function syncVisual() {
    var hot = hovered && hovered.classList.contains('is-collapsed') ? hovered : null;
    stage.classList.toggle('is-dimming', !!hot);
    rows.forEach(function (row) { row.classList.toggle('is-hot', row === hot); });

    var target = hot || held;
    if (!target) {
      visual.classList.remove('is-on');
      return;
    }
    var source = target.querySelector('.case-study__source');
    if (shotImg && source && shotImg.getAttribute('src') !== source.getAttribute('src')) {
      shotImg.setAttribute('src', source.getAttribute('src'));
    }
    visual.dataset.slot = target.dataset.slot;
    placeVisual(target);
    visual.classList.add('is-on');
  }

  function render() {
    if (flat()) applyFlat();
    else applyScroll(progress());
    syncVisual();
  }

  function measure() {
    root.classList.toggle('is-flat', flat());
    if (flat()) {
      track.style.height = '';
      return;
    }
    var span = window.innerHeight * STEP_VH * (COUNT + OUTRO);
    track.style.height = Math.ceil(stage.offsetHeight + span) + 'px';
  }

  var settle = 0;
  function onScroll() {
    /* Row padding and the header animate, so re-measure the cover position once they finish. */
    window.clearTimeout(settle);
    settle = window.setTimeout(syncVisual, 560);
    if (raf) return;
    raf = window.requestAnimationFrame(function () {
      raf = 0;
      render();
    });
  }

  rows.forEach(function (row) {
    var hit = row.querySelector('.case-study__hit');
    if (!hit) return;
    function enter() { hovered = row; syncVisual(); }
    function leave() { if (hovered === row) hovered = null; syncVisual(); }
    hit.addEventListener('pointerenter', enter);
    hit.addEventListener('pointerleave', leave);
    hit.addEventListener('focusin', enter);
    hit.addEventListener('focusout', leave);
  });

  function start() {
    measure();
    render();
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', start);
  [reduceMQ, narrowMQ].forEach(function (mq) {
    if (mq && mq.addEventListener) mq.addEventListener('change', start);
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(start);
  start();
})();
