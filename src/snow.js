(function () {
  var mode = CONFIG.snow;
  var button = document.getElementById('snowToggle');
  if (mode === 'off' || !button || !window.requestAnimationFrame) return;

  var KEY = 'nabir-snow';
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  var phone = window.matchMedia('(max-width: 768px)');
  var STEP = 6, RADIUS = 40, GROW_SECONDS = 12, MAX_CAPS = 24, INSET = 8;

  var canvas, ctx, color, width, height, frame = 0, last = 0;
  var flakes = [], debris = [], caps = [], seen = [];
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

  /* Шапка снігу: стабільний нерівний профіль для кожного елемента */
  function capFor(el) {
    var i = seen.indexOf(el);
    if (i >= 0) return caps[i];
    seen.push(el);
    return (caps[seen.length - 1] = { el: el, seed: seen.length * 977 + 13, grown: [], max: [], visible: false });
  }

  function fitColumns(cap, count) {
    if (cap.max.length === count) return;
    var random = seeded(cap.seed), level = 4;
    cap.max = [];
    for (var i = 0; i < count; i++) {
      level = Math.max(2, Math.min(7, level + (random() - 0.5) * 2.6));
      cap.max.push(level);
      if (cap.grown[i] === undefined) cap.grown[i] = 0;
    }
  }

  function drawCap(cap, dt) {
    var el = cap.el, rect = el.getBoundingClientRect();
    if (!rect.width || rect.top < 0 || rect.top > height + 8) return false;
    if (el.closest('.fade-in--armed:not(.visible)')) return false;
    var count = Math.max(2, Math.floor((rect.width - INSET * 2) / STEP));
    fitColumns(cap, count);
    var step = (rect.width - INSET * 2) / count, left = rect.left + INSET, base = rect.top + 1;
    var near = mouse.y > rect.top - RADIUS && mouse.y < rect.top + RADIUS;

    ctx.beginPath();
    ctx.moveTo(left, base);
    var x = left, y = base;
    for (var i = 0; i < count; i++) {
      var cx = left + (i + 0.5) * step;
      if (near && Math.hypot(mouse.x - cx, mouse.y - rect.top) < RADIUS) {
        if (cap.grown[i] > 0.25 && debris.length < 30 && Math.random() < 0.2) {
          debris.push({ x: cx, y: base - 3, r: between(0.8, 1.8), vx: between(-25, 25), vy: between(-10, 30), life: 1 });
        }
        cap.grown[i] = 0;
      } else {
        cap.grown[i] = Math.min(1, cap.grown[i] + dt / GROW_SECONDS);
      }
      var top = base - 1 - cap.max[i] * cap.grown[i];
      ctx.quadraticCurveTo(x, y, (x + cx) / 2, (y + top) / 2);
      x = cx;
      y = top;
    }
    ctx.quadraticCurveTo(x, y, left + count * step, base);
    ctx.closePath();
    ctx.globalAlpha = 0.85;
    ctx.fill();
    return true;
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
    ctx.fillStyle = color;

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
      dot(f.x, f.y, f.r, f.a);
    }

    if (!interactive) return;
    var drawn = 0;
    for (var c = 0; c < caps.length && drawn < MAX_CAPS; c++) {
      if (caps[c].visible && drawCap(caps[c], dt)) drawn++;
    }
    for (var j = debris.length - 1; j >= 0; j--) {
      var p = debris[j];
      p.life -= dt;
      if (p.life <= 0) { debris.splice(j, 1); continue; }
      p.vy += 120 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      dot(p.x, p.y, p.r, p.life * 0.8);
    }
  }

  function update() {
    button.hidden = still.matches;
    button.setAttribute('aria-pressed', enabled);
    var run = enabled && !still.matches && !document.hidden;
    canvas.style.display = enabled && !still.matches ? '' : 'none';
    if (run && !frame) { last = performance.now(); frame = requestAnimationFrame(draw); }
    if (!run && frame) { cancelAnimationFrame(frame); frame = 0; }
  }

  function start() {
    canvas = document.createElement('canvas');
    canvas.className = 'snow';
    canvas.setAttribute('aria-hidden', 'true');
    ctx = canvas.getContext('2d');
    if (!ctx) return;
    document.body.appendChild(canvas);
    color = getComputedStyle(document.documentElement).getPropertyValue('--snow').trim();
    resize();

    if (mode === 'interactive' && 'IntersectionObserver' in window) {
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { capFor(entry.target).visible = entry.isIntersecting; });
      });
      document.querySelectorAll('[data-snow]').forEach(function (el) { observer.observe(el); });
      window.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'mouse') { mouse.x = e.clientX; mouse.y = e.clientY; }
      }, { passive: true });
      document.documentElement.addEventListener('pointerleave', function () { mouse.x = mouse.y = -999; });
    }

    window.addEventListener('resize', resize, { passive: true });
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
