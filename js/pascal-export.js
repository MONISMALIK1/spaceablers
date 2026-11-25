// Spaceablers -> Pascal: turns a planner result into a Pascal `author_scene` payload.
// Plan x stays x; plan y (depth, 0 = back wall) becomes Pascal z. Metres throughout.
// Walls become centerlines with their openings, rooms become seeds with floor finishes,
// and every furniture piece becomes a small three.js module (Pascal's add_object contract).
(function (g) {
  'use strict';
  var H = 2.8, LINTEL = 2.15, F = function (n) { return Math.round(n * 1000) / 1000; };

  // ---- furniture modules: each returns three.js code building the piece in its own frame
  // (bottom centre at the origin, width along X, depth along Z, Y up). Materials are named slot_<finish>.
  function mod(body) {
    return "import * as THREE from 'three'\nexport const mount = 'floor'\nexport default function build() {\n" +
      "  const g = new THREE.Group(), M = {}\n" +
      "  const mat = (n, c, r) => M[n] || (M[n] = Object.assign(new THREE.MeshStandardMaterial({ color: c, roughness: r == null ? 0.7 : r }), { name: 'slot_' + n }))\n" +
      "  const box = (w, h, d, x, y, z, n, c, r) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(n, c, r)); m.position.set(x, y + h / 2, z); g.add(m); return m }\n" +
      "  const cyl = (rt, rb, h, x, y, z, n, c) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 20), mat(n, c)); m.position.set(x, y + h / 2, z); g.add(m); return m }\n" +
      body + "\n  return g\n}\n";
  }
  function legs(W, D, h, c) { // four legs inset from the corners
    var s = '', ix = W / 2 - 0.05, iz = D / 2 - 0.05;
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (k) { s += "  box(0.04, " + F(h) + ", 0.04, " + F(k[0] * ix) + ", 0, " + F(k[1] * iz) + ", 'metal', '" + c.metal + "', 0.4)\n"; });
    return s;
  }
  var BUILD = {
    desk: function (W, D, c) { return legs(W, D, 0.72, c) + "  box(" + W + ", 0.03, " + D + ", 0, 0.72, 0, 'top', '" + c.wood + "')\n"; },
    table: function (W, D, c) { return BUILD.desk(W, D, c); },
    island: function (W, D, c) { return "  box(" + W + ", 0.9, " + D + ", 0, 0, 0, 'body', '" + c.white + "')\n  box(" + F(W + 0.04) + ", 0.04, " + F(D + 0.04) + ", 0, 0.9, 0, 'top', '" + c.stone + "', 0.3)\n"; },
    counter: function (W, D, c) { return BUILD.island(W, D, c); },
    station: function (W, D, c) { // styling or dispensing counter with a mirror
      return "  box(" + W + ", 0.8, " + D + ", 0, 0, 0, 'body', '" + c.wood + "')\n  box(" + W + ", 0.04, " + D + ", 0, 0.8, 0, 'top', '" + c.stone + "', 0.3)\n" +
        "  const mir = box(" + F(W * 0.8) + ", 0.9, 0.02, 0, 1.0, " + F(-D / 2 + 0.02) + ", 'mirror', '#c9d3d6', 0.05); mir.material.metalness = 0.9\n";
    },
    chair: function (W, D, c) { // back on +Z, seat faces -Z
      return legs(W, D, 0.44, c) + "  box(" + W + ", 0.06, " + D + ", 0, 0.44, 0, 'seat', '" + c.fabric + "')\n  box(" + W + ", 0.42, 0.05, 0, 0.5, " + F(D / 2 - 0.025) + ", 'seat', '" + c.fabric + "')\n";
    },
    sofa: function (W, D, c) {
      return "  box(" + W + ", 0.42, " + D + ", 0, 0, 0, 'fabric', '" + c.fabric + "')\n  box(" + W + ", 0.38, 0.2, 0, 0.42, " + F(D / 2 - 0.1) + ", 'fabric', '" + c.fabric + "')\n";
    },
    bench: function (W, D, c) { return "  box(" + W + ", 0.42, " + D + ", 0, 0, 0, 'fabric', '" + c.fabric + "')\n"; },
    bed: function (W, D, c) { // headboard on -Z
      return "  box(" + W + ", 0.3, " + D + ", 0, 0, 0, 'frame', '" + c.wood + "')\n  box(" + F(W - 0.06) + ", 0.22, " + F(D - 0.1) + ", 0, 0.3, 0.03, 'linen', '" + c.white + "', 0.9)\n" +
        "  box(" + W + ", 1.05, 0.08, 0, 0, " + F(-D / 2 + 0.04) + ", 'headboard', '" + c.fabric + "')\n";
    },
    couch: function (W, D, c) { return legs(W, D, 0.6, c) + "  box(" + W + ", 0.1, " + D + ", 0, 0.6, 0, 'pad', '" + c.white + "', 0.9)\n"; },
    plant: function (W, D, c) {
      return "  cyl(" + F(W * 0.32) + ", " + F(W * 0.25) + ", 0.45, 0, 0, 0, 'pot', '" + c.stone + "')\n" +
        "  const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(" + F(W * 0.55) + ", 1), mat('leaf', '#5d7d4c', 0.9)); leaf.position.y = 0.95; g.add(leaf)\n";
    },
    shelf: function (W, D, c, h) {
      var s = "  box(" + W + ", " + h + ", 0.03, 0, 0, " + F(-D / 2 + 0.015) + ", 'frame', '" + c.metal + "', 0.5)\n";
      for (var i = 0; i < 5; i++) s += "  box(" + W + ", 0.025, " + D + ", 0, " + F(0.1 + i * (h - 0.15) / 4) + ", 0, 'shelf', '" + c.wood + "')\n";
      return s;
    },
    rack: function (W, D, c, h) { return BUILD.shelf(W, D, c, h); },
    wardrobe: function (W, D, c, h) { return "  box(" + W + ", " + h + ", " + D + ", 0, 0, 0, 'joinery', '" + c.wood + "')\n"; },
    cabinet: function (W, D, c, h) { return BUILD.wardrobe(W, D, c, h); },
    locker: function (W, D, c, h) { return "  box(" + W + ", " + h + ", " + D + ", 0, 0, 0, 'locker', '" + c.metal + "', 0.45)\n"; },
    fridge: function (W, D, c, h) { return "  const f = box(" + W + ", " + h + ", " + D + ", 0, 0, 0, 'steel', '#c9cdd0', 0.3); f.material.metalness = 0.6\n"; },
    appliance: function (W, D, c, h) { return "  box(" + W + ", " + h + ", " + D + ", 0, 0, 0, 'appliance', '" + c.white + "', 0.4)\n"; },
    wc: function (W, D, c) { return "  box(" + F(W * 0.8) + ", 0.4, " + F(D * 0.7) + ", 0, 0, " + F(D * 0.15) + ", 'ceramic', '#f4f4f2', 0.2)\n  box(" + W + ", 0.35, 0.18, 0, 0.4, " + F(-D / 2 + 0.09) + ", 'ceramic', '#f4f4f2', 0.2)\n"; },
    basin: function (W, D, c) { return "  box(" + W + ", 0.12, " + D + ", 0, 0.73, 0, 'ceramic', '#f4f4f2', 0.2)\n  box(0.08, 0.73, 0.08, 0, 0, 0, 'metal', '" + c.metal + "', 0.4)\n"; },
    washunit: function (W, D, c) {
      return "  box(" + W + ", 0.45, " + F(D * 0.55) + ", 0, 0, " + F(D * 0.2) + ", 'seat', '" + c.fabric + "')\n  box(" + W + ", 0.9, " + F(D * 0.4) + ", 0, 0, " + F(-D * 0.28) + ", 'ceramic', '#f4f4f2', 0.2)\n";
    },
    shower: function (W, D, c) {
      return "  box(" + W + ", 0.05, " + D + ", 0, 0, 0, 'tray', '#f4f4f2', 0.2)\n" +
        "  const gl = new THREE.Mesh(new THREE.BoxGeometry(" + W + ", 2.0, 0.01), new THREE.MeshStandardMaterial({ name: 'glass', color: '#dfeff2', transparent: true, opacity: 0.35 })); gl.position.set(0, 1.05, " + F(D / 2) + "); g.add(gl)\n";
    },
    booth: function (W, D, c, h) { // cubicle: two side panels and a door panel
      return "  box(0.03, " + h + ", " + D + ", " + F(-W / 2 + 0.015) + ", 0.1, 0, 'panel', '" + c.fabric + "')\n  box(0.03, " + h + ", " + D + ", " + F(W / 2 - 0.015) + ", 0.1, 0, 'panel', '" + c.fabric + "')\n" +
        "  box(" + F(W - 0.06) + ", " + h + ", 0.03, 0, 0.1, " + F(D / 2 - 0.015) + ", 'panel', '" + c.fabric + "')\n";
    },
    cardio: function (W, D, c) { // treadmill: deck plus console
      return "  box(" + W + ", 0.2, " + D + ", 0, 0, 0, 'deck', '#2b2f33', 0.6)\n  box(0.05, 1.2, 0.05, " + F(-W / 2 + 0.06) + ", 0.2, " + F(-D / 2 + 0.15) + ", 'metal', '" + c.metal + "', 0.4)\n" +
        "  box(0.05, 1.2, 0.05, " + F(W / 2 - 0.06) + ", 0.2, " + F(-D / 2 + 0.15) + ", 'metal', '" + c.metal + "', 0.4)\n  box(" + W + ", 0.3, 0.25, 0, 1.2, " + F(-D / 2 + 0.15) + ", 'console', '#1d2124', 0.4)\n";
    },
    weights: function (W, D, c, h) {
      var s = '';
      [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (k) { s += "  box(0.07, " + h + ", 0.07, " + F(k[0] * (W / 2 - 0.04)) + ", 0, " + F(k[1] * (D / 2 - 0.04)) + ", 'steel', '" + c.metal + "', 0.35)\n"; });
      return s + "  box(" + W + ", 0.06, 0.06, 0, " + F(h - 0.06) + ", " + F(-D / 2 + 0.04) + ", 'steel', '" + c.metal + "', 0.35)\n  box(" + W + ", 0.06, 0.06, 0, " + F(h - 0.06) + ", " + F(D / 2 - 0.04) + ", 'steel', '" + c.metal + "', 0.35)\n";
    },
    mat: function (W, D, c) { return "  box(" + W + ", 0.012, " + D + ", 0, 0, 0, 'mat', '" + c.accent + "', 0.95)\n"; },
    rug: function (W, D, c) { return "  box(" + W + ", 0.01, " + D + ", 0, 0, 0, 'rug', '" + c.accent + "', 0.95)\n"; },
    podium: function (W, D, c) { return "  box(" + W + ", 0.45, " + D + ", 0, 0, 0, 'podium', '" + c.accent + "', 0.5)\n"; },
    screen: function (W, D, c) { return "  const s = box(" + W + ", 1.0, " + Math.max(0.04, D) + ", 0, 1.1, 0, 'screen', '#15181a', 0.2); s.material.metalness = 0.3\n"; },
    tv: function (W, D, c) { return "  box(" + W + ", 0.45, " + D + ", 0, 0, 0, 'joinery', '" + c.wood + "')\n"; },
    nightstand: function (W, D, c) { return "  box(" + W + ", 0.5, " + D + ", 0, 0, 0, 'joinery', '" + c.wood + "')\n"; }
  };
  var CATEGORY = { desk: 'desk', table: 'table', island: 'table', counter: 'counter', station: 'counter', chair: 'chair', sofa: 'sofa', bench: 'bench', bed: 'bed',
    couch: 'bed', plant: 'plant', shelf: 'shelf', rack: 'shelf', wardrobe: 'wardrobe', cabinet: 'cabinet', locker: 'locker', fridge: 'fridge', appliance: 'appliance',
    wc: 'toilet', basin: 'sink', washunit: 'sink', shower: 'shower', booth: 'partition', cardio: 'fitness', weights: 'fitness', mat: 'rug', rug: 'rug', podium: 'display',
    screen: 'screen', tv: 'cabinet', nightstand: 'nightstand' };

  // Which way a chair's back points: away from the nearest table-like piece in its room.
  function chairTurn(it, items) {
    var best = null, bd = 1e9, cx = it.x + it.w / 2, cz = it.y + it.h / 2;
    items.forEach(function (o) {
      if (o.room !== it.room || !/desk|table|counter|island|station/.test(o.kind)) return;
      var ox = Math.max(o.x, Math.min(cx, o.x + o.w)), oz = Math.max(o.y, Math.min(cz, o.y + o.h)), d = Math.hypot(ox - cx, oz - cz);
      if (d < bd) { bd = d; best = { dx: ox - cx, dz: oz - cz }; }
    });
    if (!best || bd > 1.5) return 0;
    // the back sits opposite the table: back +Z = 0°, -Z = 180°, +X = 90°, -X = -90°
    if (Math.abs(best.dx) > Math.abs(best.dz)) return best.dx > 0 ? -90 : 90;
    return best.dz > 0 ? 180 : 0;
  }

  g.SPACE_PASCAL = function (p, style) {
    var c = style.c, DATA = g.SPACE_DATA, walls = [], rooms = [], items = [], notes = [], wid = 0;

    // ---- walls: split at 'open' sides (no wall there); doors, the entrance and the exit become openings
    p.walls.forEach(function (w) {
      var s0 = w.h ? w.x1 : w.y1, s1 = w.h ? w.x2 : w.y2, runs = [], a = s0;
      w.op.forEach(function (o) { if (o.kind === 'open') { if (o.a > a + 0.05) runs.push([a, o.a]); a = Math.max(a, o.b); } });
      if (s1 > a + 0.05) runs.push([a, s1]);
      runs.forEach(function (run) {
        var pt = function (t) { return w.h ? [F(t), F(w.y1)] : [F(w.x1), F(t)]; };
        var ops = w.op.filter(function (o) { return o.kind !== 'open' && o.a >= run[0] - 0.01 && o.b <= run[1] + 0.01; }).map(function (o) {
          var op = { kind: 'door', along: F((o.a + o.b) / 2 - run[0]), width: F(o.b - o.a), height: LINTEL, sill: 0 };
          if (o.kind === 'entry') { op.type = 'double'; op.style = 'glass'; op.name = 'Entrance'; }
          else if (o.kind === 'exit') { op.style = 'modern'; op.name = 'Emergency exit'; }
          return op;
        });
        walls.push({ id: 'w' + (wid++), start: pt(run[0]), end: pt(run[1]), height: H, thickness: w.ext ? 0.25 : 0.12, color: c.wall, openings: ops,
          skirting: { height: 0.1, color: c.wood } });
      });
    });

    // ---- shopfront glazing on the front wall, either side of the entrance, inside the main room only
    var front = walls.filter(function (w) { return w.start[1] === F(p.D) && w.end[1] === F(p.D); })[0], main = p.rooms[0];
    if (front && !DATA.RESIDENTIAL[p.input.type]) {
      var ent = front.openings.filter(function (o) { return o.name === 'Entrance'; })[0], ex0 = ent ? front.start[0] + ent.along - ent.width / 2 : 1e9;
      var gx0 = main.x + 0.8, gx1 = Math.min(main.x + main.w, ex0) - 0.8, n = Math.floor((gx1 - gx0 + 0.3) / 2.7);
      for (var i = 0; i < n; i++) {
        var cx = gx0 + 1.2 + i * 2.7;
        front.openings.push({ kind: 'window', along: F(cx - front.start[0]), width: 2.4, height: 1.9, sill: 0.25, name: 'Shopfront glazing ' + (i + 1) });
      }
      if (n) notes.push('Shopfront glazing was added on the front wall of the main room; the 2D plan does not draw windows.');
    }
    walls.forEach(function (w) { w.openings.sort(function (a, b) { return a.along - b.along; }); });

    // ---- rooms: a seed per enclosed room; rooms open to the main space become floor regions in it
    var mainRoom = { name: main.name, seed: [F(main.x + main.w / 2), F(main.y + main.h / 2)], floor: c[main.cat], floorRegions: [] };
    rooms.push(mainRoom);
    p.rooms.slice(1).forEach(function (r) {
      var poly = [[F(r.x), F(r.y)], [F(r.x + r.w), F(r.y)], [F(r.x + r.w), F(r.y + r.h)], [F(r.x), F(r.y + r.h)]];
      if (r.open) mainRoom.floorRegions.push({ polygon: poly, finish: c[r.cat] });
      else rooms.push({ name: r.name, seed: [F(r.x + r.w / 2), F(r.y + r.h / 2)], floor: c[r.cat] });
    });
    var openNames = p.rooms.filter(function (r) { return r.open; }).map(function (r) { return r.name; });
    if (openNames.length) notes.push(openNames.join(', ') + ' open onto ' + main.name + ' with no wall, so they are floor areas of that room.');

    // ---- furniture
    p.items.forEach(function (it, k) {
      var meta = DATA.ITEM[it.kind] || ['wood', 0.8], h = meta[1], build = BUILD[it.kind] || BUILD.wardrobe;
      var rot = 0, W = it.w, D = it.h;
      if (it.kind === 'chair') rot = chairTurn(it, p.items);
      if (it.kind === 'bed' && it.back === 'E') { rot = -90; W = it.h; D = it.w; }
      items.push({ id: 'i' + k, name: it.label, category: CATEGORY[it.kind] || 'furniture', rotation: rot,
        position: [F(it.x + it.w / 2), 0, F(it.y + it.h / 2)], code: mod(build(F(W), F(D), c, h)) });
    });

    return {
      payload: { levels: [{ name: 'Ground floor', elevation: 0, walls: walls, rooms: rooms, items: items }], notes: notes },
      summary: { walls: walls.length, rooms: rooms.length, items: items.length }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
