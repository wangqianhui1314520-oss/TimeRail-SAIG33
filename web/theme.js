(function () {
  var k = 'timerail-theme';
  function get() {
    try {
      return localStorage.getItem(k) === 'light' ? 'light' : 'dark';
    } catch (e) {
      return 'dark';
    }
  }
  function apply(t) {
    document.documentElement.dataset.theme = t;
    var b = document.getElementById('theme');
    if (b) {
      b.textContent = t === 'light' ? '☾' : '☀';
      b.title = t === 'light' ? '切换到深色主题' : '切换到浅色主题';
    }
  }
  apply(get());
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('theme');
    apply(get());
    if (!b) return;
    b.addEventListener('click', function () {
      var n = get() === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem(k, n);
      } catch (e) {}
      apply(n);
    });
  });
})();