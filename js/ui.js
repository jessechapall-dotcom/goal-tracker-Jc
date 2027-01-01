/* ui.js - tiny DOM helpers shared by every screen, plus the screen registry. No framework. */
(function () {
  function h(tag, props, children) {
    var el = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v; // always textContent: never inject user text as HTML
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
      else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? '' : v);
    });
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }
  var UI = { h: h, screens: {}, rerender: function () {} };
  UI.toast = function (msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(UI.toast._t); UI.toast._t = setTimeout(function () { t.classList.remove('show'); }, 3600);
  };
  UI.persist = function () { Store.save(); };
  UI.card = function (children, cls) { return h('div', { class: 'card ' + (cls || '') }, children); };
  // type: text | number | date | time | select (opts = [[value,label]]) | days (comma list of weekday numbers, Sun=0)
  UI.field = function (label, obj, key, type, ph, opts) {
    var input;
    if (type === 'select') {
      input = h('select', {}, (opts || []).map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
      input.value = obj[key] == null ? '' : obj[key];
      input.addEventListener('change', function () { obj[key] = input.value; UI.persist(); });
    } else if (type === 'days') {
      input = h('input', { type: 'text', value: (obj[key] || []).join(','), placeholder: ph || '1,3,5 (Sun=0)' });
      input.addEventListener('input', function () { obj[key] = input.value.split(',').map(function (x) { return parseInt(x, 10); }).filter(function (n) { return n >= 0 && n <= 6; }); UI.persist(); });
    } else {
      input = h('input', { type: type || 'text', value: obj[key] == null ? '' : obj[key], placeholder: ph || '' });
      input.addEventListener('input', function () { obj[key] = type === 'number' ? (input.value === '' ? '' : +input.value) : input.value; UI.persist(); });
    }
    return h('div', {}, [h('label', { text: label }), input]);
  };
  UI.area = function (label, obj, key, ph) {
    var ta = h('textarea', { placeholder: ph || '' });
    ta.value = obj[key] || '';
    ta.addEventListener('input', function () { obj[key] = ta.value; UI.persist(); });
    return h('div', {}, [h('label', { text: label }), ta]);
  };
  // Row-per-item editor: fields = [{key,label,type,ph,grow}], makeNew() returns a blank item.
  UI.listEditor = function (list, fields, makeNew, addLabel, onChange) {
    var box = h('div');
    function draw() {
      box.textContent = '';
      list.forEach(function (item) {
        var row = h('div', { class: 'item' });
        fields.forEach(function (f) { row.appendChild(UI.field(f.label, item, f.key, f.type, f.ph, f.opts)); });
        row.appendChild(h('button', { class: 'small danger', text: 'Remove', onclick: function () {
          var i = list.indexOf(item); if (i >= 0) list.splice(i, 1); UI.persist(); if (onChange) onChange(); draw();
          if (i >= 0 && window.Polish) Polish.undoToast('Removed', function () { list.splice(Math.min(i, list.length), 0, item); UI.persist(); if (onChange) onChange(); draw(); }); } }));
        box.appendChild(row);
      });
      box.appendChild(h('button', { class: 'primary', style: 'margin-top:10px', text: addLabel || 'Add', onclick: function () {
        list.push(makeNew()); UI.persist(); if (onChange) onChange(); draw(); } }));
    }
    draw(); return box;
  };
  // Small SVG line chart. points = [{x: number, y: number}], opts = {lines:[{y:n,label}], color}
  UI.lineChart = function (points, opts) {
    opts = opts || {};
    var W = 320, H = 130, P = 22, ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'chart');
    function el(n, a) { var e = document.createElementNS(ns, n); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); svg.appendChild(e); return e; }
    if (!points.length) { var t = el('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'ct' }); t.textContent = 'No data yet'; return svg; }
    var ys = points.map(function (p) { return p.y; }).concat((opts.lines || []).map(function (l) { return l.y; }));
    var lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys); if (hi === lo) { hi += 1; lo -= 1; }
    var xs = points.map(function (p) { return p.x; }), x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs); if (x1 === x0) x1 += 1;
    function X(x) { return P + (x - x0) / (x1 - x0) * (W - 2 * P); }
    function Y(y) { return H - P - (y - lo) / (hi - lo) * (H - 2 * P); }
    (opts.lines || []).forEach(function (l) {
      el('line', { x1: P, x2: W - P, y1: Y(l.y), y2: Y(l.y), class: 'cg' });
      var tx = el('text', { x: W - P, y: Y(l.y) - 3, 'text-anchor': 'end', class: 'ct' }); tx.textContent = l.label;
    });
    el('polyline', { points: points.map(function (p) { return X(p.x) + ',' + Y(p.y); }).join(' '), class: 'cl', fill: 'none' });
    points.forEach(function (p) { el('circle', { cx: X(p.x), cy: Y(p.y), r: 3.5, class: 'cd' }); });
    var a = el('text', { x: P, y: H - 5, class: 'ct' }); a.textContent = String(lo.toFixed ? +lo.toFixed(1) : lo);
    var b = el('text', { x: P, y: 12, class: 'ct' }); b.textContent = String(+hi.toFixed(1));
    return svg;
  };
  window.UI = UI;
})();
