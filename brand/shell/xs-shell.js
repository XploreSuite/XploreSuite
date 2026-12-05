/* SPDX-License-Identifier: AGPL-3.0-only
 * XploreSuite shell: one header bar + app switcher + About & licences dialog, shared by every
 * part of XploreSuite (admin, account, webmail, office, sign-in page).
 *
 * Source: brand/shell/xs-shell.js. tools/apply-brand.py fills in the tokens, CSS and mark from
 * brand/ and copies the result (plus xs-tokens.css, fonts and icons) into each component.
 *
 * Include it once per page, from the component's copy of brand/dist/xploresuite/:
 *   <script src="xploresuite/xs-shell.js" defer data-app="admin"></script>
 * Attributes:
 *   data-app       id of the current app from tokens.apps (else matched from the URL path)
 *   data-section   fixed section label (else the matched app's label)
 *   data-minimal   "1": brand only, no app switcher (sign-in page)
 *   data-title     "0": leave document.title alone (default: "<Section> · XploreSuite")
 *   data-bar       "0": mount no <xs-bar> (the page draws its own bar, e.g. the web app's library
 *                  TopBar); everything else stays: title, theme sync, tokens, the API. The section
 *                  then reaches the page as window event 'xs-sectionchange' {detail:{section}}, and
 *                  openAbout() fires 'xs-open-about' for the page's own About dialog.
 * API: window.XploreSuiteShell.setSection(label), .setTitleDetail(text), .openAbout(), .tokens,
 *      .theme() -> 'light'|'dark' (resolved mode), .themePreference(), .setThemePreference('light'|'dark'|'system'),
 *      .themeId() -> theme id, .themes() -> [{id, name}], .setTheme(id)
 * Theme (the contract is in the header of xs-tokens.css): two choices for the whole product, in
 * localStorage: 'xs-theme' = light/dark preference (default 'system', i.e. follow the OS) and
 * 'xs-style' = the visual theme (one of tokens.themes; default tokens.defaultTheme). A pick on the
 * bar's toggle is also stamped in 'xs-theme-stamp' ({"v": preference, "at": ms, "chosen": true}),
 * so the newest pick wins over the copy synced to the user's account (the web app's
 * web/lib/xploresuite/color-mode.ts keeps the format). The bar's toggle
 * cycles the mode only (system -> light -> dark); the theme is chosen in Settings > Appearance. On
 * every change the shell sets data-xs-theme / data-xs-mode / the layout flags and html.dark /
 * html.light, and fires window event 'xs-themechange' {detail:{theme: mode, mode, preference, themeId}};
 * each app's small adapter applies it to its own theme state. The web app's own runtime
 * (web/components/ui/theme/theme-runtime.ts) writes the same keys and fires the same event; the shell
 * follows it (and other tabs, through 'storage') without firing again.
 */
(function () {
  'use strict';
  if (window.XploreSuiteShell) return;

  var T = /*__XS_TOKENS__*/ null;
  var CSS = /*__XS_CSS__*/ '';
  var MARK = /*__XS_MARK__*/ '';
  var TH = /*__XS_THEMES__*/ null;

  var script = document.currentScript;
  var base = script && script.src ? script.src.replace(/[^/]*$/, '') : '';
  var opt = function (name, def) {
    var v = script && script.getAttribute('data-' + name);
    return v === null || v === undefined || v === '' ? def : v;
  };
  var minimal = opt('minimal', '0') === '1';
  var manageTitle = opt('title', '1') !== '0';
  var fixedApp = opt('app', '');
  var fixedSection = opt('section', '');
  var noBar = opt('bar', '1') === '0';

  // App glyphs: THE app icon set (web/components/ui/app-icons.tsx APP_GLYPHS; keep the two in step).
  var ICONS = {
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    contacts: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    files: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    docs: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    sheets: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>',
    slides: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>',
    admin: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    account: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.6 18.4c1.2-2 3.1-3 5.4-3s4.2 1 5.4 3"/>',
    settings: '<path d="M10.3 4.3c.4-1.8 3-1.8 3.4 0a1.7 1.7 0 0 0 2.6 1.1c1.5-.9 3.3.8 2.4 2.4a1.7 1.7 0 0 0 1 2.5c1.8.4 1.8 3 0 3.4a1.7 1.7 0 0 0-1 2.6c.9 1.5-.9 3.3-2.4 2.4a1.7 1.7 0 0 0-2.6 1c-.4 1.8-3 1.8-3.4 0a1.7 1.7 0 0 0-2.6-1c-1.5.9-3.3-.9-2.4-2.4a1.7 1.7 0 0 0-1-2.6c-1.8-.4-1.8-3 0-3.4a1.7 1.7 0 0 0 1-2.5c-.9-1.6.9-3.3 2.4-2.4a1.7 1.7 0 0 0 2.6-1.1z"/><circle cx="12" cy="12" r="3"/>',
    grid: '<circle cx="5" cy="5" r="1.5"/><circle cx="12" cy="5" r="1.5"/><circle cx="19" cy="5" r="1.5"/><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="19" r="1.5"/><circle cx="12" cy="19" r="1.5"/><circle cx="19" cy="19" r="1.5"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/>'
  };

  // ---- one theme (visual style + light/dark preference) for every part of XploreSuite ----
  var THEME_KEY = TH.modeKey;   // 'xs-theme': light/dark preference
  var STYLE_KEY = TH.themeKey;  // 'xs-style': theme id
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function themePref() {
    try { var v = localStorage.getItem(THEME_KEY); if (v === 'light' || v === 'dark' || v === 'system') return v; } catch (e) {}
    return 'system';
  }
  function themeId() {
    try { var v = localStorage.getItem(STYLE_KEY); if (v && Object.prototype.hasOwnProperty.call(TH.themes, v)) return v; } catch (e) {}
    return TH['default'];
  }
  function resolvedTheme() {
    var p = themePref();
    return p === 'system' ? (media && media.matches ? 'dark' : 'light') : p;
  }
  var lastApplied = '';
  function applyTheme(fire) {
    var th = resolvedTheme();
    var id = themeId();
    var root = document.documentElement;
    root.setAttribute('data-xs-theme', id);
    root.setAttribute('data-xs-mode', th);
    var attrs = TH.themes[id].attrs;
    for (var a in attrs) if (Object.prototype.hasOwnProperty.call(attrs, a)) root.setAttribute(a, attrs[a]);
    root.classList.toggle('dark', th === 'dark');
    root.classList.toggle('light', th === 'light');
    root.style.colorScheme = th;
    var state = id + '|' + th + '|' + themePref();
    if (fire && state !== lastApplied) {
      lastApplied = state;
      try {
        window.dispatchEvent(new CustomEvent('xs-themechange', {
          detail: { theme: th, mode: th, preference: themePref(), themeId: id, source: 'shell' }
        }));
      } catch (e) {}
    }
    lastApplied = state;
    if (bar && bar.refresh) bar.refresh();
  }
  var STAMP_KEY = THEME_KEY + '-stamp';
  function setThemePreference(p) {
    if (p !== 'light' && p !== 'dark' && p !== 'system') return;
    try {
      // stamped after every stamp this browser holds (a clock behind the account's still wins)
      var prev = null;
      try { prev = JSON.parse(localStorage.getItem(STAMP_KEY) || 'null'); } catch (e) {}
      var last = prev && typeof prev.at === 'number' ? Math.max(prev.at, typeof prev.seen === 'number' ? prev.seen : 0) : 0;
      localStorage.setItem(THEME_KEY, p);
      localStorage.setItem(STAMP_KEY, JSON.stringify({ v: p, at: Math.max(Date.now(), last + 1), chosen: true }));
    } catch (e) {}
    applyTheme(true);
  }
  function setTheme(id) {
    if (!Object.prototype.hasOwnProperty.call(TH.themes, id)) return;
    try { localStorage.setItem(STYLE_KEY, id); } catch (e) {}
    applyTheme(true);
  }
  if (media && media.addEventListener) media.addEventListener('change', function () { if (themePref() === 'system') applyTheme(true); });
  window.addEventListener('storage', function (e) { if (!e.key || e.key === THEME_KEY || e.key === STYLE_KEY) applyTheme(true); });
  // Another runtime on the page (the web app's theme-runtime.ts) changed it: follow without firing again.
  window.addEventListener('xs-themechange', function (e) {
    if (e.detail && e.detail.source === 'shell') return;
    applyTheme(false);
  });
  function icon(name, filled) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="' + (filled ? 'currentColor' : 'none') +
      '" stroke="' + (filled ? 'none' : 'currentColor') +
      '" stroke-width="1.75" style="stroke-width:var(--xs-stroke, 1.75)" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
  }
  // Tile colour family of each app (web/components/ui/app-icons.tsx APP_FAMILY, from the style
  // page): only themes with colour tiles define --xs-c-app-<family>; the others draw plain icons.
  var FAMILY = { mail: 'saffron', calendar: 'green', contacts: 'green', tasks: 'green', files: 'indigo', docs: 'indigo',
    sheets: 'red', slides: 'red', admin: 'admin', account: 'admin', settings: 'admin' };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Make sure the document-level tokens + fonts are loaded (once).
  if (!document.querySelector('link[data-xs-tokens]') && base) {
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = base + 'xs-tokens.css';
    link.setAttribute('data-xs-tokens', '');
    (document.head || document.documentElement).appendChild(link);
  }
  document.documentElement.classList.add('xs-has-bar');

  function normPath(p) {
    // The web bundle puts a locale segment after its mount: /webmail/de/calendar -> /webmail/calendar,
    // /admin/de/users -> /admin/users, /account/de -> /account
    p = p.replace(/^(\/(?:webmail|admin|account))\/[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?(?=\/|$)/, '$1');
    // The console and the account pages are also served inside the webmail mount
    // (/webmail/<locale>/admin, /webmail/<locale>/account); first-run setup belongs to Admin.
    return p.replace(/^\/webmail\/(admin|account)(?=\/|$)/, '/$1').replace(/^\/webmail\/setup(?=\/|$)/, '/admin');
  }
  function currentApp() {
    if (fixedApp) {
      for (var i = 0; i < T.apps.length; i++) if (T.apps[i].id === fixedApp) return T.apps[i];
    }
    var path = normPath(location.pathname);
    var best = null, bestLen = -1;
    T.apps.forEach(function (a) {
      if (a.href.indexOf('?') !== -1) return; // query-only variants (office new-doc) never match a path
      var p = a.href.replace(/\/$/, '');
      if ((path === p || path.indexOf(p + '/') === 0 || path === p + '/') && p.length > bestLen) {
        best = a; bestLen = p.length;
      }
    });
    return best;
  }

  var sectionOverride = fixedSection || '';
  // What the app says about the view in front of the section ("Inbox (1)"): "<detail> · <Section> · XploreSuite".
  var titleDetail = '';
  function sectionLabel() {
    if (sectionOverride) return sectionOverride;
    var a = currentApp();
    return a ? a.label : '';
  }
  function wantedTitle() {
    var s = sectionLabel();
    var base = s ? T.titlePattern.replace('{section}', s) : T.name;
    return titleDetail && titleDetail !== s && titleDetail !== T.name ? titleDetail + ' · ' + base : base;
  }

  var titleBusy = false;
  function syncTitle() {
    if (!manageTitle || titleBusy) return;
    var want = wantedTitle();
    if (document.title !== want) {
      titleBusy = true;
      document.title = want;
      titleBusy = false;
    }
  }

  function XsBar() { return Reflect.construct(HTMLElement, [], XsBar); }
  XsBar.prototype = Object.create(HTMLElement.prototype);
  XsBar.prototype.constructor = XsBar;
  Object.setPrototypeOf(XsBar, HTMLElement);

  XsBar.prototype.connectedCallback = function () {
    if (this._root) return;
    var root = this._root = this.attachShadow({ mode: 'open' });
    var cur = currentApp();
    var apps = T.apps.map(function (a) {
      return '<a class="app" role="menuitem" data-app="' + esc(a.id) + '" data-family="' + esc(FAMILY[a.id] || 'admin') + '" href="' + esc(a.href) + '"' +
        (cur && cur.id === a.id ? ' aria-current="page"' : '') + '><span class="tile">' + icon(a.icon) +
        '</span>' + esc(a.label) + '</a>';
    }).join('');
    var credits = T.credits.map(function (c) {
      return '<li><b>' + esc(c.name) + '</b> <small>' + esc(c.role) + ' · ' + esc(c.license) +
        (c.note ? ' · ' + esc(c.note) : '') + ' · <a href="' + esc(c.url) + '" target="_blank" rel="noopener">' +
        esc(c.url.replace(/^https:\/\//, '')) + '</a></small></li>';
    }).join('');
    root.innerHTML = '<style>' + CSS + '</style>' +
      '<div class="bar" part="bar">' +
      '<a class="brand" href="' + esc(minimal ? location.pathname : T.apps[0].href) + '" aria-label="' + esc(T.name) + '">' + MARK +
      '<span class="name"><span class="w1">' + esc(T.wordmark.split[0]) + '</span><span class="w2">' + esc(T.wordmark.split[1]) + '</span></span></a>' +
      '<span class="sep" aria-hidden="true"></span><span class="section"></span>' +
      '<span class="spacer"></span>' +
      '<button class="iconbtn" type="button" data-act="theme"></button>' +
      '<button class="iconbtn" type="button" data-act="about" title="About &amp; licences" aria-label="About &amp; licences">' + icon('info') + '</button>' +
      (minimal ? '' : '<button class="iconbtn" type="button" data-act="apps" title="Apps" aria-label="Apps" aria-haspopup="menu" aria-expanded="false">' + icon('grid', true) + '</button>') +
      '</div>' +
      (minimal ? '' : '<div class="menu" role="menu" hidden><div class="grid">' + apps + '</div>' +
        '<div class="menu-foot"><span class="wm"><b>' + esc(T.wordmark.split[0]) + '</b>' + esc(T.wordmark.split[1]) + '</span><button class="link" type="button" data-act="about">About &amp; licences</button></div></div>') +
      '<div class="scrim" hidden></div>' +
      '<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="xs-about-title" tabindex="-1" hidden>' +
      '<h2 id="xs-about-title">' + MARK + esc(T.name) + '</h2>' +
      (T.version ? '<p><small>Version ' + esc(T.version) + '</small></p>' : '') +
      '<p>' + esc(T.name) + ' is free software under the GNU Affero General Public License v3. ' +
      'Source code: <a href="' + esc(T.sourceUrl) + '" target="_blank" rel="noopener">' + esc(T.sourceUrl.replace(/^https:\/\//, '')) + '</a></p>' +
      '<p class="powered">Documents, spreadsheets and presentations: Powered by ibisOffice ' +
      '(<a href="https://github.com/ibisjp/ibis-office" target="_blank" rel="noopener">github.com/ibisjp/ibis-office</a>)</p>' +
      '<ul>' + credits + '</ul>' +
      '<div class="actions"><button class="btn" type="button" data-act="close">Close</button></div></div>';

    var self = this;
    var menu = root.querySelector('.menu');
    var appsBtn = root.querySelector('[data-act="apps"]');
    var dialog = root.querySelector('.dialog');
    var scrim = root.querySelector('.scrim');
    function setMenu(open) {
      if (!menu) return;
      menu.hidden = !open;
      appsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) { var f = menu.querySelector('.app'); if (f) f.focus(); }
    }
    function setAbout(open) {
      dialog.hidden = !open; scrim.hidden = !open;
      if (open) { setMenu(false); dialog.scrollTop = 0; dialog.focus(); }
    }
    self.openAbout = function () { setAbout(true); };
    root.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!t) return;
      var act = t.getAttribute('data-act');
      if (act === 'apps') setMenu(menu.hidden);
      else if (act === 'about') setAbout(true);
      else if (act === 'close') setAbout(false);
      else if (act === 'theme') {
        var order = ['system', 'light', 'dark'];
        setThemePreference(order[(order.indexOf(themePref()) + 1) % order.length]);
      }
    });
    scrim.addEventListener('click', function () { setAbout(false); });
    document.addEventListener('click', function (e) {
      if (menu && !menu.hidden && e.composedPath().indexOf(self) === -1) setMenu(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!dialog.hidden) setAbout(false);
      else if (menu && !menu.hidden) { setMenu(false); appsBtn.focus(); }
    });
    self.refresh();
  };
  XsBar.prototype.refresh = function () {
    if (!this._root) return;
    var s = sectionLabel();
    var el = this._root.querySelector('.section');
    var sep = this._root.querySelector('.sep');
    el.textContent = s;
    sep.style.display = s ? '' : 'none';
    this.setAttribute('data-tiles', document.documentElement.getAttribute('data-xs-app-tiles') || 'plain');
    var tb = this._root.querySelector('[data-act="theme"]');
    var pref = themePref();
    var label = pref === 'system' ? 'Theme: follow system (' + resolvedTheme() + ')' : 'Theme: ' + pref;
    tb.innerHTML = icon(pref === 'system' ? 'auto' : pref === 'dark' ? 'moon' : 'sun');
    tb.title = label + ' (click to change)';
    tb.setAttribute('aria-label', label);
    var cur = currentApp();
    this._root.querySelectorAll('.app').forEach(function (a, i) {
      if (cur && T.apps[i].id === cur.id) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  };
  if (!customElements.get('xs-bar')) customElements.define('xs-bar', XsBar);

  var bar = null;
  function mount() {
    if (noBar) { syncTitle(); return; }
    if (bar || !document.body) return;
    bar = document.createElement('xs-bar');
    document.body.insertBefore(bar, document.body.firstChild);
    syncTitle();
  }
  function update() {
    if (bar) bar.refresh();
    syncTitle();
  }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  // apply the shared preference once the app has set up its own theme handling
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { applyTheme(true); });
  else applyTheme(true);

  // Keep the bar and title in step with SPA navigation.
  ['pushState', 'replaceState'].forEach(function (m) {
    var orig = history[m];
    history[m] = function () { var r = orig.apply(this, arguments); setTimeout(update, 0); return r; };
  });
  window.addEventListener('popstate', update);
  if (manageTitle) {
    new MutationObserver(syncTitle).observe(document.head || document.documentElement,
      { subtree: true, childList: true, characterData: true });
  }

  window.XploreSuiteShell = {
    tokens: T,
    setSection: function (label) {
      sectionOverride = label || '';
      update();
      try { window.dispatchEvent(new CustomEvent('xs-sectionchange', { detail: { section: sectionOverride } })); } catch (e) {}
    },
    setTitleDetail: function (text) { text = text ? String(text).replace(/\s+/g, ' ').trim() : ''; if (text !== titleDetail) { titleDetail = text; update(); } },
    openAbout: function () {
      if (noBar) { try { window.dispatchEvent(new CustomEvent('xs-open-about')); } catch (e) {} return; }
      mount(); if (bar && bar.openAbout) bar.openAbout();
    },
    titleFor: function (section) { return T.titlePattern.replace('{section}', section); },
    theme: resolvedTheme,
    themePreference: themePref,
    setThemePreference: setThemePreference,
    themeId: themeId,
    themes: function () { return Object.keys(TH.themes).map(function (id) { return { id: id, name: TH.themes[id].name }; }); },
    setTheme: setTheme
  };
})();
