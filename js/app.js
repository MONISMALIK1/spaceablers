// Spaceablers — page controller: reads the brief, runs the planner, paints every view.
(function () {
  'use strict';
  var D = window.SPACE_DATA, $ = function (id) { return document.getElementById(id); };
  var CAT_NAME = { work: 'Work', public: 'Public', wet: 'Wet', private: 'Private', service: 'Service' };
  var three = null, view = 'plan', last = null, timer = 0;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function aed(v) { return v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : Math.round(v / 1e3) + 'K'; }
  function load() { try { return JSON.parse(localStorage.getItem('spaceablers-brief') || 'null'); } catch (e) { return null; } }
  function save(b) { try { localStorage.setItem('spaceablers-brief', JSON.stringify(b)); } catch (e) { /* storage unavailable */ } }

  // ---- build the form
  [['Commercial', false], ['Residential', true]].forEach(function (grp) {
    var opts = Object.keys(D.TYPES).filter(function (k) { return !!D.RESIDENTIAL[k] === grp[1]; })
      .map(function (k) { return '<option value="' + k + '">' + D.TYPES[k].label + '</option>'; }).join('');
    $('type').insertAdjacentHTML('beforeend', '<optgroup label="' + grp[0] + '">' + opts + '</optgroup>');
  });
  Object.keys(D.AUTH).forEach(function (k) { $('auth').insertAdjacentHTML('beforeend', '<option value="' + k + '">' + D.AUTH[k].label + '</option>'); });
  Object.keys(D.STYLES).forEach(function (k, i) {
    var s = D.STYLES[k];
    $('styles').insertAdjacentHTML('beforeend', '<label class="chip"><input type="radio" name="style" id="style-' + k + '" value="' + k + '"' + (i ? '' : ' checked') +
      '><span><i style="background:' + s.c.public + ';box-shadow:inset -6px 0 0 ' + s.c.accent + '"></i>' + s.label + '</span></label>');
  });

  function setType(k, keep) {
    var T = D.TYPES[k];
    $('capLabel').textContent = T.cap; $('capHint').textContent = T.capHint + ' (' + T.capMin + '–' + T.capMax + ')';
    $('cap').min = T.capMin; $('cap').max = T.capMax;
    $('authWrap').hidden = !!D.RESIDENTIAL[k];
    if (!keep) { $('w').value = T.def.w; $('d').value = T.def.d; $('cap').value = T.def.cap; }
  }
  function brief() {
    var st = document.querySelector('input[name="style"]:checked');
    return { type: $('type').value, w: parseFloat($('w').value), d: parseFloat($('d').value), cap: parseFloat($('cap').value), style: st ? st.value : 'modern', tier: $('tier').value, auth: $('auth').value };
  }

  // ---- paint
  function stats(p) {
    var ok = p.fit.got >= p.fit.want;
    var extra = p.input.type === 'office' ? p.perPerson.toFixed(1) + ' m² per person' : p.rooms.length + ' rooms';
    $('stats').innerHTML =
      '<div class="stat"><span class="k">Floor area</span><b>' + p.A.toFixed(0) + ' m²</b><small>' + Math.round(p.sqft).toLocaleString('en-US') + ' sq ft · ' + p.W + ' × ' + p.D + ' m</small></div>' +
      '<div class="stat"><span class="k">Rooms</span><b>' + p.rooms.length + '</b><small>' + extra + (p.twoRows ? ' · corridor plan' : '') + '</small></div>' +
      '<div class="stat"><span class="k">' + esc(p.fit.label) + ' fitted</span><b>' + p.fit.got + ' / ' + p.fit.want + '<span class="pill ' + (ok ? 'ok">fits' : 'warn">short') + '</span></b><small>' + (p.input.type === 'gym' ? 'at 4.6 m² of training floor each' : 'with standard clearances') + '</small></div>' +
      '<div class="stat"><span class="k">Fit-out estimate</span><b>AED ' + aed(p.cost[0]) + '–' + aed(p.cost[1]) + '</b><small>' + p.input.tier.charAt(0).toUpperCase() + p.input.tier.slice(1) + ' · AED ' + p.rate[0] + '–' + p.rate[1] + ' per sq ft</small></div>';
  }

  function furnitureList(p, r) {
    var c = {};
    p.items.forEach(function (it) { if (it.room === r.id && it.kind !== 'plant') c[it.label] = (c[it.label] || 0) + 1; });
    return Object.keys(c).map(function (k) { return (c[k] > 1 ? c[k] + '× ' : '') + k; });
  }
  function rows(p, s) {
    return p.rooms.map(function (r) {
      return { r: r, floor: s.floor[r.cat], wall: r.cat === 'wet' ? s.wall.wet : s.wall.dry, furn: furnitureList(p, r) };
    });
  }
  function schedule(p, s) {
    $('sched').innerHTML = rows(p, s).map(function (x) {
      return '<tr data-room="' + x.r.id + '"><td><span class="sw z-' + x.r.cat + '"></span>' + esc(x.r.name) + '</td><td class="num">' + x.r.area.toFixed(1) + ' m²</td><td>' + esc(x.floor) +
        '</td><td>' + esc(x.wall) + '</td><td>' + (x.furn.length ? esc(x.furn.join(', ')) : '<span class="hint">Open floor</span>') + '</td></tr>';
    }).join('');
  }
  function csv(p, s) {
    var q = function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; };
    return ['Room,Area m2,Floor finish,Wall finish,Furniture'].concat(rows(p, s).map(function (x) {
      return [q(x.r.name), x.r.area.toFixed(1), q(x.floor), q(x.wall), q(x.furn.join('; '))].join(',');
    })).join('\n');
  }
  function materials(s) {
    $('styleTitle').textContent = 'Materials · ' + s.label;
    var sw = [['public', 'Main floor'], ['work', 'Work floor'], ['private', 'Timber floor'], ['wet', 'Wet areas'], ['wall', 'Walls'], ['wood', 'Joinery'], ['fabric', 'Upholstery'], ['metal', 'Metalwork'], ['accent', 'Accent']];
    $('swatches').innerHTML = sw.map(function (x) { return '<div><i style="background:' + s.c[x[0]] + '"></i>' + x[1] + '</div>'; }).join('');
    $('notes').innerHTML = s.notes.concat(['Ceiling: ' + s.ceiling]).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
  }
  function checks(p) {
    var w = p.warn.slice().sort(function (a, b) { return 'hml'.indexOf(a[0][0]) - 'hml'.indexOf(b[0][0]); });
    if (!w.some(function (x) { return x[0] !== 'low'; })) w.unshift(['low', 'All rooms meet their minimum sizes and the brief fits this floor.']);
    $('checks').innerHTML = w.map(function (x) { return '<li class="' + x[0] + '">' + esc(x[1]) + '</li>'; }).join('');
  }
  // ---- commercial: occupant load, exits and the approval path
  function safety(p) {
    var L = p.life, sec = $('safety');
    sec.hidden = !L; if (!L) return;
    var gotW = L.entryW + (L.exit ? L.exit.w : 0), exitsOk = L.have >= L.need, widthOk = gotW >= L.reqW;
    var sepOk = !L.exit || L.sep >= L.sepMin;
    var row = function (k, v, ok, note) {
      return '<div class="srow"><span class="k">' + k + '</span><b>' + v + (ok === null ? '' : '<span class="pill ' + (ok ? 'ok">ok' : 'warn">check') + '</span>') + '</b><small>' + note + '</small></div>';
    };
    $('lifeRows').innerHTML =
      row('Occupant load', L.load + ' people', null, 'Floor area of each room ÷ its load factor') +
      row('Exits', L.have + ' shown / ' + L.need + ' needed', exitsOk, L.need > 1 ? 'Two exits from 50 people; three from 501' : 'One exit is enough up to 49 people') +
      row('Exit width', gotW.toFixed(2) + ' m / ' + L.reqW.toFixed(2) + ' m', widthOk, '5.1 mm per person, door leaves at least 0.81 m clear') +
      (L.exit ? row('Exit separation', L.sep.toFixed(1) + ' m / ' + L.sepMin.toFixed(1) + ' m', sepOk, 'At least ⅓ of the floor diagonal (sprinklered)') : '');
    var A = D.AUTH[p.input.auth] || D.AUTH.dm, extra = D.EXTRA[p.input.type];
    var steps = ['Landlord or building management NOC for the fit-out drawings.',
      A.permit + ', applied for by a registered fit-out contractor.',
      'Dubai Civil Defence approval of the drawings. New partitions, exits, sprinklers and fire alarm changes all need it.',
      'DEWA approval if the electrical load changes.'];
    if (extra) steps.push(extra);
    steps.push('After the works: Civil Defence completion certificate, then the fit-out completion certificate.');
    $('steps').innerHTML = steps.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
  }
  function legend(p) {
    var cats = {}; p.rooms.forEach(function (r) { cats[r.cat] = 1; });
    $('legend').innerHTML = Object.keys(CAT_NAME).filter(function (k) { return cats[k]; }).map(function (k) { return '<span><i class="z-' + k + '"></i>' + CAT_NAME[k] + '</span>'; }).join('') +
      '<span>Drag to orbit · scroll or pinch to zoom (3D)</span>';
  }

  function run(keepView) {
    var b = brief(), p = window.SPACE_PLAN(b);
    if (p.error) { $('err').textContent = p.error; return; }
    $('err').textContent = ''; save(b); last = p;
    var s = D.STYLES[b.style];
    stats(p); schedule(p, s); materials(s); checks(p); safety(p); legend(p);
    // a new brief (not a live tweak) redraws the plan with the draw-in animation and rebuilds the 3D model
    $('plan').innerHTML = window.SPACE_SVG(p).replace('class="plan"', keepView ? 'class="plan"' : 'class="plan draw"');
    if (three) { three.update(p, s, keepView); if (!keepView) three.animateIn(); }
    $('csvOut').hidden = true;
    sendLink(p);
  }
  // "Send this plan" writes the brief and the result into a WhatsApp message for an advisor
  function sendLink(p) {
    var el = $('bSend'); if (!el) return;
    var t = p.type, lines = ['Hello Spaceablers, I planned a space and would like help with it.',
      'Type: ' + t.label, 'Size: ' + p.W + ' × ' + p.D + ' m (' + Math.round(p.A) + ' m²)', t.cap + ': ' + p.fit.want,
      'Style: ' + D.STYLES[p.input.style].label + ', ' + p.input.tier + ' finish',
      'Fit-out estimate: AED ' + aed(p.cost[0]) + '–' + aed(p.cost[1])];
    if (p.life) lines.push('Occupant load: ' + p.life.load + ', exits needed: ' + p.life.need);
    el.href = 'https://wa.me/971545586455?text=' + encodeURIComponent(lines.join('\n'));
  }
  function later() { clearTimeout(timer); timer = setTimeout(function () { run(true); }, 160); }

  // ---- views
  function show(v) {
    view = v;
    $('vPlan').setAttribute('aria-pressed', v === 'plan'); $('v3d').setAttribute('aria-pressed', v === '3d');
    $('plan').hidden = v !== 'plan'; $('three').hidden = v !== '3d'; $('tools3d').hidden = v !== '3d';
    if (v === '3d') {
      if (!three) { three = window.SPACE_3D($('three')); if (three && last) { three.update(last, D.STYLES[last.input.style]); three.animateIn(); } }
      else three.refresh();
    }
  }
  $('vPlan').addEventListener('click', function () { show('plan'); });
  $('v3d').addEventListener('click', function () { show('3d'); });
  $('bReset').addEventListener('click', function () { three && three.reset(); });
  $('bTop').addEventListener('click', function () { three && three.top(); });
  $('bLow').addEventListener('click', function () {
    var on = this.getAttribute('aria-pressed') !== 'true'; this.setAttribute('aria-pressed', on);
    this.textContent = on ? 'Full walls' : 'Low walls'; three && three.setLow(on);
  });

  // hover link between plan and schedule
  function hot(id, on) {
    document.querySelectorAll('[data-room="' + id + '"]').forEach(function (el) { el.classList.toggle('hot', on); });
  }
  ['plan', 'sched'].forEach(function (id) {
    $(id).addEventListener('mouseover', function (e) { var t = e.target.closest('[data-room]'); if (t) hot(t.getAttribute('data-room'), true); });
    $(id).addEventListener('mouseout', function (e) { var t = e.target.closest('[data-room]'); if (t) hot(t.getAttribute('data-room'), false); });
  });

  $('bCopy').addEventListener('click', function () {
    if (!last) return;
    var text = csv(last, D.STYLES[last.input.style]), btn = this;
    var fallback = function () { var ta = $('csvOut'); ta.value = text; ta.hidden = false; ta.focus(); ta.select(); btn.textContent = 'Select and copy below'; };
    try {
      navigator.clipboard.writeText(text).then(function () { btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = 'Copy as CSV'; }, 1600); }, fallback);
    } catch (e) { fallback(); }
  });

  $('type').addEventListener('change', function () { setType(this.value); run(false); });
  ['w', 'd', 'cap'].forEach(function (id) { $(id).addEventListener('input', later); });
  $('tier').addEventListener('change', function () { run(true); });
  $('auth').addEventListener('change', function () { run(true); });
  $('styles').addEventListener('change', function () { run(true); });

  // theme changes repaint the 3D background
  var rethemed = function () { if (three) three.refresh(); };
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', rethemed); } catch (e) { /* old browser */ }
  new MutationObserver(rethemed).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // ---- load a whole brief at once (used by the AI brief in js/ai-brief.js)
  window.SPACE_APPLY = function (b) {
    $('type').value = b.type; setType(b.type, true);
    $('w').value = b.w; $('d').value = b.d; $('cap').value = b.cap; $('tier').value = b.tier;
    if (D.AUTH[b.auth]) $('auth').value = b.auth;
    var r = document.getElementById('style-' + b.style); if (r) r.checked = true;
    run(false);
  };

  // ---- start from the saved brief, or a sample office brief
  var saved = load();
  if (saved && D.TYPES[saved.type]) {
    $('type').value = saved.type; setType(saved.type, true);
    $('w').value = saved.w; $('d').value = saved.d; $('cap').value = saved.cap; $('tier').value = saved.tier || 'premium';
    if (saved.auth && D.AUTH[saved.auth]) $('auth').value = saved.auth;
    var r = document.getElementById('style-' + saved.style); if (r) r.checked = true;
  } else { $('type').value = 'office'; setType('office'); }
  run(false);
})();
