(function () {
  'use strict';
  var header = document.querySelector('.nav');
  var btn = document.querySelector('.menu-btn');
  if (!header || !btn) return;
  function set(open) {
    header.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
  }
  btn.addEventListener('click', function () { set(!header.classList.contains('open')); });
  header.querySelectorAll('#site-nav a').forEach(function (a) {
    a.addEventListener('click', function () { set(false); });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') set(false); });
  function navH() { document.documentElement.style.setProperty('--nav-h', header.offsetHeight + 'px'); }
  navH();
  window.addEventListener('load', navH);
  window.addEventListener('resize', function () { navH(); if (window.innerWidth > 700) set(false); });
})();
