function startParticles(stage, text, small = false) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'),
    coarse = matchMedia('(pointer: coarse)');
  if (reduced.matches || coarse.matches) return;
  const canvas = tag('canvas', 'about-canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  stage.append(canvas);
  stage.dataset.canvas = 'true';
  let pts = [],
    raf = 0,
    resizeTimer = 0,
    pointer = null,
    width = 0,
    height = 0,
    dead = false,
    dpr = Math.min(1.75, devicePixelRatio || 1),
    lastW = 0,
    lastH = 0;
  const sample = tag('canvas'),
    sc = sample.getContext('2d', { willReadFrequently: true });
  if (!sc) {
    canvas.remove();
    delete stage.dataset.canvas;
    return;
  }
  const padX = small ? 18 : 0,
    padY = small ? 22 : 0;
  const palette = () => {
    const css = getComputedStyle(stage),
      prefix = small ? '--hero-particle-' : '--about-particle-';
    return ['a', 'b', 'c'].map(
      (k, i) => css.getPropertyValue(prefix + k).trim() || ['#315E83', '#377777', '#624D8B'][i],
    );
  };
  let colors = palette(),
    particleSize = small
      ? Math.min(0.5, parseFloat(getComputedStyle(stage).getPropertyValue('--hero-particle-size')) || 0.5)
      : 0.75;
  const paint = () => {
    ctx.clearRect(0, 0, width + padX * 2, height + padY * 2);
    const grad = ctx.createLinearGradient(padX, 0, padX + width, 0);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(0.5, colors[1]);
    grad.addColorStop(1, colors[2]);
    ctx.fillStyle = grad;
    for (const p of pts) {
      const r = particleSize;
      ctx.fillRect(p.x + padX - r, p.y + padY - r, r * 2, r * 2);
    }
  };
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    stage.dataset.raf = 'idle';
  };
  const build = () => {
    if (dead) return;
    const r = stage.getBoundingClientRect(),
      w = Math.max(1, Math.floor(r.width)),
      h = Math.max(1, Math.floor(r.height));
    if (w === lastW && h === lastH && pts.length) return;
    lastW = width = w;
    lastH = height = h;
    stop();
    pointer = null;
    canvas.width = Math.ceil((w + padX * 2) * dpr);
    canvas.height = Math.ceil((h + padY * 2) * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sample.width = w;
    sample.height = h;
    let size = Math.min(small ? 17 : 82, Math.floor(h * (small ? 0.82 : 0.58)));
    sc.font = '700 ' + size + 'px Microsoft YaHei UI, system-ui, sans-serif';
    while (size > (small ? 10 : 12) && sc.measureText(text).width > w * 0.88) {
      size--;
      sc.font = '700 ' + size + 'px Microsoft YaHei UI, system-ui, sans-serif';
    }
    sc.textAlign = small ? 'left' : 'center';
    sc.textBaseline = 'middle';
    sc.fillStyle = '#000';
    let display = text;
    if (small && sc.measureText(display).width > w * 0.92) {
      const chars = [...display];
      while (chars.length > 1 && sc.measureText(chars.join('') + '…').width > w * 0.92) chars.pop();
      display = chars.join('') + '…';
    }
    sc.fillText(display, small ? 2 : w / 2, h / 2);
    const a = sc.getImageData(0, 0, w, h).data,
      step = small ? 1 : 2,
      candidates = [];
    for (let y = 1; y < h; y += step)
      for (let x = 1; x < w; x += step) if (a[(y * w + x) * 4 + 3] > 125) candidates.push([x, y]);
    const n = Math.min(small ? 420 : 1000, candidates.length);
    let seed = 1337;
    for (let i = candidates.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    pts = candidates.slice(0, n).map(([x, y]) => ({ x, y, hx: x, hy: y, vx: 0, vy: 0 }));
    stage.dataset.particles = String(n);
    if (!n) {
      canvas.style.display = 'none';
      delete stage.dataset.canvas;
      return;
    }
    paint();
  };
  const animate = () => {
    raf = 0;
    if (dead || document.hidden || reduced.matches || coarse.matches) {
      stop();
      return;
    }
    let moving = false;
    for (const p of pts) {
      let ax = (p.hx - p.x) * 0.1,
        ay = (p.hy - p.y) * 0.1;
      if (pointer) {
        const dx = p.x - pointer.x,
          dy = p.y - pointer.y,
          dist = Math.hypot(dx, dy);
        if (dist > 0.1 && dist < (small ? 12 : 36)) {
          const radius = small ? 12 : 36,
            f = ((radius - dist) / radius) * (small ? 1.1 : 2.9);
          ax += (dx / dist) * f;
          ay += (dy / dist) * f;
        }
      }
      p.vx = (p.vx + ax) * 0.77;
      p.vy = (p.vy + ay) * 0.77;
      p.x += p.vx;
      p.y += p.vy;
      if (
        Math.abs(p.vx) + Math.abs(p.vy) > 0.09 ||
        (!pointer && Math.abs(p.x - p.hx) + Math.abs(p.y - p.hy) > 0.16)
      )
        moving = true;
    }
    if (!moving && !pointer)
      for (const p of pts) {
        p.x = p.hx;
        p.y = p.hy;
        p.vx = p.vy = 0;
      }
    paint();
    if (moving) schedule();
    else stage.dataset.raf = 'idle';
  };
  function schedule() {
    if (!raf && !dead && !document.hidden && !reduced.matches && !coarse.matches) {
      stage.dataset.raf = 'active';
      raf = requestAnimationFrame(animate);
    }
  }
  const point = (e) => {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const move = (e) => {
      if (e.pointerType === 'touch') return;
      pointer = point(e);
      schedule();
    },
    leave = () => {
      pointer = null;
      schedule();
    },
    burst = (e) => {
      if (e.pointerType === 'touch') return;
      const q = point(e);
      pointer = null;
      for (const p of pts) {
        let dx = p.x - q.x,
          dy = p.y - q.y,
          d = Math.hypot(dx, dy);
        if (d < 0.1) {
          dx = 1;
          dy = 0;
          d = 1;
        }
        const force = (small ? 2.5 : 6) + (small ? 3 : 8) * Math.max(0, 1 - d / (small ? 25 : 100));
        p.vx += (dx / d) * force;
        p.vy += (dy / d) * force;
      }
      schedule();
    };
  const visibility = () => {
    if (document.hidden) {
      pointer = null;
      stop();
    } else {
      for (const p of pts) {
        p.x = p.hx;
        p.y = p.hy;
        p.vx = p.vy = 0;
      }
      paint();
    }
  };
  const motion = () => {
    if (reduced.matches || coarse.matches) {
      pointer = null;
      stop();
      canvas.style.display = 'none';
      delete stage.dataset.canvas;
    } else {
      canvas.style.display = 'block';
      stage.dataset.canvas = 'true';
      paint();
    }
  };
  const ro = new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(build, 100);
  });
  ro.observe(stage);
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerleave', leave);
  stage.addEventListener('pointerdown', burst);
  document.addEventListener('visibilitychange', visibility);
  reduced.addEventListener('change', motion);
  coarse.addEventListener('change', motion);
  build();
  return () => {
    dead = true;
    stop();
    clearTimeout(resizeTimer);
    ro.disconnect();
    stage.removeEventListener('pointermove', move);
    stage.removeEventListener('pointerleave', leave);
    stage.removeEventListener('pointerdown', burst);
    document.removeEventListener('visibilitychange', visibility);
    reduced.removeEventListener('change', motion);
    coarse.removeEventListener('change', motion);
    canvas.remove();
  };
}
