// Spaceablers — floor plan editor: draws the structure over the plan image and edits it.
// All geometry is in image pixels (see structure-model.js). Screen-sized things such as
// handles and text are scaled by k = image pixels per screen pixel.
(function (g) {
  'use strict';
  var S = g.STRUCT, NS = 'http://www.w3.org/2000/svg';
  var DEF_M = { door: 0.9, window: 1.2, opening: 1.0 };

  g.STRUCT_EDITOR = function (stage, hooks) {
    var svg = document.createElementNS(NS, 'svg'), m = null, rooms = [], img = null, view = null;
    var tool = 'select', sel = null, drag = null, chain = null, hover = null, meas = null, opacity = 0.55;
    var undo = [], redo = [], spaceDown = false, raf = 0;
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Floor plan structure');
    stage.appendChild(svg);

    // ---- helpers
    function k() { var r = stage.getBoundingClientRect(); return view && r.width ? Math.max(view.w / r.width, view.h / r.height) : 1; }
    function pt(e) { var p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; var q = p.matrixTransform(svg.getScreenCTM().inverse()); return { x: q.x, y: q.y }; }
    function f(n) { return (Math.round(n * 100) / 100).toString(); }
    function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
    function T() { var t = m.walls.map(function (w) { return w.t; }).sort(function (a, b) { return a - b; }); return t.length ? t[t.length >> 1] : (m.scale.mpp ? 0.15 / m.scale.mpp : Math.max(4, Math.max(m.img.w, m.img.h) / 250)); }
    function metres(px) { return m.scale.mpp ? (px * m.scale.mpp).toFixed(2) + ' m' : Math.round(px) + ' px'; }
    function snapshot() { undo.push(JSON.stringify(m)); if (undo.length > 100) undo.shift(); redo = []; }
    function emit() { rooms = S.faces(m); render(); hooks.change && hooks.change(m, rooms, undo.length > 0, redo.length > 0); }
    function choose(s) { sel = s; render(); hooks.select && hooks.select(s, m, rooms); }
    function req() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; render(); }); }

    // ---- view: viewBox in image pixels
    function fit() {
      if (!m) return;
      var r = stage.getBoundingClientRect(), W = m.img.w, H = m.img.h, pad = 0.04;
      var a = r.width / Math.max(1, r.height), w = W * (1 + 2 * pad), h = H * (1 + 2 * pad);
      if (w / h < a) w = h * a; else h = w / a;
      view = { x: W / 2 - w / 2, y: H / 2 - h / 2, w: w, h: h }; render();
    }
    function zoomAt(p, z) {
      var w = Math.min(Math.max(view.w * z, 40), Math.max(m.img.w, m.img.h) * 6), s = w / view.w;
      view = { x: p.x - (p.x - view.x) * s, y: p.y - (p.y - view.y) * s, w: w, h: view.h * s }; req();
    }

    // ---- drawing
    function render() {
      if (!m || !view) { svg.innerHTML = ''; return; }
      var K = k(), out = [];
      svg.setAttribute('viewBox', [view.x, view.y, view.w, view.h].map(f).join(' '));
      if (img) out.push('<image href="' + img + '" x="0" y="0" width="' + m.img.w + '" height="' + m.img.h + '" opacity="' + opacity + '" preserveAspectRatio="none"/>');
      rooms.forEach(function (r, i) {
        var d = [r.poly].concat(r.holes).map(function (p) { return 'M' + p.map(function (q) { return f(q[0]) + ' ' + f(q[1]); }).join('L') + 'Z'; }).join('');
        out.push('<path class="s-room' + (sel && sel.type === 'room' && sel.i === i ? ' sel' : '') + '" fill-rule="evenodd" d="' + d + '" data-k="room" data-i="' + i + '"/>');
      });
      if (tool === 'measure') m.dims.forEach(function (d) {
        out.push('<line class="s-dim" x1="' + f(d.x1) + '" y1="' + f(d.y1) + '" x2="' + f(d.x2) + '" y2="' + f(d.y2) + '" stroke-width="' + f(1.5 * K) + '"/>' +
          '<text class="s-dimt" x="' + f((d.x1 + d.x2) / 2) + '" y="' + f((d.y1 + d.y2) / 2 - 4 * K) + '" font-size="' + f(11 * K) + '" stroke-width="' + f(3 * K) + '">' + esc(d.text || d.m + ' m') + '</text>');
      });
      m.walls.forEach(function (w) {
        out.push('<line class="s-wall' + (w.ext ? ' ext' : '') + (sel && sel.type === 'wall' && sel.id === w.id ? ' sel' : '') + '" x1="' + f(w.x1) + '" y1="' + f(w.y1) + '" x2="' + f(w.x2) + '" y2="' + f(w.y2) + '" stroke-width="' + f(Math.max(w.t, 1.5 * K)) + '"/>');
      });
      m.openings.forEach(function (o) { out.push(opening(o, K)); });
      m.columns.forEach(function (c) { out.push('<rect class="s-col' + (sel && sel.type === 'column' && sel.id === c.id ? ' sel' : '') + '" x="' + f(c.x) + '" y="' + f(c.y) + '" width="' + f(c.w) + '" height="' + f(c.h) + '" data-k="column" data-id="' + c.id + '"/>'); });
      rooms.forEach(function (r, i) {
        var lab = r.labels[0], area = m.scale.mpp ? (r.area * m.scale.mpp * m.scale.mpp).toFixed(1) + ' m²' : '';
        var isSel = sel && ((sel.type === 'label' && lab && sel.id === lab.id) || (sel.type === 'room' && sel.i === i));
        // a tile behind the name hides the name printed on the plan underneath
        var tw = Math.max(r.name.length * 9.4, area.length * 7.6) * K + 18 * K, th = (area ? 34 : 20) * K, ty = r.cy - 6 * K - 14 * K;
        out.push('<rect class="s-tile" x="' + f(r.cx - tw / 2) + '" y="' + f(ty) + '" width="' + f(tw) + '" height="' + f(th) + '" rx="' + f(3 * K) + '"' +
          (lab ? ' data-k="label" data-id="' + lab.id + '"' : ' data-k="room" data-i="' + i + '"') + '/>');
        out.push('<text class="s-label' + (isSel ? ' sel' : '') + '" x="' + f(r.cx) + '" y="' + f(r.cy - 6 * K) + '" font-size="' + f(13 * K) + '" stroke-width="0"' +
          (lab ? ' data-k="label" data-id="' + lab.id + '"' : ' data-k="room" data-i="' + i + '"') + '>' + esc(r.name) +
          (area ? '<tspan class="a" x="' + f(r.cx) + '" dy="1.2em" font-size="' + f(11 * K) + '">' + area + '</tspan>' : '') + '</text>');
      });
      (m.labels || []).forEach(function (l) {
        if (!l.loose) return;
        out.push('<text class="s-label' + (sel && sel.id === l.id ? ' sel' : '') + '" x="' + f(l.x) + '" y="' + f(l.y) + '" font-size="' + f(13 * K) + '" stroke-width="' + f(4 * K) + '" data-k="label" data-id="' + l.id + '">' + esc(l.name) + ' ?</text>');
      });
      // invisible wide hit lines on top so thin walls are easy to pick
      m.walls.forEach(function (w) { out.push('<line class="s-hit" x1="' + f(w.x1) + '" y1="' + f(w.y1) + '" x2="' + f(w.x2) + '" y2="' + f(w.y2) + '" stroke-width="' + f(Math.max(w.t, 12 * K)) + '" data-k="wall" data-id="' + w.id + '"/>'); });
      m.openings.forEach(function (o) { var a = S.openingAbs(m, o), w = byId(m.walls, o.wall); if (!a) return; var e = ends(o); out.push('<line class="s-hit" x1="' + f(e[0]) + '" y1="' + f(e[1]) + '" x2="' + f(e[2]) + '" y2="' + f(e[3]) + '" stroke-width="' + f(Math.max(w.t, 14 * K)) + '" data-k="op" data-id="' + o.id + '"/>'); });
      // wall ends: loose ones always (they stop rooms closing), all ends of the selected wall
      var deg = {};
      m.walls.forEach(function (w) { [[w.x1, w.y1], [w.x2, w.y2]].forEach(function (p) { var key = p[0] + ',' + p[1]; deg[key] = deg[key] || { x: p[0], y: p[1], n: 0 }; deg[key].n++; }); });
      var sw = sel && sel.type === 'wall' ? byId(m.walls, sel.id) : null;
      Object.keys(deg).forEach(function (key) {
        var d = deg[key], mine = sw && ((sw.x1 === d.x && sw.y1 === d.y) || (sw.x2 === d.x && sw.y2 === d.y));
        if (mine || d.n === 1) out.push('<circle class="s-node' + (d.n === 1 ? ' loose' : '') + '" cx="' + f(d.x) + '" cy="' + f(d.y) + '" r="' + f((mine ? 6 : 4) * K) + '" stroke-width="' + f(1.5 * K) + '" data-k="node" data-x="' + d.x + '" data-y="' + d.y + '"/>');
      });
      // tool previews
      if (chain && hover) out.push('<line class="s-ghost" x1="' + f(chain.x) + '" y1="' + f(chain.y) + '" x2="' + f(hover.x) + '" y2="' + f(hover.y) + '" stroke-width="' + f(Math.max(T(), 2 * K)) + '" stroke-opacity=".5"/>' +
        '<text class="s-meast" x="' + f((chain.x + hover.x) / 2) + '" y="' + f((chain.y + hover.y) / 2 - 8 * K) + '" font-size="' + f(12 * K) + '" stroke-width="' + f(3 * K) + '">' + metres(Math.hypot(hover.x - chain.x, hover.y - chain.y)) + '</text>');
      if (meas && (meas.b || hover)) { var b = meas.b || hover; out.push('<line class="s-meas" x1="' + f(meas.a.x) + '" y1="' + f(meas.a.y) + '" x2="' + f(b.x) + '" y2="' + f(b.y) + '" stroke-width="' + f(2 * K) + '"/><text class="s-meast" x="' + f((meas.a.x + b.x) / 2) + '" y="' + f((meas.a.y + b.y) / 2 - 8 * K) + '" font-size="' + f(12 * K) + '" stroke-width="' + f(3 * K) + '">' + metres(Math.hypot(b.x - meas.a.x, b.y - meas.a.y)) + '</text>'); }
      if (hover && hover.on && tool !== 'select') out.push('<circle class="s-snap" cx="' + f(hover.x) + '" cy="' + f(hover.y) + '" r="' + f(7 * K) + '" stroke-width="' + f(2 * K) + '"/>');
      svg.innerHTML = out.join('');
    }
    function ends(o) {
      var w = byId(m.walls, o.wall), L = S.len(w), ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L, c = S.openingAbs(m, o);
      return [c.x - ux * o.w / 2, c.y - uy * o.w / 2, c.x + ux * o.w / 2, c.y + uy * o.w / 2, ux, uy, w.t];
    }
    function opening(o, K) {
      var e = ends(o), x1 = e[0], y1 = e[1], x2 = e[2], y2 = e[3], ux = e[4], uy = e[5], t = e[6], nx = -uy, ny = ux, s = [];
      s.push('<line class="s-gap" x1="' + f(x1) + '" y1="' + f(y1) + '" x2="' + f(x2) + '" y2="' + f(y2) + '" stroke-width="' + f(t + 2 * K) + '"/>');
      var lw = f(Math.max(1.2 * K, t * 0.15));
      if (o.kind === 'door') {
        // The reading gives where a door is, not its hinge or swing, so none is drawn:
        // a line across the gap with a tick at each jamb.
        var j = t * 0.6;
        s.push('<line class="s-door" x1="' + f(x1) + '" y1="' + f(y1) + '" x2="' + f(x2) + '" y2="' + f(y2) + '" stroke-width="' + f(Math.max(2 * K, t * 0.3)) + '"/>');
        [[x1, y1], [x2, y2]].forEach(function (q) { s.push('<line class="s-door" x1="' + f(q[0] - nx * j) + '" y1="' + f(q[1] - ny * j) + '" x2="' + f(q[0] + nx * j) + '" y2="' + f(q[1] + ny * j) + '" stroke-width="' + lw + '"/>'); });
      } else if (o.kind === 'window') {
        [-1, 0, 1].forEach(function (q) { var dx = nx * t * 0.35 * q, dy = ny * t * 0.35 * q; s.push('<line class="s-win" x1="' + f(x1 + dx) + '" y1="' + f(y1 + dy) + '" x2="' + f(x2 + dx) + '" y2="' + f(y2 + dy) + '" stroke-width="' + lw + '"/>'); });
      } else s.push('<line class="s-open" x1="' + f(x1) + '" y1="' + f(y1) + '" x2="' + f(x2) + '" y2="' + f(y2) + '" stroke-width="' + lw + '"/>');
      return '<g class="s-op' + (sel && sel.type === 'op' && sel.id === o.id ? ' sel' : '') + '">' + s.join('') + '</g>';
    }

    // ---- pointer input
    function targetOf(e) { var t = e.target.closest && e.target.closest('[data-k]'); return t ? { k: t.getAttribute('data-k'), id: t.getAttribute('data-id'), i: +t.getAttribute('data-i'), x: +t.getAttribute('data-x'), y: +t.getAttribute('data-y') } : null; }
    function snapFree(p, e, from, without) {
      var mm = without ? { walls: m.walls.filter(function (w) { return without.indexOf(w) < 0; }) } : m;
      return S.snapPoint(mm, p.x, p.y, 10 * k(), from, e.shiftKey);
    }
    svg.addEventListener('pointerdown', function (e) {
      if (!m) return;
      stage.focus({ preventScroll: true });
      var p = pt(e), t = targetOf(e);
      if (e.button === 1 || spaceDown || (e.button === 0 && tool === 'select' && !t)) {
        drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, v: { x: view.x, y: view.y }, moved: false };
        stage.classList.add('panning'); svg.setPointerCapture(e.pointerId); if (!t && tool === 'select') choose(null); return;
      }
      if (e.button !== 0) return;
      svg.setPointerCapture(e.pointerId);
      if (tool === 'select') return startSelectDrag(t, p, e);
      if (tool === 'wall') {
        var q = snapFree(p, e, chain);
        if (!chain) { chain = q; render(); return; }
        if (Math.hypot(q.x - chain.x, q.y - chain.y) < 2 * k()) return;
        snapshot();
        m.walls.push({ id: S.nextId(m, 'w'), x1: chain.x, y1: chain.y, x2: q.x, y2: q.y, t: T(), ext: false });
        S.rebuild(m, false);
        // finish the run when it lands on an existing wall end
        chain = q.on === 'end' ? null : q; emit(); return;
      }
      if (tool === 'measure') {
        var r = snapFree(p, e, meas && !meas.b ? meas.a : null);
        if (!meas || meas.b) meas = { a: r }; else { meas.b = r; hooks.measured && hooks.measured(Math.hypot(r.x - meas.a.x, r.y - meas.a.y)); }
        render(); return;
      }
      if (DEF_M[tool]) {
        var w = S.wallAt(m, p.x, p.y, 12 * k());
        if (!w) { hooks.say && hooks.say('Click on a wall to place a ' + tool + '.'); return; }
        snapshot();
        var o = S.attach(m, { kind: tool, x: p.x, y: p.y, w: m.scale.mpp ? DEF_M[tool] / m.scale.mpp : T() * 5 }, 12 * k());
        if (o) m.openings.push(o);
        emit(); choose({ type: 'op', id: o && o.id }); return;
      }
      if (tool === 'column') {
        var s = m.scale.mpp ? 0.4 / m.scale.mpp : T() * 2;
        snapshot(); var c = { id: S.nextId(m, 'c'), x: p.x - s / 2, y: p.y - s / 2, w: s, h: s }; m.columns.push(c);
        emit(); choose({ type: 'column', id: c.id }); return;
      }
      if (tool === 'room') {
        var hit = rooms.filter(function (r) { return S.inside(r.poly, p.x, p.y); }).sort(function (a, b) { return a.area - b.area; })[0];
        if (hit && hit.labels.length) { choose({ type: 'label', id: hit.labels[0].id }); return; }
        snapshot(); var l = { id: S.nextId(m, 'l'), name: 'Room', x: p.x, y: p.y }; m.labels.push(l);
        emit(); choose({ type: 'label', id: l.id, fresh: true });
      }
    });
    function startSelectDrag(t, p, e) {
      if (!t) return;
      if (t.k === 'node') { drag = { kind: 'node', x: t.x, y: t.y, p0: p, moved: false }; return; }
      if (t.k === 'wall') {
        var w = byId(m.walls, t.id); choose({ type: 'wall', id: w.id });
        drag = { kind: 'wall', a: { x: w.x1, y: w.y1 }, b: { x: w.x2, y: w.y2 }, p0: p, moved: false }; return;
      }
      if (t.k === 'op') { choose({ type: 'op', id: t.id }); drag = { kind: 'op', id: t.id, moved: false }; return; }
      if (t.k === 'column') { var c = byId(m.columns, t.id); choose({ type: 'column', id: c.id }); drag = { kind: 'column', c: c, x0: c.x, y0: c.y, p0: p, moved: false }; return; }
      if (t.k === 'label') { var l = byId(m.labels, t.id); choose({ type: 'label', id: l.id }); drag = { kind: 'label', l: l, x0: l.x, y0: l.y, p0: p, moved: false }; return; }
      if (t.k === 'room') choose({ type: 'room', i: t.i });
    }
    svg.addEventListener('pointermove', function (e) {
      if (!m) return;
      var p = pt(e);
      if (!drag) {
        if (tool === 'wall') hover = snapFree(p, e, chain);
        else if (tool === 'measure') hover = snapFree(p, e, meas && !meas.b ? meas.a : null);
        else hover = null;
        if (hover) req(); return;
      }
      if (drag.kind === 'pan') {
        var K = k(); view.x = drag.v.x - (e.clientX - drag.sx) * K; view.y = drag.v.y - (e.clientY - drag.sy) * K; drag.moved = true; req(); return;
      }
      if (!drag.moved) { if (Math.hypot(p.x - (drag.p0 || p).x, p.y - (drag.p0 || p).y) < 3 * k()) return; snapshot(); drag.moved = true; }
      if (drag.kind === 'node') {
        var attached = m.walls.filter(function (w) { return (w.x1 === drag.x && w.y1 === drag.y) || (w.x2 === drag.x && w.y2 === drag.y); });
        var q = snapFree(p, e, null, attached);
        if (!q.on && !e.shiftKey) attached.forEach(function (w) { // keep connected walls square
          var ox = w.x1 === drag.x && w.y1 === drag.y ? w.x2 : w.x1, oy = w.x1 === drag.x && w.y1 === drag.y ? w.y2 : w.y1;
          var a = Math.atan2(Math.abs(q.y - oy), Math.abs(q.x - ox));
          if (a < 8 * Math.PI / 180) q.y = oy; else if (a > 82 * Math.PI / 180) q.x = ox;
        });
        S.moveNode(m, drag.x, drag.y, q.x, q.y); drag.x = q.x; drag.y = q.y;
      } else if (drag.kind === 'wall') {
        var dx = p.x - drag.p0.x, dy = p.y - drag.p0.y, w = byId(m.walls, sel.id);
        // a square wall slides sideways only, so the walls joined to it stay square
        if (!e.shiftKey) { if (drag.a.y === drag.b.y) dx = 0; else if (drag.a.x === drag.b.x) dy = 0; }
        S.moveNode(m, w.x1, w.y1, drag.a.x + dx, drag.a.y + dy);
        S.moveNode(m, w.x2, w.y2, drag.b.x + dx, drag.b.y + dy);
      } else if (drag.kind === 'op') {
        var o = byId(m.openings, drag.id), ow = byId(m.walls, o.wall), pr = S.proj(ow, p.x, p.y), half = o.w / 2 / S.len(ow);
        o.at = Math.min(1 - half, Math.max(half, pr.t));
      } else if (drag.kind === 'column' || drag.kind === 'label') {
        var it = drag.c || drag.l; it.x = drag.x0 + p.x - drag.p0.x; it.y = drag.y0 + p.y - drag.p0.y;
      }
      if (drag.kind === 'label') rooms = S.faces(m);
      req();
    });
    function endDrag() {
      if (!drag) return;
      var d = drag; drag = null; stage.classList.remove('panning');
      if (!d.moved || d.kind === 'pan') return;
      if (d.kind === 'node' || d.kind === 'wall') {
        var w = sel && sel.type === 'wall' ? byId(m.walls, sel.id) : null, key = w && [w.x1, w.y1, w.x2, w.y2];
        S.rebuild(m, false);
        if (key) { // ids change on rebuild; reselect the wall at the same place
          var again = m.walls.filter(function (q) { return (q.x1 === key[0] && q.y1 === key[1]) || (q.x2 === key[2] && q.y2 === key[3]); })[0];
          sel = again ? { type: 'wall', id: again.id } : null;
        }
      }
      emit(); hooks.select && hooks.select(sel, m, rooms);
    }
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
    svg.addEventListener('pointerleave', function () { if (!drag && hover) { hover = null; req(); } });
    svg.addEventListener('dblclick', function () { if (tool === 'wall') { chain = null; render(); } });
    svg.addEventListener('wheel', function (e) { if (!m) return; e.preventDefault(); zoomAt(pt(e), Math.exp(e.deltaY * 0.0015)); }, { passive: false });

    // ---- keyboard (only when not typing in a field)
    var KEYS = { v: 'select', w: 'wall', d: 'door', n: 'window', o: 'opening', c: 'column', r: 'room', m: 'measure' };
    document.addEventListener('keydown', function (e) {
      if (!m || g.STRUCT_WALKING || /INPUT|TEXTAREA|SELECT/.test((e.target.tagName || ''))) return;
      if (e.key === ' ' && stage.contains(document.activeElement)) { spaceDown = true; e.preventDefault(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) api.redo(); else api.undo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') { chain = null; meas = null; hover = null; choose(null); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (sel) { e.preventDefault(); api.deleteSel(); } return; }
      var t = KEYS[e.key.toLowerCase()]; if (t) { api.setTool(t); hooks.tool && hooks.tool(t); }
    });
    document.addEventListener('keyup', function (e) { if (e.key === ' ') spaceDown = false; });
    if ('ResizeObserver' in g) new ResizeObserver(function () { if (m && view) { var r = stage.getBoundingClientRect(); view.h = view.w * r.height / Math.max(1, r.width); req(); } }).observe(stage);

    var api = {
      load: function (model, url) { m = model; img = url; undo = []; redo = []; sel = null; chain = null; meas = null; fit(); emit(); },
      model: function () { return m; },
      rooms: function () { return rooms; },
      // change the model; geom=true re-splits walls and re-attaches openings
      update: function (fn, geom) { if (!m) return; snapshot(); fn(m); if (geom) S.rebuild(m, false); emit(); hooks.select && hooks.select(sel, m, rooms); },
      setTool: function (t) { tool = t; chain = null; hover = null; if (t !== 'measure') meas = null; stage.setAttribute('data-tool', t); render(); },
      setOpacity: function (v) { opacity = v; render(); },
      clearMeasure: function () { meas = null; render(); },
      fit: fit,
      select: choose,
      undo: function () { if (!undo.length) return; redo.push(JSON.stringify(m)); m = JSON.parse(undo.pop()); sel = null; emit(); hooks.select && hooks.select(null); },
      redo: function () { if (!redo.length) return; undo.push(JSON.stringify(m)); m = JSON.parse(redo.pop()); sel = null; emit(); hooks.select && hooks.select(null); },
      deleteSel: function () {
        if (!sel || !m) return;
        var s = sel; sel = null;
        api.update(function (mm) {
          if (s.type === 'wall') { mm.walls = mm.walls.filter(function (w) { return w.id !== s.id; }); mm.openings = mm.openings.filter(function (o) { return o.wall !== s.id; }); }
          if (s.type === 'op') mm.openings = mm.openings.filter(function (o) { return o.id !== s.id; });
          if (s.type === 'column') mm.columns = mm.columns.filter(function (c) { return c.id !== s.id; });
          if (s.type === 'label') mm.labels = mm.labels.filter(function (l) { return l.id !== s.id; });
        }, s.type === 'wall');
      }
    };
    return api;
  };
})(window);
