// Spaceablers — allocation engine: brief -> room program -> zoned layout -> walls, doors.
// Coordinates in metres. x runs along the width, y along the depth.
// y = 0 is the back wall, y = D is the front wall where the entrance sits.
// Zones: back rows (private rooms, one row or two with a corridor), a front
// column beside the entrance (reception, foyer, small rooms), and the main
// open space filling the rest of the front.
(function (g) {
  'use strict';
  var DATA = g.SPACE_DATA, CORR = 1.5, MAX_ROW = 5.5, MIN_ROW = 3.0, MIN_FRONT = 4.0;

  function R(name, kind, area, o) {
    var r = { name: name, kind: kind, area: area };
    for (var k in o || {}) r[k] = o[k];
    return r;
  }
  function sum(list) { return list.reduce(function (s, r) { return s + r.area; }, 0); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function numbered(n, base, i) { return n > 1 ? base + ' ' + (i + 1) : base; }

  // ---- 1. Program. col lists rooms bottom (entrance) to top. opt rooms may be dropped to fit.
  function program(type, n, A) {
    var p = { main: null, col: [], back: [] }, i, c;
    if (type === 'office') {
      p.main = R('Open workspace', 'workspace', 0, { min: 4.8 * n + 8 });
      p.col.push(R('Reception & waiting', 'reception', Math.max(9, 6 + 0.3 * n), { open: true }));
      c = Math.max(1, Math.round(n / 12));
      for (i = 0; i < c; i++) p.back.push(R(numbered(c, 'Manager office', i), 'office', 11, { opt: i > 0 }));
      if (n >= 4) {
        var seats = Math.min(12, Math.max(4, Math.ceil(n / 4)));
        c = Math.max(1, Math.round(n / 20));
        for (i = 0; i < c; i++) p.back.push(R(numbered(c, 'Meeting room', i), 'meeting', 6 + 2 * seats, { opt: i > 0 }));
      }
      p.back.push(R('Pantry', 'pantry', Math.max(7, 4 + 0.25 * n)));
      if (n <= 25) { c = n <= 10 ? 1 : 2; for (i = 0; i < c; i++) p.back.push(R(numbered(c, 'WC', i), 'wc', 3.5)); }
      else { p.back.push(R('Male WC', 'wc', 4 + 0.1 * n, { multi: true })); p.back.push(R('Female WC', 'wc', 4 + 0.1 * n, { multi: true })); }
      p.back.push(R('Store / IT', 'store', Math.max(4, 3 + 0.1 * n), { opt: true }));
    } else if (type === 'retail') {
      p.main = R('Sales floor', 'sales', 0, { min: 20 });
      if (n > 0) p.back.push(R('Fitting rooms', 'fitting', 2.2 * n + 1.5, { count: n }));
      p.back.push(R('Stockroom', 'store', Math.max(6, 0.12 * A)));
      p.back.push(R('Staff room', 'staff', 7, { opt: true }));
      p.back.push(R('Staff WC', 'wc', 3.5));
    } else if (type === 'cafe') {
      p.main = R('Dining', 'dining', 0, { min: 1.3 * n });
      // left to right; the open counter sits last so it always faces the dining room
      if (n <= 50) { p.back.push(R('Guest WC 1', 'wc', 3.5)); p.back.push(R('Guest WC 2', 'wc', 3.5)); }
      else { p.back.push(R('Male WC', 'wc', 4 + 0.05 * n, { multi: true })); p.back.push(R('Female WC', 'wc', 4 + 0.05 * n, { multi: true })); }
      p.back.push(R('Staff room', 'staff', 6, { opt: true }));
      p.back.push(R('Dry & cold store', 'store', Math.max(5, 0.1 * n)));
      p.back.push(R('Kitchen', 'kitchen', Math.max(14, 0.5 * n)));
      p.back.push(R('Service counter', 'counter', 10 + 0.08 * n, { open: true }));
    } else if (type === 'clinic') {
      p.main = R('Waiting lounge', 'waiting', 0, { min: 8 + 2 * n });
      p.col.push(R('Reception', 'reception', 8 + n, { open: true }));
      p.col.push(R('Accessible WC', 'wc', 4.5));
      p.col.push(R('WC', 'wc', 3.5, { opt: true }));
      for (i = 0; i < n; i++) p.back.push(R(numbered(n, 'Consult room', i), 'consult', 12));
      if (n >= 2) p.back.push(R('Procedure room', 'procedure', 16, { opt: true }));
      p.back.push(R('Doctor office', 'office', 10, { opt: true }));
      p.back.push(R('Sterilisation', 'steril', 7));
      p.back.push(R('Staff room', 'staff', 8, { opt: true }));
    } else if (type === 'salon') {
      p.main = R('Salon floor', 'salon', 0, { min: 4.5 * n + 6 });
      p.col.push(R('Reception & retail', 'reception', 6 + 0.3 * n, { open: true }));
      p.back.push(R('WC', 'wc', 3.5));
      if (n > 12) p.back.push(R('Accessible WC', 'wc', 4.5));
      p.back.push(R('Laundry & store', 'laundry', 4 + 0.15 * n));
      p.back.push(R('Staff room', 'staff', 6, { opt: true }));
      c = n >= 6 ? Math.max(1, Math.round(n / 6)) : 0;
      for (i = 0; i < c; i++) p.back.push(R(numbered(c, 'Treatment room', i), 'treat', 9, { opt: true }));
      p.back.push(R('Wash area', 'wash', 3 + 2.2 * Math.ceil(n / 3), { open: true, count: Math.ceil(n / 3) }));
    } else if (type === 'gym') {
      p.main = R('Training floor', 'gymfloor', 0, { min: 4.6 * n + 10 });
      p.col.push(R('Reception', 'reception', 6 + 0.05 * n, { open: true }));
      p.back.push(R('Male changing', 'changing', 6 + 0.25 * n));
      p.back.push(R('Female changing', 'changing', 6 + 0.25 * n));
      p.back.push(R('Accessible WC', 'wc', 4.5));
      p.back.push(R('Equipment store', 'store', Math.max(5, 0.05 * n)));
      p.back.push(R('Trainer office', 'office', 9, { opt: true }));
      if (n >= 20) p.back.push(R('Group studio', 'studio', 30 + 0.3 * n, { opt: true }));
    } else if (type === 'pharmacy') {
      p.main = R('Retail floor', 'pharmfloor', 0, { min: 16 });
      p.back.push(R('Staff WC', 'wc', 3.5));
      p.back.push(R('Store', 'store', 4 + n));
      p.back.push(R('Consultation room', 'counsel', 6.5));
      p.back.push(R('Dispensary', 'dispense', 6 + 3 * n, { open: true, count: n }));
    } else if (type === 'apartment') {
      p.main = R('Living & dining', 'living', 0, { min: 18 + 4 * n });
      p.col.push(R('Entrance foyer', 'foyer', 4.5, { open: true }));
      p.col.push(R('Guest WC', 'wc', 2.6, { opt: n < 2 }));
      p.col.push(R('Kitchen', 'kitchen_res', 9 + 1.5 * n, { open: true, washer: true }));
      p.back.push(R('Master bedroom', 'bed_master', 15));
      p.back.push(R('Ensuite', 'ensuite', 5, { ensuite: true }));
      for (i = 2; i <= n; i++) p.back.push(R('Bedroom ' + i, 'bed', 12));
      if (n >= 2) p.back.push(R('Bathroom', 'bath', 4.5));
    } else { // villa
      p.main = R('Family living', 'living', 0, { min: 30 + 4 * n });
      p.col.push(R('Entrance foyer', 'foyer', 8, { open: true }));
      p.col.push(R('Guest WC', 'wc', 3));
      p.col.push(R('Majlis', 'majlis', 24));
      p.back.push(R('Master bedroom', 'bed_master', 20));
      p.back.push(R('Master ensuite', 'ensuite', 7, { ensuite: true }));
      for (i = 2; i <= n; i++) {
        p.back.push(R('Bedroom ' + i, 'bed', 15));
        p.back.push(R('Bathroom ' + i, 'ensuite', 5, { ensuite: true }));
      }
      p.back.push(R('Kitchen', 'kitchen_res', 14));
      p.back.push(R('Laundry', 'laundry', 5));
      p.back.push(R("Maid's room", 'maid', 8, { opt: true }));
      p.back.push(R("Maid's WC", 'wc', 3, { ensuite: true }));
    }
    return p;
  }
  // Remove the last optional room (and its ensuite). Returns the dropped name or null.
  function dropOne(p) {
    var lists = [p.back, p.col];
    for (var l = 0; l < 2; l++) {
      var L = lists[l];
      for (var i = L.length - 1; i >= 0; i--) if (L[i].opt) {
        var k = 1;
        while (L[i + k] && L[i + k].ensuite) k++;
        // name the room and any ensuite dropped with it, e.g. "Maid's room and Maid's WC"
        return L.splice(i, k).map(function (r) { return r.name; }).join(' and ');
      }
    }
    return null;
  }

  var MIN_W = { wc: 1.5, ensuite: 1.8, bath: 1.8, laundry: 1.6, store: 1.6, foyer: 1.5, steril: 2.0, meeting: 2.8, bed_master: 3.2, bed: 2.8, maid: 2.4, counsel: 2.2 };
  function minW(r) {
    if (r.kind === 'fitting') return Math.max(2.4, 1.05 * r.count + 0.3);
    if (r.kind === 'wash') return Math.max(2.4, 0.8 * r.count + 0.6);
    if (r.kind === 'dispense') return Math.max(2.4, 1.2 * r.count + 0.6);
    return r.multi ? 2.4 : (MIN_W[r.kind] || 2.4);
  }

  // ---- 2. Layout helpers
  // Length a strip of rooms needs at depth d (never under each minimum width), big rooms scaled by k.
  function need(list, d, k) { return list.reduce(function (s, r) { return s + Math.max(minW(r), k * r.area / d); }, 0); }
  // Smallest depth in [lo, MAX_ROW] at which the strip fits its length, or null.
  function rowDepth(list, len, lo) {
    if (need(list, MAX_ROW, 1) > len) return null;
    if (need(list, lo, 1) <= len) return lo;
    var a = lo, b = MAX_ROW;
    for (var i = 0; i < 40; i++) { var m = (a + b) / 2; if (need(list, m, 1) > len) a = m; else b = m; }
    return b;
  }
  // Split a strip of length len, depth d among rooms. Returns lengths.
  function split(list, len, d) {
    var k = 1;
    if (need(list, d, 1) > len) {
      var a = 0, b = 1;
      for (var i = 0; i < 40; i++) { var m = (a + b) / 2; if (need(list, d, m) > len) b = m; else a = m; }
      k = a;
    }
    var ws = list.map(function (r) { return Math.max(minW(r), k * r.area / d); });
    var tot = ws.reduce(function (s, w) { return s + w; }, 0), big = sum(list);
    if (tot < len) ws = ws.map(function (w, i) { return w + (len - tot) * list[i].area / big; });
    else if (tot > len) ws = ws.map(function (w) { return w * len / tot; });
    return ws;
  }
  function fillRow(list, x0, x1, y0, y1, row) {
    var ws = split(list, x1 - x0, y1 - y0), x = x0;
    list.forEach(function (r, i) {
      var w = i === list.length - 1 ? x1 - x : ws[i];
      r.x = x; r.y = y0; r.w = w; r.h = y1 - y0; r.row = row; r.side = 'S'; x += w;
    });
  }

  // ---- 3. Layout for one program. Mutates room objects.
  function layout(p, W, D, T) {
    var backSum = sum(p.back), colSum = sum(p.col), squeezed = false;
    var lo = clamp(backSum / W, MIN_ROW, MAX_ROW), dRow = rowDepth(p.back, W, lo), two = dRow === null;
    var idx = 0, rowA = p.back, rowB = [];
    if (two) {
      var target = backSum * W / (2 * W - CORR), acc = 0;
      while (idx < p.back.length && acc + p.back[idx].area / 2 < target) acc += p.back[idx++].area;
      while (idx < p.back.length && p.back[idx].ensuite) idx++;
      var ok2 = idx > 0 && idx < p.back.length;
      if (ok2) {
        var A2 = p.back.slice(0, idx), B2 = p.back.slice(idx), lo2 = clamp(backSum / (2 * W - CORR), MIN_ROW, MAX_ROW);
        var da = rowDepth(A2, W, lo2), db = rowDepth(B2, W - CORR, lo2), d2 = da === null || db === null ? MAX_ROW : Math.max(da, db);
        if (2 * d2 + CORR <= D - MIN_FRONT) { rowA = A2; rowB = B2; dRow = d2; if (da === null || db === null) squeezed = true; }
        else ok2 = false;
      }
      if (!ok2) { two = false; dRow = Math.min(MAX_ROW, D - MIN_FRONT); squeezed = true; }
    }
    var dB = two ? 2 * dRow + CORR : dRow;
    if (D - dB < MIN_FRONT) { dRow = D - MIN_FRONT; dB = dRow; squeezed = true; }
    if (dRow < 2.4) return { error: 'At ' + D + ' m deep the back rooms would be under 2.4 m deep. Make the space deeper or lower ' + T.cap.toLowerCase() + '.' };

    var dF = D - dB, cw = colSum ? clamp(colSum / dF, 2.4, Math.min(6, W * 0.35)) : 0, mainW = W - cw;
    if (mainW < 3) return { error: 'The space is too narrow for this brief. Make it wider.' };
    var dA = two ? dRow : dB;
    fillRow(rowA, 0, W, 0, dA, 'A');
    if (two) fillRow(rowB, CORR, W, dA + CORR, dB, 'B');
    if (cw) {
      var hs = split(p.col, dF, cw), y = D;
      p.col.forEach(function (r, i) {
        var h = i === p.col.length - 1 ? y - dB : hs[i];
        r.x = mainW; r.w = cw; r.h = h; r.y = y - h; r.side = 'W'; r.row = 'C'; y -= h;
      });
      if (need(p.col, cw, 0) > dF + 0.01) squeezed = true; // minimum heights cannot all be met
    }
    var m = p.main; m.x = 0; m.y = dB; m.w = mainW; m.h = dF; m.side = 'S'; m.row = 'M';
    var sliver = rowA.concat(rowB).some(function (r) { return r.w < 1.2; }) || p.col.some(function (r) { return r.h < 1.2; });
    if (sliver) return { error: 'This brief is too big for the floor: some rooms would be under 1.2 m wide.' };
    return { two: two, rowA: rowA, rowB: rowB, dA: dA, dB: dB, cw: cw, mainW: mainW, squeezed: squeezed, mainShort: mainW * dF < m.min * 0.95 };
  }

  // ---- 4. Plan: try the full program, drop optional rooms while it does not fit
  function plan(inp) {
    var T = DATA.TYPES[inp.type];
    if (!T) return { error: 'Choose a space type.' };
    if (!T.rate[inp.tier]) return { error: 'Choose a finish tier: standard, premium or luxury.' };
    var W = +inp.w, D = +inp.d, n = Math.round(+inp.cap), warn = [];
    if (!(W >= 6 && W <= 60 && D >= 6 && D <= 40)) return { error: 'Width must be 6–60 m and depth 6–40 m.' };
    if (!(n >= T.capMin && n <= T.capMax)) return { error: T.cap + ' must be between ' + T.capMin + ' and ' + T.capMax + '.' };
    var A = W * D, best = -1, firstErr = null;
    for (var drops = 0; drops < 8; drops++) {
      var tp = program(inp.type, n, A), gone = 0;
      while (gone < drops && dropOne(tp)) gone++;
      if (gone < drops) break;
      var t = layout(tp, W, D, T);
      if (t.error) { firstErr = firstErr || t.error; continue; }
      best = drops;
      if (!t.squeezed && !t.mainShort) break;
    }
    if (best < 0) {
      var full = program(inp.type, n, A), needA = sum(full.back) + sum(full.col) + full.main.min;
      return { error: firstErr + (needA > A ? ' This brief needs roughly ' + Math.ceil(needA / 5) * 5 + ' m² (you have ' + Math.round(A) + ' m²).' : '') };
    }
    var p = program(inp.type, n, A), dropped = [];
    for (var i = 0; i < best; i++) dropped.push(dropOne(p));
    var L = layout(p, W, D, T), dF = D - L.dB, m = p.main, two = L.two, rowA = L.rowA, rowB = L.rowB, dA = L.dA, dB = L.dB, cw = L.cw, mainW = L.mainW;
    if (dropped.length) warn.push(['mid', 'Left out to fit this floor: ' + dropped.join(', ') + '. Add area to bring them back.']);
    if (L.squeezed) warn.push(['high', 'The brief needs more rooms than this floor holds comfortably, so some rooms are smaller than their targets. Add floor area or lower ' + T.cap.toLowerCase() + '.']);

    var rooms = [m].concat(p.col, rowA, rowB);
    rooms.forEach(function (r, i) {
      r.id = 'r' + i; r.cat = DATA.CAT[r.kind]; r.target = r.area || r.min || 0; r.area = r.w * r.h;
      var mw = r.row === 'M' ? 3 : minW(r), span = r.row === 'C' ? r.h : r.row === 'M' ? Math.min(r.w, r.h) : r.w;
      if (span < mw - 0.01) warn.push(['mid', r.name + ' is only ' + span.toFixed(1) + ' m wide (aim for ' + mw + ' m or more).']);
      if (r.target && r.row !== 'M' && r.area < r.target * 0.8) warn.push(['mid', r.name + ' is ' + r.area.toFixed(1) + ' m², under its ' + r.target.toFixed(1) + ' m² target.']);
    });
    if (m.area < m.min) warn.push(['high', m.name + ' is ' + m.area.toFixed(0) + ' m²; this brief needs about ' + m.min.toFixed(0) + ' m².']);

    // ---- 5. Walls and openings
    var walls = [], doors = [];
    function wall(x1, y1, x2, y2, ext) { var w = { x1: x1, y1: y1, x2: x2, y2: y2, ext: !!ext, h: y1 === y2, op: [] }; walls.push(w); return w; }
    function door(wl, a, w, nx, ny) {
      wl.op.push({ a: a, b: a + w, kind: 'door' });
      doors.push({ hx: wl.h ? a : wl.x1, hy: wl.h ? wl.y1 : a, ux: wl.h ? 1 : 0, uy: wl.h ? 0 : 1, nx: nx, ny: ny, w: w });
    }
    function dw(r, span) { var w = /wc|ensuite|bath|laundry/.test(r.kind) ? 0.8 : 0.9; return Math.min(w, Math.max(0.6, span - 0.3)); }

    wall(0, 0, W, 0, 1); wall(0, 0, 0, D, 1); wall(W, 0, W, D, 1);
    var front = wall(0, D, W, D, 1);
    var ew = cw ? Math.min(1.2, cw - 0.4) : 1.4, ec = cw ? mainW + cw / 2 : W / 2, ea = ec - ew / 2;
    front.op.push({ a: ea, b: ea + ew, kind: 'entry' });
    doors.push({ hx: ea, hy: D, ux: 1, uy: 0, nx: 0, ny: -1, w: ew / 2 });
    doors.push({ hx: ea + ew, hy: D, ux: -1, uy: 0, nx: 0, ny: -1, w: ew / 2 });

    var line = wall(0, dB, W, dB);
    if (two) line.op.push({ a: 0, b: CORR, kind: 'open' });
    (two ? rowB : rowA).forEach(function (r) {
      if (r.open) { line.op.push({ a: r.x, b: r.x + r.w, kind: 'open' }); return; }
      if (r.ensuite) return;
      var w = dw(r, r.w), a = Math.max(r.x + 0.15, Math.min(r.x + 0.2, mainW - 0.2 - w));
      if (a + w > r.x + r.w - 0.05) a = r.x + (r.w - w) / 2;
      door(line, a, w, 0, -1);
    });
    if (two) {
      var corr = wall(0, dA, W, dA);
      rowA.forEach(function (r) {
        if (r.ensuite) return;
        if (r.open) { corr.op.push({ a: r.x, b: r.x + r.w, kind: 'open' }); return; }
        var w = dw(r, r.w); door(corr, r.w - w >= 0.4 ? r.x + 0.2 : r.x + (r.w - w) / 2, w, 0, -1);
      });
      wall(CORR, dA + CORR, W, dA + CORR);
      wall(CORR, dA + CORR, CORR, dB);
    }
    [rowA, rowB].forEach(function (row) {
      for (var i = 1; i < row.length; i++) {
        var r = row[i], pw = wall(r.x, r.y, r.x, r.y + r.h);
        if (r.ensuite) { var w = dw(r, r.h); door(pw, r.y + r.h - 0.2 - w, w, 1, 0); }
      }
    });
    if (cw) {
      var cv = wall(mainW, dB, mainW, D);
      p.col.forEach(function (r, i) {
        if (r.open) cv.op.push({ a: r.y, b: r.y + r.h, kind: 'open' });
        else { var w = dw(r, r.h); door(cv, r.h - w >= 0.4 ? r.y + r.h - 0.2 - w : r.y + (r.h - w) / 2, w, 1, 0); }
        if (i > 0 && !(r.open && p.col[i - 1].open)) wall(mainW, r.y + r.h, W, r.y + r.h);
      });
    }
    // ---- 5b. Occupant load and exits (commercial only). Second exit on the left wall of the main space.
    var life = null, clear = [];
    if (!DATA.RESIDENTIAL[inp.type]) {
      var load = 0;
      rooms.forEach(function (r) { var f = DATA.OLF[r.kind]; r.occ = f ? Math.ceil(r.area / f) : 0; load += r.occ; });
      var nEx = load <= 49 ? 1 : load <= 500 ? 2 : load <= 1000 ? 3 : 4, ex = null;
      if (nEx >= 2 && dF >= 2.2) {
        var xw = 1.0, xa = dB + Math.min(0.6, dF - xw - 0.4);
        door(walls[1], xa, xw, -1, 0); walls[1].op[walls[1].op.length - 1].kind = 'exit';
        clear.push({ x: 0, y: xa - 0.1, w: 1.3, h: xw + 0.2 });
        ex = { x: 0, y: xa + xw / 2, w: xw };
      }
      var diag = Math.hypot(W, D), sep = ex ? Math.hypot(ec - ex.x, D - ex.y) : 0;
      life = { load: load, need: nEx, have: 1 + (ex ? 1 : 0), entryW: ew, exit: ex, reqW: load * 0.0051, sep: sep, sepMin: diag / 3 };
    }
    walls.forEach(function (w) { w.op.sort(function (a, b) { return a.a - b.a; }); });

    // ---- 6. Furniture
    var items = g.SPACE_FURNISH(rooms, doors, { n: n, two: two, corr: CORR, dB: dB, clear: clear });

    // ---- 7. Metrics
    var sqft = A * DATA.SQFT, tier = T.rate[inp.tier];
    var count = function (room, kind) { return items.filter(function (it) { return it.room === room.id && it.kind === kind; }).length; };
    var fit = { label: T.cap, want: n, got: n };
    if (inp.type === 'office') fit.got = count(m, 'desk');
    if (inp.type === 'cafe') fit.got = count(m, 'chair');
    if (inp.type === 'retail') { var fr = rooms.filter(function (r) { return r.kind === 'fitting'; })[0]; fit.got = fr ? count(fr, 'booth') : 0; }
    if (inp.type === 'salon') fit.got = count(m, 'station');
    if (inp.type === 'pharmacy') { var dr = rooms.filter(function (r) { return r.kind === 'dispense'; })[0]; fit.got = dr ? count(dr, 'station') : 0; }
    if (inp.type === 'gym') fit.got = Math.min(n, Math.floor(m.area / 4.6));
    // checked only after every type has counted what it placed
    if (fit.got < fit.want) warn.push(['high', 'Only ' + fit.got + ' of ' + fit.want + ' ' + T.cap.toLowerCase() + ' fit with standard clearances. Add area or lower the number.']);
    if (inp.type === 'office') {
      var per = A / n;
      if (per < 8) warn.push(['mid', per.toFixed(1) + ' m² per person. Common planning range is 8–12 m² gross per person, so this will feel tight.']);
      else if (per > 15) warn.push(['low', per.toFixed(1) + ' m² per person. That is generous; room for growth or more meeting space.']);
    }
    if (inp.type === 'pharmacy' && A < 30) warn.push(['high', 'DHA asks for at least 30 m² for a community pharmacy. This floor is ' + A.toFixed(0) + ' m².']);
    if (life) {
      if (life.need > life.have) warn.push(['high', 'Occupant load is ' + life.load + ', which needs ' + life.need + ' exits. The plan shows ' + life.have + '. Plan the extra exits with your fire consultant.']);
      if (life.exit && life.sep < life.sepMin) warn.push(['mid', 'The two exits are ' + life.sep.toFixed(1) + ' m apart; sprinklered spaces usually need at least ' + life.sepMin.toFixed(1) + ' m (a third of the diagonal).']);
      var gotW = life.entryW + (life.exit ? life.exit.w : 0);
      if (gotW < life.reqW) warn.push(['high', 'Exit doors give ' + gotW.toFixed(2) + ' m of width; ' + life.load + ' people need about ' + life.reqW.toFixed(2) + ' m.']);
    }
    if (T.rateAssumed) warn.push(['low', T.rateAssumed]);

    return {
      input: inp, type: T, W: W, D: D, A: A, sqft: sqft, rooms: rooms, walls: walls, doors: doors, items: items,
      warn: warn, fit: fit, life: life, cost: [tier[0] * sqft, tier[1] * sqft], rate: tier, perPerson: A / Math.max(1, n), twoRows: two
    };
  }

  g.SPACE_PLAN = plan;
})(window);
