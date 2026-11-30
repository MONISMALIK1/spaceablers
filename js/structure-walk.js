// Spaceablers — walking a read floor plan (no DOM, no three.js; tested in Node).
// Input is STRUCT.toMetres() output (metres, x right, y down the plan). Provides:
//   prepare(s)  -> blocking wall pieces, rooms with a point well inside each, doors joining rooms, a start point
//   collide()   -> keeps a walker of radius R out of walls and columns
//   roomAt()    -> which room a point is in
//   tour()      -> a route from the entrance through every reachable room, never through a wall
(function (g) {
  'use strict';
  var SILL_BLOCKS = true; // window sills stop the walker like walls

  function inside(poly, x, y) {
    var c = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function inRoom(r, x, y) { return inside(r.polygon, x, y) && !r.holes.some(function (h) { return inside(h, x, y); }); }
  function segPt(ax, ay, bx, by, x, y) { // distance from point to segment, and the closest point
    var dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)) : 0;
    var px = ax + t * dx, py = ay + t * dy; return { d: Math.hypot(x - px, y - py), x: px, y: py };
  }
  function cross(p, q, r) { return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); }
  function segSeg(a, b, c, d) { // distance between two segments
    var d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
    if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)) && d1 && d2 && d3 && d4) return 0;
    return Math.min(segPt(a[0], a[1], b[0], b[1], c[0], c[1]).d, segPt(a[0], a[1], b[0], b[1], d[0], d[1]).d,
      segPt(c[0], c[1], d[0], d[1], a[0], a[1]).d, segPt(c[0], c[1], d[0], d[1], b[0], b[1]).d);
  }
  // the point inside a room farthest from its edges (sampled), so a tour stop is never against a wall
  function innerPoint(r) {
    var xs = r.polygon.map(function (p) { return p[0]; }), ys = r.polygon.map(function (p) { return p[1]; });
    var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, ys), y1 = Math.max.apply(0, ys), best = null, bd = -1, N = 24;
    var edges = [r.polygon].concat(r.holes);
    for (var i = 1; i < N; i++) for (var j = 1; j < N; j++) {
      var x = x0 + (x1 - x0) * i / N, y = y0 + (y1 - y0) * j / N;
      if (!inRoom(r, x, y)) continue;
      var m = Infinity;
      edges.forEach(function (p) { for (var k = 0; k < p.length; k++) { var a = p[k], b = p[(k + 1) % p.length]; m = Math.min(m, segPt(a[0], a[1], b[0], b[1], x, y).d); } });
      if (m > bd) { bd = m; best = [x, y]; }
    }
    return best || r.polygon[0];
  }

  function prepare(s) {
    var segs = [], doors = [], byWall = {};
    s.openings.forEach(function (o) { (byWall[o.wall] = byWall[o.wall] || []).push(o); });
    s.walls.forEach(function (w) {
      var ax = w.a[0], ay = w.a[1], bx = w.b[0], by = w.b[1], L = Math.hypot(bx - ax, by - ay); if (L < 0.01) return;
      var ux = (bx - ax) / L, uy = (by - ay) / L, h = Math.max(0.025, w.thickness / 2), at = function (d) { return [ax + ux * d, ay + uy * d]; };
      var ops = (byWall[w.id] || []).map(function (o) { var d = (o.centre[0] - ax) * ux + (o.centre[1] - ay) * uy; return { a: Math.max(0, d - o.width / 2), b: Math.min(L, d + o.width / 2), o: o }; })
        .sort(function (p, q) { return p.a - q.a; });
      var s0 = 0;
      ops.forEach(function (p) {
        if (p.a > s0) segs.push({ a: at(s0), b: at(p.a), h: h });
        if (p.o.kind === 'window' && SILL_BLOCKS) segs.push({ a: at(p.a), b: at(p.b), h: h });
        else doors.push({ c: p.o.centre, n: [-uy, ux], w: p.b - p.a, ext: !!w.exterior, kind: p.o.kind });
        s0 = Math.max(s0, p.b);
      });
      if (L - s0 > 0.01) segs.push({ a: at(s0), b: [bx, by], h: h });
    });
    s.columns.forEach(function (c) { // a column is four short walls
      var p = [[c.at[0], c.at[1]], [c.at[0] + c.w, c.at[1]], [c.at[0] + c.w, c.at[1] + c.d], [c.at[0], c.at[1] + c.d]];
      for (var k = 0; k < 4; k++) segs.push({ a: p[k], b: p[(k + 1) % 4], h: 0.01 });
    });
    var rooms = s.rooms.map(function (r) { return { name: r.name, area: r.area, polygon: r.polygon, holes: r.holes, inner: innerPoint(r) }; });
    var nav = { segs: segs, rooms: rooms, doors: doors };
    // which rooms each door joins: look a little to each side of it
    doors.forEach(function (d) {
      var off = Math.max(0.35, d.w * 0.4);
      d.side = [1, -1].map(function (k) { return roomAt(nav, d.c[0] + d.n[0] * off * k, d.c[1] + d.n[1] * off * k); });
    });
    nav.start = startPoint(nav);
    return nav;
  }
  function roomAt(nav, x, y) {
    for (var i = 0; i < nav.rooms.length; i++) if (inRoom(nav.rooms[i], x, y)) return i;
    return -1;
  }
  // just inside the widest door that leads in from outside; else the middle of the biggest room
  function startPoint(nav) {
    var ent = nav.doors.filter(function (d) { return (d.side[0] < 0) !== (d.side[1] < 0); }).sort(function (a, b) { return b.w - a.w; })[0];
    if (ent) {
      var k = ent.side[0] >= 0 ? 1 : -1, dir = [ent.n[0] * k, ent.n[1] * k], room = ent.side[0] >= 0 ? ent.side[0] : ent.side[1];
      var p = clearAlong(nav, ent.c, dir, 1.0);
      return { x: p[0], y: p[1], dx: dir[0], dy: dir[1], room: room, door: ent };
    }
    var big = nav.rooms.map(function (r, i) { return i; }).sort(function (a, b) { return nav.rooms[b].area - nav.rooms[a].area; })[0];
    if (big == null) return null;
    var r = nav.rooms[big]; return { x: r.inner[0], y: r.inner[1], dx: 0, dy: -1, room: big, door: null };
  }
  function clearAlong(nav, c, dir, want) { // step into the room, but not into the wall opposite
    for (var t = want; t > 0.3; t -= 0.1) { var p = [c[0] + dir[0] * t, c[1] + dir[1] * t]; if (clearance(nav, p[0], p[1]) > 0.3) return p; }
    return [c[0] + dir[0] * 0.4, c[1] + dir[1] * 0.4];
  }
  function clearance(nav, x, y) {
    var m = Infinity; nav.segs.forEach(function (s) { m = Math.min(m, segPt(s.a[0], s.a[1], s.b[0], s.b[1], x, y).d - s.h); }); return m;
  }

  // push a walker (radius R) at x,y out of every wall piece it overlaps
  function collide(nav, x, y, R) {
    for (var it = 0; it < 4; it++) {
      var moved = false;
      nav.segs.forEach(function (s) {
        var c = segPt(s.a[0], s.a[1], s.b[0], s.b[1], x, y), need = s.h + R;
        if (c.d < need) {
          var nx = c.d > 1e-6 ? (x - c.x) / c.d : -(s.b[1] - s.a[1]), ny = c.d > 1e-6 ? (y - c.y) / c.d : (s.b[0] - s.a[0]);
          var nl = Math.hypot(nx, ny) || 1; x = c.x + nx / nl * need; y = c.y + ny / nl * need; moved = true;
        }
      });
      if (!moved) break;
    }
    return [x, y];
  }

  // ---- guided tour
  function clear(nav, p, q, gap) { return nav.segs.every(function (s) { return segSeg(p, q, s.a, s.b) > s.h + gap; }); }
  // shortest wall-free path inside one room from p to q, via points just inside the room's corners
  function roomPath(nav, ri, p, q) {
    var GAP = 0.2;
    if (clear(nav, p, q, GAP)) return [q];
    var r = nav.rooms[ri], pts = [p, q];
    [r.polygon].concat(r.holes).forEach(function (poly, hole) {
      for (var k = 0; k < poly.length; k++) {
        var a = poly[(k - 1 + poly.length) % poly.length], b = poly[k], c = poly[(k + 1) % poly.length];
        var u = norm([a[0] - b[0], a[1] - b[1]]), v = norm([c[0] - b[0], c[1] - b[1]]), bis = norm([u[0] + v[0], u[1] + v[1]]);
        if (!bis[0] && !bis[1]) bis = [-u[1], u[0]];
        [1, -1].forEach(function (sg) { var o = [b[0] + bis[0] * 0.6 * sg, b[1] + bis[1] * 0.6 * sg]; if (inRoom(r, o[0], o[1])) pts.push(o); });
      }
    });
    var n = pts.length, dist = pts.map(function () { return Infinity; }), prev = pts.map(function () { return -1; }), done = pts.map(function () { return false; });
    dist[0] = 0;
    for (var round = 0; round < n; round++) {
      var u = -1; for (var i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || dist[u] === Infinity) break; done[u] = true; if (u === 1) break;
      for (var j = 0; j < n; j++) if (!done[j] && clear(nav, pts[u], pts[j], GAP)) {
        var dd = dist[u] + Math.hypot(pts[j][0] - pts[u][0], pts[j][1] - pts[u][1]);
        if (dd < dist[j]) { dist[j] = dd; prev[j] = u; }
      }
    }
    if (prev[1] < 0) return [q]; // no wall-free path found; go straight (tour test reports this)
    var out = [], k2 = 1; while (k2 > 0) { out.unshift(pts[k2]); k2 = prev[k2]; }
    return out;
  }
  function norm(v) { var l = Math.hypot(v[0], v[1]); return l ? [v[0] / l, v[1] / l] : [0, 0]; }

  // Depth-first through doors from the start room. Waypoints: { x, y, room, look: true at room stops }.
  function tour(nav) {
    var st = nav.start; if (!st) return [];
    var seen = {}, path = [{ x: st.x, y: st.y, room: st.room }];
    var here = [st.x, st.y];
    function go(ri, to, look) { roomPath(nav, ri, here, to).forEach(function (p) { path.push({ x: p[0], y: p[1], room: ri }); }); here = to; if (look) path[path.length - 1].look = true; }
    function visit(ri) {
      seen[ri] = true;
      go(ri, nav.rooms[ri].inner, true);
      nav.doors.forEach(function (d) {
        var k = d.side[0] === ri ? 0 : d.side[1] === ri ? 1 : -1; if (k < 0) return;
        var nx = d.side[1 - k]; if (nx < 0 || seen[nx]) return;
        var sg = k === 0 ? 1 : -1, off = 0.6, near = [d.c[0] + d.n[0] * off * sg, d.c[1] + d.n[1] * off * sg], far = [d.c[0] - d.n[0] * off * sg, d.c[1] - d.n[1] * off * sg];
        go(ri, near); path.push({ x: d.c[0], y: d.c[1], room: -1 }); path.push({ x: far[0], y: far[1], room: nx }); here = far;
        var mark = path.length;
        visit(nx);
        // come back through the same door (trimmed later if nothing new follows)
        go(nx, far); path.push({ x: d.c[0], y: d.c[1], room: -1, back: mark }); path.push({ x: near[0], y: near[1], room: ri }); here = near;
      });
    }
    if (st.room >= 0) visit(st.room);
    // drop the walk back at the very end
    var lastLook = 0; path.forEach(function (p, i) { if (p.look) lastLook = i; });
    return path.slice(0, lastLook + 1);
  }

  g.STRUCT_WALK = { prepare: prepare, collide: collide, roomAt: roomAt, tour: tour, segSeg: segSeg, clearance: clearance, inRoom: inRoom };
})(typeof window !== 'undefined' ? window : globalThis);
