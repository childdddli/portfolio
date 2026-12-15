(function () {
  var placedMarkers = [];

  function lastSentenceStart(text) {
    var end = text.search(/\s*$/);
    var body = end === -1 ? text : text.slice(0, end);
    var re = /[.!?]["')\]]*(?:\s+|$)/g;
    var last = 0;
    var match;
    while ((match = re.exec(body))) {
      if (match.index + match[0].length >= body.length) break;
      if (body.charAt(match.index) === '.' && match.index > 0 && /\d/.test(body.charAt(match.index - 1))) continue;
      last = match.index + match[0].length;
    }
    return last;
  }

  function wrapLastSentence(el) {
    if (!el || el.querySelector('.cs-mark')) return;
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    if (!nodes.length) return;
    var full = nodes.map(function (node) { return node.textContent; }).join('');
    if (!full.trim()) return;
    var start = lastSentenceStart(full);
    var span = document.createElement('span');
    span.className = 'cs-mark';
    var count = 0;
    var started = false;
    nodes.forEach(function (node) {
      var text = node.textContent;
      var nodeStart = count;
      var nodeEnd = count + text.length;
      count = nodeEnd;
      if (nodeEnd <= start) return;
      if (nodeStart >= start) {
        if (!started) {
          node.parentNode.insertBefore(span, node);
          started = true;
        }
        span.appendChild(node);
        return;
      }
      var afterNode = document.createTextNode(text.slice(start - nodeStart));
      node.textContent = text.slice(0, start - nodeStart);
      node.parentNode.insertBefore(span, node.nextSibling);
      span.appendChild(afterNode);
      started = true;
    });
  }

  function prepareMarks() {
    document.querySelectorAll('main h2.section-heading .section-heading__accent').forEach(function (el) {
      el.classList.add('cs-mark', 'cs-mark--word');
    });
    var prose = [
      '.cs-context__lead',
      '.cs-context__lead-row > p',
      '.cs-context__intro-p',
      '.cs-context__quote > p',
      '.cs-context__problems-intro',
      '.cs-role__body > p:not(.cs-role__collaborators)',
      '.challenge-card > p',
      '.cs-challenges .cs-impact__label',
      '.cs-decision__body-inner > p',
      '.cs-reflection__body > p'
    ].join(', ');
    document.querySelectorAll(prose).forEach(wrapLastSentence);
  }

  function raiseContent(section) {
    if (getComputedStyle(section).position === 'static') section.style.position = 'relative';
    Array.prototype.forEach.call(section.children, function (child) {
      if (child.classList.contains('cs-marker')) return;
      if (getComputedStyle(child).position === 'static') {
        child.style.position = 'relative';
        child.style.zIndex = '1';
      }
    });
  }

  function layoutMarker(item) {
    var rects = item.mark.getClientRects();
    var rect = rects[item.lineIndex];
    if (!rect || rect.width < 1) {
      item.marker.style.visibility = 'hidden';
      return;
    }
    var sectionRect = item.section.getBoundingClientRect();
    var word = item.mark.classList.contains('cs-mark--word');
    var i = item.lineIndex;
    var rotate = word ? -4 : (i % 2 === 0 ? -1.6 : 1.8);
    var yShift = word ? -rect.height * 0.08 : rect.height * 0.1 + (i % 2 ? 3 : 0);
    var xPad = word ? Math.max(6, rect.width * 0.1) : Math.max(4, rect.width * 0.03);
    var width = rect.width + xPad * 2;
    var height = word ? rect.height * 1.05 : Math.max(rect.height * 0.62, 10);
    item.marker.style.visibility = '';
    item.marker.style.top = (rect.top - sectionRect.top + yShift) + 'px';
    item.marker.style.left = (rect.left - sectionRect.left - xPad) + 'px';
    item.marker.style.width = width + 'px';
    item.marker.style.height = height + 'px';
    item.marker.style.transform = 'rotate(' + rotate + 'deg)';
  }

  function placeMarkers(section) {
    if (section.dataset.marksPlaced === '1') return;
    var marks = section.querySelectorAll('.cs-mark');
    if (!marks.length) return;
    section.dataset.marksPlaced = '1';
    raiseContent(section);
    marks.forEach(function (mark) {
      var count = mark.getClientRects().length;
      for (var i = 0; i < count; i++) {
        var marker = document.createElement('span');
        marker.className = 'cs-marker';
        marker.setAttribute('aria-hidden', 'true');
        var stroke = document.createElement('span');
        stroke.className = 'cs-marker__stroke';
        marker.appendChild(stroke);
        section.appendChild(marker);
        var item = { section: section, mark: mark, marker: marker, lineIndex: i };
        placedMarkers.push(item);
        layoutMarker(item);
        marker.classList.add('is-drawing');
      }
    });
  }

  function relayoutMarkers() {
    placedMarkers.forEach(layoutMarker);
  }

  prepareMarks();

  // Scroll-into-view: fade in each section when it enters the viewport
  var sections = document.querySelectorAll('.page-case-study main > section');
  if (sections.length) {
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('cs-section--in-view');
            placeMarkers(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0 }
    );
    sections.forEach(function (s) { observer.observe(s); });
  }

  window.addEventListener('resize', relayoutMarkers);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(relayoutMarkers);
  }

  var footerActions = document.querySelector('.page-case-study .site-footer-actions');
  if (footerActions) {
    /* Use full viewport: -10% bottom (like main sections) can miss short blocks that
       only appear in the last strip of the screen — CTA stayed opacity: 0 forever. */
    var footerObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('site-footer-actions--in-view');
          }
        });
      },
      { rootMargin: '0px', threshold: 0 }
    );
    footerObserver.observe(footerActions);
  }

  // Problem section: model-mix bars animate from 0% when the stats block enters view
  var statsBars = document.querySelector('.page-case-study .cs-context__stats--bars');
  if (statsBars) {
    var fills = statsBars.querySelectorAll('.cs-progress-item__fill[data-progress]');
    var barObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          fills.forEach(function (fill) {
            var p = fill.getAttribute('data-progress');
            if (p !== '' && p != null) fill.style.width = p + '%';
          });
          barObserver.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0 }
    );
    barObserver.observe(statsBars);
  }

  // Design Challenges accordion (expandable boxes)
  document.querySelectorAll('[data-accordion]').forEach(function (block) {
    var head = block.querySelector('.cs-challenge__head');
    var body = block.querySelector('.cs-challenge__body');
    if (!head || !body) return;

    head.addEventListener('click', function () {
      var isOpen = block.hasAttribute('data-open');
      if (isOpen) {
        block.removeAttribute('data-open');
        head.setAttribute('aria-expanded', 'false');
      } else {
        block.setAttribute('data-open', '');
        head.setAttribute('aria-expanded', 'true');
      }
    });
    head.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        head.click();
      }
    });
  });
})();
