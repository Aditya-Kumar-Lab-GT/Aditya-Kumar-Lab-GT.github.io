(function () {
  fetch('news.html').then(function (r) { return r.text(); }).then(function (html) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var items = [], years = doc.querySelectorAll('.year');
    years.forEach(function (y) {
      var yr = y.querySelector('.year-label').textContent;
      y.querySelectorAll('.feed li').forEach(function (li) { items.push({ yr: yr, k: li.querySelector('.k').textContent, p: li.querySelector('p') }); });
    });
    var list = document.getElementById('recent-list');
    items.slice(0, 3).forEach(function (it) {
      var li = document.createElement('li');
      var meta = document.createElement('p'); meta.className = 'meta'; meta.textContent = it.yr + ' \u00b7 ' + it.k;
      var t = document.createElement('p'); t.className = 't';
      var clone = it.p.cloneNode(true);
      clone.querySelectorAll('a').forEach(function (a) { a.remove(); });
      t.textContent = clone.textContent.trim();
      var link = it.p.querySelector('a'); var wrap = document.createElement('a'); wrap.href = 'news.html'; wrap.appendChild(t);
      li.appendChild(meta); li.appendChild(wrap); list.appendChild(li);
    });
    if (items.length) document.getElementById('news').hidden = false;
  }).catch(function () {});
})();
