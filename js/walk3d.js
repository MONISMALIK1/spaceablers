// Spaceablers — first-person office walk. Builds the planned office from assets/walkthrough/office.json
// (the planner's scene file) with three.js and lets the visitor walk it at eye level.
// Plan x -> three x, plan y (0 = back wall, D = shopfront) -> three z, height -> y. Metres.
(function () {
  'use strict';
  var root = document.getElementById('walk');
  if (!root || !window.THREE) return;
  var T = window.THREE;
  var canvas = document.getElementById('walk-canvas'), startEl = document.getElementById('walk-start'),
    goBtn = document.getElementById('walk-go'), roomEl = document.getElementById('walk-room'),
    resetBtn = document.getElementById('walk-reset'), fullBtn = document.getElementById('walk-full'),
    stickEl = document.getElementById('walk-stick'), msgEl = document.getElementById('walk-msg');

  var EYE = 1.6, H = 2.8, R = 0.26, WALK = 1.4, RUN = 2.8, TURN = 1.9;
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var touchy = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  var renderer;
  try { renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true }); }
  catch (e) { fail('Your browser could not start 3D. Try a recent Chrome, Safari or Edge.'); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  var scene = new T.Scene(); scene.background = new T.Color('#b9c8d2');
  var cam = new T.PerspectiveCamera(70, 16 / 9, 0.05, 150); cam.rotation.order = 'YXZ';

  var S, W, D, rooms = [], solids = [], doors = [];
  var me = { x: 0, z: 0, yaw: 0, pitch: 0, bob: 0 }, home = { x: 0, z: 0, yaw: 0 };
  var keys = {}, stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, look = { id: null, x: 0, y: 0 };
  var walking = false, locked = false, raf = 0, last = 0, ready = false;

  function fail(text) { if (msgEl) { msgEl.textContent = text; msgEl.hidden = false; } if (startEl) startEl.hidden = true; }

  // ---------------------------------------------------------------- materials and primitives
  var MATS = {}, UNIT = new T.BoxGeometry(1, 1, 1);
  function mat(color, rough, metal, opacity, emissive) {
    var k = [color, rough, metal, opacity, emissive].join('|');
    if (!MATS[k]) {
      var o = { color: color, roughness: rough == null ? 0.7 : rough, metalness: metal || 0 };
      if (opacity != null && opacity < 1) { o.transparent = true; o.opacity = opacity; o.depthWrite = false; }
      if (emissive) { o.emissive = new T.Color(color); o.emissiveIntensity = emissive; }
      MATS[k] = new T.MeshStandardMaterial(o);
    }
    return MATS[k];
  }
  function box(parent, sx, sy, sz, x, y, z, m) {
    var b = new T.Mesh(UNIT, m); b.scale.set(sx, sy, sz); b.position.set(x, y, z); parent.add(b); return b;
  }
  function block(x0, x1, z0, z1) { solids.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) }); }

  // ---------------------------------------------------------------- build the scene from the plan
  function build(data) {
    S = data; W = S.W; D = S.D; rooms = S.rooms || [];
    var C = (S.style && S.style.c) || {};
    // street, pavement, slab, floors, ceiling
    box(scene, 80, 0.02, 60, W / 2, -0.03, D + 10, mat('#3a3e41', 0.95));
    box(scene, W + 12, 0.04, 3.2, W / 2, -0.01, D + 1.6, mat('#b7b3aa', 0.9));
    box(scene, W + 0.5, 0.04, D + 0.25, W / 2, -0.015, D / 2, mat(C.service || '#b9bcbd', 0.8));
    rooms.forEach(function (r) {
      box(scene, r.w, 0.01, r.h, r.x + r.w / 2, 0.005 + (r.cat === 'public' ? 0.001 : 0), r.y + r.h / 2,
        mat(r.color || '#999', r.cat === 'public' || r.cat === 'work' ? 0.4 : 0.65));
    });
    box(scene, W + 0.25, 0.08, D + 0.25, W / 2, H + 0.04, D / 2, mat('#f2f1ee', 0.9));

    // walls, cut around their openings; full-height and below-sill pieces block the walker
    var wallM = mat(C.wall || '#f1f0ec', 0.85), frameM = mat(C.metal || '#2e3438', 0.35, 0.6),
      glassM = mat('#dce9ec', 0.05, 0, 0.2), skirtM = mat(C.wood || '#c6a77d', 0.6);
    (S.walls || []).forEach(function (w) {
      var ax = w.start[0], az = w.start[1], bx = w.end[0], bz = w.end[1], t = w.thickness;
      var L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, ang = Math.atan2(-uz, ux);
      var g = new T.Group(); g.position.set(ax, 0, az); g.rotation.y = ang; scene.add(g);
      var pieces = [], cur = -t / 2;
      (w.openings || []).slice().sort(function (p, q) { return p.along - q.along; }).forEach(function (o) {
        var o0 = o.along - o.width / 2, o1 = o.along + o.width / 2, sill = o.sill || 0, top = sill + o.height;
        if (o0 > cur + 0.01) pieces.push([cur, o0, 0, H]);
        if (sill > 0) pieces.push([o0, o1, 0, sill]);
        if (top < H - 0.01) pieces.push([o0, o1, top, H]);
        cur = o1;
        if (o.kind === 'window') {
          box(g, o.width, o.height, 0.012, o.along, sill + o.height / 2, 0, glassM);
          box(g, o.width, 0.05, t + 0.02, o.along, sill + 0.025, 0, frameM);
          box(g, o.width, 0.05, t + 0.02, o.along, top - 0.025, 0, frameM);
          [-o.width / 2 + 0.025, o.width / 2 - 0.025, 0].forEach(function (d) { box(g, 0.05, o.height, t + 0.02, o.along + d, sill + o.height / 2, 0, frameM); });
        } else {
          [-1, 1].forEach(function (s) { box(g, 0.06, o.height + 0.06, t + 0.04, o.along + s * (o.width / 2 + 0.03), (o.height + 0.06) / 2, 0, frameM); });
          box(g, o.width + 0.12, 0.06, t + 0.04, o.along, o.height + 0.03, 0, frameM);
          if (o.name === 'Entrance') {   // sliding glass doors that part as you walk up
            var lw = o.width / 2 - 0.02, cx = ax + ux * o.along, cz = az + uz * o.along;
            [-1, 1].forEach(function (s) {
              var leaf = new T.Group(); g.add(leaf);
              box(leaf, lw, o.height - 0.02, 0.02, 0, o.height / 2, 0, glassM);
              box(leaf, lw, 0.1, 0.045, 0, 0.05, 0, frameM);
              box(leaf, 0.03, o.height - 0.02, 0.045, -s * lw / 2, o.height / 2, 0, frameM);
              doors.push({ leaf: leaf, base: o.along + s * lw / 2, slide: s * (lw + 0.02), x: cx, z: cz, open: 0 });
            });
          }
        }
      });
      if (L + t / 2 > cur + 0.01) pieces.push([cur, L + t / 2, 0, H]);
      pieces.forEach(function (p) {
        var s0 = p[0], s1 = p[1], z0 = p[2], z1 = p[3];
        box(g, s1 - s0, z1 - z0, t, (s0 + s1) / 2, (z0 + z1) / 2, 0, wallM);
        if (z0 > 0) return;
        box(g, s1 - s0, 0.1, t + 0.03, (s0 + s1) / 2, 0.05, 0, skirtM);
        var h = t / 2, xa = ax + ux * s0, za = az + uz * s0, xb = ax + ux * s1, zb = az + uz * s1;
        block(Math.min(xa, xb) - (uz ? h : 0), Math.max(xa, xb) + (uz ? h : 0), Math.min(za, zb) - (ux ? h : 0), Math.max(za, zb) + (ux ? h : 0));
      });
    });
    // keep the walker on the street side of the building
    block(-30, 0, -30, D); block(W, 30, -30, D); block(-30, 30, -30, 0);

    featureWall(C); furniture(C); fascia(); lights(C);
    var ent = doors[0];
    home.x = ent ? ent.x : W / 2; home.z = D + 2.6; home.yaw = 0;
    reset();
  }

  function featureWall(C) {   // timber slats on the long side wall of the main room, as in the film
    var mr = rooms[0]; if (!mr) return;
    var z0 = mr.y + 0.15, z1 = mr.y + mr.h - 0.15, n = Math.floor((z1 - z0) / 0.1), slat = mat(C.wood || '#c6a77d', 0.75);
    var inst = new T.InstancedMesh(UNIT, slat, n), m4 = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(0.035, H - 0.14, 0.05);
    for (var i = 0; i < n; i++) { m4.compose(new T.Vector3(0.125 + 0.03, 0.12 + (H - 0.14) / 2, z0 + 0.05 + i * 0.1), q, s); inst.setMatrixAt(i, m4); }
    scene.add(inst);
    box(scene, 0.02, H - 0.14, z1 - z0, 0.135, 0.12 + (H - 0.14) / 2, (z0 + z1) / 2, mat(C.accent || '#3d6b73', 0.9));
  }

  function furniture(C) {
    var scrM = mat('#15181a', 0.25, 0.3), glowM = mat('#9fc3d8', 0.2, 0, 1, 0.9),
      lampM = mat(C.metal || '#2e3438', 0.35, 0.7), diffM = mat('#fff4e6', 0.4, 0, 1, 1.4);
    (S.items || []).forEach(function (it) {
      var g = new T.Group(), rot = (it.rotation || 0) * Math.PI / 180;
      g.position.set(it.position[0], 0, it.position[2]); g.rotation.y = rot; scene.add(g);
      var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, top = 0;
      it.parts.forEach(function (p) {
        var m = p.mat || {}, mm = mat(m.color || '#888', m.roughness, m.metalness, m.opacity), r, mesh;
        if (p.t === 'box') { box(g, p.a[0], p.a[1], p.a[2], p.pos[0], p.pos[1], p.pos[2], mm); r = [p.a[0] / 2, p.a[2] / 2]; top = Math.max(top, p.pos[1] + p.a[1] / 2); }
        else {
          mesh = new T.Mesh(p.t === 'cyl' ? new T.CylinderGeometry(p.a[0], p.a[1], p.a[2], p.a[3] || 20) : new T.IcosahedronGeometry(p.a[0], p.a[1] || 1), mm);
          mesh.position.set(p.pos[0], p.pos[1], p.pos[2]); g.add(mesh);
          var rr = p.t === 'cyl' ? Math.max(p.a[0], p.a[1]) : p.a[0]; r = [rr, rr];
        }
        x0 = Math.min(x0, p.pos[0] - r[0]); x1 = Math.max(x1, p.pos[0] + r[0]); z0 = Math.min(z0, p.pos[2] - r[1]); z1 = Math.max(z1, p.pos[2] + r[1]);
      });
      // footprint in plan, rotated, so furniture is solid
      var c = Math.cos(rot), s = Math.sin(rot), xs = [], zs = [];
      [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].forEach(function (k) { xs.push(it.position[0] + k[0] * c + k[1] * s); zs.push(it.position[2] - k[0] * s + k[1] * c); });
      block(Math.min.apply(0, xs), Math.max.apply(0, xs), Math.min.apply(0, zs), Math.max.apply(0, zs));

      if (it.category === 'desk') {
        // the screen sits on the far edge from this desk's chair, lit side towards the seat
        var dd = 2 * (z1 > -z0 ? z1 : -z0), side = -1, best = 1.3;
        S.items.forEach(function (o) {
          if (!/chair/i.test(o.name)) return;
          var dx = o.position[0] - it.position[0], dz = o.position[2] - it.position[2], dist = Math.hypot(dx, dz);
          if (dist < best) { best = dist; side = (dx * s + dz * c) > 0 ? -1 : 1; }
        });
        var e = dd / 2;
        box(g, 0.6, 0.36, 0.02, 0, 1.07, side * (e - 0.12), scrM);
        box(g, 0.56, 0.32, 0.004, 0, 1.07, side * (e - 0.131), glowM);
        box(g, 0.04, 0.14, 0.04, 0, 0.82, side * (e - 0.1), scrM);
        box(g, 0.22, 0.012, 0.16, 0, 0.756, side * (e - 0.12), scrM);
        box(g, 0.44, 0.015, 0.14, 0, 0.758, side * (e - 0.42), scrM);
        box(g, 1.2, 0.05, 0.07, 0, 2.45, 0, lampM); box(g, 1.16, 0.005, 0.05, 0, 2.422, 0, diffM);
        box(g, 0.006, H - 2.475, 0.006, 0, (H + 2.475) / 2, 0, lampM);
      }
      if (it.category === 'table' || it.category === 'counter') {
        box(g, 0.008, 0.62, 0.008, 0, H - 0.31, 0, lampM);
        var shade = new T.Mesh(new T.CylinderGeometry(0.04, 0.17, 0.18, 24, 1, true), lampM); shade.position.set(0, H - 0.71, 0); g.add(shade);
        var bulb = new T.Mesh(new T.IcosahedronGeometry(0.045, 2), mat('#ffd9a8', 0.3, 0, 1, 2)); bulb.position.set(0, H - 0.78, 0); g.add(bulb);
      }
    });
  }

  function fascia() {   // dark sign band over the shopfront, lettered on a canvas
    var cw = 2048, ch = Math.round(2048 * 0.5 / W), cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    var x = cv.getContext('2d'); x.fillStyle = '#16191b'; x.fillRect(0, 0, cw, ch);
    x.fillStyle = '#c8b08a'; x.font = '700 ' + Math.round(ch * 0.5) + 'px "Familjen Grotesk", "IBM Plex Sans", sans-serif';
    x.textBaseline = 'middle'; x.textAlign = 'center';
    x.fillText('SPACEABLERS', cw * Math.min(0.88, (doors.length ? doors[0].x : W / 2) / W), ch * 0.54);   // over the entrance
    var tex = new T.CanvasTexture(cv);
    var m = new T.Mesh(UNIT, [mat('#16191b'), mat('#16191b'), mat('#16191b'), mat('#16191b'), new T.MeshStandardMaterial({ map: tex, roughness: 0.6 }), mat('#16191b')]);
    m.scale.set(W, 0.5, 0.06); m.position.set(W / 2, H - 0.3, D + 0.16); scene.add(m);
  }

  function lights() {
    scene.add(new T.HemisphereLight(0xf2eee6, 0x8a867f, 0.55));
    scene.add(new T.AmbientLight(0xffffff, 0.14));
    var sun = new T.DirectionalLight(0xfff3e2, 0.35); sun.position.set(-6, 14, 20); scene.add(sun);
    rooms.forEach(function (r) {   // one warm fill per room, more in the big workspace
      var n = r.w * r.h > 60 ? 3 : 1;
      for (var i = 0; i < n; i++) {
        var l = new T.PointLight(0xffe2c4, r.w * r.h > 60 ? 0.22 : 0.16, Math.max(r.w, r.h) * 1.4, 1.2);
        l.position.set(r.x + r.w * (i + 0.5) / n, H - 0.05, r.y + r.h / 2); scene.add(l);
      }
    });
  }

  // ---------------------------------------------------------------- movement and collision
  function hit(x, z) {
    for (var i = 0; i < solids.length; i++) { var b = solids[i]; if (x > b.x0 - R && x < b.x1 + R && z > b.z0 - R && z < b.z1 + R) return true; }
    return x < -6 || x > W + 6 || z > D + 6;
  }
  function move(dx, dz) {   // slide along walls: try each axis on its own
    if (!hit(me.x + dx, me.z)) me.x += dx;
    if (!hit(me.x, me.z + dz)) me.z += dz;
  }
  function roomAt(x, z) {
    if (z > D) return 'Street · shopfront';
    for (var i = 0; i < rooms.length; i++) { var r = rooms[i]; if (x >= r.x && x <= r.x + r.w && z >= r.y && z <= r.y + r.h) return rooms[i].name; }
    return 'Doorway';
  }
  var lastRoom = '';
  function step(dt) {
    var f = 0, s = 0, turn = 0;
    if (keys.KeyW || keys.ArrowUp) f += 1;
    if (keys.KeyS || keys.ArrowDown) f -= 1;
    if (keys.KeyD) s += 1;
    if (keys.KeyA) s -= 1;
    if (keys.ArrowLeft || keys.KeyQ) turn += 1;
    if (keys.ArrowRight || keys.KeyE) turn -= 1;
    if (stick.id !== null) { f -= stick.y; s += stick.x; }
    me.yaw += turn * TURN * dt;
    var len = Math.hypot(f, s);
    if (len > 1) { f /= len; s /= len; len = 1; }
    var v = (keys.ShiftLeft || keys.ShiftRight ? RUN : WALK) * dt, sy = Math.sin(me.yaw), cy = Math.cos(me.yaw);
    if (len > 0.01) {
      move((-sy * f + cy * s) * v, (-cy * f - sy * s) * v);
      me.bob += v * 5.2;
    }
    doors.forEach(function (d) {
      var near = Math.hypot(me.x - d.x, me.z - d.z) < 2.6 ? 1 : 0;
      d.open += (near - d.open) * Math.min(1, dt * 4);
      d.leaf.position.x = d.base + d.slide * d.open;
    });
    cam.position.set(me.x, EYE + (calm ? 0 : Math.sin(me.bob) * 0.018), me.z);
    cam.rotation.set(me.pitch, me.yaw, 0);
    var name = roomAt(me.x, me.z);
    if (name !== lastRoom) { lastRoom = name; if (roomEl) roomEl.textContent = name; }
  }
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    step(dt); renderer.render(scene, cam);
    var busy = doors.some(function (d) { var tgt = Math.hypot(me.x - d.x, me.z - d.z) < 2.6 ? 1 : 0; return Math.abs(d.open - tgt) > 0.002; });
    raf = (walking || busy) ? requestAnimationFrame(frame) : 0;
  }
  function kick() { if (ready && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function reset() { me.x = home.x; me.z = home.z; me.yaw = home.yaw; me.pitch = -0.04; kick(); }

  // ---------------------------------------------------------------- input: pointer lock + keys on desktop, stick + drag on touch
  function begin() {
    walking = true; root.classList.add('is-walking'); startEl.hidden = true;
    if (!touchy && canvas.requestPointerLock) { try { var p = canvas.requestPointerLock(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    root.focus({ preventScroll: true }); kick();
  }
  function pause() {
    walking = false; keys = {}; stick.id = null; look.id = null; if (stickEl) stickEl.hidden = true;
    root.classList.remove('is-walking'); startEl.hidden = false;
    goBtn.querySelector('.lbl').textContent = 'Keep walking';
  }
  goBtn.addEventListener('click', begin);
  document.addEventListener('pointerlockchange', function () {
    var was = locked; locked = document.pointerLockElement === canvas;
    if (was && !locked && walking) pause();
  });
  document.addEventListener('mousemove', function (e) {
    if (!locked) return;
    me.yaw -= e.movementX * 0.0022; me.pitch = Math.max(-1.2, Math.min(1.2, me.pitch - e.movementY * 0.0022));
  });
  var CODES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'];
  window.addEventListener('keydown', function (e) {
    if (!walking) return;
    if (e.code === 'Escape') { if (!locked) pause(); return; }
    if (CODES.indexOf(e.code) < 0) return;
    keys[e.code] = true; e.preventDefault(); kick();
  });
  window.addEventListener('keyup', function (e) { delete keys[e.code]; });
  window.addEventListener('blur', function () { keys = {}; });

  // touch and unlocked mouse: left part of the view is a move stick, the rest drags the view
  canvas.addEventListener('pointerdown', function (e) {
    if (!walking) return;
    if (locked) return;
    var rc = canvas.getBoundingClientRect(), lx = e.clientX - rc.left, ly = e.clientY - rc.top;
    if (e.pointerType !== 'mouse' && lx < rc.width * 0.42 && stick.id === null) {
      stick.id = e.pointerId; stick.ox = lx; stick.oy = ly; stick.x = stick.y = 0;
      if (stickEl) { stickEl.hidden = false; stickEl.style.left = lx + 'px'; stickEl.style.top = ly + 'px'; stickEl.firstElementChild.style.transform = ''; }
    } else if (look.id === null) { look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; }
    try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
    e.preventDefault(); kick();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerId === stick.id) {
      var rc = canvas.getBoundingClientRect(), dx = e.clientX - rc.left - stick.ox, dy = e.clientY - rc.top - stick.oy, m = Math.hypot(dx, dy), max = 46;
      if (m > max) { dx *= max / m; dy *= max / m; }
      stick.x = dx / max; stick.y = dy / max;
      if (stickEl) stickEl.firstElementChild.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    } else if (e.pointerId === look.id) {
      var k = e.pointerType === 'mouse' ? 0.004 : 0.006;
      me.yaw += (e.clientX - look.x) * k; me.pitch = Math.max(-1.2, Math.min(1.2, me.pitch + (e.clientY - look.y) * k));
      look.x = e.clientX; look.y = e.clientY;
    }
  });
  function lift(e) {
    if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; if (stickEl) stickEl.hidden = true; }
    if (e.pointerId === look.id) look.id = null;
  }
  canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  if (resetBtn) resetBtn.addEventListener('click', function () { reset(); if (walking && !touchy && !locked) begin(); });
  var fsEl = root.requestFullscreen ? 'requestFullscreen' : root.webkitRequestFullscreen ? 'webkitRequestFullscreen' : null;
  if (fullBtn) {
    if (!fsEl) fullBtn.hidden = true;
    else fullBtn.addEventListener('click', function () {
      if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else { root[fsEl](); if (!walking) begin(); }
    });
  }

  // ---------------------------------------------------------------- size, load
  function fit() {
    var w = root.clientWidth, h = root.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    if (ready && !raf) renderer.render(scene, cam);
  }
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(root); else window.addEventListener('resize', fit);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { if (!es[0].isIntersecting && walking && !locked) pause(); }, { threshold: 0.2 }).observe(root);

  var hint = root.querySelector('.walk-keys');
  if (hint && touchy) hint.textContent = 'Drag on the left to walk, drag on the right to look around.';
  fetch(root.getAttribute('data-plan'))
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) { build(data); ready = true; fit(); root.classList.add('is-ready'); goBtn.disabled = false; step(0); renderer.render(scene, cam); })
    .catch(function () { fail('The office plan did not load. Refresh the page to try again.'); });
})();
