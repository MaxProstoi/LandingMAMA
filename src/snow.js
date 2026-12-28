(function () {
  var mode = CONFIG.snow;
  var button = document.getElementById('snowToggle');
  if (mode === 'off' || !button || !window.requestAnimationFrame) return;

  var KEY = 'nabir-snow';
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  var phone = window.matchMedia('(max-width: 768px)');
  var STEP = 6, RADIUS = 40, REGROW_SECONDS = 25, MAX_CAPS = 24, INSET = 6, TAPER = 30;
  var LOW = 6, HIGH = 13;

  var canvas, ctx, color, width, height, frame = 0, last = 0;
  var flakes = [], debris = [], caps = [], pending = 0;
  /* Світлі блоки є лише там, де тема задає --snow-on-light */
  var light = null, zones = [];
  var mouse = { x: -999, y: -999 };
  var enabled = true;
  try { enabled = localStorage.getItem(KEY) !== '0'; } catch (e) { /* сховище недоступне */ }

  function between(a, b) { return a + Math.random() * (b - a); }
  function seeded(seed) {
    return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  }

  function newFlake(y) {
    var r = between(0.5, 1.75);
    return { x: between(0, width), y: y, r: r, a: between(0.35, 0.8), vy: 12 + r * 18 + between(0, 10),
      phase: between(0, 6.3), sway: between(6, 18), push: 0 };
  }

  function resize() {
    var ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    var count = phone.matches ? 28 : 70;
    while (flakes.length < count) flakes.push(newFlake(between(0, height)));
    flakes.length = count;
  }

  /* Вертикальні межі світлих блоків у координатах документа; рахуються лише після зміни розмірів */
  function measureZones() {
    zones = [].map.call(document.querySelectorAll('[data-tone="light"]'), function (el) {
      var rect = el.getBoundingClientRect();
      return [rect.top + window.pageYOffset, rect.bottom + window.pageYOffset];
    });
  }

  function onLight(y) {
    for (var i = 0; i < zones.length; i++) if (y >= zones[i][0] && y < zones[i][1]) return true;
    return false;
  }

  /* Шапка снігу: повна одразу, профіль залежить лише від порядкового номера елемента */
  function profile(index) {
    var random = seeded((index + 1) * 48271977 % 2147483647), level = (LOW + HIGH) / 2;
    random(); random(); // перші значення малих seed майже однакові
    return function () {
      level = Math.max(LOW, Math.min(HIGH, level + (random() - 0.5) * 7));
      return level;
    };
  }

  function fitColumns(cap, count) {
    while (cap.max.length < count) { cap.max.push(cap.next()); cap.kept.push(1); }
  }

  /* wipe: чи можна змахувати мишею (лише з мишею та без reduced-motion) */
  function drawCap(cap, dt, wipe) {
    var el = cap.el, rect = el.getBoundingClientRect();
    if (!rect.width || rect.top < -2 || rect.top > height + HIGH) return false;
    if (el.closest('.fade-in--armed:not(.visible)')) return false;
    var span = rect.width - INSET * 2, count = Math.max(2, Math.ceil(span / STEP));
    fitColumns(cap, count);
    var step = span / count, left = rect.left + INSET, base = rect.top + 1;
    var near = wipe && mouse.y > rect.top - RADIUS && mouse.y < rect.top + RADIUS;

    ctx.beginPath();
    ctx.moveTo(left, base);
    var x = left, y = base;
    for (var i = 0; i < count; i++) {
      var cx = left + (i + 0.5) * step;
      if (near && Math.hypot(mouse.x - cx, mouse.y - rect.top) < RADIUS) {
        if (cap.kept[i] > 0.25 && debris.length < 30 && Math.random() < 0.2) {
          debris.push({ x: cx, y: base - 3, r: between(0.8, 1.8), vx: between(-25, 25), vy: between(-10, 30), life: 1 });
        }
        cap.kept[i] = 0;
      } else {
        cap.kept[i] = Math.min(1, cap.kept[i] + dt / REGROW_SECONDS);
      }
      // плавний спад до кутів
      var edge = Math.min(1, Math.min(cx - left, left + span - cx) / TAPER);
      var top = base - 1 - cap.max[i] * cap.kept[i] * Math.sqrt(edge * (2 - edge));
      ctx.quadraticCurveTo(x, y, (x + cx) / 2, (y + top) / 2);
      x = cx;
      y = top;
    }
    ctx.quadraticCurveTo(x, y, left + span, base);
    var pale = light && cap.light;
    ctx.globalAlpha = pale ? 1 : 0.9;
    ctx.fillStyle = pale ? light.cap : color;
    ctx.fill();
    if (pale) {
      ctx.strokeStyle = light.line;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    return true;
  }

  function drawCaps(dt, wipe) {
    var drawn = 0;
    for (var c = 0; c < caps.length && drawn < MAX_CAPS; c++) {
      if (caps[c].visible && drawCap(caps[c], dt, wipe)) drawn++;
    }
  }

  function dot(x, y, r, alpha) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.2832);
    ctx.fill();
  }

  function draw(now) {
    frame = requestAnimationFrame(draw);
    var dt = Math.min(Math.max(now - last, 0) / 1000, 0.05);
    last = now;
    ctx.clearRect(0, 0, width, height);
    var scrolled = window.pageYOffset;

    var interactive = mode === 'interactive' && fine.matches;
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.phase += dt;
      if (interactive) {
        var dx = f.x - mouse.x, dy = f.y - mouse.y, d = Math.hypot(dx, dy);
        if (d < 70 && d > 0) f.push += (dx / d) * (70 - d) * dt * 4;
      }
      f.push *= 1 - Math.min(1, dt * 2);
      f.x += (Math.sin(f.phase) * f.sway * 0.5 + f.push) * dt;
      f.y += f.vy * dt;
      if (f.y > height + 4) flakes[i] = f = newFlake(-4);
      if (f.x < -4) f.x = width + 4; else if (f.x > width + 4) f.x = -4;
      var pale = light && onLight(f.y + scrolled);
      ctx.fillStyle = pale ? light.flake : color;
      // на світлому прозорість 0.5–0.8
      dot(f.x, f.y, f.r, pale ? 0.5 + (f.a - 0.35) * 0.66 : f.a);
    }

    drawCaps(dt, interactive);
    for (var j = debris.length - 1; j >= 0; j--) {
      var p = debris[j];
      p.life -= dt;
      if (p.life <= 0) { debris.splice(j, 1); continue; }
      p.vy += 120 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.fillStyle = light && onLight(p.y + scrolled) ? light.flake : color;
      dot(p.x, p.y, p.r, p.life * 0.8);
    }
  }

  /* reduced-motion: без анімації, кадр перемальовується лише коли сторінка зрушила */
  function paintStill() {
    pending = 0;
    if (!still.matches) return;
    ctx.clearRect(0, 0, width, height);
    if (!enabled) return;
    drawCaps(0, false);
  }

  function repaint() {
    if (still.matches && !pending) pending = requestAnimationFrame(paintStill);
  }

  function update() {
    var shown = enabled && (!still.matches || caps.length > 0);
    button.hidden = still.matches && !caps.length;
    button.setAttribute('aria-pressed', enabled);
    canvas.style.display = shown ? '' : 'none';
    var run = enabled && !still.matches && !document.hidden;
    if (run && !frame) { last = performance.now(); frame = requestAnimationFrame(draw); }
    if (!run && frame) { cancelAnimationFrame(frame); frame = 0; }
    repaint();
  }

  function start() {
    canvas = document.createElement('canvas');
    canvas.className = 'snow';
    canvas.setAttribute('aria-hidden', 'true');
    ctx = canvas.getContext('2d');
    if (!ctx) return;
    document.body.appendChild(canvas);
    var styles = getComputedStyle(document.documentElement);
    var token = function (name) { return styles.getPropertyValue(name).trim(); };
    color = token('--snow');
    resize();
    if (token('--snow-on-light')) {
      light = { flake: token('--snow-on-light'), cap: token('--cap-on-light'), line: token('--cap-line') };
      measureZones();
      // розкритий FAQ чи зміна вкладки змінюють висоту сторінки
      if (window.ResizeObserver) new ResizeObserver(function () { measureZones(); repaint(); }).observe(document.body);
    }

    if (mode === 'interactive' && 'IntersectionObserver' in window) {
      var targets = Array.prototype.slice.call(document.querySelectorAll('[data-snow]'));
      caps = targets.map(function (el, i) { return { el: el, light: !!el.closest('[data-tone="light"]'), next: profile(i), max: [], kept: [], visible: false }; });
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { caps[targets.indexOf(entry.target)].visible = entry.isIntersecting; });
        repaint();
      });
      targets.forEach(function (el) { observer.observe(el); });
      window.addEventListener('scroll', repaint, { passive: true });
      document.addEventListener('toggle', repaint, true);
      window.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'mouse') { mouse.x = e.clientX; mouse.y = e.clientY; }
      }, { passive: true });
      document.documentElement.addEventListener('pointerleave', function () { mouse.x = mouse.y = -999; });
    }

    window.addEventListener('resize', function () { resize(); if (light) measureZones(); repaint(); }, { passive: true });
    document.addEventListener('visibilitychange', update);
    still.addEventListener('change', update);
    button.addEventListener('click', function () {
      enabled = !enabled;
      try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch (e) { /* сховище недоступне */ }
      update();
    });
    update();
  }

  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
