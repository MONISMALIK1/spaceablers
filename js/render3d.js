// Spaceablers — 3D dollhouse view (three.js r128). Renders only when something changes.
(function (g) {
  'use strict';
  var DATA = g.SPACE_DATA;

  g.SPACE_3D = function (host, opt) {
    opt = opt || {};
    var THREE = g.THREE;
    if (!THREE) { host.innerHTML = '<p class="fallback">The 3D view needs the three.js library, which could not load. The 2D plan still works.</p>'; return null; }
    var renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, g.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    var scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 400);
    var root = new THREE.Group(); scene.add(root);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x7d7871, 0.55));
    var sun = new THREE.DirectionalLight(0xfff6ea, 0.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    scene.add(sun); scene.add(sun.target);
    var st = { theta: 0.55, phi: 0.78, r: 30, tx: 0, tz: 0, low: false, plan: null, style: null }, queued = false, mats = {};
    // build-in animation: walls rise from the slab, furniture drops into place; optional slow orbit
    var anim = { walls: [], items: [], floors: [], t0: 0, on: false, spin: false, idle: 0, last: 0, tag: null };

    // Furniture models made by scripts/fal-models.mjs. Each kind loads once, on first use;
    // until it arrives (or if it fails) the piece is drawn as boxes like before.
    var models = { list: null, ready: {}, loading: {}, redraw: 0 };
    if (THREE.GLTFLoader && g.fetch) {
      fetch('assets/models/manifest.json').then(function (r) { return r.ok ? r.json() : {}; })
        .then(function (m) { models.list = m || {}; if (st.plan) need(st.plan); }).catch(function () { models.list = {}; });
    }
    function need(p) {
      if (!models.list) return;
      p.items.forEach(function (it) {
        var k = it.kind, e = models.list[k];
        if (!e || models.ready[k] || models.loading[k]) return;
        models.loading[k] = true;
        new THREE.GLTFLoader().load('assets/models/' + e.file, function (gltf) {
          gltf.scene.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
          models.ready[k] = gltf.scene; rebuildSoon();
        }, undefined, function () { /* keep the box version */ });
      });
    }
    // swap the new model in once the build-in animation has finished
    function rebuildSoon() {
      clearTimeout(models.redraw);
      models.redraw = setTimeout(function () {
        if (anim.on) { rebuildSoon(); return; }
        if (st.plan) { build(st.plan, st.style); req(); }
      }, 200);
    }
    // place a model so it fills the item's footprint (w x h on plan) and its real height
    function placeModel(src, it, height, yaw) {
      var inner = new THREE.Group(), outer = new THREE.Group();
      inner.add(src.clone()); inner.rotation.y = yaw; outer.add(inner);
      var b = new THREE.Box3().setFromObject(outer), s = new THREE.Vector3(), c0 = new THREE.Vector3();
      b.getSize(s); b.getCenter(c0);
      var kx = it.w / Math.max(s.x, 1e-3), ky = height / Math.max(s.y, 1e-3), kz = it.h / Math.max(s.z, 1e-3);
      outer.scale.set(kx, ky, kz);
      outer.position.set(it.x + it.w / 2 - c0.x * kx, -b.min.y * ky, it.y + it.h / 2 - c0.z * kz);
      root.add(outer);
    }

    function mat(hex) { return mats[hex] || (mats[hex] = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.82, metalness: 0.02 })); }
    function box(w, h, d, x, y, z, color, shadow) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.01), Math.max(h, 0.01), Math.max(d, 0.01)), mat(color));
      m.position.set(x, y, z); m.castShadow = shadow !== false; m.receiveShadow = true; root.add(m);
      m.userData = { y: y, h: h }; if (anim.tag) anim[anim.tag].push(m); return m;
    }

    function draw() {
      queued = false;
      var bg = getComputedStyle(host).getPropertyValue('--canvas').trim() || '#e9ece8';
      renderer.setClearColor(bg);
      var x = st.tx + st.r * Math.sin(st.phi) * Math.sin(st.theta), y = st.r * Math.cos(st.phi), z = st.tz + st.r * Math.sin(st.phi) * Math.cos(st.theta);
      camera.position.set(x, y, z); camera.lookAt(st.tx, 0.6, st.tz);
      renderer.render(scene, camera);
    }
    function req() { if (!queued) { queued = true; requestAnimationFrame(frame); } }
    var ease = function (k) { k = Math.max(0, Math.min(1, k)); return 1 - Math.pow(1 - k, 3); };
    function frame(now) {
      var dt = anim.last ? Math.min(64, now - anim.last) : 16; anim.last = now;
      if (anim.on) {
        var t = (now - anim.t0) / 1000, done = true, nw = anim.walls.length, ni = anim.items.length;
        anim.floors.forEach(function (m, i) { var k = ease((t - i * 0.03) / 0.4); m.position.y = m.userData.y - 0.4 * (1 - k); if (k < 1) done = false; });
        anim.walls.forEach(function (m, i) {
          var k = ease((t - 0.3 - 0.7 * i / Math.max(1, nw)) / 0.7), u = m.userData;
          m.scale.y = Math.max(0.001, k); m.position.y = u.y - u.h / 2 + u.h * k / 2; if (k < 1) done = false;
        });
        anim.items.forEach(function (g, i) {
          var k = ease((t - 1.2 - 1.0 * i / Math.max(1, ni)) / 0.5);
          g.forEach(function (m) { m.position.y = m.userData.y + 1.6 * (1 - k); m.visible = k > 0; }); if (k < 1) done = false;
        });
        if (done) anim.on = false;
      }
      if (anim.spin && now > anim.idle) st.theta += dt * 0.00011;
      queued = false; draw();
      if ((anim.on || anim.spin) && !document.hidden) req();
    }

    function furniture(it, c) {
      var meta = DATA.ITEM[it.kind] || ['wood', 0.8], h = meta[1], col = meta[0] === 'plant' ? '#5d7d4c' : c[meta[0]];
      var cx = it.x + it.w / 2, cz = it.y + it.h / 2;
      var model = models.ready[it.kind];
      if (model) {
        // models face +z; a room whose back wall is east has its furniture facing west (-x)
        var yaw = (it.back === 'E' ? -Math.PI / 2 : 0) + ((models.list[it.kind].yaw || 0) * Math.PI / 180);
        placeModel(model, it, h, yaw); return;
      }
      if (it.kind === 'table' || it.kind === 'desk') {
        box(it.w, 0.04, it.h, cx, h - 0.02, cz, col);
        [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (s) { box(0.05, h - 0.04, 0.05, cx + s[0] * (it.w / 2 - 0.06), (h - 0.04) / 2, cz + s[1] * (it.h / 2 - 0.06), c.metal); });
      } else if (it.kind === 'chair') {
        box(it.w, 0.45, it.h, cx, 0.225, cz, col);
      } else if (it.kind === 'bed') {
        box(it.w, 0.3, it.h, cx, 0.15, cz, c.wood);
        box(it.w - 0.06, 0.2, it.h - 0.06, cx, 0.4, cz, c.white);
        if (it.back === 'E') box(0.08, 1.05, it.h, it.x + it.w - 0.04, 0.525, cz, c.fabric);
        else box(it.w, 1.05, 0.08, cx, 0.525, it.y + 0.04, c.fabric);
      } else if (it.kind === 'sofa') {
        box(it.w, 0.42, it.h, cx, 0.21, cz, col);
      } else if (it.kind === 'plant') {
        var pot = new THREE.Mesh(new THREE.CylinderGeometry(it.w * 0.32, it.w * 0.26, 0.45, 16), mat(c.stone));
        pot.position.set(cx, 0.225, cz); pot.castShadow = true; root.add(pot);
        var leaf = new THREE.Mesh(new THREE.SphereGeometry(it.w * 0.5, 16, 12), mat(col));
        leaf.position.set(cx, 0.85, cz); leaf.castShadow = true; root.add(leaf);
      } else {
        box(it.w, h, it.h, cx, h / 2, cz, col, it.kind !== 'rug');
      }
    }

    function build(p, style) {
      while (root.children.length) { var o = root.children.pop(); o.geometry && o.geometry.dispose(); }
      anim.walls = []; anim.items = []; anim.floors = [];
      var c = style.c, H = st.low ? 1.1 : 2.6;
      box(p.W + 0.5, 0.06, p.D + 0.5, p.W / 2, -0.06, p.D / 2, c.stone, false);
      anim.tag = 'floors';
      p.rooms.forEach(function (r) { box(r.w, 0.04, r.h, r.x + r.w / 2, -0.02, r.y + r.h / 2, c[r.cat], false); });
      anim.tag = 'walls';
      p.walls.forEach(function (w) {
        var t = w.ext ? 0.25 : 0.12, s0 = w.h ? w.x1 : w.y1, s1 = w.h ? w.x2 : w.y2;
        var put = function (a, b, y0, y1) {
          var len = b - a, mid = (a + b) / 2, hh = y1 - y0;
          if (w.h) box(len, hh, t, mid, y0 + hh / 2, w.y1, c.wall); else box(t, hh, len, w.x1, y0 + hh / 2, mid, c.wall);
        };
        g.SPACE_PIECES(w).forEach(function (pc) {
          var a = pc[0], b = pc[1];
          if (w.ext) { if (Math.abs(a - s0) < 0.01) a -= t / 2; if (Math.abs(b - s1) < 0.01) b += t / 2; }
          put(a, b, 0, H);
        });
        if (H > 2.15) w.op.forEach(function (o) { if (o.kind !== 'open') put(o.a, o.b, 2.15, H); });
      });
      anim.tag = null;
      p.items.forEach(function (it) {
        var n0 = root.children.length; furniture(it, c);
        var g = root.children.slice(n0); g.forEach(function (m) { m.userData = { y: m.position.y }; }); anim.items.push(g);
      });
      var span = Math.max(p.W, p.D);
      sun.position.set(p.W * 0.2, span * 1.4, p.D * 1.1); sun.target.position.set(p.W / 2, 0, p.D / 2);
      var sc = sun.shadow.camera; sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 1; sc.far = span * 4; sc.updateProjectionMatrix();
    }

    function fit() {
      var w = host.clientWidth || 600, h = host.clientHeight || 380;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); req();
    }
    if (g.ResizeObserver) new ResizeObserver(fit).observe(host); else g.addEventListener('resize', fit);

    // pointer orbit + pinch zoom
    var pts = new Map(), pinch = 0, el = renderer.domElement;
    el.style.touchAction = opt.embed ? 'pan-y' : 'none'; // embedded: page scroll wins, no wheel zoom
    el.addEventListener('pointerdown', function (e) { anim.idle = performance.now() + 4000; el.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); });
    el.addEventListener('pointermove', function (e) {
      if (!pts.has(e.pointerId)) return;
      var prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) {
        st.theta -= (e.clientX - prev[0]) * 0.008;
        st.phi = Math.max(0.12, Math.min(1.42, st.phi - (e.clientY - prev[1]) * 0.006)); req();
      } else if (pts.size === 2) {
        var v = Array.from(pts.values()), dist = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]);
        if (pinch) zoom(pinch / dist); pinch = dist;
      }
    });
    function up(e) { pts.delete(e.pointerId); pinch = 0; }
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    if (!opt.embed) el.addEventListener('wheel', function (e) { e.preventDefault(); zoom(1 + Math.sign(e.deltaY) * 0.08); }, { passive: false });
    function zoom(k) { var span = st.plan ? Math.max(st.plan.W, st.plan.D) : 20; st.r = Math.max(span * 0.35, Math.min(span * 3.5, st.r * k)); req(); }

    function home() { var p = st.plan; st.tx = p.W / 2; st.tz = p.D / 2; st.r = Math.max(p.W, p.D) * 1.5; st.theta = 0.55; st.phi = 0.78; }

    return {
      update: function (p, style, keepView) {
        var same = st.plan && st.plan.W === p.W && st.plan.D === p.D;
        st.plan = p; st.style = style; need(p); build(p, style);
        if (!keepView || !same) home(); fit();
      },
      setLow: function (low) { st.low = low; if (st.plan) { build(st.plan, st.style); req(); } },
      reset: function () { if (st.plan) { home(); req(); } },
      top: function () { if (st.plan) { st.phi = 0.12; st.theta = 0; req(); } },
      refresh: function () { fit(); },
      // play the build-in animation once (skipped when the viewer prefers reduced motion)
      animateIn: function () {
        if (!st.plan || (g.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
        anim.t0 = performance.now(); anim.on = true; req();
      },
      spin: function (on) { anim.spin = !!on && !(g.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); req(); },
      view: function (theta, phi, k) { st.theta = theta; st.phi = phi; if (k && st.plan) st.r = Math.max(st.plan.W, st.plan.D) * k; req(); }
    };
  };
})(window);
