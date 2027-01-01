/* Polish: gliding tab bar, keyboard navigation, command menu, sheets, undo toasts, haptics, swipe back.
   Everything here is a layer on top of the app: it never touches stored data except through the same Store calls the screens use. */
var Polish = (function () {
  var UI_ = UI, h = UI_.h;
  var TABS = ['today', 'train', 'progress', 'plan', 'settings'];
  var LABELS = { today: 'Today', train: 'Train', progress: 'Progress', plan: 'Plan', settings: 'Settings' };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  var MOD = isMac ? '\u2318' : 'Ctrl';
  var sheetOpen = null;

  // ---------- haptics (Android/desktop vibrate; iPhone Safari: toggling a hidden switch control gives a tick) ----------
  var hapLab;
  function haptic() {
    try {
      if (navigator.vibrate) { navigator.vibrate(8); return; }
      if (!hapLab) {
        hapLab = document.createElement('label'); hapLab.setAttribute('aria-hidden', 'true');
        hapLab.style.cssText = 'position:fixed;left:-200px;top:0;width:40px;height:40px;opacity:.01;pointer-events:none';
        var i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; hapLab.appendChild(i);
        document.body.appendChild(hapLab);
      }
      hapLab.click();
    } catch (e) {}
  }

  // ---------- gliding tab highlight ----------
  var bar = document.getElementById('tabbar'), glide;
  function placeGlide() {
    var a = bar.querySelector('button.active'); if (!a || !glide) return;
    glide.style.setProperty('--gx', a.offsetLeft + 'px'); glide.style.setProperty('--gy', a.offsetTop + 'px');
    glide.style.setProperty('--gw', a.offsetWidth + 'px'); glide.style.setProperty('--gh', a.offsetHeight + 'px');
  }
  function initBar() {
    glide = h('span', { class: 'glide', 'aria-hidden': 'true' }); bar.insertBefore(glide, bar.firstChild);
    bar.querySelectorAll('button').forEach(function (b, i) {
      b.title = LABELS[b.dataset.tab] + ' (' + (i + 1) + ')';
      b.appendChild(h('kbd', { class: 'k', text: String(i + 1) }));
    });
    glide.classList.add('instant'); placeGlide();
    requestAnimationFrame(function () { requestAnimationFrame(function () { glide.classList.remove('instant'); }); });
    window.addEventListener('resize', function () { glide.classList.add('instant'); placeGlide(); requestAnimationFrame(function () { glide.classList.remove('instant'); }); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeGlide);
  }

  // ---------- page change: slide + fade, interruptible ----------
  var curAnim;
  function pageAnim(dir) {
    var v = document.getElementById('view'); if (reduce || !v.animate) return;
    if (curAnim) curAnim.cancel();
    curAnim = v.animate([{ opacity: 0, transform: 'translate3d(' + (dir * 28) + 'px,0,0)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  // ---------- sheets (bottom sheet on phones, centred panel on desktop; drag down to dismiss) ----------
  function openSheet(title, body, opts) {
    closeSheet(true);
    opts = opts || {};
    var prev = document.activeElement;
    var scrim = h('div', { class: 'scrim' });
    var grab = h('div', { class: 'grab', 'aria-hidden': 'true' });
    var panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [grab, body]);
    var wrap = h('div', { class: 'sheet-wrap' }, [scrim, panel]);
    document.body.appendChild(wrap);
    requestAnimationFrame(function () { wrap.classList.add('in'); });
    var s = { wrap: wrap, prev: prev, onClose: opts.onClose };
    sheetOpen = s;
    scrim.addEventListener('click', function () { closeSheet(); });
    // drag to dismiss (touch): only when the content is scrolled to its top
    var y0 = null, dy = 0, t0 = 0, drag = false;
    panel.addEventListener('touchstart', function (e) {
      var sc = panel.querySelector('.sheet-scroll');
      if (sc && sc.scrollTop > 0) { y0 = null; return; }
      y0 = e.touches[0].clientY; dy = 0; drag = false; t0 = Date.now();
    }, { passive: true });
    panel.addEventListener('touchmove', function (e) {
      if (y0 == null) return; dy = e.touches[0].clientY - y0;
      if (dy > 8) { drag = true; panel.style.transition = 'none'; panel.style.transform = 'translate3d(0,' + dy + 'px,0)'; if (e.cancelable) e.preventDefault(); }
    }, { passive: false });
    panel.addEventListener('touchend', function () {
      if (!drag) { y0 = null; return; }
      panel.style.transition = ''; var fast = dy / Math.max(1, Date.now() - t0) > 0.6;
      if (dy > 110 || fast) { closeSheet(); } else { panel.style.transform = ''; }
      y0 = null; drag = false;
    });
    return s;
  }
  function closeSheet(now) {
    var s = sheetOpen; if (!s) return; sheetOpen = null;
    var done = function () { s.wrap.remove(); if (s.prev && s.prev.focus && document.body.contains(s.prev)) s.prev.focus({ preventScroll: true }); if (s.onClose) s.onClose(); };
    if (now || reduce) { done(); return; }
    s.wrap.classList.remove('in'); s.wrap.classList.add('out'); setTimeout(done, 220);
  }

  // ---------- undo toast (replaces "are you sure" for small deletions) ----------
  var undoEl, undoT;
  function undoToast(msg, undo) {
    if (!undoEl) { undoEl = h('div', { id: 'undo', role: 'status' }); document.body.appendChild(undoEl); }
    undoEl.textContent = '';
    var btn = h('button', { class: 'undo-btn', text: 'Undo', onclick: function () { clearTimeout(undoT); undoEl.classList.remove('show'); haptic(); undo(); } });
    undoEl.appendChild(h('span', { text: msg })); undoEl.appendChild(btn);
    undoEl.classList.add('show'); clearTimeout(undoT);
    undoT = setTimeout(function () { undoEl.classList.remove('show'); }, 7000);
  }

  // ---------- command menu ----------
  function commands() {
    var list = [];
    TABS.forEach(function (t, i) { list.push({ label: 'Go to ' + LABELS[t], key: String(i + 1), run: function () { UI_.go(t); } }); });
    list.push({ label: 'Add a thing for today', key: 'N', run: function () {
      UI_.go('today'); setTimeout(function () { var i = document.querySelector('#view input[placeholder*="matters"], #view input[placeholder*="Another thing"]'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } }, 320); } });
    list.push({ label: 'Log 20 minutes of Japanese', run: function () {
      var d = Store.day(Store.dateKey()); d.jpMinutes = (d.jpMinutes || 0) + 20; UI_.persist(); UI_.rerender(); UI_.toast('Japanese today: ' + d.jpMinutes + ' min'); } });
    list.push({ label: 'Sync now', key: 'S', run: function () {
      if (!Sync.cfg().connected) { UI_.toast('Sync is not connected. Settings has the steps.'); return; }
      UI_.toast('Syncing...'); Sync.run({ manual: true }).then(function (r) { UI_.toast(r.changed ? 'Synced. Updated from your other device.' : 'Synced.'); UI_.rerender(); }).catch(function (e) { UI_.toast(e.message); }); } });
    list.push({ label: 'Check for a new app version', run: function () {
      UI_.toast('Checking...'); (navigator.serviceWorker ? navigator.serviceWorker.getRegistration() : Promise.resolve()).then(function (r) { return r && r.update(); }).then(function () { UI_.toast('Version ' + self.APP_VERSION + '. If a newer one exists it will install and reload by itself.'); }); } });
    list.push({ label: 'Keyboard shortcuts', key: '?', run: function () { setTimeout(shortcutsSheet, 60); } });
    return list;
  }
  function paletteSheet() {
    var input = h('input', { type: 'text', class: 'pal-in', placeholder: 'Type a command', 'aria-label': 'Command', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go' });
    var ul = h('div', { class: 'pal-list sheet-scroll', role: 'listbox' });
    var cmds = commands(), shown = [], sel = 0;
    function draw() {
      var q = input.value.trim().toLowerCase();
      shown = cmds.filter(function (c) { return !q || c.label.toLowerCase().indexOf(q) >= 0; });
      sel = Math.min(sel, Math.max(0, shown.length - 1)); ul.textContent = '';
      if (!shown.length) ul.appendChild(h('p', { class: 'placeholder', text: 'Nothing matches.' }));
      shown.forEach(function (c, i) {
        var row = h('button', { class: 'pal-row' + (i === sel ? ' on' : ''), role: 'option', 'aria-selected': i === sel ? 'true' : 'false', onclick: function () { choose(c); } },
          [h('span', { text: c.label }), c.key ? h('kbd', { text: c.key }) : ''].filter(Boolean));
        ul.appendChild(row);
      });
      var on = ul.querySelector('.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
    }
    function choose(c) { haptic(); closeSheet(); setTimeout(c.run, 0); }
    input.addEventListener('input', function () { sel = 0; draw(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { sel = Math.min(shown.length - 1, sel + 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
      else if (e.key === 'Enter' && shown[sel]) { choose(shown[sel]); e.preventDefault(); }
    });
    var box = h('div', {}, [input, ul]); draw();
    openSheet('Quick actions', box); setTimeout(function () { input.focus(); }, 30);
  }
  function shortcutsSheet() {
    var rows = [
      [MOD + ' + K  or  /', 'Open the command menu'], ['\u2190  \u2192', 'Previous or next section'], ['1 to 5', 'Jump to Today, Train, Progress, Plan, Settings'],
      ['N', 'Add a thing for today'], ['S', 'Sync now'], ['?', 'Show this list'], ['Esc', 'Close a menu'], ['Swipe right', 'Go back (phone)']];
    var box = h('div', { class: 'sheet-scroll' }, [h('h2', { text: 'Keyboard shortcuts' })].concat(rows.map(function (r) {
      return h('div', { class: 'sc-row' }, [h('kbd', { text: r[0] }), h('span', { text: r[1] })]); })).concat([h('p', { class: 'muted', text: 'Shortcuts are off while you are typing in a field.' })]));
    openSheet('Keyboard shortcuts', box);
  }

  // ---------- keyboard ----------
  function typing(el) {
    if (!el) return false; var t = el.tagName;
    if (t === 'TEXTAREA' || t === 'SELECT' || el.isContentEditable) return true;
    if (t === 'INPUT') return ['checkbox', 'button', 'submit', 'radio'].indexOf(el.type) < 0;
    return false;
  }
  function tabIndex() { return TABS.indexOf(UI_.currentTab ? UI_.currentTab() : 'today'); }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && sheetOpen) { closeSheet(); e.preventDefault(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); if (sheetOpen) closeSheet(); else paletteSheet(); return; }
    if (sheetOpen || typing(document.activeElement) || e.ctrlKey || e.metaKey || e.altKey) return;
    var i = tabIndex();
    if (e.key === 'ArrowRight' && i < TABS.length - 1) { UI_.go(TABS[i + 1]); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' && i > 0) { UI_.go(TABS[i - 1]); e.preventDefault(); }
    else if (/^[1-5]$/.test(e.key)) { UI_.go(TABS[+e.key - 1]); }
    else if (e.key === '/') { e.preventDefault(); paletteSheet(); }
    else if (e.key === '?') { shortcutsSheet(); }
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); commands().filter(function (c) { return c.key === 'N'; })[0].run(); }
    else if (e.key === 's' || e.key === 'S') { commands().filter(function (c) { return c.key === 'S'; })[0].run(); }
  });

  // ---------- swipe right anywhere = back (phone) ----------
  var sx, sy, st, sTarget;
  document.addEventListener('touchstart', function (e) { if (e.touches.length !== 1) { sx = null; return; } sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now(); sTarget = e.target; }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (sx == null || sheetOpen) return;
    var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy; sx = null;
    if (dx < 90 || Math.abs(dy) > 50 || Date.now() - st > 600) return;
    for (var n = sTarget; n && n !== document.body; n = n.parentElement) {
      if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' || n.tagName === 'SELECT') return;
      if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return;
    }
    if (UI_.canBack && UI_.canBack()) { haptic(); history.back(); }
  }, { passive: true });

  // light tap on buttons and checkboxes
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('button'); if (b && !b.classList.contains('undo-btn')) haptic(); }, true);
  document.addEventListener('change', function (e) { if (e.target && e.target.type === 'checkbox' && !e.target.hasAttribute('switch')) haptic(); }, true);

  // floating quick-actions button (phones)
  function initFab() {
    var fab = h('button', { id: 'fab', 'aria-label': 'Quick actions', title: 'Quick actions (' + MOD + '+K)', onclick: paletteSheet }, [document.createTextNode('\u2318')]);
    var side = h('button', { id: 'sidecmd', onclick: paletteSheet }, [h('span', { text: 'Quick actions' }), h('kbd', { text: MOD + ' K' })]);
    document.body.appendChild(fab); bar.appendChild(side);
  }

  initBar(); initFab();
  return { haptic: haptic, pageAnim: pageAnim, placeGlide: placeGlide, undoToast: undoToast, openSheet: openSheet, closeSheet: closeSheet, palette: paletteSheet, sheetIsOpen: function () { return !!sheetOpen; } };
})();
