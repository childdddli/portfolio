/* Idea modules key off html.pg-<id> only — not html.playground — so ?pg=hero
   works with the panel closed. The panel itself is gated on html.playground. */
(function () {
  'use strict';

  var IDEA_IDS = ['hero', 'cases', 'about', 'contact'];
  var IDEA_LABELS = {
    hero: 'Hero',
    cases: 'Case studies',
    about: 'About',
    contact: 'Contact'
  };
  /* Live for every visitor (no query needed). Cases stay off. Panel can still toggle any idea off. */
  var LIVE_ON = { hero: true, about: true, contact: true };
  var LIVE_PARAMS = {
    hero: { effect: 'skim', droplets: 4, regather: 1.8, goo: 25, hitRadius: 80 },
    about: { concept: 'hybrid', trigger: 'hover' }
  };
  var MODE_KEY = 'portfolio-playground';
  var STATE_KEY = 'portfolio-playground-state';

  var ideas = {};
  var paramValues = {};
  var panelEl = null;
  var bodyEl = null;
  var urlHadPg = false;

  function isOffQuery(value) {
    return value != null && /^(0|false|off)$/i.test(String(value));
  }

  function readModeOn() {
    try {
      var pq = new URLSearchParams(window.location.search).get('playground');
      if (pq != null) return !isOffQuery(pq);
      return localStorage.getItem(MODE_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function persistMode(on) {
    try { localStorage.setItem(MODE_KEY, on ? '1' : '0'); } catch (e) { /* ignore */ }
  }

  function loadState() {
    try {
      var raw = JSON.parse(localStorage.getItem(STATE_KEY) || '{}');
      return {
        on: raw && raw.on && typeof raw.on === 'object' ? raw.on : {},
        params: raw && raw.params && typeof raw.params === 'object' ? raw.params : {}
      };
    } catch (e) {
      return { on: {}, params: {} };
    }
  }

  function saveState() {
    var on = {};
    var params = {};
    for (var i = 0; i < IDEA_IDS.length; i++) {
      var id = IDEA_IDS[i];
      on[id] = document.documentElement.classList.contains('pg-' + id);
      if (paramValues[id]) params[id] = paramValues[id];
    }
    try { localStorage.setItem(STATE_KEY, JSON.stringify({ on: on, params: params })); } catch (e) { /* ignore */ }
  }

  function activeIds() {
    var out = [];
    for (var i = 0; i < IDEA_IDS.length; i++) {
      if (document.documentElement.classList.contains('pg-' + IDEA_IDS[i])) out.push(IDEA_IDS[i]);
    }
    return out;
  }

  function syncUrl() {
    try {
      var playgroundOn = document.documentElement.classList.contains('playground');
      var sp = new URLSearchParams(window.location.search);
      sp.delete('playground');
      sp.delete('pg');
      var bits = [];
      if (playgroundOn) bits.push('playground');
      var ids = activeIds();
      /* Live defaults stay off the URL so ordinary visits have no query. */
      if (ids.length && (playgroundOn || urlHadPg)) bits.push('pg=' + ids.join(','));
      var extras = sp.toString();
      if (extras) bits.push(extras);
      var search = bits.length ? '?' + bits.join('&') : '';
      window.history.replaceState({}, '', window.location.pathname + search + window.location.hash);
    } catch (e) { /* ignore */ }
  }

  function queryPgIds() {
    try {
      return (new URLSearchParams(window.location.search).get('pg') || '')
        .split(',')
        .map(function (s) { return s.trim(); })
        .filter(function (id) { return IDEA_IDS.indexOf(id) !== -1; });
    } catch (e) {
      return [];
    }
  }

  function applyIdeaClass(id, on) {
    document.documentElement.classList.toggle('pg-' + id, !!on);
  }

  function setIdea(id, on, options) {
    if (on) loadIdeaAssets(id);
    var was = document.documentElement.classList.contains('pg-' + id);
    applyIdeaClass(id, on);
    var spec = ideas[id];
    if (spec && typeof spec.onToggle === 'function' && was !== !!on) {
      spec.onToggle(!!on);
    }
    if (on) replayParams(id);
    renderIdea(id);
    if (!options || options.persist !== false) {
      saveState();
      if (!options || options.updateUrl !== false) syncUrl();
    }
  }

  function replayParams(id) {
    var spec = ideas[id];
    if (!spec || typeof spec.onParam !== 'function') return;
    var values = paramValues[id] || {};
    var params = spec.params || [];
    for (var i = 0; i < params.length; i++) {
      var key = params[i].key;
      if (values[key] == null) continue;
      spec.onParam(key, values[key]);
    }
  }

  function setParam(id, key, value) {
    if (!paramValues[id]) paramValues[id] = {};
    paramValues[id][key] = value;
    var spec = ideas[id];
    if (spec && typeof spec.onParam === 'function') spec.onParam(key, value);
    saveState();
  }

  function defaultParamValue(param) {
    if (param.default != null) return param.default;
    if (param.type === 'select' && param.options && param.options.length) {
      return param.options[0].value;
    }
    if (param.min != null) return param.min;
    return '';
  }

  function selectOptionLabel(param, value) {
    var opts = param.options || [];
    for (var i = 0; i < opts.length; i++) {
      if (String(opts[i].value) === String(value)) {
        return opts[i].label != null ? String(opts[i].label) : String(opts[i].value);
      }
    }
    return String(value);
  }

  function paramDisplay(param, value) {
    if (param.type === 'select') return selectOptionLabel(param, value);
    return String(value);
  }

  function ensureParamDefaults(id) {
    var spec = ideas[id];
    if (!spec) return;
    if (!paramValues[id]) paramValues[id] = {};
    var params = spec.params || [];
    for (var i = 0; i < params.length; i++) {
      var key = params[i].key;
      if (paramValues[id][key] == null) paramValues[id][key] = defaultParamValue(params[i]);
    }
  }

  function loadIdeaAssets(id) {
    if (document.querySelector('link[data-pg-css="' + id + '"]')) return;
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'css/playground/' + id + '.css';
    link.setAttribute('data-pg-css', id);
    link.addEventListener('error', function () { link.parentNode && link.parentNode.removeChild(link); });
    document.head.appendChild(link);

    if (document.querySelector('script[data-pg-js="' + id + '"]')) return;
    var script = document.createElement('script');
    script.src = 'js/playground/' + id + '.js';
    script.setAttribute('data-pg-js', id);
    script.addEventListener('error', function () { script.parentNode && script.parentNode.removeChild(script); });
    document.body.appendChild(script);
  }

  function loadAllIdeaAssets() {
    for (var i = 0; i < IDEA_IDS.length; i++) loadIdeaAssets(IDEA_IDS[i]);
  }

  function loadNeededIdeaAssets() {
    var modeOn = document.documentElement.classList.contains('playground');
    for (var i = 0; i < IDEA_IDS.length; i++) {
      var id = IDEA_IDS[i];
      if (modeOn || document.documentElement.classList.contains('pg-' + id)) {
        loadIdeaAssets(id);
      }
    }
  }

  function seedLiveParams() {
    var id;
    for (id in LIVE_PARAMS) {
      if (!Object.prototype.hasOwnProperty.call(LIVE_PARAMS, id)) continue;
      if (!paramValues[id]) paramValues[id] = {};
      var src = LIVE_PARAMS[id];
      var key;
      for (key in src) {
        if (!Object.prototype.hasOwnProperty.call(src, key)) continue;
        if (paramValues[id][key] == null) paramValues[id][key] = src[key];
      }
    }
  }

  function resolvedIdeaIds(fromQuery, stored) {
    if (fromQuery.length) return fromQuery;
    var keys = Object.keys((stored && stored.on) || {});
    if (keys.length) {
      return keys.filter(function (k) { return stored.on[k]; });
    }
    return IDEA_IDS.filter(function (id) { return LIVE_ON[id]; });
  }

  function renderParams(id, mount) {
    mount.innerHTML = '';
    var spec = ideas[id];
    var enabled = document.documentElement.classList.contains('pg-' + id);
    mount.hidden = false;
    mount.classList.toggle('pg-idea__params--off', !enabled);

    var params = (spec && spec.params) || [];
    if (!params.length) {
      var empty = document.createElement('p');
      empty.className = 'pg-idea__empty';
      empty.textContent = spec ? 'No parameters' : 'Waiting for idea module';
      mount.appendChild(empty);
      return;
    }

    var values = paramValues[id] || {};
    for (var i = 0; i < params.length; i++) {
      (function (param) {
        var row = document.createElement('label');
        row.className = 'pg-param';
        var head = document.createElement('span');
        head.className = 'pg-param__label';
        var valueEl = document.createElement('span');
        valueEl.className = 'pg-param__value';
        var current = values[param.key] != null ? values[param.key] : defaultParamValue(param);
        head.textContent = param.label || param.key;
        valueEl.textContent = paramDisplay(param, current);
        head.appendChild(valueEl);
        row.appendChild(head);

        var control;
        if (param.type === 'select') {
          control = document.createElement('select');
          var opts = param.options || [];
          for (var o = 0; o < opts.length; o++) {
            var opt = document.createElement('option');
            opt.value = String(opts[o].value);
            opt.textContent = opts[o].label != null ? opts[o].label : String(opts[o].value);
            if (String(opts[o].value) === String(current)) opt.selected = true;
            control.appendChild(opt);
          }
          control.addEventListener('change', function () {
            var selected = control.options[control.selectedIndex];
            valueEl.textContent = selected ? selected.text : control.value;
            setParam(id, param.key, control.value);
          });
        } else {
          control = document.createElement('input');
          control.type = 'range';
          control.min = param.min != null ? param.min : 0;
          control.max = param.max != null ? param.max : 100;
          control.step = param.step != null ? param.step : 1;
          control.value = current;
          control.addEventListener('input', function () {
            var num = Number(control.value);
            valueEl.textContent = String(num);
            setParam(id, param.key, num);
          });
        }
        control.className = 'pg-param__control';
        control.disabled = !enabled;
        row.appendChild(control);
        mount.appendChild(row);
      })(params[i]);
    }
  }

  function renderIdea(id) {
    if (!bodyEl) return;
    var row = bodyEl.querySelector('[data-pg-id="' + id + '"]');
    if (!row) return;
    var label = row.querySelector('.pg-idea__name');
    if (label) label.textContent = (ideas[id] && ideas[id].label) || IDEA_LABELS[id] || id;
    var toggle = row.querySelector('input[type="checkbox"]');
    if (toggle) toggle.checked = document.documentElement.classList.contains('pg-' + id);
    renderParams(id, row.querySelector('.pg-idea__params'));
  }

  function buildIdeaRow(id) {
    var section = document.createElement('section');
    section.className = 'pg-idea';
    section.setAttribute('data-pg-id', id);

    var head = document.createElement('label');
    head.className = 'pg-idea__toggle';
    var input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = document.documentElement.classList.contains('pg-' + id);
    input.setAttribute('aria-label', 'Toggle ' + (IDEA_LABELS[id] || id));
    input.addEventListener('change', function () {
      setIdea(id, input.checked);
    });
    var name = document.createElement('span');
    name.className = 'pg-idea__name';
    name.textContent = IDEA_LABELS[id] || id;
    head.appendChild(input);
    head.appendChild(name);

    var params = document.createElement('div');
    params.className = 'pg-idea__params';

    section.appendChild(head);
    section.appendChild(params);
    return section;
  }

  function buildPanel() {
    if (panelEl || !document.body) return;
    panelEl = document.createElement('div');
    panelEl.className = 'pg-panel';
    panelEl.setAttribute('role', 'dialog');
    panelEl.setAttribute('aria-label', 'Design playground');

    var bar = document.createElement('div');
    bar.className = 'pg-panel__bar';
    var title = document.createElement('strong');
    title.className = 'pg-panel__title';
    title.textContent = 'Playground';
    var min = document.createElement('button');
    min.type = 'button';
    min.className = 'pg-panel__min';
    min.setAttribute('aria-expanded', 'true');
    min.setAttribute('aria-label', 'Collapse playground');
    min.textContent = '–';
    min.addEventListener('click', function () {
      var collapsed = panelEl.classList.toggle('pg-panel--collapsed');
      min.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      min.setAttribute('aria-label', collapsed ? 'Expand playground' : 'Collapse playground');
      min.textContent = collapsed ? '+' : '–';
    });
    bar.appendChild(title);
    bar.appendChild(min);

    bodyEl = document.createElement('div');
    bodyEl.className = 'pg-panel__body';
    for (var i = 0; i < IDEA_IDS.length; i++) {
      bodyEl.appendChild(buildIdeaRow(IDEA_IDS[i]));
      renderIdea(IDEA_IDS[i]);
    }

    panelEl.appendChild(bar);
    panelEl.appendChild(bodyEl);
    document.body.appendChild(panelEl);
  }

  function deferInit(fn) {
    var run = function () {
      if (typeof queueMicrotask === 'function') queueMicrotask(fn);
      else setTimeout(fn, 0);
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', run);
    } else {
      run();
    }
  }

  function register(spec) {
    if (!spec || !spec.id) return;
    var id = spec.id;
    ideas[id] = spec;
    if (IDEA_IDS.indexOf(id) === -1) IDEA_IDS.push(id);
    if (!IDEA_LABELS[id]) IDEA_LABELS[id] = spec.label || id;
    ensureParamDefaults(id);
    if (document.documentElement.classList.contains('pg-' + id)) {
      // Defer so the module can finish its own setup after register() returns.
      deferInit(function () {
        if (ideas[id] !== spec) return;
        if (!document.documentElement.classList.contains('pg-' + id)) return;
        if (typeof spec.onToggle === 'function') spec.onToggle(true);
        replayParams(id);
      });
    }
    if (bodyEl && !bodyEl.querySelector('[data-pg-id="' + id + '"]')) {
      bodyEl.appendChild(buildIdeaRow(id));
    }
    renderIdea(id);
  }

  function drainQueue() {
    var queue = window.__pgQueue || [];
    window.__pgQueue = [];
    for (var i = 0; i < queue.length; i++) register(queue[i]);
  }

  function bootClasses() {
    var modeOn = readModeOn();
    document.documentElement.classList.toggle('playground', modeOn);
    persistMode(modeOn);

    var fromQuery = queryPgIds();
    urlHadPg = fromQuery.length > 0;
    var stored = loadState();
    paramValues = stored.params || {};
    seedLiveParams();

    var ids = resolvedIdeaIds(fromQuery, stored);
    for (var i = 0; i < IDEA_IDS.length; i++) {
      applyIdeaClass(IDEA_IDS[i], ids.indexOf(IDEA_IDS[i]) !== -1);
    }
  }

  window.Playground = {
    register: register
  };

  bootClasses();
  drainQueue();

  function startUi() {
    var modeOn = document.documentElement.classList.contains('playground');
    loadNeededIdeaAssets();
    if (modeOn) {
      loadAllIdeaAssets();
      buildPanel();
      drainQueue();
    }
    syncUrl();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startUi);
  } else {
    startUi();
  }
})();
