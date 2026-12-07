(function () {
  'use strict';
  // Highlight the current area in the sticky index.
  var links = Array.prototype.slice.call(document.querySelectorAll('.r-index a'));
  var map = {};
  links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          links.forEach(function (a) { a.classList.remove('on'); });
          var a = map[e.target.id];
          if (a) {
            a.classList.add('on');
            var bar = a.parentNode;
            if (bar.scrollWidth > bar.clientWidth) bar.scrollLeft = a.offsetLeft - 24;
          }
        }
      });
    }, { rootMargin: '-35% 0px -55% 0px' });
    Object.keys(map).forEach(function (id) { var s = document.getElementById(id); if (s) io.observe(s); });
  }
})();
