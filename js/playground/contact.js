(function () {
  'use strict';

  var root = document.documentElement;

  var spec = {
    id: 'contact',
    label: 'Contact blobs',
    params: [
      { key: 'spread', label: 'Spread', type: 'range', min: 0, max: 100, step: 1, default: 30 },
      { key: 'scale', label: 'Blob scale (%)', type: 'range', min: 50, max: 160, step: 5, default: 100 },
      {
        key: 'mobile',
        label: 'Below 1024px',
        type: 'select',
        options: [
          { value: 'hidden', label: 'Hidden (current)' },
          { value: 'shown', label: 'Shown' }
        ],
        default: 'hidden'
      }
    ],
    onParam: function (key, value) {
      if (key === 'spread' || key === 'scale') {
        root.style.setProperty('--pg-contact-' + key, String(Number(value)));
      } else if (key === 'mobile') {
        root.classList.toggle('pg-contact-mobile', value === 'shown');
      }
    }
  };

  if (window.Playground && typeof window.Playground.register === 'function') {
    window.Playground.register(spec);
  } else {
    (window.__pgQueue = window.__pgQueue || []).push(spec);
  }
})();
