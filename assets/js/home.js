/* Home page: recorded answers, install tabs and Copy, the reference-book shelf. No app.js on this page.
   The answers are stamped into home.html from assets/home-answers.json by tools/site.py, so they also show
   from a USB stick (file://) and without JavaScript; this only switches between them and types each one out. */
(function () {
  'use strict';
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Ask it something ── */
  var chips = [].slice.call(document.querySelectorAll('.ask-chip'));
  var timer = 0;
  function typeOut(panel) {
    if (still) return;
    var walker = document.createTreeWalker(panel.querySelector('.ask-text'), NodeFilter.SHOW_TEXT);
    var nodes = [], full = [], total = 0, n;
    while ((n = walker.nextNode())) { nodes.push(n); full.push(n.nodeValue); total += n.nodeValue.length; n.nodeValue = ''; }
    /* Never more than 40 characters a frame; a long answer still finishes in about three seconds. */
    var step = Math.min(40, Math.max(4, Math.ceil(total / 180))), shown = 0;
    panel.classList.add('typing');
    (function frame() {
      shown += step;
      var left = shown;
      for (var i = 0; i < nodes.length; i++) {
        var take = Math.max(0, Math.min(full[i].length, left));
        nodes[i].nodeValue = full[i].slice(0, take);
        left -= take;
      }
      if (shown < total) timer = requestAnimationFrame(frame);
      else panel.classList.remove('typing');
    })();
  }
  function text(p) {               /* the answer's text block, with its full markup kept aside the first time */
    var t = p.querySelector('.ask-text');
    if (p._html == null) p._html = t.innerHTML;
    return t;
  }
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      cancelAnimationFrame(timer);
      chips.forEach(function (c) {
        var p = document.getElementById(c.getAttribute('aria-controls'));
        c.setAttribute('aria-pressed', String(c === chip));
        text(p).innerHTML = p._html;
        p.classList.remove('typing');
        p.hidden = c !== chip;
      });
      typeOut(document.getElementById(chip.getAttribute('aria-controls')));
    });
  });

  /* ── Install: device tabs (without JavaScript all three commands show) ── */
  var list = document.querySelector('.inst-tabs');
  if (list) {
    var tabs = [].slice.call(list.querySelectorAll('[role=tab]'));
    var select = function (id) {
      tabs.forEach(function (t) {
        var on = t.getAttribute('aria-controls') === id;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
      });
    };
    tabs.forEach(function (t, i) {
      var p = document.getElementById(t.getAttribute('aria-controls'));
      p.setAttribute('role', 'tabpanel');
      p.setAttribute('aria-labelledby', t.id);
      t.addEventListener('click', function () { select(t.getAttribute('aria-controls')); });
      t.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        var next = tabs[(i + d + tabs.length) % tabs.length];
        next.click(); next.focus();
      });
    });
    list.hidden = false;
    document.getElementById('install').classList.add('tabbed');
    var ua = navigator.userAgent;
    select(/Windows/.test(ua) ? 'i-windows' : /Linux|CrOS/.test(ua) && !/Android/.test(ua) ? 'i-pi' : 'i-mac');
  }
  /* Screenshots: tap for the full-size view (with its key); hovering a key line lifts its pin. */
  var view = document.getElementById('shot-view');
  if (view && view.showModal) {
    var big = view.querySelector('.shot-big');
    [].forEach.call(document.querySelectorAll('.shot-zoom'), function (btn) {
      var keyList = btn.closest('.does').querySelector('.pins-key');
      btn.addEventListener('click', function () {
        big.innerHTML = '<div class="shot-pan"><div class="shot-frame">' + btn.innerHTML + '</div></div>';
        if (keyList) big.appendChild(keyList.cloneNode(true));
        view.classList.toggle('tall', !!btn.closest('.shot--tall'));
        view.showModal();
        view.scrollTop = 0;
      });
      if (keyList) [].forEach.call(keyList.children, function (li, i) {
        var pin = btn.querySelectorAll('.pin')[i];
        var on = function (v) { return function () { if (pin) pin.classList.toggle('on', v); }; };
        li.addEventListener('mouseenter', on(true));
        li.addEventListener('mouseleave', on(false));
      });
    });
    view.querySelector('.shot-close').addEventListener('click', function () { view.close(); });
    view.addEventListener('click', function (e) { if (e.target === view) view.close(); });   /* backdrop */
  }

  [].forEach.call(document.querySelectorAll('[data-copy]'), function (b) {
    b.addEventListener('click', function () {
      var code = b.parentNode.querySelector('code');
      function done() { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 2000); }
      function fallback() {
        var r = document.createRange(); r.selectNodeContents(code);
        var s = getSelection(); s.removeAllRanges(); s.addRange(r);
        try { if (document.execCommand('copy')) done(); } catch (e) {}
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code.textContent).then(done, fallback);
      else fallback();
    });
  });

  /* ── The reference books, on the same drawn shelf as literature.html ── */
  var host = document.getElementById('home-shelf');
  if (host && window.Bookshelf && window.LIBRARY_PDFS) {
    var hue = function (t) {
      t = t.toLowerCase();
      if (/compendium/.test(t)) return 'cream';
      if (/doctor|dentist|medicine|first aid|surgery/.test(t)) return 'red';
      if (/nuclear/.test(t)) return 'ochre';
      if (/uk /.test(t + ' ')) return 'navy';
      if (/humanure|hygiene/.test(t)) return 'green';
      if (/signal/.test(t)) return 'teal';
      return 'olive';
    };
    Bookshelf.mount(host, LIBRARY_PDFS.map(function (b) {
      var mb = parseFloat(b.size) || 5;
      return {
        title: b.title, author: b.author, desc: b.desc,
        cover: 'assets/covers/' + b.file.replace(/\.pdf$/, '.jpg'),
        actions: [{ text: 'Open PDF', href: 'pdfs/' + b.file, primary: true }],
        hue: hue(b.title),
        size: Math.min(1, Math.log10(1 + mb) / 1.9)
      };
    }), { label: 'The reference books' });
  }
})();
