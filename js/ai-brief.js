// Spaceablers — "Describe your space": sends the request to /api/ai-plan and
// loads the returned brief into the planner form, which then draws the plan.
(function () {
  'use strict';
  var D = window.SPACE_DATA, $ = function (id) { return document.getElementById(id); };
  var form = $('aiForm'); if (!form || !window.SPACE_APPLY) return;
  var box = $('aiPrompt'), btn = $('aiGo'), out = $('aiOut');

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function half(v) { return Math.round(v * 2) / 2; }

  function show(html, cls) { out.hidden = false; out.className = 'ai-out ' + (cls || ''); out.innerHTML = html; }

  document.querySelectorAll('[data-ai-example]').forEach(function (el) {
    el.addEventListener('click', function () { box.value = el.textContent; box.focus(); });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var prompt = box.value.trim(); if (!prompt) { box.focus(); return; }
    btn.disabled = true; btn.textContent = 'Planning…'; show('Reading your brief…', 'busy');
    fetch('/api/ai-plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: prompt }) })
      .then(function (r) { return r.json().catch(function () { return { error: 'The AI service is not available here. Run the site with npm run dev.' }; }); })
      .then(function (res) {
        if (res.error || !res.brief) { show(esc(res.error || 'No brief came back.'), 'bad'); return; }
        var b = res.brief, T = D.TYPES[b.type];
        if (!T) { show('The AI chose an unknown space type.', 'bad'); return; }
        // keep the AI inside the engine's ranges even if it drifts
        b.w = half(clamp(b.w, 6, 60)); b.d = half(clamp(b.d, 6, 40)); b.cap = clamp(Math.round(b.cap), T.capMin, T.capMax);
        window.SPACE_APPLY(b);
        var list = (b.assumptions || []).map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('');
        show('<b>' + esc(b.summary) + '</b>' + (list ? '<ul>' + list + '</ul>' : '') + '<small>Adjust any field below to fine-tune the plan.</small>', 'ok');
      })
      .catch(function () { show('Could not reach the AI service. Check your connection and try again.', 'bad'); })
      .then(function () { btn.disabled = false; btn.textContent = 'Plan it with AI'; });
  });
})();
