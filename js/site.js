// Spaceablers — site behaviour: phone menu, the live plan in the hero, and the WhatsApp enquiry form.
(function () {
  'use strict';
  var WA = '971545586455';
  var $ = function (id) { return document.getElementById(id); };

  // ---- phone menu
  var toggle = document.querySelector('.menu-toggle'), menu = $('menu');
  if (toggle && menu) {
    toggle.addEventListener('click', function () {
      var open = menu.classList.toggle('open'); toggle.setAttribute('aria-expanded', open);
    });
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a')) { menu.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); }
    });
  }

  // ---- hero: a 3D model of each sample unit builds itself and slowly orbits; 2D plan if WebGL is missing
  var SAMPLES = [
    { type: 'office', w: 18, d: 12, cap: 16, style: 'modern', name: 'Office · 16 staff' },
    { type: 'cafe', w: 16, d: 12, cap: 40, style: 'industrial', name: 'Café · 40 seats' },
    { type: 'gym', w: 22, d: 16, cap: 35, style: 'scandi', name: 'Gym · 35 peak users' },
    { type: 'salon', w: 12, d: 10, cap: 8, style: 'luxury', name: 'Salon · 8 stations' },
    { type: 'clinic', w: 20, d: 14, cap: 4, style: 'scandi', name: 'Clinic · 4 consult rooms' },
    { type: 'pharmacy', w: 10, d: 8, cap: 2, style: 'arabic', name: 'Pharmacy · 2 pharmacists' }
  ];
  var D = window.SPACE_DATA, still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var aed = function (v) { return v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : Math.round(v / 1e3) + 'K'; };
  var planOf = function (s) { return window.SPACE_PLAN({ type: s.type, w: s.w, d: s.d, cap: s.cap, style: s.style, tier: 'premium', auth: 'dm' }); };
  var swap = function (id, text) { var el = $(id); el.textContent = text; el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap'); };

  var h3d = $('hero3d');
  if (h3d && window.SPACE_PLAN) {
    var three = null, cur = 0, timer = 0, onScreen = true;
    try { three = window.THREE && window.SPACE_3D ? window.SPACE_3D(h3d, { embed: true }) : null; } catch (e) { three = null; }
    if (three) three.setLow(true); // half-height walls so the furniture stays visible
    if (!three) { h3d.hidden = true; $('heroPlan').hidden = false; }
    var pick = $('heroPick');
    SAMPLES.forEach(function (s, i) {
      pick.insertAdjacentHTML('beforeend', '<button type="button" aria-label="' + s.name + '" aria-pressed="' + (i === 0) + '"></button>');
    });
    var show = function (i) {
      cur = i; var s = SAMPLES[i], p = planOf(s);
      if (p.error) return;
      [].forEach.call(pick.children, function (b, k) { b.setAttribute('aria-pressed', k === i); });
      swap('tbName', s.name); swap('tbSize', s.w + ' × ' + s.d + ' m · ' + Math.round(p.A) + ' m²'); swap('tbCost', 'AED ' + aed(p.cost[0]) + '–' + aed(p.cost[1]));
      $('hudTxt').textContent = D.STYLES[s.style].label + ' · ' + p.rooms.length + ' rooms';
      if (three) {
        three.update(p, D.STYLES[s.style], false);
        three.view(0.62, 0.74, 1.62);
        three.animateIn(); three.spin(onScreen);
      } else {
        $('heroPlan').innerHTML = window.SPACE_SVG(p).replace('class="plan"', 'class="plan' + (still ? '' : ' draw') + '"');
      }
    };
    var loop = function () { clearInterval(timer); if (!still) timer = setInterval(function () { if (onScreen && !document.hidden) show((cur + 1) % SAMPLES.length); }, 7500); };
    pick.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      show([].indexOf.call(pick.children, b)); loop();
    });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (en) {
      onScreen = en[0].isIntersecting; if (three) three.spin(onScreen);
    }).observe(h3d.parentNode);
    document.addEventListener('visibilitychange', function () { if (three && !document.hidden) three.spin(onScreen); });
    show(0); loop();
  }

  // ---- planner section: a 2D plan that draws itself, wall by wall, then the furniture
  var live = $('livePlan');
  if (live && window.SPACE_SVG) {
    var tabs = $('liveTabs'), li = 2, drawn = false;
    SAMPLES.forEach(function (s, i) {
      tabs.insertAdjacentHTML('beforeend', '<button type="button" aria-pressed="' + (i === li) + '">' + D.TYPES[s.type].label.split(' /')[0] + '</button>');
    });
    var paint = function (animate) {
      var s = SAMPLES[li], p = planOf(s);
      if (p.error) return;
      live.innerHTML = window.SPACE_SVG(p).replace('class="plan"', 'class="plan' + (animate && !still ? ' draw' : '') + '"');
      var extra = p.life && p.life.need > 1 ? ' · ' + p.life.need + ' exits needed, both drawn' : '';
      $('liveCap').textContent = s.name + ' · ' + s.w + ' × ' + s.d + ' m · fit-out AED ' + aed(p.cost[0]) + '–' + aed(p.cost[1]) + extra;
      [].forEach.call(tabs.children, function (b, k) { b.setAttribute('aria-pressed', k === li); });
    };
    paint(false); // complete at rest; it redraws with animation when scrolled into view
    tabs.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      li = [].indexOf.call(tabs.children, b); paint(true);
    });
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (en) {
        if (en[0].isIntersecting && !drawn) { drawn = true; paint(true); io.disconnect(); }
      }, { threshold: 0.4 });
      io.observe(live);
    }
  }

  // ---- enquiry form: writes the brief into a WhatsApp message
  var form = $('lead');
  if (form) form.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = function (id) { return $(id).value.trim(); };
    if (!v('lName')) { $('lErr').textContent = 'Add your name so the advisor knows who to reply to.'; $('lName').focus(); return; }
    $('lErr').textContent = '';
    var lines = ['Hello Spaceablers, I am ' + v('lName') + (v('lCompany') ? ' from ' + v('lCompany') : '') + '.',
      'I need to: ' + v('lNeed').toLowerCase(), 'Space type: ' + v('lType')];
    if (v('lSize')) lines.push('Size: about ' + v('lSize') + ' m²');
    if (v('lArea')) lines.push('Preferred area: ' + v('lArea'));
    if (v('lMsg')) lines.push(v('lMsg'));
    var url = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(lines.join('\n')), go = $('lGo');
    go.href = url; go.hidden = false; // shown in case the browser blocks the new tab
    var w = window.open(url, '_blank');
    if (w) w.opener = null;
  });
})();
