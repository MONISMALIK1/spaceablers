// Spaceablers — floor plan structure model (no DOM; tested in Node).
// Everything is stored in pixels of the working image (origin top-left, y down)
// plus a scale in metres per pixel. Openings ride on walls as a centre fraction
// along the wall and a width in pixels, so they follow when walls are edited.
(function (g) {
  'use strict';
  var ANG = 4 * Math.PI / 180; // walls within 4° of horizontal or vertical are straightened

  // ---- small geometry helpers
  function len(w) { return Math.hypot(w.x2 - w.x1, w.y2 - w.y1); }
  function isH(w) { return w.y1 === w.y2 && w.x1 !== w.x2; }
  function isV(w) { return w.x1 === w.x2 && w.y1 !== w.y2; }
  function median(a) { if (!a.length) return 0; var s = a.slice().sort(function (p, q) { return p - q; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function r2(v) { return Math.round(v * 100) / 100; }
  // projection of p on segment w: t along it (0..1 inside) and distance
  function proj(w, x, y) {
    var dx = w.x2 - w.x1, dy = w.y2 - w.y1, L2 = dx * dx + dy * dy;
    var t = L2 ? ((x - w.x1) * dx + (y - w.y1) * dy) / L2 : 0;
    var px = w.x1 + t * dx, py = w.y1 + t * dy;
    return { t: t, d: Math.hypot(x - px, y - py), x: px, y: py };
  }
  // intersection of the infinite lines through a and b, or null if parallel
  function cross(a, b) {
    var d1x = a.x2 - a.x1, d1y = a.y2 - a.y1, d2x = b.x2 - b.x1, d2y = b.y2 - b.y1, den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-9 * (Math.hypot(d1x, d1y) * Math.hypot(d2x, d2y) || 1)) return null;
    var s = ((b.x1 - a.x1) * d2y - (b.y1 - a.y1) * d2x) / den, u = ((b.x1 - a.x1) * d1y - (b.y1 - a.y1) * d1x) / den;
    return { x: a.x1 + s * d1x, y: a.y1 + s * d1y, s: s, u: u };
  }
  function nextId(m, p) { m.seq = (m.seq || 0) + 1; return p + m.seq; }
  function tolerances(walls) {
    var t = median(walls.map(function (w) { return w.t; }).filter(function (v) { return v > 0; })) || 6;
    return { t: t, line: Math.max(1.5, 0.35 * t), snap: Math.max(4, 1.0 * t) };
  }

  // ---- 1. straighten, align, join, split, weld, dedupe
  function straighten(w) {
    var a = Math.atan2(Math.abs(w.y2 - w.y1), Math.abs(w.x2 - w.x1));
    if (a < ANG) { var y = (w.y1 + w.y2) / 2; w.y1 = w.y2 = y; }
    else if (a > Math.PI / 2 - ANG) { var x = (w.x1 + w.x2) / 2; w.x1 = w.x2 = x; }
  }
  // put walls that are nearly on one line exactly on it (length-weighted)
  function align(walls, tol) {
    [['y1', 'y2', isH], ['x1', 'x2', isV]].forEach(function (k) {
      var list = walls.filter(k[2]).sort(function (a, b) { return a[k[0]] - b[k[0]]; }), i = 0;
      while (i < list.length) {
        var j = i, sw = 0, s = 0;
        while (j < list.length && list[j][k[0]] - list[i][k[0]] <= tol) { var L = len(list[j]); sw += L; s += L * list[j][k[0]]; j++; }
        var v = s / sw;
        for (var q = i; q < j; q++) { list[q][k[0]] = v; list[q][k[1]] = v; }
        i = j;
      }
    });
  }
  // move each wall end along its own line to meet the nearest wall it almost touches
  function join(walls, tol) {
    for (var pass = 0; pass < 2; pass++) walls.forEach(function (w) {
      [1, 2].forEach(function (e) {
        // A crossing wall always wins over the end of a wall on the same line: at a + junction
        // both halves must meet the crossing wall, not each other.
        var ex = w['x' + e], ey = w['y' + e], ox = w['x' + (3 - e)], oy = w['y' + (3 - e)];
        var best = { cross: null, line: null }, bd = { cross: tol, line: tol };
        walls.forEach(function (o) {
          if (o === w) return;
          var X = cross(w, o), d, p, kind;
          if (X) {
            var ol = len(o), slack = tol / Math.max(ol, 1e-9);
            if (X.u < -slack || X.u > 1 + slack) return; // must land on o (or just past its end)
            p = { x: X.x, y: X.y }; kind = 'cross';
          } else { // parallel: only join to an end of a collinear wall
            var pr = proj(w, o.x1, o.y1); if (pr.d > 0.5) return;
            p = Math.hypot(o.x1 - ex, o.y1 - ey) < Math.hypot(o.x2 - ex, o.y2 - ey) ? { x: o.x1, y: o.y1 } : { x: o.x2, y: o.y2 };
            kind = 'line';
          }
          d = Math.hypot(p.x - ex, p.y - ey);
          // never flip the wall or shrink it to nothing
          if (d < bd[kind] && Math.hypot(p.x - ox, p.y - oy) > tol && ((p.x - ox) * (ex - ox) + (p.y - oy) * (ey - oy)) > 0) { bd[kind] = d; best[kind] = p; }
        });
        var to = best.cross || best.line;
        if (to) { w['x' + e] = to.x; w['y' + e] = to.y; }
      });
    });
  }
  // give ends that are (almost) the same point identical coordinates
  function weld(walls, tol) {
    var pts = [];
    walls.forEach(function (w) {
      [1, 2].forEach(function (e) {
        var x = w['x' + e], y = w['y' + e], hit = null;
        for (var i = 0; i < pts.length; i++) if (Math.hypot(pts[i].x - x, pts[i].y - y) <= tol) { hit = pts[i]; break; }
        if (!hit) { hit = { x: r2(x), y: r2(y) }; pts.push(hit); }
        w['x' + e] = hit.x; w['y' + e] = hit.y;
      });
    });
    return pts;
  }
  // split walls where another wall ends on them or crosses them
  function split(walls) {
    var cuts = walls.map(function () { return []; });
    walls.forEach(function (w, i) {
      walls.forEach(function (o, j) {
        if (i === j) return;
        [[o.x1, o.y1], [o.x2, o.y2]].forEach(function (p) {
          var pr = proj(w, p[0], p[1]), L = len(w);
          if (pr.d < 0.5 && pr.t * L > 0.5 && (1 - pr.t) * L > 0.5) cuts[i].push({ t: pr.t, x: p[0], y: p[1] });
        });
        if (j > i) {
          var X = cross(w, o);
          if (X && X.s > 1e-6 && X.s < 1 - 1e-6 && X.u > 1e-6 && X.u < 1 - 1e-6) {
            var p = { x: r2(X.x), y: r2(X.y) };
            if (isH(w)) p.y = w.y1; if (isV(w)) p.x = w.x1; if (isH(o)) p.y = o.y1; if (isV(o)) p.x = o.x1;
            cuts[i].push({ t: X.s, x: p.x, y: p.y }); cuts[j].push({ t: X.u, x: p.x, y: p.y });
          }
        }
      });
    });
    var out = [];
    walls.forEach(function (w, i) {
      var c = cuts[i].sort(function (a, b) { return a.t - b.t; }), px = w.x1, py = w.y1;
      c.concat([{ x: w.x2, y: w.y2 }]).forEach(function (p) {
        if (Math.hypot(p.x - px, p.y - py) > 0.5) out.push({ x1: px, y1: py, x2: p.x, y2: p.y, t: w.t, ext: w.ext });
        px = p.x; py = p.y;
      });
    });
    return out;
  }
  function dedupe(walls, minLen) {
    var seen = {};
    return walls.filter(function (w) {
      if (len(w) < minLen) return false;
      var a = w.x1 + ',' + w.y1, b = w.x2 + ',' + w.y2, k = a < b ? a + '|' + b : b + '|' + a;
      if (seen[k]) { seen[k].ext = seen[k].ext || w.ext; return false; }
      seen[k] = w; return true;
    });
  }

  // ---- openings: absolute form <-> attached to a wall
  function openingAbs(m, o) {
    var w = m.walls.filter(function (q) { return q.id === o.wall; })[0];
    if (!w) return null;
    return { kind: o.kind, x: w.x1 + (w.x2 - w.x1) * o.at, y: w.y1 + (w.y2 - w.y1) * o.at, w: o.w, id: o.id };
  }
  // put an absolute opening on the nearest wall; returns the opening or null
  function attach(m, a, tol) {
    var best = null, bd = Infinity;
    m.walls.forEach(function (w) {
      var pr = proj(w, a.x, a.y);
      if (pr.t < 0 || pr.t > 1 || pr.d > Math.max(tol, w.t)) return;
      if (pr.d < bd) { bd = pr.d; best = { w: w, t: pr.t }; }
    });
    if (!best) return null;
    var L = len(best.w), width = Math.min(a.w, L), half = width / 2 / L;
    var at = Math.min(1 - half, Math.max(half, best.t)); // keep it inside the wall
    return { id: a.id || nextId(m, 'o'), wall: best.w.id, at: at, w: width, kind: a.kind };
  }

  // Clean up walls, then re-attach openings. full=true also straightens, aligns and joins
  // (for AI readings); edits only split and weld so the user's geometry is kept.
  function rebuild(m, full) {
    var abs = m.openings.map(function (o) { return openingAbs(m, o); }).filter(Boolean);
    var tol = tolerances(m.walls), notes = [];
    var walls = m.walls.map(function (w) { return { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, t: w.t, ext: w.ext }; });
    if (full) { walls.forEach(straighten); align(walls, tol.line); join(walls, tol.snap); }
    weld(walls, full ? tol.line : 0.5);
    walls = split(walls);
    // merge points left a hair apart by splitting (rather than deleting the short piece,
    // which would disconnect the walls), then drop what collapsed to nothing
    if (full) weld(walls, tol.line);
    walls = dedupe(walls, 0.5);
    m.walls = walls.map(function (w) { w.id = nextId(m, 'w'); return w; });
    m.openings = [];
    abs.forEach(function (a) { var o = attach(m, a, tol.snap); if (o) m.openings.push(o); else notes.push('A ' + a.kind + ' could not be placed on a wall and was left out.'); });
    return notes;
  }

  function empty(img) { return { img: { w: img.w, h: img.h }, walls: [], openings: [], columns: [], labels: [], dims: [], scale: { mpp: 0, source: 'none' }, stated: 0, seq: 0 }; }

  // AI reading (already sanitised by the server) -> model
  function fromAI(raw, img) {
    var m = empty(img), notes = [];
    var T = median(raw.walls.map(function (w) { return w.thickness; }).filter(function (v) { return v > 0; })) || Math.max(4, Math.max(img.w, img.h) / 250);
    m.walls = raw.walls.map(function (w) { return { id: nextId(m, 'w'), x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2, t: w.thickness || T, ext: !!w.exterior }; });
    var tol = tolerances(m.walls), abs = raw.openings.map(function (o) {
      return { kind: o.kind, x: (o.x1 + o.x2) / 2, y: (o.y1 + o.y2) / 2, w: Math.hypot(o.x2 - o.x1, o.y2 - o.y1) };
    });
    notes = notes.concat(rebuild(m, true));
    abs.forEach(function (a) { var o = attach(m, a, tol.snap); if (o) m.openings.push(o); else notes.push('A ' + a.kind + ' could not be placed on a wall and was left out.'); });
    m.columns = raw.columns.map(function (c) { return { id: nextId(m, 'c'), x: c.x, y: c.y, w: c.w, h: c.h }; });
    m.labels = raw.rooms.map(function (r) { return { id: nextId(m, 'l'), name: r.name, x: r.x, y: r.y }; });
    m.dims = raw.dimensions.map(function (d) { return { text: d.text, m: d.metres, x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2 }; });
    var sc = scaleFromDims(m.dims);
    if (sc.mpp) m.scale = { mpp: sc.mpp, source: 'dims', conf: sc.conf, used: sc.used, of: m.dims.length };
    m.stated = raw.stated_area_m2 || 0;
    return { model: m, notes: notes.concat(raw.notes || []) };
  }

  // ---- 2. scale: metres per pixel from printed dimensions
  function scaleFromDims(dims) {
    var r = dims.map(function (d) { var L = Math.hypot(d.x2 - d.x1, d.y2 - d.y1); return L >= 30 && d.m > 0.2 ? d.m / L : 0; }).filter(Boolean);
    if (!r.length) return { mpp: 0, used: 0, conf: 'none' };
    var med = median(r), ins = r.filter(function (v) { return Math.abs(v - med) / med <= 0.05; });
    var mpp = ins.reduce(function (s, v) { return s + v; }, 0) / ins.length;
    return { mpp: mpp, used: ins.length, conf: ins.length >= 3 && ins.length >= 0.6 * r.length ? 'good' : 'low' };
  }

  // ---- 3. rooms: bounded faces of the wall graph
  function faces(m) {
    var nodes = {}, key = function (x, y) { return x + ',' + y; };
    m.walls.forEach(function (w) {
      var a = key(w.x1, w.y1), b = key(w.x2, w.y2);
      if (a === b) return;
      (nodes[a] = nodes[a] || { x: w.x1, y: w.y1, out: [] }).out.push({ to: b, ang: Math.atan2(w.y2 - w.y1, w.x2 - w.x1) });
      (nodes[b] = nodes[b] || { x: w.x2, y: w.y2, out: [] }).out.push({ to: a, ang: Math.atan2(w.y1 - w.y2, w.x1 - w.x2) });
    });
    Object.keys(nodes).forEach(function (k) { nodes[k].out.sort(function (p, q) { return p.ang - q.ang; }); });
    var seen = {}, all = [];
    Object.keys(nodes).forEach(function (u) {
      nodes[u].out.forEach(function (e0) {
        if (seen[u + '>' + e0.to]) return;
        var poly = [], a = u, b = e0.to, guard = 0;
        while (!seen[a + '>' + b] && guard++ < 100000) {
          seen[a + '>' + b] = 1; poly.push([nodes[a].x, nodes[a].y]);
          var out = nodes[b].out, i = 0;
          while (out[i].to !== a) i++;
          var nx = out[(i - 1 + out.length) % out.length].to; a = b; b = nx;
        }
        var s = 0;
        for (var k = 0; k < poly.length; k++) { var p = poly[k], q = poly[(k + 1) % poly.length]; s += p[0] * q[1] - q[0] * p[1]; }
        all.push({ poly: poly, signed: s / 2 });
      });
    });
    // With y down and the "previous edge" turn, enclosed rooms come out with positive signed area
    // and the outline of each separate group of walls with negative (checked in tests).
    var minA = m.scale.mpp ? 0.25 / (m.scale.mpp * m.scale.mpp) : m.img.w * m.img.h * 0.0005;
    var rooms = all.filter(function (f) { return f.signed > minA; }).map(function (f) { return { poly: f.poly, area: f.signed, holes: [] }; });
    // a separate group of walls inside a room (an island) is a hole in that room
    all.filter(function (f) { return f.signed < 0; }).forEach(function (f) {
      var host = rooms.filter(function (r) { return r.area > -f.signed && inside(r.poly, f.poly[0][0], f.poly[0][1]); })
        .sort(function (p, q) { return p.area - q.area; })[0];
      if (host) { host.holes.push(f.poly); host.area += f.signed; }
    });
    // names from labels; the smallest room containing the label wins
    var n = 0;
    rooms.forEach(function (r) { r.labels = []; });
    (m.labels || []).forEach(function (l) {
      var host = rooms.filter(function (r) { return inside(r.poly, l.x, l.y) && !r.holes.some(function (h) { return inside(h, l.x, l.y); }); })
        .sort(function (p, q) { return p.area - q.area; })[0];
      if (host) host.labels.push(l); else l.loose = true;
    });
    rooms.sort(function (p, q) { return q.area - p.area; }).forEach(function (r) {
      r.name = r.labels.length ? r.labels.map(function (l) { return l.name; }).join(' / ') : 'Room ' + (++n);
      var c = centroid(r.poly); r.cx = r.labels.length ? r.labels[0].x : c[0]; r.cy = r.labels.length ? r.labels[0].y : c[1];
    });
    return rooms;
  }
  function inside(poly, x, y) {
    var c = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function centroid(poly) {
    var x = 0, y = 0, s = 0;
    for (var i = 0; i < poly.length; i++) { var p = poly[i], q = poly[(i + 1) % poly.length], k = p[0] * q[1] - q[0] * p[1]; s += k; x += (p[0] + q[0]) * k; y += (p[1] + q[1]) * k; }
    return s ? [x / (3 * s), y / (3 * s)] : poly[0];
  }

  // ---- 4. checks a person should see before the structure is used
  function validate(m, rooms) {
    var out = [], mpp = m.scale.mpp, fmt = function (px) { return mpp ? (px * mpp).toFixed(2) + ' m' : Math.round(px) + ' px'; };
    if (!m.walls.length) { out.push(['high', 'No walls yet. Read the plan with AI or draw the walls.']); return out; }
    if (!mpp) out.push(['high', 'No scale yet. Use Measure on a wall whose length you know.']);
    else if (m.scale.source === 'dims' && m.scale.conf === 'low') out.push(['mid', m.scale.used === m.scale.of
      ? 'The scale comes from only ' + m.scale.used + ' printed dimension' + (m.scale.used > 1 ? 's' : '') + '. Check it with Measure.'
      : 'Only ' + m.scale.used + ' of ' + m.scale.of + ' printed dimensions agree on the scale. Check it with Measure.']);
    if (!rooms.length) out.push(['high', 'No closed rooms. Walls must meet exactly for a room to close.']);
    var deg = {};
    m.walls.forEach(function (w) { [w.x1 + ',' + w.y1, w.x2 + ',' + w.y2].forEach(function (k) { deg[k] = (deg[k] || 0) + 1; }); });
    var loose = Object.keys(deg).filter(function (k) { return deg[k] === 1; }).length;
    if (loose) out.push(['mid', loose + ' wall end' + (loose > 1 ? 's do' : ' does') + ' not meet another wall. Fine for a free-standing partition; otherwise join it so the room closes.']);
    var byWall = {};
    m.openings.forEach(function (o) { (byWall[o.wall] = byWall[o.wall] || []).push(o); });
    Object.keys(byWall).forEach(function (id) {
      var w = m.walls.filter(function (q) { return q.id === id; })[0], L = len(w);
      var iv = byWall[id].map(function (o) { return [o.at * L - o.w / 2, o.at * L + o.w / 2, o.kind]; }).sort(function (a, b) { return a[0] - b[0]; });
      for (var i = 1; i < iv.length; i++) if (iv[i][0] < iv[i - 1][1] - 0.5) out.push(['mid', 'A ' + iv[i - 1][2] + ' and a ' + iv[i][2] + ' overlap on the same wall.']);
    });
    (m.labels || []).forEach(function (l) { if (l.loose) out.push(['low', '"' + l.name + '" is not inside a closed room.']); });
    rooms.forEach(function (r) { if (r.labels.length > 1) out.push(['mid', r.name + ' are one space. If they are separate rooms, a wall between them is missing.']); });
    if (mpp && m.stated) {
      var tot = rooms.reduce(function (s, r) { return s + r.area; }, 0) * mpp * mpp, diff = (tot - m.stated) / m.stated;
      if (Math.abs(diff) > 0.05) out.push(['high', 'Rooms add up to ' + tot.toFixed(1) + ' m² but the plan states ' + m.stated + ' m² (' + (diff > 0 ? '+' : '') + (diff * 100).toFixed(0) + '%). Check the scale and any missing rooms.']);
    }
    m.walls.forEach(function (w) { if (len(w) < w.t * 0.5) out.push(['low', 'A wall only ' + fmt(len(w)) + ' long; delete it if it is a drawing artefact.']); });
    return out;
  }

  // ---- 5. export in metres, origin at the top-left of the walls
  function toMetres(m) {
    var k = m.scale.mpp, rooms = faces(m);
    if (!k || !m.walls.length) return null;
    var x0 = Math.min.apply(0, m.walls.map(function (w) { return Math.min(w.x1, w.x2); })), y0 = Math.min.apply(0, m.walls.map(function (w) { return Math.min(w.y1, w.y2); }));
    var P = function (x, y) { return [r3((x - x0) * k), r3((y - y0) * k)]; };
    return {
      units: 'm', axes: 'x to the right, y down the drawing (as on the plan image)', metresPerPixel: k, scaleSource: m.scale.source,
      walls: m.walls.map(function (w) { return { id: w.id, a: P(w.x1, w.y1), b: P(w.x2, w.y2), thickness: r3(w.t * k), exterior: !!w.ext }; }),
      openings: m.openings.map(function (o) { var a = openingAbs(m, o); return { id: o.id, wall: o.wall, kind: o.kind, centre: P(a.x, a.y), width: r3(o.w * k) }; }),
      columns: m.columns.map(function (c) { return { id: c.id, at: P(c.x, c.y), w: r3(c.w * k), d: r3(c.h * k) }; }),
      rooms: rooms.map(function (r) { return { name: r.name, area: r2(r.area * k * k), polygon: r.poly.map(function (p) { return P(p[0], p[1]); }), holes: r.holes.map(function (h) { return h.map(function (p) { return P(p[0], p[1]); }); }) }; }),
      totalArea: r2(rooms.reduce(function (s, r) { return s + r.area; }, 0) * k * k),
      note: 'Room areas are measured to wall centrelines.'
    };
  }
  function r3(v) { return Math.round(v * 1000) / 1000; }

  // ---- editing helpers used by the editor
  // snap a pointer position to a wall end, then to a wall, then square to `from`
  function snapPoint(m, x, y, tol, from, free) {
    var best = null, bd = tol;
    m.walls.forEach(function (w) { [[w.x1, w.y1], [w.x2, w.y2]].forEach(function (p) { var d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = { x: p[0], y: p[1], on: 'end' }; } }); });
    if (best) return best;
    if (from && !free) {
      var a = Math.atan2(Math.abs(y - from.y), Math.abs(x - from.x));
      if (a < 8 * Math.PI / 180) y = from.y; else if (a > 82 * Math.PI / 180) x = from.x;
    }
    m.walls.forEach(function (w) { var pr = proj(w, x, y); if (pr.t > 0 && pr.t < 1 && pr.d < bd) { bd = pr.d; best = { x: r2(pr.x), y: r2(pr.y), on: 'wall' }; } });
    if (best && from && !free) { // keep the square direction when landing on a wall
      if (y === from.y && best.y !== from.y) { var w2 = wallAt(m, best.x, best.y, tol); if (w2 && isV(w2)) best = { x: w2.x1, y: from.y, on: 'wall' }; }
      else if (x === from.x && best.x !== from.x) { var w3 = wallAt(m, best.x, best.y, tol); if (w3 && isH(w3)) best = { x: from.x, y: w3.y1, on: 'wall' }; }
    }
    return best || { x: r2(x), y: r2(y), on: null };
  }
  function wallAt(m, x, y, tol) {
    var best = null, bd = tol;
    m.walls.forEach(function (w) { var pr = proj(w, x, y); if (pr.t >= 0 && pr.t <= 1 && pr.d < bd) { bd = pr.d; best = w; } });
    return best;
  }
  // move every wall end at (x0,y0) to (x1,y1)
  function moveNode(m, x0, y0, x1, y1) {
    m.walls.forEach(function (w) {
      if (w.x1 === x0 && w.y1 === y0) { w.x1 = x1; w.y1 = y1; }
      if (w.x2 === x0 && w.y2 === y0) { w.x2 = x1; w.y2 = y1; }
    });
  }

  g.STRUCT = {
    empty: empty, fromAI: fromAI, rebuild: rebuild, faces: faces, validate: validate, toMetres: toMetres,
    scaleFromDims: scaleFromDims, openingAbs: openingAbs, attach: attach, snapPoint: snapPoint, wallAt: wallAt,
    moveNode: moveNode, nextId: nextId, len: len, proj: proj, inside: inside, tolerances: tolerances
  };
})(typeof window !== 'undefined' ? window : globalThis);
