/* Bunker Bot line icons.

   One small set of stroke icons (24-unit grid, drawn in currentColor) used
   instead of emoji, in the same style as the region maps. Each icon is a
   single path, so the markup is the same everywhere:

     svgIcon('warning')  ->  '<svg class="bb-ico" ...><path d="..."/></svg>'

   tools/site.py reads the same paths (by key) for the shared page header,
   so keep each entry on one line as  key: 'path data',  */
(function (root) {
  'use strict';
  var ICON_PATHS = {
    warning:  'M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0zM12 9v4M12 17h.01',
    info:     'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v5M12 8h.01',
    clock:    'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
    calendar: 'M5 5h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1zM4 10h16M8 3v4M16 3v4',
    book:     'M4 19V5a2 2 0 012-2h12v14H6a2 2 0 000 4h12v-2',
    print:    'M6 9V3h12v6M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v7H6z',
    bot:      'M5 10h14a2 2 0 012 2v7a2 2 0 01-2 2H5a2 2 0 01-2-2v-7a2 2 0 012-2zM8 10V8a4 4 0 018 0v2M12 3v2M9 15h.01M15 15h.01M9 18h6',
    search:   'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4',
    phone:    'M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1.9.4 1.8.7 2.7a2 2 0 01-.5 2.1L8 9.8a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.7.7a2 2 0 011.7 2z',
    water:    'M12 2C9 7 5 11 5 15a7 7 0 0014 0c0-4-4-8-7-13z',
    fire:     'M12 22a7 7 0 007-7c0-4-3-6-4-9-1 2-2 3-3 3 0-2-1-4-3-7-1 4-4 7-4 13a7 7 0 007 7zM12 22a3 3 0 003-3c0-2-1.5-3-3-5-1.5 2-3 3-3 5a3 3 0 003 3z',
    power:    'M13 2L4 14h7l-1 8 9-12h-7z',
    medical:  'M8 3h8v5h5v8h-5v5H8v-5H3V8h5z',
    map:      'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
    radio:    'M4 9h16a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V10a1 1 0 011-1zM7 9l10-5M15 13a2 2 0 100 4 2 2 0 000-4zM7 13h4M7 17h4',
    check:    'M5 12l5 5L20 7',
    cross:    'M6 6l12 12M18 6L6 18',
    home:     'M3 12L12 3l9 9M5 10v9h5v-5h4v5h5v-9',
    tool:     'M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
    menu:     'M4 6h16M4 12h16M4 18h16'
  };

  function svgIcon(key) {
    return '<svg class="bb-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" ' +
      'stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="' + (ICON_PATHS[key] || '') + '"/></svg>';
  }

  root.svgIcon = svgIcon;
  root.BB_ICON_PATHS = ICON_PATHS;
})(typeof window !== 'undefined' ? window : this);
