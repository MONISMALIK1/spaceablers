// Spaceablers — 2D plan renderer (SVG, units in metres, colours from CSS tokens).
(function (g) {
  'use strict';
  function f(n) { return (Math.round(n * 1000) / 1000).toString(); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  // Solid pieces of a wall once its openings are cut out
  function pieces(w) {
    var len0 = w.h ? w.x1 : w.y1, len1 = w.h ? w.x2 : w.y2, out = [], s = len0;
    w.op.forEach(function (o) { if (o.a > s + 0.01) out.push([s, o.a]); s = Math.max(s, o.b); });
    if (len1 > s + 0.01) out.push([s, len1]);
    return out;
  }

  function door(d) {
    var cx = d.hx + d.ux * d.w, cy = d.hy + d.uy * d.w, ox = d.hx + d.nx * d.w, oy = d.hy + d.ny * d.w;
    var diff = Math.atan2(d.uy, d.ux) - Math.atan2(d.ny, d.nx);
    while (diff > Math.PI) diff -= 2 * Math.PI; while (diff <= -Math.PI) diff += 2 * Math.PI;
    return '<line class="leaf" x1="' + f(d.hx) + '" y1="' + f(d.hy) + '" x2="' + f(ox) + '" y2="' + f(oy) + '"/>' +
      '<path class="swing" d="M' + f(ox) + ' ' + f(oy) + ' A' + f(d.w) + ' ' + f(d.w) + ' 0 0 ' + (diff > 0 ? 1 : 0) + ' ' + f(cx) + ' ' + f(cy) + '"/>';
  }

  function item(it) {
    var x = f(it.x), y = f(it.y), w = f(it.w), h = f(it.h), cls = 'fi k-' + it.kind;
    var base = '<rect class="' + cls + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + (/chair|plant|wc|basin/.test(it.kind) ? ' rx="0.08"' : '') + '><title>' + esc(it.label) + '</title></rect>';
    if (it.kind === 'bed') { // pillows along the headboard side
      var vert = it.back === 'E', out = base;
      for (var i = 0; i < 2; i++) {
        if (i >= (vert ? (it.h > 1.2 ? 2 : 1) : (it.w > 1.2 ? 2 : 1))) break;
        if (vert) out += '<rect class="pillow" x="' + f(it.x + it.w - 0.45) + '" y="' + f(it.y + 0.1 + i * (it.h / 2)) + '" width="0.35" height="' + f(it.h / (it.h > 1.2 ? 2 : 1) - 0.2) + '" rx="0.06"/>';
        else out += '<rect class="pillow" x="' + f(it.x + 0.1 + i * (it.w / 2)) + '" y="' + f(it.y + 0.1) + '" width="' + f(it.w / (it.w > 1.2 ? 2 : 1) - 0.2) + '" height="0.35" rx="0.06"/>';
      }
      return out;
    }
    if (it.kind === 'table' || it.kind === 'desk' || it.kind === 'counter' || it.kind === 'island')
      return base;
    if (it.kind === 'shower')
      return base + '<line class="fi-line" x1="' + x + '" y1="' + y + '" x2="' + f(it.x + it.w) + '" y2="' + f(it.y + it.h) + '"/><line class="fi-line" x1="' + f(it.x + it.w) + '" y1="' + y + '" x2="' + x + '" y2="' + f(it.y + it.h) + '"/>';
    return base;
  }

  // Place the label where it covers the least furniture (centre first, then other bands).
  function label(r, items) {
    var fs = Math.max(0.22, Math.min(0.42, Math.min(r.w, r.h) / 6.5));
    var name = r.name, need = name.length * fs * 0.56, rot = false;
    if (need > r.w - 0.3) {
      if (r.h > r.w * 1.3 && need <= r.h - 0.4) rot = true;
      else fs = Math.max(0.15, (r.w - 0.3) / (name.length * 0.56));
    }
    var mine = items.filter(function (i) { return i.room === r.id && i.kind !== 'rug'; });
    var bw = rot ? fs * 2.2 : Math.min(r.w, name.length * fs * 0.56), bh = rot ? Math.min(r.h, need) : fs * 2.2;
    var cands = rot ? [[0.5, 0.5], [0.5, 0.3], [0.5, 0.7], [0.3, 0.5], [0.7, 0.5]] : [[0.5, 0.5], [0.5, 0.72], [0.5, 0.3], [0.5, 0.86], [0.5, 0.15]];
    var bestC = cands[0], bestS = Infinity;
    cands.forEach(function (c, k) {
      var x0 = r.x + r.w * c[0] - bw / 2, y0 = r.y + r.h * c[1] - bh / 2, s = k * 0.01;
      if (y0 < r.y || y0 + bh > r.y + r.h || x0 < r.x - 0.01 || x0 + bw > r.x + r.w + 0.01) s += 50;
      mine.forEach(function (i) {
        var ox = Math.min(x0 + bw, i.x + i.w) - Math.max(x0, i.x), oy = Math.min(y0 + bh, i.y + i.h) - Math.max(y0, i.y);
        if (ox > 0 && oy > 0) s += ox * oy;
      });
      if (s < bestS) { bestS = s; bestC = c; }
    });
    var cx = r.x + r.w * bestC[0], cy = r.y + r.h * bestC[1], area = r.area.toFixed(1) + ' m²';
    var t = rot ? ' transform="rotate(-90 ' + f(cx) + ' ' + f(cy) + ')"' : '';
    return '<g class="lbl"' + t + '><text x="' + f(cx) + '" y="' + f(cy - fs * 0.15) + '" font-size="' + f(fs) + '">' + esc(name) +
      '</text><text class="sub" x="' + f(cx) + '" y="' + f(cy + fs * 1.05) + '" font-size="' + f(fs * 0.82) + '">' + area + '</text></g>';
  }

  g.SPACE_SVG = function (p) {
    var W = p.W, D = p.D, s = [];
    s.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + [-1.9, -1.9, W + 3.3, D + 4.2].map(f).join(' ') + '" class="plan" role="img" aria-label="Floor plan, ' + W + ' by ' + D + ' metres">');
    s.push('<rect class="slab" x="0" y="0" width="' + f(W) + '" height="' + f(D) + '"/>');
    p.rooms.forEach(function (r) {
      s.push('<rect class="room z-' + r.cat + '" data-room="' + r.id + '" x="' + f(r.x) + '" y="' + f(r.y) + '" width="' + f(r.w) + '" height="' + f(r.h) + '"><title>' + esc(r.name) + ' · ' + r.area.toFixed(1) + ' m²</title></rect>');
    });
    // --d staggers the draw-in animation (used only when the sheet has the .draw class)
    var ni = p.items.length, k = 0, delay = function () { return ' style="--d:' + (1.1 + 1.1 * (k++) / Math.max(1, ni)).toFixed(2) + 's"'; };
    p.items.filter(function (i) { return i.kind === 'rug'; }).forEach(function (i) { s.push('<g class="fu"' + delay() + '>' + item(i) + '</g>'); });
    p.items.filter(function (i) { return i.kind !== 'rug'; }).forEach(function (i) { s.push('<g class="fu"' + delay() + '>' + item(i) + '</g>'); });
    p.walls.forEach(function (w) {
      var t = w.ext ? 0.25 : 0.12;
      pieces(w).forEach(function (pc) {
        var a = pc[0], b = pc[1], s0 = w.h ? w.x1 : w.y1, s1 = w.h ? w.x2 : w.y2;
        if (w.ext) { if (Math.abs(a - s0) < 0.01) a -= t / 2; if (Math.abs(b - s1) < 0.01) b += t / 2; }
        var x1 = w.h ? a : w.x1, y1 = w.h ? w.y1 : a, x2 = w.h ? b : w.x1, y2 = w.h ? w.y1 : b;
        s.push('<line class="wall' + (w.ext ? ' ext' : '') + '" pathLength="1" stroke-width="' + t + '" x1="' + f(x1) + '" y1="' + f(y1) + '" x2="' + f(x2) + '" y2="' + f(y2) + '"/>');
      });
    });
    p.doors.forEach(function (d) { s.push('<g class="dr">' + door(d) + '</g>'); });
    p.rooms.forEach(function (r) { s.push(label(r, p.items)); });
    // dimensions
    s.push('<g class="dim"><line x1="0" y1="-1.1" x2="' + f(W) + '" y2="-1.1"/><line x1="0" y1="-1.35" x2="0" y2="-0.85"/><line x1="' + f(W) + '" y1="-1.35" x2="' + f(W) + '" y2="-0.85"/>' +
      '<text x="' + f(W / 2) + '" y="-1.3" font-size="0.36">' + W.toFixed(2) + ' m</text>' +
      '<line x1="-1.1" y1="0" x2="-1.1" y2="' + f(D) + '"/><line x1="-1.35" y1="0" x2="-0.85" y2="0"/><line x1="-1.35" y1="' + f(D) + '" x2="-0.85" y2="' + f(D) + '"/>' +
      '<text x="-1.3" y="' + f(D / 2) + '" font-size="0.36" transform="rotate(-90 -1.3 ' + f(D / 2) + ')">' + D.toFixed(2) + ' m</text></g>');
    var ent = p.walls[3].op[0], ex = (ent.a + ent.b) / 2;
    s.push('<g class="entry"><path d="M' + f(ex) + ' ' + f(D + 1.25) + ' l0 -0.75 m-0.22 0.3 l0.22 -0.3 l0.22 0.3"/><text x="' + f(ex) + '" y="' + f(D + 1.7) + '" font-size="0.3">ENTRANCE</text></g>');
    if (p.life && p.life.exit) { // emergency exit on the left wall
      var xe = p.life.exit;
      s.push('<g class="entry exit"><text x="0.36" y="' + f(xe.y) + '" font-size="0.24" transform="rotate(-90 0.36 ' + f(xe.y) + ')">EXIT</text></g>');
    }
    var sb = '<g class="scale">';
    for (var i = 0; i < 5; i++) sb += '<rect x="' + i + '" y="' + f(D + 1.15) + '" width="1" height="0.14" class="' + (i % 2 ? 'sb-b' : 'sb-a') + '"/>';
    sb += '<text x="0" y="' + f(D + 1.7) + '" font-size="0.28">0</text><text x="5" y="' + f(D + 1.7) + '" font-size="0.28">5 m</text></g>';
    if (ex - 1.2 > 5.6) s.push(sb);
    s.push('</svg>');
    return s.join('');
  };
  g.SPACE_PIECES = pieces;
})(window);
