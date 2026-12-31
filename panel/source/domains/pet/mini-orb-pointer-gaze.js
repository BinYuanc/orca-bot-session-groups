(function setupRobotGaze() {
  const robot = $('pixel-robot');
  if (!robot) return;
  const header = $('pixel-header'),
    shell = header?.closest('.shell');
  const body = robot.querySelector('.bot-body'),
    head = robot.querySelector('.bot-head'),
    eyes = robot.querySelector('.bot-eyes'),
    avatar = $('robot-avatar');
  const eyeBalls = [...robot.querySelectorAll('.bot-eye-ball')],
    sockets = [...robot.querySelectorAll('.orb-socket')],
    shines = [...robot.querySelectorAll('.bot-eye-shine')],
    shines2 = [...robot.querySelectorAll('.bot-eye-shine2')],
    spec = robot.querySelector('.orb-spec');
  let tx = 0,
    ty = 0,
    tp = 0,
    cx = 0,
    cy = 0,
    cp = 0,
    gx = 0,
    gy = 0,
    vx = 0,
    vy = 0,
    vp = 0,
    sx = 0,
    sy = 0,
    raf = 0,
    tracking = false,
    returning = false,
    lastPointer = null,
    zone = null,
    observedHome = null;

  const contextActive = () =>
    !!view &&
    !pendingBot &&
    !bentoMode &&
    !settingsMode &&
    !hiddenMode &&
    !jumpMode &&
    !reminderMode &&
    !aboutMode &&
    !document.hidden &&
    !motionMedia.matches &&
    document.documentElement.dataset.secondary !== 'true' &&
    document.documentElement.dataset.bento !== 'true' &&
    document.documentElement.dataset.navigating !== 'true';

  // Measure only when layout/scroll invalidates the cached rectangle, never
  // from the spring frame. The red zone ends at the visible home wrapper.
  const readZone = () => {
    if (!header || !shell) return null;
    const h = header.getBoundingClientRect(),
      s = shell.getBoundingClientRect(),
      tabs = bots?.getBoundingClientRect();
    if (!(h.width > 0 && h.height > 0 && s.width > 0 && s.height > 0)) return null;
    const top = Math.max(0, s.top, h.top),
      left = Math.max(0, s.left),
      right = Math.min(innerWidth, s.right);
    let bottom = Math.min(innerHeight, s.bottom, Math.max(h.bottom, tabs?.height ? tabs.bottom : h.bottom));
    const home = list.querySelector(':scope > .pinned');
    if (home) {
      const r = home.getBoundingClientRect(),
        listRect = list.getBoundingClientRect();
      const visible =
        r.width > 0 &&
        r.height > 0 &&
        r.top >= listRect.top - 0.5 &&
        r.bottom <= listRect.bottom + 0.5 &&
        r.top >= top &&
        r.bottom <= Math.min(innerHeight, s.bottom) + 0.5;
      if (visible) bottom = Math.max(bottom, Math.min(r.bottom, innerHeight, s.bottom));
    }
    return { top, left, right, bottom };
  };
  const inZone = (point) => {
    const z = zone || (zone = readZone());
    return (
      !!z &&
      point.clientX >= z.left &&
      point.clientX < z.right &&
      point.clientY >= z.top &&
      point.clientY < z.bottom
    );
  };
  const setShift = (el, x, y, rot = 0, isSvg = true) => {
    if (!el) return;
    if (isSvg)
      el.setAttribute('transform', x || y ? 'translate(' + x.toFixed(3) + ' ' + y.toFixed(3) + ')' : '');
    else {
      const transform =
        x || y
          ? 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) rotate(' + rot.toFixed(2) + 'deg)'
          : '';
      if (el.style.transform !== transform) el.style.transform = transform;
    }
  };
  const apply = (now = performance.now()) => {
    const gain = 0.45 + 0.8 * cp;
    if (selectedPetPack()) {
      const moving = petPackState.gazeActive && !motionMedia.matches && petPackVisibleNow();
      const fading = moving && setPetPackGaze(gx, gy, now);
      if (avatar) {
        if (moving) {
          if (avatar.dataset.gazeMoving !== 'true') avatar.dataset.gazeMoving = 'true';
        } else {
          delete avatar.dataset.gazeMoving;
        }
      }
      if (avatar && usesAnchoredGoosePose()) {
        // Keep the contact point fixed. The existing spring tilts and gently
        // compresses the standing body, rather than moving the feet.
        const tilt = cx * 2.6 * gain;
        const height = 1 - cy * 0.012 * gain;
        const transform = moving
          ? 'rotate(' + tilt.toFixed(2) + 'deg) scaleY(' + height.toFixed(4) + ')'
          : '';
        if (avatar.style.transform !== transform) avatar.style.transform = transform;
      } else {
        setShift(
          avatar,
          moving ? cx * 1.4 * gain : 0,
          moving ? cy * 1.05 * gain : 0,
          moving ? cx * 2.8 * gain : 0,
          false,
        );
      }
      sx = sy = 0;
      robot.style.transform = '';
      return fading;
    }
    // Curved spherical arc: gentle downward tuck on extreme left/right gaze
    const arcY = cx * cx * 0.38 * gain;
    setShift(body, cx * 0.85 * gain, cy * 0.6 * gain, 0, true);
    setShift(head, cx * 1.8 * gain, cy * 1.25 * gain + arcY * 0.5, 0, true);
    setShift(eyes, cx * 3.15 * gain, cy * 2.2 * gain + arcY, 0, true);
    setShift(avatar, cx * 2.7 * gain, cy * 1.9 * gain, cx * 6.5 * gain, false);
    // True 3D spherical foreshortening: far eye narrows slightly more when turning left/right
    const ry = 3.05 * (1 - Math.min(1, Math.abs(cy)) * 0.1 * gain);
    const rxL = 1.95 * (1 - Math.max(0, -cx) * 0.22 * gain - Math.max(0, cx) * 0.05 * gain);
    const rxR = 1.95 * (1 - Math.max(0, cx) * 0.22 * gain - Math.max(0, -cx) * 0.05 * gain);
    if (eyeBalls.length === 2) {
      eyeBalls[0].setAttribute('rx', rxL.toFixed(3));
      eyeBalls[0].setAttribute('ry', ry.toFixed(3));
      eyeBalls[1].setAttribute('rx', rxR.toFixed(3));
      eyeBalls[1].setAttribute('ry', ry.toFixed(3));
    }
    if (sockets.length === 2) {
      sockets[0].setAttribute('rx', (rxL + 0.3).toFixed(3));
      sockets[0].setAttribute('ry', (ry + 0.18).toFixed(3));
      sockets[1].setAttribute('rx', (rxR + 0.3).toFixed(3));
      sockets[1].setAttribute('ry', (ry + 0.18).toFixed(3));
    }
    if (shines.length === 2) {
      shines[0].setAttribute('rx', ((0.72 * rxL) / 1.95).toFixed(3));
      shines[1].setAttribute('rx', ((0.72 * rxR) / 1.95).toFixed(3));
    }
    if (shines2.length === 2) {
      shines2[0].setAttribute('cx', (10.55 - cx * 0.16).toFixed(3));
      shines2[1].setAttribute('cx', (18.75 - cx * 0.16).toFixed(3));
    }
    if (spec) {
      spec.setAttribute('cx', (10.2 - cx * 1.15 * gain).toFixed(3));
      spec.setAttribute('cy', (7.4 - cy * 0.75 * gain).toFixed(3));
    }
    if (Math.abs(cx) > 0.003 || Math.abs(cy) > 0.003 || cp > 0.005) {
      sx = cx * (0.4 + 2.4 * cp);
      sy = cy * (0.25 + 1.4 * cp);
      const rot = cx * (1.0 + 4.6 * cp);
      robot.style.transform =
        'translate3d(' + sx.toFixed(2) + 'px,' + sy.toFixed(2) + 'px,0) rotate(' + rot.toFixed(2) + 'deg)';
    } else {
      sx = 0;
      sy = 0;
      robot.style.transform = '';
    }
    return false;
  };
  const stop = () => {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  releasePetGazeSpring = () => {
    stop();
    tx = ty = tp = cx = cy = cp = gx = gy = vx = vy = vp = sx = sy = 0;
    tracking = returning = false;
    lastPointer = null;
  };
  const zero = () => {
    tx = ty = tp = cx = cy = cp = gx = gy = vx = vy = vp = sx = sy = 0;
    apply();
  };
  const leaveZone = () => {
    if (!tracking && !(selectedPetPack() && petPackState.gazeActive)) return;
    tracking = false;
    lastPointer = null;
    if (returning) return;
    returning = true;
    // Do not let the 1s gaze timeout snap the body halfway through its return.
    // The same spring owns the complete decay and then releases the gaze.
    if (selectedPetPack() && petPackState.gazeActive) stopPetPackTimer();
    tx = 0;
    ty = 0;
    tp = 0;
    if (motionMedia.matches) {
      endPetPackGaze();
      stop();
      zero();
      returning = false;
      return;
    }
    schedule();
  };
  const stopForContext = () => {
    const active = tracking || returning || !!raf || (selectedPetPack() && petPackState.gazeActive);
    tracking = returning = false;
    lastPointer = null;
    zone = null;
    if (!active) return;
    endPetPackGaze();
    stop();
    zero();
  };
  const tick = (now) => {
    raf = 0;
    if (!contextActive()) {
      stopForContext();
      return;
    }
    // Critically damped second-order spring for smooth, rounded turns
    vx = (vx + (tx - cx) * 0.11) * 0.68;
    vy = (vy + (ty - cy) * 0.11) * 0.68;
    vp = (vp + (tp - cp) * 0.09) * 0.72;
    cx += vx;
    cy += vy;
    cp += vp;
    // The gaze eases towards the pointer faster than the heavier body spring.
    gx += (tx - gx) * 0.3;
    gy += (ty - gy) * 0.3;
    if (
      Math.abs(tx - cx) + Math.abs(vx) < 0.004 &&
      Math.abs(ty - cy) + Math.abs(vy) < 0.004 &&
      Math.abs(tp - cp) + Math.abs(vp) < 0.004 &&
      (!selectedPetPack() || Math.abs(tx - gx) + Math.abs(ty - gy) < 0.004)
    ) {
      cx = tx;
      cy = ty;
      cp = tp;
      gx = tx;
      gy = ty;
      vx = vy = vp = 0;
      if (apply(now)) schedule();
      else if (returning) {
        returning = false;
        if (selectedPetPack()) endPetPackGaze();
      }
      return;
    }
    apply(now);
    schedule();
  };
  const schedule = () => {
    if (!raf && !motionMedia.matches && !document.hidden) raf = requestAnimationFrame(tick);
  };
  schedulePetGazeFrame = schedule;

  const invalidateZone = () => {
    zone = null;
    if (tracking && lastPointer && !inZone(lastPointer)) leaveZone();
  };
  const sizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(invalidateZone) : null;
  for (const element of [shell, header, bots, list]) if (element) sizeObserver?.observe(element);
  const observeHome = () => {
    const next = list.querySelector(':scope > .pinned');
    if (next === observedHome) return;
    if (observedHome) sizeObserver?.unobserve(observedHome);
    observedHome = next;
    if (observedHome) sizeObserver?.observe(observedHome);
    invalidateZone();
  };
  observeHome();
  new MutationObserver(observeHome).observe(list, { childList: true });
  new MutationObserver(() => {
    if (!contextActive()) stopForContext();
    else invalidateZone();
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-secondary', 'data-bento', 'data-navigating'],
  });
  list.addEventListener('scroll', invalidateZone, { passive: true });
  window.addEventListener('resize', invalidateZone, { passive: true });

  document.addEventListener(
    'pointermove',
    (e) => {
      if (!contextActive() || (selectedPetPack() && !petPackVisibleNow())) {
        stopForContext();
        return;
      }
      if (e.pointerType === 'touch' || !inZone(e)) {
        leaveZone();
        return;
      }
      const r = robot.getBoundingClientRect();
      if (!r.width || !r.height) return;
      // Subtract current sway so target center never feeds back or jitters
      const baseCx = r.left + r.width / 2 - sx,
        baseCy = r.top + r.height / 2 - sy;
      const rawX = e.clientX - baseCx,
        rawY = e.clientY - baseCy;
      const dist = Math.hypot(rawX, rawY);
      let dx = rawX / 44,
        dy = rawY / 38;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      tx = dx;
      ty = dy;
      tp = Math.pow(Math.max(0, 1 - dist / 190), 1.15);
      if (selectedPetPack()) {
        notePetPackPointer();
        // Sleeping/click-action pets do not run an invisible spring.
        if (!petPackState.gazeActive) return;
      }
      returning = false;
      tracking = true;
      lastPointer = { clientX: e.clientX, clientY: e.clientY };
      schedule();
    },
    { passive: true },
  );
  document.addEventListener('pointerleave', leaveZone, { passive: true });
  window.addEventListener('blur', leaveZone, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopForContext();
    }
  });
  motionMedia.addEventListener?.('change', () => {
    if (motionMedia.matches) {
      stopForContext();
    }
  });
})();
