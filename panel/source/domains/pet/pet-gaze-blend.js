// Continuous angular/radial interpolation between adjacent artwork directions.
// The existing pointer spring supplies x/y; no new animation loop or interval.
function petGazeWeights(x, y) {
  const directions = ['right', 'downRight', 'down', 'downLeft', 'left', 'upLeft', 'up', 'upRight'];
  const magnitude = Math.hypot(x, y);
  if (magnitude < 0.08) return [{ direction: 'center', weight: 1 }];
  const strength = Math.min(1, Math.max(0, (magnitude - 0.08) / 0.82));
  const turn = strength * strength * (3 - 2 * strength);
  const sector = (Math.atan2(y, x) / (Math.PI / 4) + 8) % 8;
  const a = Math.floor(sector);
  const f = sector - a;
  const ease = f * f * (3 - 2 * f);
  return [
    { direction: 'center', weight: 1 - turn },
    { direction: directions[a], weight: turn * (1 - ease) },
    { direction: directions[(a + 1) % 8], weight: turn * ease },
  ].filter((entry) => entry.weight > 0.001);
}

function createPetGazeBlend(pack, fallback) {
  const canvas = tag('canvas', 'pet-pack-gaze-blend');
  canvas.setAttribute('aria-hidden', 'true');
  // The mascot is about 36px; a fixed 128px surface keeps interpolation inexpensive.
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const frames = new Map();
  let active = false,
    disposed = false,
    lastPoint = null,
    lastMix = '';
  function draw() {
    if (!ctx || !active || disposed || !lastPoint || !canvas.isConnected || document.hidden) return;
    const weights = new Map();
    for (const { direction, weight } of petGazeWeights(...lastPoint)) {
      const id = pack.gaze[direction];
      weights.set(id, (weights.get(id) || 0) + weight);
    }
    // Keep the previous canvas until all contributing images have decoded: never flash a blank frame.
    if ([...weights.keys()].some((id) => !frames.get(id)?.ready)) return;
    const mixKey = [...weights].map(([id, w]) => `${id}:${w.toFixed(3)}`).join('|');
    if (lastMix !== mixKey || canvas.dataset.active !== 'true') {
      lastMix = mixKey;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Add premultiplied pixels in proportion; unlike source-over this preserves alpha at equal silhouettes.
      ctx.globalCompositeOperation = 'lighter';
      const total = [...weights.values()].reduce((sum, weight) => sum + weight, 0);
      for (const [id, weight] of weights) {
        ctx.globalAlpha = weight / total;
        ctx.drawImage(frames.get(id).image, 0, 0, canvas.width, canvas.height);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      canvas.dataset.mixCount = String(weights.size);
    }
    canvas.dataset.active = 'true';
    fallback.classList.add('pet-pack-blend-hidden');
  }
  for (const id of new Set(Object.values(pack.gaze))) {
    const image = new Image();
    image.decoding = 'async';
    const entry = { image, ready: false };
    frames.set(id, entry);
    image.onload = () => {
      entry.ready = true;
      draw();
    };
    image.onerror = () => {
      entry.ready = false;
    };
    image.src = packFrameSource(pack, id);
    if (image.complete && image.naturalWidth) entry.ready = true;
  }
  return {
    canvas,
    update(x, y) {
      if (disposed) return;
      active = true;
      lastPoint = [x, y];
      draw();
    },
    hide() {
      active = false;
      lastPoint = null;
      canvas.dataset.active = 'false';
      fallback.classList.remove('pet-pack-blend-hidden');
    },
    dispose() {
      this.hide();
      disposed = true;
      for (const { image } of frames.values()) {
        image.onload = image.onerror = null;
      }
      frames.clear();
      canvas.remove();
    },
  };
}
