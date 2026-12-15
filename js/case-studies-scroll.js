/* Homepage case-study scroll. One open slot at a time; hover only drives collapsed titles. */
(function () {
  'use strict';

  var root = document.querySelector('.case-studies');
  if (!root) return;

  var track = root.querySelector('.case-studies__track');
  var stage = root.querySelector('.case-studies__stage');
  var visual = root.querySelector('.case-studies__visual');
  var coverLink = root.querySelector('.case-studies__cover-link');
  var coverImg = coverLink && coverLink.querySelector('img');
  var blobImg = root.querySelector('.case-studies__blob-img');
  var slots = Array.prototype.slice.call(root.querySelectorAll('.case-study'));
  if (!track || !stage || !visual || !slots.length) return;

  var SLOT_COUNT = slots.length;
  /* Share of each slot's scroll used to reveal title, description, tags, then cover. The rest collapses. */
  var REVEAL_SHARE = 0.68;
  var reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  var hovered = null;
  var coverHeld = false;
  var frame = 0;
  var trackLocked = false;

  function reduced() {
    return !!(reduceMQ && reduceMQ.matches);
  }

  function sourceOf(slot) {
    return slot ? slot.querySelector('.case-study__source') : null;
  }

  function setPiece(slot, revealed) {
    if (revealed > 0) slot.dataset.revealed = String(revealed);
    else delete slot.dataset.revealed;
  }

  function applyProgress(progress) {
    var p = Math.min(1, Math.max(0, progress));
    if (p >= 1) {
      slots.forEach(function (slot) {
        slot.classList.remove('is-open', 'is-waiting');
        slot.classList.add('is-collapsed');
        setPiece(slot, 1);
      });
      coverHeld = false;
      return;
    }

    var scaled = p * SLOT_COUNT;
    var index = Math.min(SLOT_COUNT - 1, Math.floor(scaled));
    var local = scaled - index;
    var collapsing = local >= REVEAL_SHARE;
    var revealed = collapsing
      ? 1
      : Math.min(4, Math.floor((local / REVEAL_SHARE) * 4) + 1);

    slots.forEach(function (slot, i) {
      slot.classList.remove('is-open', 'is-collapsed', 'is-waiting');
      if (i < index) slot.classList.add('is-collapsed');
      else if (i === index) slot.classList.add('is-open');
      else slot.classList.add('is-waiting');
      setPiece(slot, i === index ? revealed : (i < index ? 1 : 0));
    });

    coverHeld = !collapsing && revealed >= 4;
  }

  function showCover(source, href) {
    if (!coverLink || !coverImg) return;
    if (!source) {
      coverLink.hidden = true;
      coverImg.removeAttribute('src');
      coverImg.alt = '';
      coverLink.removeAttribute('href');
      visual.classList.remove('is-cover');
      return;
    }
    if (coverImg.src !== source.src) coverImg.src = source.src;
    coverImg.alt = source.alt || '';
    if (href) coverLink.setAttribute('href', href);
    else coverLink.removeAttribute('href');
    coverLink.hidden = false;
    visual.classList.add('is-cover');
  }

  function syncBlob() {
    var slot = hovered;
    var allow = !!(slot && slot.classList.contains('is-collapsed') && !coverHeld);
    if (allow) {
      stage.dataset.blobSlot = slot.dataset.slot;
      var source = sourceOf(slot);
      if (source && blobImg) {
        if (blobImg.src !== source.src) blobImg.src = source.src;
        blobImg.hidden = false;
      } else if (blobImg) {
        blobImg.removeAttribute('src');
        blobImg.hidden = true;
      }
      stage.classList.add('is-blob');
      return;
    }
    stage.classList.remove('is-blob');
  }

  function syncVisual() {
    var open = null;
    for (var i = 0; i < slots.length; i++) {
      if (slots[i].classList.contains('is-open')) open = slots[i];
    }
    var link = open && open.querySelector('a.case-study__hit');
    var href = link ? link.getAttribute('href') : '';
    if (coverHeld && open) showCover(sourceOf(open), href);
    else showCover(null);
    syncBlob();
  }

  function render(progress) {
    applyProgress(progress);
    syncVisual();
  }

  function progressFromScroll() {
    var rect = track.getBoundingClientRect();
    var travel = Math.max(1, track.offsetHeight - stage.offsetHeight);
    var y = -rect.top;
    if (y <= 0) return 0;
    if (y >= travel) return 1;
    return y / travel;
  }

  function measureTrack() {
    if (reduced()) {
      track.style.height = 'auto';
      return;
    }
    var span = window.innerHeight * SLOT_COUNT;
    track.style.height = Math.ceil(stage.offsetHeight + span) + 'px';
  }

  function onScroll() {
    if (reduced()) return;
    if (frame) return;
    frame = window.requestAnimationFrame(function () {
      frame = 0;
      render(progressFromScroll());
    });
  }

  function bindHover(slot) {
    var hit = slot.querySelector('.case-study__hit');
    if (!hit) return;
    function enter() {
      hovered = slot;
      syncVisual();
    }
    function leave() {
      if (hovered === slot) hovered = null;
      syncVisual();
    }
    hit.addEventListener('pointerenter', enter);
    hit.addEventListener('pointerleave', leave);
    hit.addEventListener('focusin', enter);
    hit.addEventListener('focusout', leave);
  }

  slots.forEach(bindHover);

  function start() {
    root.classList.toggle('is-reduced', reduced());
    if (reduced()) {
      track.style.height = 'auto';
      var open = slots[0];
      slots.forEach(function (slot, i) {
        slot.classList.remove('is-open', 'is-collapsed', 'is-waiting');
        if (i === 0) {
          slot.classList.add('is-open');
          setPiece(slot, 4);
        } else {
          slot.classList.add('is-collapsed');
          setPiece(slot, 1);
        }
      });
      coverHeld = !!sourceOf(open);
      syncVisual();
      return;
    }
    if (!trackLocked) {
      measureTrack();
      trackLocked = true;
    }
    render(progressFromScroll());
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', function () {
    trackLocked = false;
    start();
  });
  if (reduceMQ && reduceMQ.addEventListener) {
    reduceMQ.addEventListener('change', function () {
      trackLocked = false;
      start();
    });
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      trackLocked = false;
      start();
    });
  }
  start();
})();
