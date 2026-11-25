// Spaceablers — walkthrough page: phone menu. The first-person walk lives in walk3d.js.
(function () {
  'use strict';
  var toggle = document.querySelector('.menu-toggle'), menu = document.getElementById('menu');
  if (toggle && menu) {
    toggle.addEventListener('click', function () { var open = menu.classList.toggle('open'); toggle.setAttribute('aria-expanded', open); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) { menu.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); } });
  }

})();
