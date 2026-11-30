// Spaceablers — floor plan reader page: load a plan, read it with AI, edit, check, export.
(function () {
  'use strict';
  var S = window.STRUCT, $ = function (id) { return document.getElementById(id); };
  var MAX_SIDE = 2576, MAX_B64 = 3900000, SQFT = 10.7639;
  var file = null, pdf = null, notes = [], three = null, threeOn = false, measuredPx = 0, edited = false, t3 = 0;

  var ed = window.STRUCT_EDITOR($('stage'), {
    change: function (m, rooms, canUndo, canRedo) { edited = edited || canUndo; refresh(m, rooms, canUndo, canRedo); },
    select: function (sel, m, rooms) { showSel(sel, m, rooms); },
    measured: function (px) { measuredPx = px; $('calForm').hidden = false; $('calLen').value = ''; $('calLen').focus(); },
    say: say,
    tool: function (t) { pressTool(t); }
  });

  // ---- 1. load a file into a canvas (white background, at most 2576 px on the long side)
  $('file').addEventListener('change', function () { if (this.files[0]) open(this.files[0]); });
  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (n) { drop.addEventListener(n, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (n) { drop.addEventListener(n, function () { drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { e.preventDefault(); var f = e.dataTransfer.files[0]; if (f) open(f); });

  function open(f) {
    if (edited && !confirm('Load a new plan? Your corrections to this one will be lost.')) return;
    file = f; pdf = null; $('pageWrap').hidden = true; info('Loading ' + f.name + '…');
    if (f.size > 40e6) return info('That file is over 40 MB. Export a single page or a smaller image.', true);
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return openPdf(f);
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return info('Use a PDF, PNG, JPEG or WebP file.', true);
    var url = URL.createObjectURL(f), im = new Image();
    im.onload = function () {
      var s = Math.min(1, MAX_SIDE / Math.max(im.naturalWidth, im.naturalHeight));
      var c = canvasOf(Math.round(im.naturalWidth * s), Math.round(im.naturalHeight * s));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      ready(c, f.name + ' · ' + im.naturalWidth + ' × ' + im.naturalHeight + ' px' + (s < 1 ? ', reduced to ' + c.width + ' × ' + c.height : ''));
    };
    im.onerror = function () { info('That image could not be opened.', true); };
    im.src = url;
  }
  function canvasOf(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); return c; }
  function openPdf(f) {
    import(new URL('js/vendor/pdfjs/pdf.min.mjs', location.href).href).then(function (lib) {
      lib.GlobalWorkerOptions.workerSrc = new URL('js/vendor/pdfjs/pdf.worker.min.mjs', location.href).href;
      // wasmUrl: image decoders for scanned PDFs; without WebAssembly they fall back to plain JS
      return f.arrayBuffer().then(function (buf) { return lib.getDocument({ data: buf, wasmUrl: new URL('js/vendor/pdfjs/wasm/', location.href).href }).promise; });
    }).then(function (doc) {
      pdf = doc;
      var sel = $('page'); sel.innerHTML = '';
      for (var i = 1; i <= doc.numPages; i++) sel.insertAdjacentHTML('beforeend', '<option value="' + i + '">Page ' + i + ' of ' + doc.numPages + '</option>');
      $('pageWrap').hidden = doc.numPages < 2;
      renderPage(1);
    }).catch(function (e) { console.error(e); info('That PDF could not be opened' + (/password/i.test(e && e.message) ? ' (it is password protected).' : '.'), true); });
  }
  $('page').addEventListener('change', function () { if (!edited || confirm('Switch page? Your corrections to this page will be lost.')) renderPage(+this.value); });
  function renderPage(n) {
    info('Rendering page ' + n + '…');
    pdf.getPage(n).then(function (pg) {
      var v1 = pg.getViewport({ scale: 1 }), s = MAX_SIDE / Math.max(v1.width, v1.height), vp = pg.getViewport({ scale: s });
      var c = canvasOf(Math.floor(vp.width), Math.floor(vp.height));
      return pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.then(function () {
        ready(c, file.name + ' · page ' + n + (pdf.numPages > 1 ? ' of ' + pdf.numPages : '') + ' · ' + c.width + ' × ' + c.height + ' px');
      });
    }).catch(function (e) { console.error(e); info('That page could not be drawn.', true); });
  }
  var work = null; // { canvas, url }
  function ready(c, msg) {
    work = { canvas: c, url: c.toDataURL('image/png') };
    edited = false; notes = [];
    $('emptyMsg').hidden = true; $('read').disabled = false; $('readOut').hidden = true;
    $('stated').value = ''; $('calForm').hidden = true;
    threeOn = false; $('three').hidden = true; $('show3d').textContent = 'Build 3D';
    info(msg);
    ed.load(S.empty({ w: c.width, h: c.height }), work.url);
  }
  function info(t, bad) { var el = $('fileInfo'); el.textContent = t; el.style.color = bad ? 'var(--bad)' : ''; }

  // ---- 2. read with AI
  // smallest encoding that fits the request limit: PNG suits line drawings, JPEG suits scans
  function encode(c) {
    var png = c.toDataURL('image/png').split(',')[1];
    var jpg = c.toDataURL('image/jpeg', 0.9).split(',')[1];
    if (png.length <= jpg.length * 1.15 && png.length <= MAX_B64) return { type: 'image/png', data: png };
    for (var q = 0.9; q >= 0.5; q -= 0.1) { var d = c.toDataURL('image/jpeg', q).split(',')[1]; if (d.length <= MAX_B64) return { type: 'image/jpeg', data: d }; }
    return null;
  }
  $('read').addEventListener('click', function () {
    if (!work) return;
    if (edited && !confirm('Reading again replaces your corrections. Continue?')) return;
    var enc = encode(work.canvas), btn = this, out = $('readOut');
    if (!enc) return show('This image is too detailed to send. Try a cleaner export of the plan.', true);
    btn.disabled = true; btn.classList.add('busy');
    var t0 = Date.now(), tick = setInterval(function () { show('Reading the plan… ' + Math.round((Date.now() - t0) / 1000) + ' s. Detailed plans take one to three minutes.'); }, 1000);
    show('Reading the plan…');
    var ctl = new AbortController(), kill = setTimeout(function () { ctl.abort(); }, 330000);
    var headers = { 'Content-Type': 'application/json' }; if ($('code').value) headers['x-access-code'] = $('code').value;
    fetch('/api/read-plan', { method: 'POST', headers: headers, signal: ctl.signal, body: JSON.stringify({ image: enc.data, type: enc.type, width: work.canvas.width, height: work.canvas.height }) })
      .then(function (r) { return r.json().catch(function () { return { error: 'The server sent an unreadable reply (HTTP ' + r.status + ').' }; }); })
      .then(function (res) {
        if (res.needCode) $('codeWrap').hidden = false;
        if (res.error) return show(res.error, true);
        var p = res.plan;
        if (!p.is_floor_plan) return show('This does not look like a readable floor plan. ' + (p.problem || ''), true);
        var r = S.fromAI(p, { w: work.canvas.width, h: work.canvas.height });
        notes = r.notes; edited = false;
        ed.load(r.model, work.url);
        $('stated').value = r.model.stated || '';
        var rooms = ed.rooms();
        show('Read ' + r.model.walls.length + ' wall segments, ' + r.model.openings.length + ' doors and windows, ' + r.model.columns.length + ' columns and ' + rooms.length + ' rooms in ' + Math.round((Date.now() - t0) / 1000) + ' s. Now compare it with the drawing and fix what is wrong.', false, true);
      })
      .catch(function (e) { show(e.name === 'AbortError' ? 'The reading took too long and was stopped. Try again, or crop the plan to one floor.' : 'Could not reach the server. Check your connection.', true); })
      .then(function () { clearInterval(tick); clearTimeout(kill); btn.disabled = false; btn.classList.remove('busy'); });
    function show(t, bad, ok) { out.hidden = false; out.textContent = t; out.className = 'ai-out' + (bad ? ' bad' : ok ? ' ok' : ''); }
  });

  // ---- 3. scale and stated area
  $('calForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var L = parseFloat($('calLen').value);
    if (!(L > 0) || !(measuredPx > 0)) return;
    ed.update(function (m) { m.scale = { mpp: L / measuredPx, source: 'measured' }; });
    $('calForm').hidden = true; ed.clearMeasure();
  });
  $('calCancel').addEventListener('click', function () { $('calForm').hidden = true; ed.clearMeasure(); });
  $('stated').addEventListener('change', function () { var v = parseFloat(this.value); ed.update(function (m) { m.stated = v > 0 ? v : 0; }); });

  // ---- toolbar
  function pressTool(t) { Array.prototype.forEach.call(document.querySelectorAll('[data-tool]'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-tool') === t); }); }
  $('toolbar').addEventListener('click', function (e) { var b = e.target.closest('[data-tool]'); if (!b) return; var t = b.getAttribute('data-tool'); ed.setTool(t); pressTool(t); $('stage').focus({ preventScroll: true }); });
  ed.setTool('select');
  $('undo').addEventListener('click', function () { ed.undo(); });
  $('redo').addEventListener('click', function () { ed.redo(); });
  $('fit').addEventListener('click', function () { ed.fit(); });
  $('opacity').addEventListener('input', function () { ed.setOpacity(this.value / 100); });
  var sayT = 0;
  function say(t) { var el = document.querySelector('.keys'), old = el.getAttribute('data-txt') || el.textContent; el.setAttribute('data-txt', old); el.textContent = t; el.style.color = 'var(--warn)'; clearTimeout(sayT); sayT = setTimeout(function () { el.textContent = old; el.style.color = ''; }, 2600); }

  // ---- selected item
  function showSel(sel, m, rooms) {
    var box = $('selBox'), body = $('selBody'), k = m && m.scale.mpp;
    if (!sel || !m) { box.hidden = true; return; }
    var find = function (list, id) { return list.filter(function (x) { return x.id === id; })[0]; };
    var len = function (px) { return k ? (px * k).toFixed(2) + ' m' : Math.round(px) + ' px'; };
    var unit = k ? 'm' : 'px', toU = function (px) { return k ? +(px * k).toFixed(3) : Math.round(px); }, fromU = function (v) { return k ? v / k : v; };
    var h = '';
    if (sel.type === 'wall') {
      var w = find(m.walls, sel.id); if (!w) { box.hidden = true; return; }
      h = '<div class="kv">Wall length<b>' + len(S.len(w)) + '</b></div>' +
        '<label>Thickness (' + unit + ')<input id="selT" type="number" min="0" step="any" value="' + toU(w.t) + '"></label>' +
        '<label class="chk"><input id="selExt" type="checkbox"' + (w.ext ? ' checked' : '') + '> Outer wall</label>';
    } else if (sel.type === 'op') {
      var o = find(m.openings, sel.id); if (!o) { box.hidden = true; return; }
      h = '<label>Type<select id="selKind">' + ['door', 'window', 'opening'].map(function (x) { return '<option' + (x === o.kind ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
        '<label>Width (' + unit + ')<input id="selW" type="number" min="0" step="any" value="' + toU(o.w) + '"></label>';
    } else if (sel.type === 'column') {
      var c = find(m.columns, sel.id); if (!c) { box.hidden = true; return; }
      h = '<div class="kv">Column<b>' + len(c.w) + ' × ' + len(c.h) + '</b></div>';
    } else if (sel.type === 'label') {
      var l = find(m.labels, sel.id); if (!l) { box.hidden = true; return; }
      h = '<label>Room name<input id="selName" maxlength="60" value="' + String(l.name).replace(/"/g, '&quot;') + '"></label>';
    } else if (sel.type === 'room') {
      var r = rooms[sel.i]; if (!r) { box.hidden = true; return; }
      h = '<div class="kv">Area<b>' + (k ? (r.area * k * k).toFixed(1) + ' m²' : '—') + '</b></div><label>Room name<input id="selNew" maxlength="60" placeholder="e.g. Meeting room"></label>';
    }
    if (sel.type !== 'room') h += '<button type="button" class="del" id="selDel">Delete</button>';
    body.innerHTML = h; box.hidden = false;
    var on = function (id, fn) { var el = $(id); if (el) el.addEventListener('change', fn); };
    on('selT', function () { var v = parseFloat(this.value); if (v > 0) ed.update(function (mm) { find(mm.walls, sel.id).t = fromU(v); }); });
    on('selExt', function () { var v = this.checked; ed.update(function (mm) { find(mm.walls, sel.id).ext = v; }); });
    on('selKind', function () { var v = this.value; ed.update(function (mm) { find(mm.openings, sel.id).kind = v; }); });
    on('selW', function () {
      var v = fromU(parseFloat(this.value)); if (!(v > 0)) return;
      ed.update(function (mm) { var op = find(mm.openings, sel.id), wl = find(mm.walls, op.wall), L = S.len(wl); op.w = Math.min(v, L); var hf = op.w / 2 / L; op.at = Math.min(1 - hf, Math.max(hf, op.at)); });
    });
    on('selName', function () { var v = this.value.trim(); if (v) ed.update(function (mm) { find(mm.labels, sel.id).name = v; }); });
    on('selNew', function () { var v = this.value.trim(), r = rooms[sel.i]; if (v && r) ed.update(function (mm) { var l = { id: S.nextId(mm, 'l'), name: v, x: r.cx, y: r.cy }; mm.labels.push(l); }); });
    var del = $('selDel'); if (del) del.addEventListener('click', function () { ed.deleteSel(); });
    if (sel.fresh && $('selName')) { $('selName').focus(); $('selName').select(); }
  }

  // ---- checks, rooms, scale text, 3D, downloads
  function refresh(m, rooms, canUndo, canRedo) {
    $('undo').disabled = !canUndo; $('redo').disabled = !canRedo;
    var k = m.scale.mpp;
    $('scaleTxt').innerHTML = !k ? 'No scale yet.' : '1 px = ' + (k * 1000).toFixed(1) + ' mm<small>' +
      (m.scale.source === 'measured' ? 'Set by your measurement.' : 'From ' + (m.scale.used === m.scale.of ? m.scale.used : m.scale.used + ' of ' + m.scale.of) + ' printed dimension' + (m.scale.of > 1 ? 's' : '') + (m.scale.conf === 'good' ? ', which agree.' : '. Check it with Measure.')) + '</small>';
    var warn = S.validate(m, rooms).concat(notes.map(function (n) { return ['low', 'AI note: ' + n]; }));
    $('checks').innerHTML = warn.length ? warn.map(function (w) { return '<li class="' + w[0] + '">' + esc(w[1]) + '</li>'; }).join('') : '<li class="low">No problems found. Still compare it with the drawing before you rely on it.</li>';
    var tot = rooms.reduce(function (s, r) { return s + r.area; }, 0);
    $('roomRows').innerHTML = rooms.length ? rooms.map(function (r) {
      var a = k ? r.area * k * k : 0;
      return '<tr><td>' + esc(r.name) + '</td><td class="num">' + (k ? a.toFixed(1) : '—') + '</td><td class="num">' + (k ? Math.round(a * SQFT).toLocaleString('en') : '—') + '</td></tr>';
    }).join('') : '<tr><td colspan="3" class="hint">No closed rooms yet.</td></tr>';
    $('totals').textContent = rooms.length ? rooms.length + ' rooms' + (k ? ' · ' + (tot * k * k).toFixed(1) + ' m² · ' + Math.round(tot * k * k * SQFT).toLocaleString('en') + ' sq ft' : '') : '';
    var can = !!(k && m.walls.length);
    $('show3d').disabled = !can; $('dlJson').disabled = !can; $('dlSvg').disabled = !can;
    if (threeOn && can) { clearTimeout(t3); t3 = setTimeout(build3d, 300); }
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function build3d() {
    var s = S.toMetres(ed.model()); if (!s) return;
    $('three').hidden = false;
    if (!three) three = window.STRUCT_3D($('three'));
    if (three) { three.build(s); threeOn = true; $('show3d').textContent = 'Rebuild 3D'; }
  }
  $('show3d').addEventListener('click', build3d);

  function base() { return (file ? file.name.replace(/\.[^.]+$/, '') : 'floor-plan').replace(/[^\w-]+/g, '-'); }
  function save(name, type, text) {
    var a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: type }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  $('dlJson').addEventListener('click', function () { var s = S.toMetres(ed.model()); if (s) save(base() + '-structure.json', 'application/json', JSON.stringify(s, null, 2)); });
  $('dlSvg').addEventListener('click', function () { var s = S.toMetres(ed.model()); if (s) save(base() + '-plan.svg', 'image/svg+xml', planSvg(s)); });

  // clean measured drawing in metres: rooms, walls with openings cut, room names and areas, a 1 m scale bar
  function planSvg(s) {
    var xs = [], ys = [];
    s.walls.forEach(function (w) { xs.push(w.a[0], w.b[0]); ys.push(w.a[1], w.b[1]); });
    var W = Math.max.apply(0, xs), H = Math.max.apply(0, ys), pad = 1, n = function (v) { return (Math.round(v * 1000) / 1000).toString(); }, o = [];
    o.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + [-pad, -pad, W + 2 * pad, H + 2 * pad + 1].map(n).join(' ') + '" width="' + n((W + 2 * pad) * 50) + '" height="' + n((H + 2 * pad + 1) * 50) + '">');
    o.push('<rect x="' + -pad + '" y="' + -pad + '" width="' + n(W + 2 * pad) + '" height="' + n(H + 2 * pad + 1) + '" fill="#fff"/>');
    s.rooms.forEach(function (r) { o.push('<path fill="#f1ece2" fill-rule="evenodd" d="' + [r.polygon].concat(r.holes).map(function (p) { return 'M' + p.map(function (q) { return n(q[0]) + ' ' + n(q[1]); }).join('L') + 'Z'; }).join('') + '"/>'); });
    var by = {}; s.openings.forEach(function (op) { (by[op.wall] = by[op.wall] || []).push(op); });
    s.walls.forEach(function (w) {
      o.push('<line x1="' + n(w.a[0]) + '" y1="' + n(w.a[1]) + '" x2="' + n(w.b[0]) + '" y2="' + n(w.b[1]) + '" stroke="#191c1e" stroke-width="' + n(Math.max(0.05, w.thickness)) + '" stroke-linecap="square"/>');
      var L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), ux = (w.b[0] - w.a[0]) / L, uy = (w.b[1] - w.a[1]) / L;
      (by[w.id] || []).forEach(function (op) {
        var x1 = op.centre[0] - ux * op.width / 2, y1 = op.centre[1] - uy * op.width / 2, x2 = op.centre[0] + ux * op.width / 2, y2 = op.centre[1] + uy * op.width / 2;
        o.push('<line x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) + '" stroke="#fff" stroke-width="' + n(w.thickness + 0.02) + '"/>');
        if (op.kind === 'window') o.push('<line x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) + '" stroke="#3b7fb6" stroke-width="0.03"/>');
        // hinge side and swing are not known from the reading, so a door is drawn as a marked gap
        if (op.kind === 'door') o.push('<line x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) + '" stroke="#2c7a4b" stroke-width="0.04"/>');
      });
    });
    s.columns.forEach(function (c) { o.push('<rect x="' + n(c.at[0]) + '" y="' + n(c.at[1]) + '" width="' + n(c.w) + '" height="' + n(c.d) + '" fill="#191c1e"/>'); });
    s.rooms.forEach(function (r) {
      var cx = 0, cy = 0; r.polygon.forEach(function (p) { cx += p[0]; cy += p[1]; }); cx /= r.polygon.length; cy /= r.polygon.length;
      o.push('<text x="' + n(cx) + '" y="' + n(cy) + '" font-family="Helvetica, Arial, sans-serif" font-size="0.3" text-anchor="middle" fill="#191c1e">' + esc(r.name) + '<tspan x="' + n(cx) + '" dy="0.38" font-size="0.24" fill="#586065">' + r.area.toFixed(1) + ' m²</tspan></text>');
    });
    o.push('<g font-family="Helvetica, Arial, sans-serif" font-size="0.22" fill="#191c1e"><rect x="0" y="' + n(H + 0.5) + '" width="1" height="0.08" fill="#191c1e"/><text x="1.1" y="' + n(H + 0.6) + '">1 m · total ' + s.totalArea.toFixed(1) + ' m² (to wall centrelines)</text></g>');
    o.push('</svg>');
    return o.join('');
  }

  window.addEventListener('beforeunload', function (e) { if (edited) { e.preventDefault(); e.returnValue = ''; } });
})();
