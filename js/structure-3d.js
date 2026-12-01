// Spaceablers — 3D shell of a read floor plan (three.js r128): walls with door and window
// openings cut out, columns and floors. Three ways to look at it:
//   model: orbit the dollhouse from above        walk: first person, walls block you
//   tour:  an automatic walk from the entrance through every room (route from structure-walk.js)
// Input is STRUCT.toMetres() output. Plan x -> world x, plan y -> world z, height -> y.
(function (g) {
  'use strict';
  var H = 3.0, DOOR = 2.1, EYE = 1.6, R = 0.22, SPEED = 1.4, TOUR_SPEED = 1.1, LOOK_TIME = 7;
  var calm = g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var touchy = g.matchMedia && g.matchMedia('(pointer: coarse)').matches;

  g.STRUCT_3D = function (host) {
    var THREE = g.THREE, Wk = g.STRUCT_WALK;
    if (!THREE) { host.innerHTML = '<p class="fallback">The 3D view needs the three.js library, which could not load.</p>'; return null; }
    var renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch (e) { host.innerHTML = '<p class="fallback">This browser cannot show 3D (WebGL is off).</p>'; return null; }
    renderer.setPixelRatio(Math.min(2, g.devicePixelRatio || 1));
    host.appendChild(renderer.domElement); host.classList.add('w3-host');
    var scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 1.6, 0.05, 1000), root = new THREE.Group(), inside = new THREE.Group();
    cam.rotation.order = 'YXZ';
    scene.background = new THREE.Color(0x1d2225); scene.add(root); scene.add(inside);
    var hemi = new THREE.HemisphereLight(0xffffff, 0x6f6a63, 0.75); scene.add(hemi);
    var sun = new THREE.DirectionalLight(0xfff4e6, 0.55); sun.position.set(-20, 40, 25); scene.add(sun);
    var mat = {
      wall: new THREE.MeshLambertMaterial({ color: 0xf0eee9 }), ext: new THREE.MeshLambertMaterial({ color: 0xd9d4ca }),
      col: new THREE.MeshLambertMaterial({ color: 0x9a968f }), floor: new THREE.MeshLambertMaterial({ color: 0xc9b89a, side: THREE.DoubleSide }),
      // lights shine down, so the ceiling would render dark; it carries its own soft glow instead
      ceil: new THREE.MeshLambertMaterial({ color: 0xf6f5f1, emissive: 0x9c9993, side: THREE.DoubleSide }),
      // depthWrite off so rooms behind the glass still draw through it
      glass: new THREE.MeshLambertMaterial({ color: 0x9fc3d8, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide })
    };
    var st = { theta: 0.7, phi: 0.95, r: 30, cx: 0, cz: 0 }, queued = false, mode = 'model', nav = null, data = null;
    var me = { x: 0, z: 0, yaw: 0, pitch: 0 }, keys = {}, hold = 0, raf = 0, last = 0, trip = null;

    // ---- on-screen controls
    var hud = document.createElement('div'); hud.className = 'w3-hud';
    hud.innerHTML = '<div class="w3-bar"><button type="button" data-m="walk">Walk inside</button><button type="button" data-m="tour">Guided tour</button>' +
      '<button type="button" data-m="model" hidden>Back to model</button><button type="button" data-m="full" title="Full screen">⤢</button></div>' +
      '<canvas class="w3-map" role="img" aria-label="Map of the plan showing where you are" hidden></canvas>' +
      '<p class="w3-room" aria-live="polite" hidden></p><p class="w3-help" hidden></p>' +
      '<div class="w3-pad" hidden><button type="button" data-go="1" aria-label="Walk forward">▲</button><button type="button" data-go="-1" aria-label="Walk back">▼</button></div>';
    host.appendChild(hud);
    var $ = function (s) { return hud.querySelector(s); };
    var map = g.STRUCT_MINIMAP ? g.STRUCT_MINIMAP($('.w3-map')) : null, trail = [];
    hud.addEventListener('click', function (e) {
      var b = e.target.closest('[data-m]'); if (!b) return;
      var m = b.getAttribute('data-m');
      if (m === 'full') { var f = document.fullscreenElement ? document.exitFullscreen() : host.requestFullscreen && host.requestFullscreen(); if (f && f.catch) f.catch(function () {}); return; }
      setMode(m);
    });
    ['pointerdown', 'pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) {
      hud.querySelector('.w3-pad').addEventListener(n, function (e) { var b = e.target.closest('[data-go]'); hold = n === 'pointerdown' && b ? +b.getAttribute('data-go') : 0; if (hold) kick(); });
    });

    // ---- scene
    function piece(ax, ay, bx, by, t, y0, y1, m) {
      var L = Math.hypot(bx - ax, by - ay); if (L < 0.01 || y1 - y0 < 0.01) return;
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(L, y1 - y0, t), m);
      mesh.position.set((ax + bx) / 2, (y0 + y1) / 2, (ay + by) / 2);
      mesh.rotation.y = -Math.atan2(by - ay, bx - ax);
      root.add(mesh);
    }
    function shape(r) {
      var sh = new THREE.Shape(r.polygon.map(function (p) { return new THREE.Vector2(p[0], p[1]); }));
      r.holes.forEach(function (h) { sh.holes.push(new THREE.Path(h.map(function (p) { return new THREE.Vector2(p[0], p[1]); }))); });
      return new THREE.ShapeGeometry(sh);
    }
    function clear(group) { while (group.children.length) { var c = group.children.pop(); if (c.geometry) c.geometry.dispose(); } }
    function build(s) {
      clear(root); clear(inside); data = s;
      var byWall = {};
      s.openings.forEach(function (o) { (byWall[o.wall] = byWall[o.wall] || []).push(o); });
      s.walls.forEach(function (w) {
        var ax = w.a[0], ay = w.a[1], bx = w.b[0], by = w.b[1], L = Math.hypot(bx - ax, by - ay); if (L < 0.01) return;
        var ux = (bx - ax) / L, uy = (by - ay) / L;
        var t = Math.max(0.05, w.thickness), m = w.exterior ? mat.ext : mat.wall, at = function (d) { return [ax + ux * d, ay + uy * d]; };
        var ops = (byWall[w.id] || []).map(function (o) { var d = (o.centre[0] - ax) * ux + (o.centre[1] - ay) * uy; return { a: Math.max(0, d - o.width / 2), b: Math.min(L, d + o.width / 2), kind: o.kind }; })
          .sort(function (p, q) { return p.a - q.a; });
        var s0 = 0;
        ops.forEach(function (o) {
          var p0 = at(s0), p1 = at(o.a), q1 = at(o.b);
          if (o.a > s0) piece(p0[0], p0[1], p1[0], p1[1], t, 0, H, m);
          // windows: the wall there is replaced by one floor-to-ceiling glass pane
          if (o.kind === 'window') piece(p1[0], p1[1], q1[0], q1[1], 0.02, 0, H, mat.glass);
          else piece(p1[0], p1[1], q1[0], q1[1], t, o.kind === 'door' ? DOOR : 2.4, H, m);
          s0 = Math.max(s0, o.b);
        });
        var e0 = at(s0); if (L - s0 > 0.01) piece(e0[0], e0[1], bx, by, t, 0, H, m);
      });
      s.columns.forEach(function (c) { var mesh = new THREE.Mesh(new THREE.BoxGeometry(c.w, H, c.d), mat.col); mesh.position.set(c.at[0] + c.w / 2, H / 2, c.at[1] + c.d / 2); root.add(mesh); });
      s.rooms.forEach(function (r) {
        var f = new THREE.Mesh(shape(r), mat.floor); f.rotation.x = Math.PI / 2; f.position.y = 0.005; root.add(f);
        // ceiling and one warm light per room: only while walking, so the model stays open from above
        var c = new THREE.Mesh(shape(r), mat.ceil); c.rotation.x = Math.PI / 2; c.position.y = H; inside.add(c);
      });
      nav = Wk ? Wk.prepare(s) : null;
      if (map && nav) map.setPlan(s, nav, host.clientWidth < 520 ? 130 : 190);
      if (nav) nav.rooms.slice(0, 16).forEach(function (r) {
        var l = new THREE.PointLight(0xfff1dd, 0.45, Math.max(6, Math.sqrt(r.area) * 2.2), 1.6); l.position.set(r.inner[0], H - 0.3, r.inner[1]); inside.add(l);
      });
      inside.visible = mode !== 'model';
      $('[data-m="walk"]').disabled = !nav || !nav.start; $('[data-m="tour"]').disabled = !nav || !nav.start;
      var box = new THREE.Box3().setFromObject(root), size = new THREE.Vector3(), c0 = new THREE.Vector3();
      box.getSize(size); box.getCenter(c0); st.cx = c0.x; st.cz = c0.z; st.r = Math.max(size.x, size.z, 4) * 1.35;
      if (mode !== 'model') setMode(mode); else req();
    }

    // ---- modes
    function faceTo(dx, dz) { return Math.atan2(-dx, -dz); }
    // keep=true: stay where you are (taking over from the tour) instead of going back to the entrance
    function setMode(m, keep) {
      if (m !== 'model' && (!nav || !nav.start)) m = 'model';
      mode = m; trip = null; keys = {}; hold = 0;
      g.STRUCT_WALKING = m !== 'model'; // the plan editor ignores its shortcut keys meanwhile
      host.classList.toggle('w3-on', m !== 'model');
      inside.visible = m !== 'model'; hemi.intensity = m === 'model' ? 0.75 : 0.5; sun.visible = m === 'model';
      cam.fov = m === 'model' ? 40 : 70; cam.updateProjectionMatrix();
      $('[data-m="walk"]').hidden = m === 'walk'; $('[data-m="tour"]').hidden = m === 'tour'; $('[data-m="model"]').hidden = m === 'model';
      $('.w3-room').hidden = m === 'model'; $('.w3-map').hidden = m === 'model' || !map; $('.w3-pad').hidden = !(m === 'walk' && touchy);
      var help = $('.w3-help'); help.hidden = m === 'model';
      help.textContent = m === 'walk' ? (touchy ? 'Drag to look · hold ▲ ▼ to walk' : 'W A S D or arrow keys to walk · drag to look · Shift to walk faster · Esc to stop') : m === 'tour' ? 'Touring every room from the entrance · Esc to stop' : '';
      if (m === 'model') { cam.rotation.set(0, 0, 0); req(); return; }
      if (!keep) { var s0 = nav.start; me.x = s0.x; me.z = s0.y; me.yaw = faceTo(s0.dx, s0.dy); me.pitch = -0.04; trail = [[me.x, me.z]]; }
      if (m === 'tour') { var path = Wk.tour(nav); trip = { path: path, i: 1, look: 0, spun: 0 }; }
      host.focus && host.focus({ preventScroll: true });
      kick();
    }
    function roomLabel() {
      var i = Wk.roomAt(nav, me.x, me.z), r = nav.rooms[i];
      var t = r ? r.name + ' · ' + r.area.toFixed(1) + ' m²' : 'Doorway';
      var el = $('.w3-room'); if (el.textContent !== t) el.textContent = t;
    }
    function turnToward(target, dt, rate) {
      var d = target - me.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      var stp = Math.min(Math.abs(d), rate * dt); me.yaw += Math.sign(d) * stp; return Math.abs(d) - stp;
    }
    function step(dt) {
      if (mode === 'walk') {
        var f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + hold, sd = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
        me.yaw += ((keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0)) * 1.9 * dt;
        var sp = SPEED * (keys.ShiftLeft || keys.ShiftRight ? 2 : 1) * dt, fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
        if (f || sd) { var p = Wk.collide(nav, me.x + (fx * f - fz * sd) * sp, me.z + (fz * f + fx * sd) * sp, R); me.x = p[0]; me.z = p[1]; }
        return f || sd || keys.ArrowLeft || keys.ArrowRight;
      }
      if (mode === 'tour' && trip) {
        var path = trip.path;
        if (trip.look > 0) { // turning on the spot to show the room
          var a = Math.min(trip.look, dt) * (2 * Math.PI / LOOK_TIME); me.yaw += a; trip.look -= dt; return true;
        }
        if (trip.i >= path.length) { setMode('walk', true); $('.w3-help').textContent = 'Tour finished · walk on yourself (W A S D, drag to look) or go back to the model'; return false; }
        var q = path[trip.i], dx = q.x - me.x, dz = q.y - me.z, dist = Math.hypot(dx, dz);
        var left = dist > 0.05 ? turnToward(faceTo(dx, dz), dt, 2.4) : 0;
        var mv = Math.min(dist, TOUR_SPEED * dt * (left > 0.6 ? 0.25 : 1));
        if (dist > 1e-6) { me.x += dx / dist * mv; me.z += dz / dist * mv; }
        if (dist - mv < 0.02) { if (q.look && !calm) trip.look = LOOK_TIME; trip.i++; }
        return true;
      }
      return false;
    }
    function frame(now) {
      raf = 0; var dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
      var busy = step(dt); draw();
      if (mode !== 'model' && (busy || dragging)) kick();
    }
    function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }

    function draw() {
      queued = false;
      var w = host.clientWidth, h = host.clientHeight || w / 1.6; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
      if (mode === 'model') {
        cam.position.set(st.cx + st.r * Math.sin(st.phi) * Math.cos(st.theta), st.r * Math.cos(st.phi), st.cz + st.r * Math.sin(st.phi) * Math.sin(st.theta));
        cam.lookAt(st.cx, 1, st.cz);
      } else {
        cam.position.set(me.x, EYE, me.z); cam.rotation.set(me.pitch, me.yaw, 0); roomLabel();
        var tl = trail[trail.length - 1]; if (!tl || Math.hypot(me.x - tl[0], me.z - tl[1]) > 0.25) { trail.push([me.x, me.z]); if (trail.length > 2000) trail.shift(); }
        if (map) map.draw(me, Wk.roomAt(nav, me.x, me.z), trail);
      }
      renderer.render(scene, cam);
    }
    function req() { if (mode !== 'model') { kick(); return; } if (!queued) { queued = true; requestAnimationFrame(draw); } }

    // ---- input: drag orbits the model or looks around; keys walk
    var d = null, dragging = false, el = renderer.domElement;
    el.style.touchAction = 'none'; host.tabIndex = -1;
    el.addEventListener('pointerdown', function (e) { d = { x: e.clientX, y: e.clientY }; dragging = true; el.setPointerCapture(e.pointerId); if (mode === 'tour') setMode('walk', true); });
    el.addEventListener('pointermove', function (e) {
      if (!d) return;
      var mx = e.clientX - d.x, my = e.clientY - d.y; d = { x: e.clientX, y: e.clientY };
      if (mode === 'model') { st.theta += mx * 0.008; st.phi = Math.min(1.45, Math.max(0.15, st.phi - my * 0.008)); req(); }
      else { me.yaw -= mx * 0.005; me.pitch = Math.min(1.2, Math.max(-1.2, me.pitch - my * 0.004)); kick(); }
    });
    el.addEventListener('pointerup', function () { d = null; dragging = false; });
    el.addEventListener('wheel', function (e) { if (mode !== 'model') return; e.preventDefault(); st.r = Math.min(400, Math.max(3, st.r * Math.exp(e.deltaY * 0.0015))); req(); }, { passive: false });
    var WALK_KEYS = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, ShiftLeft: 1, ShiftRight: 1 };
    g.addEventListener('keydown', function (e) {
      if (mode === 'model' || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName || '')) return;
      if (e.key === 'Escape') { setMode('model'); return; }
      if (!WALK_KEYS[e.code]) return;
      e.preventDefault(); if (mode === 'tour') setMode('walk', true); keys[e.code] = true; kick();
    });
    g.addEventListener('keyup', function (e) { delete keys[e.code]; });
    g.addEventListener('blur', function () { keys = {}; hold = 0; });
    if ('ResizeObserver' in g) new ResizeObserver(req).observe(host);
    return { build: build, mode: function () { return mode; }, setMode: setMode };
  };
})(window);
