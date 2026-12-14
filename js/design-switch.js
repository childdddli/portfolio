(function () {
  'use strict';

  var STORAGE_KEY = 'portfolio-design';
  var DESIGNS = {
    default: { id: 'default', label: 'Current' },
    editorial: { id: 'editorial', label: 'Ink' }
  };

  function readQueryDesign() {
    try {
      var q = new URLSearchParams(window.location.search).get('design');
      if (q === 'editorial' || q === 'ink') return 'editorial';
      if (q === 'default' || q === 'current') return 'default';
    } catch (e) { /* ignore */ }
    return null;
  }

  function readStoredDesign() {
    try {
      var stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'editorial' || stored === 'default') return stored;
    } catch (e) { /* ignore */ }
    return null;
  }

  function resolveDesign() {
    return readQueryDesign() || readStoredDesign() || 'default';
  }

  function persist(id) {
    try { localStorage.setItem(STORAGE_KEY, id); } catch (e) { /* ignore */ }
  }

  function syncUrl(id) {
    try {
      var url = new URL(window.location.href);
      if (id === 'default') {
        url.searchParams.delete('design');
      } else {
        url.searchParams.set('design', id);
      }
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch (e) { /* ignore */ }
  }

  function apply(id, options) {
    var design = DESIGNS[id] ? id : 'default';
    document.documentElement.setAttribute('data-design', design);
    persist(design);
    if (!options || options.updateUrl !== false) syncUrl(design);
    var buttons = document.querySelectorAll('[data-design-option]');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      var selected = btn.getAttribute('data-design-option') === design;
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    }
  }

  function buildSwitcher() {
    if (document.querySelector('.design-switch')) return;
    var nav = document.createElement('div');
    nav.className = 'design-switch';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'Portfolio design');

    var keys = ['default', 'editorial'];
    for (var i = 0; i < keys.length; i++) {
      var id = keys[i];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'design-switch__btn';
      btn.setAttribute('data-design-option', id);
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = DESIGNS[id].label;
      btn.addEventListener('click', (function (next) {
        return function () { apply(next); };
      })(id));
      nav.appendChild(btn);
    }

    document.body.appendChild(nav);
  }

  function boot() {
    buildSwitcher();
    apply(resolveDesign(), { updateUrl: !!readQueryDesign() });
  }

  if (document.readyState === 'loading') {
    apply(resolveDesign(), { updateUrl: false });
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
