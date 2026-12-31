// Short directional transitions use decoded original images, not a resampled
// canvas. The stable view is exactly one image. The pointer spring owns the RAF.
const petGazeFadeMs = 84;
let schedulePetGazeFrame = () => {};
let releasePetGazeSpring = () => {};

function createPetGazeBlend(pack, fallback) {
  const layer = tag('span', 'pet-pack-gaze-blend');
  layer.setAttribute('aria-hidden', 'true');
  const frames = new Map();
  let active = false,
    disposed = false,
    requestedFrame = '',
    current = null,
    outgoing = null,
    fadeStarted = 0,
    lastSwitch = -Infinity;

  function clearOutgoing() {
    if (outgoing) {
      outgoing.style.opacity = '';
      outgoing.remove();
      outgoing = null;
    }
    layer.dataset.fading = 'false';
  }

  function advanceFade(now) {
    if (!outgoing) return false;
    const progress = Math.max(0, (now - fadeStarted) / petGazeFadeMs);
    if (progress >= 1) {
      clearOutgoing();
      return false;
    }
    // Keep the new original fully opaque. A faint old edge is only transient.
    outgoing.style.opacity = String(0.36 * (1 - progress));
    return true;
  }

  function update(direction, now = performance.now()) {
    if (disposed || !layer.isConnected || document.hidden) return false;
    active = true;
    requestedFrame = pack.gaze[direction];
    const target = frames.get(requestedFrame);
    const wasFading = advanceFade(now);
    if (!target?.ready) return wasFading;
    if (current === target.image) {
      if (layer.dataset.direction !== direction) layer.dataset.direction = direction;
      return wasFading;
    }
    const previous = current;
    const canFade = !!previous && !wasFading && now - lastSwitch >= petGazeFadeMs;
    clearOutgoing();
    current = target.image;
    current.style.opacity = '';
    // At most one previous original. Rapid retargeting skips the fade rather than
    // keeping multiple silhouettes visible across a continuous cursor sweep.
    if (canFade) {
      outgoing = previous;
      fadeStarted = now;
      outgoing.style.opacity = '0.36';
      layer.replaceChildren(current, outgoing);
      layer.dataset.fading = 'true';
    } else {
      layer.replaceChildren(current);
    }
    lastSwitch = now;
    layer.dataset.active = 'true';
    layer.dataset.frame = requestedFrame;
    layer.dataset.direction = direction;
    fallback.classList.add('pet-pack-gaze-hidden');
    return !!outgoing;
  }

  for (const id of new Set(Object.values(pack.gaze))) {
    const image = new Image();
    image.className = 'pet-pack-gaze-image';
    image.alt = '';
    image.draggable = false;
    image.decoding = 'async';
    const entry = { image, ready: false };
    frames.set(id, entry);
    const ready = () => {
      if (disposed || entry.ready || !image.naturalWidth) return;
      entry.ready = true;
      if (active && requestedFrame === id && !document.hidden) schedulePetGazeFrame();
    };
    const source = packFrameSource(pack, id);
    if (!source) continue;
    if (typeof image.decode === 'function') {
      image.src = source;
      image.decode().then(ready, ready);
    } else {
      image.onload = ready;
      image.src = source;
      if (image.complete) ready();
    }
  }

  return {
    layer,
    update,
    hide() {
      active = false;
      requestedFrame = '';
      current = null;
      lastSwitch = -Infinity;
      clearOutgoing();
      layer.replaceChildren();
      layer.dataset.active = 'false';
      delete layer.dataset.frame;
      delete layer.dataset.direction;
      fallback.classList.remove('pet-pack-gaze-hidden');
    },
    dispose() {
      this.hide();
      disposed = true;
      for (const { image } of frames.values()) image.onload = null;
      frames.clear();
      layer.remove();
    },
  };
}
