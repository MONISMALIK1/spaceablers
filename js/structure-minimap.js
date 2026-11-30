// Spaceablers — mini-map for the walkthrough: the plan from above with rooms, walls,
// the current room highlighted, the walker's position, view direction and trail.
// Plan x to the right, plan y down, as on the floor plan itself.
(function (g) {
  'use strict';
  var MAX_W = 190, MAX_H = 150, PAD = 6;

  g.STRUCT_MINIMAP = function (canvas) {
    var ctx = canvas.getContext('2d'), base = document.createElement('canvas'), bctx = base.getContext('2d');
    var plan = null, k = 1, ox = 0, oy = 0, w = 0, h = 0, dpr = 1, lastRoom = -2;

    // fit the plan into the box and draw everything that does not move (rooms change colour, so per room)
    function setPlan(s, nav, maxW) {
      plan = { s: s, nav: nav }; lastRoom = -2;
      var xs = [], ys = [];
      s.walls.forEach(function (q) { xs.push(q.a[0], q.b[0]); ys.push(q.a[1], q.b[1]); });
      if (!xs.length) return;
      var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, ys), y1 = Math.max.apply(0, ys);
      var bw = Math.min(maxW || MAX_W, MAX_W), sc = Math.min((bw - 2 * PAD) / Math.max(x1 - x0, 0.1), (MAX_H - 2 * PAD) / Math.max(y1 - y0, 0.1));
      k = sc; w = Math.ceil((x1 - x0) * sc + 2 * PAD); h = Math.ceil((y1 - y0) * sc + 2 * PAD); ox = PAD - x0 * sc; oy = PAD - y0 * sc;
      dpr = Math.min(2, g.devicePixelRatio || 1);
      [canvas, base].forEach(function (c) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); });
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    }
    function P(x, y) { return [ox + x * k, oy + y * k]; }
    function poly(c, pts) { c.beginPath(); pts.forEach(function (p, i) { var q = P(p[0], p[1]); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.closePath(); }
    function paintBase(current) {
      var c = bctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      c.fillStyle = 'rgba(22, 25, 27, .78)'; c.fillRect(0, 0, w, h);
      plan.nav.rooms.forEach(function (r, i) {
        poly(c, r.polygon); r.holes.forEach(function (hh) { var q = P(hh[0][0], hh[0][1]); c.moveTo(q[0], q[1]); hh.forEach(function (p) { var z = P(p[0], p[1]); c.lineTo(z[0], z[1]); }); c.closePath(); });
        c.fillStyle = i === current ? 'rgba(212, 187, 145, .55)' : 'rgba(236, 232, 224, .14)'; c.fill('evenodd');
      });
      c.strokeStyle = '#ece8e0'; c.lineCap = 'square';
      plan.nav.segs.forEach(function (sg) { // walls with door gaps; windows show as walls
        var a = P(sg.a[0], sg.a[1]), b = P(sg.b[0], sg.b[1]); c.lineWidth = Math.max(1, sg.h * 2 * k); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
      });
    }

    // me: { x, z, yaw } in plan metres (z = plan y); trail: [[x, y], ...]
    function draw(me, room, trail) {
      if (!plan || !w) return;
      if (room !== lastRoom) { paintBase(room); lastRoom = room; }
      var c = ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); c.drawImage(base, 0, 0);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (trail && trail.length > 1) {
        c.strokeStyle = 'rgba(212, 187, 145, .8)'; c.lineWidth = 1.2; c.setLineDash([2, 2]); c.beginPath();
        trail.forEach(function (p, i) { var q = P(p[0], p[1]); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.stroke(); c.setLineDash([]);
      }
      var p = P(me.x, me.z), fx = -Math.sin(me.yaw), fy = -Math.cos(me.yaw), half = 0.55, L = Math.max(14, 2.2 * k);
      var a1 = Math.atan2(fy, fx) - half, a2 = Math.atan2(fy, fx) + half;
      c.fillStyle = 'rgba(255, 214, 120, .35)'; c.beginPath(); c.moveTo(p[0], p[1]); c.arc(p[0], p[1], L, a1, a2); c.closePath(); c.fill(); // view cone
      c.fillStyle = '#ffd678'; c.strokeStyle = '#16191b'; c.lineWidth = 1.5; c.beginPath(); c.arc(p[0], p[1], 4, 0, 2 * Math.PI); c.fill(); c.stroke();
    }
    return { setPlan: setPlan, draw: draw };
  };
})(window);
