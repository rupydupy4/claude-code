// Light / dark switch, shared by every page.
// Loaded in <head> (not deferred) so a saved choice applies before the page paints, with no flash.
// No saved choice = follow the phone/computer's own setting.
(function () {
  var KEY = 'shopscout_theme';
  var root = document.documentElement;
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
  if (saved === 'light' || saved === 'dark') root.setAttribute('data-theme', saved);

  var systemDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function current() {
    var t = root.getAttribute('data-theme');
    if (t === 'light' || t === 'dark') return t;
    return systemDark && systemDark.matches ? 'dark' : 'light';
  }

  var SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';

  function paint(btn) {
    var dark = current() === 'dark';
    // show what you'll switch TO
    btn.innerHTML = dark ? SUN : MOON;
    btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    btn.title = dark ? 'Light mode' : 'Dark mode';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0f0f10' : '#ffffff');
  }

  function setup() {
    // the header's right-hand area, unless it's hidden (admin before signing in)
    var host = ['.top-right', '.top-actions'].map(function (s) { return document.querySelector(s); })
      .filter(function (el) { return el && !el.closest('[hidden]'); })[0] || document.querySelector('.top-inner');
    if (!host || document.querySelector('.theme-btn')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-btn';
    btn.addEventListener('click', function () {
      var next = current() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem(KEY, next); } catch (e) { /* private mode */ }
      paint(btn);
    });
    if (host.classList.contains('top-inner')) {
      // pages with no right-hand area: put the switch on the right
      // pages with no right-hand area: put the switch on the right, with any link already there
      var wrap = document.createElement('div');
      wrap.className = 'top-right';
      var kids = [].slice.call(host.children);
      var extra = kids.length > 1 ? kids[kids.length - 1] : null;
      wrap.appendChild(btn);
      if (extra) wrap.appendChild(extra);
      host.appendChild(wrap);
    } else host.insertBefore(btn, host.firstChild);
    paint(btn);
    if (systemDark && systemDark.addEventListener) systemDark.addEventListener('change', function () { paint(btn); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup);
  else setup();
})();
