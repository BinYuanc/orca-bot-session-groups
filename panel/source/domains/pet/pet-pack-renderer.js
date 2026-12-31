// A pack owns artwork only. Status is supplied by the existing header controller.
const petPackState = {
  pack: null,
  scope: null,
  mood: 'idle',
  visible: false,
  reduced: false,
  image: null,
  blend: null,
  poseMotion: null,
  frame: '',
  direction: 'center',
  gazeActive: false,
  poseGazeCompatible: true,
  action: '',
  actionCursor: 0,
  playing: false,
  timer: null,
  generation: 0,
};

function selectedPetPack() {
  return builtInPetPacks.find((pack) => pack.id === prefs.selectedPetId) || selectedCustomPetPack();
}

// The bundled goose's direction art is one standing pose; think/point/sleep
// are separate poses, not intermediate head-turn frames.
function usesAnchoredGoosePose(pack = selectedPetPack()) {
  return pack?.id === 'white-goose';
}

function packFrameSource(pack, frame) {
  const src = pack?.frames?.[frame];
  return typeof src === 'string' && /^data:image\/(?:webp|png);base64,/.test(src) ? src : '';
}

function petPackPreview(pack) {
  return petPackImage(packFrameSource(pack, pack.preview));
}

function petPackImage(source, lazy = false) {
  const image = tag('img', 'pet-pack-frame');
  image.alt = '';
  image.draggable = false;
  image.decoding = 'async';
  if (lazy) image.loading = 'lazy';
  if (typeof source === 'string' && /^data:image\/(?:webp|png);base64,/.test(source)) image.src = source;
  return image;
}

function petPackVisibleNow() {
  return (
    !!petPackState.pack &&
    petPackState.visible &&
    selectedPetPack() === petPackState.pack &&
    petPackState.scope === current &&
    !!view &&
    !document.hidden &&
    !pendingBot &&
    document.documentElement.dataset.secondary !== 'true'
  );
}

function stopPetPackTimer() {
  stopPetSequence(petPackState);
}

function resetPetPackBody() {
  releasePetGazeSpring();
  const mount = $('robot-avatar');
  if (mount) {
    delete mount.dataset.gazeMoving;
    mount.style.transform = '';
  }
}

function stopPetPoseMotion() {
  petPackState.poseMotion?.cancel();
  petPackState.poseMotion = null;
}

function pausePetPack() {
  stopPetPackTimer();
  petPackState.visible = false;
  petPackState.action = '';
  petPackState.direction = 'center';
  petPackState.gazeActive = false;
  petPackState.blend?.hide();
  stopPetPoseMotion();
  resetPetPackBody();
}

function clearPetPack() {
  const state = petPackState;
  if (!state.pack && !state.image) return;
  pausePetPack();
  state.blend?.dispose();
  state.blend = null;
  state.pack = null;
  state.scope = null;
  state.image = null;
  state.frame = '';
  state.actionCursor = 0;
}

function showPetPackFrame(frame) {
  const state = petPackState;
  if (!petPackVisibleNow() || !state.image?.isConnected || state.frame === frame) return;
  const source = packFrameSource(state.pack, frame);
  if (!source) return;
  const settlePose =
    !!state.frame && usesAnchoredGoosePose(state.pack) && !state.reduced && !!state.image.animate;
  stopPetPoseMotion();
  state.frame = frame;
  state.image.src = source;
  if (settlePose) {
    // Distinct still poses cannot honestly be morphed. A single anchored
    // weight-settle acknowledges a real pose change without double exposure.
    const animation = state.image.animate(
      [
        { transform: 'scale(1.015, .985)' },
        { transform: 'scale(.995, 1.005)', offset: 0.56 },
        { transform: 'none' },
      ],
      { duration: 180, easing: 'ease-out' },
    );
    state.poseMotion = animation;
    animation.finished.then(
      () => {
        if (state.poseMotion === animation) state.poseMotion = null;
      },
      () => {},
    );
  }
}

function showPetPackGaze() {
  const { pack, direction, reduced } = petPackState;
  if (pack) showPetPackFrame(pack.gaze?.[reduced ? 'center' : direction] || pack.preview);
}

function setPetPackGaze(x, y, now = performance.now()) {
  const state = petPackState;
  if (!petPackVisibleNow() || state.reduced || !state.gazeActive) return false;
  const directions = ['right', 'downRight', 'down', 'downLeft', 'left', 'upLeft', 'up', 'upRight'];
  const angle = Math.atan2(y, x);
  const step = Math.round(angle / (Math.PI / 4));
  const radius = Math.hypot(x, y);
  let direction =
    radius < (state.direction === 'center' ? 0.2 : 0.12) ? 'center' : directions[(step + 8) % 8];
  // A small hysteresis band at sector boundaries avoids chatter and excess swaps.
  if (state.direction !== 'center' && direction !== 'center' && state.direction !== direction) {
    const previousAngle = (directions.indexOf(state.direction) * Math.PI) / 4;
    const distance = Math.abs(Math.atan2(Math.sin(angle - previousAngle), Math.cos(angle - previousAngle)));
    if (distance < Math.PI / 8 + Math.PI / 24) direction = state.direction;
  }
  state.direction = direction;
  if (!state.poseGazeCompatible) {
    // Keep a distinct pose (e.g. sleep) instead of substituting unrelated
    // standing artwork. The existing body spring is still independent.
    return false;
  }
  if (state.gazeActive && !state.action) {
    return state.blend?.update(direction, now) || false;
  }
  return false;
}

function endPetPackGaze() {
  const state = petPackState;
  if (!state.gazeActive) return;
  state.gazeActive = false;
  state.blend?.hide();
  state.direction = 'center';
  resetPetPackBody();
  stopPetPackTimer();
  playPetPackMood();
}

function notePetPackPointer() {
  const state = petPackState;
  if (!petPackVisibleNow() || state.reduced || state.action || state.mood === 'sleep') return;
  stopPetPackTimer();
  state.gazeActive = true;
  const generation = state.generation;
  state.timer = setTimeout(() => {
    if (state.generation !== generation) return;
    if (!petPackVisibleNow()) {
      pausePetPack();
      return;
    }
    endPetPackGaze();
  }, 1000);
}

function playPetPackAnimation(name, click = false) {
  const state = petPackState;
  return playPetSequence(state, {
    pack: state.pack,
    name,
    oneShot: click,
    isLive: petPackVisibleNow,
    showFrame: showPetPackFrame,
    onFinish: () => {
      if (click) {
        state.action = '';
        playPetPackMood();
      } else if (state.mood === 'idle') showPetPackGaze();
    },
  });
}

function playPetPackMood() {
  const state = petPackState;
  if (!petPackVisibleNow()) return;
  state.action = '';
  if (!playPetPackAnimation(state.mood)) {
    showPetPackGaze();
  }
}

function greetPetPack() {
  const state = petPackState;
  if (!petPackVisibleNow()) return false;
  const actions = (state.pack.clickActions || []).filter((name) =>
    state.pack.animations?.[name]?.frames?.some((id) => packFrameSource(state.pack, id)),
  );
  if (!actions.length) return false;
  state.gazeActive = false;
  state.blend?.hide();
  state.direction = 'center';
  resetPetPackBody();
  const action = actions[state.actionCursor++ % actions.length];
  state.action = action;
  if (!playPetPackAnimation(action, true)) {
    state.action = '';
    playPetPackMood();
    return false;
  }
  return true;
}

function syncPetPack(pack, mood, visible) {
  const state = petPackState;
  const robot = $('pixel-robot'),
    mount = $('robot-avatar');
  if (!robot || !mount) return;
  const changedPack = state.pack !== pack;
  const scopeChanged = state.scope !== current;
  const motionChanged = state.reduced !== motionMedia.matches;
  const moodChanged = state.mood !== mood;
  const wasVisible = state.visible;
  if (changedPack || scopeChanged || motionChanged) {
    pausePetPack();
    if (changedPack) {
      state.blend?.dispose();
      state.blend = null;
      state.image = null;
      state.frame = '';
      state.actionCursor = 0;
    }
  }
  state.pack = pack;
  state.scope = current;
  state.mood = mood;
  if (changedPack || moodChanged) {
    if (usesAnchoredGoosePose(pack)) {
      const standing = new Set(Object.values(pack.gaze));
      state.poseGazeCompatible = !!pack.animations?.[mood]?.frames?.every((frame) => standing.has(frame));
    } else state.poseGazeCompatible = true;
  }
  state.reduced = motionMedia.matches;
  state.visible = !!visible;
  if (!petPackVisibleNow()) {
    pausePetPack();
    return;
  }
  if (!state.image || !mount.contains(state.image)) {
    const image = petPackPreview(pack);
    state.image = image;
    state.frame = image.src ? pack.preview : '';
    state.blend?.dispose();
    state.blend = createPetGazeBlend(pack, image);
    mount.replaceChildren(image, state.blend.layer);
    mount.hidden = false;
    mount.style.transform = '';
    robot.style.transform = '';
    robot.dataset.custom = 'true';
    robot.dataset.petPack = pack.id;
  }
  if (moodChanged && state.gazeActive && (mood === 'sleep' || usesAnchoredGoosePose(pack))) {
    endPetPackGaze();
    return;
  }
  if (
    changedPack ||
    scopeChanged ||
    motionChanged ||
    !wasVisible ||
    (moodChanged && !state.action && !state.gazeActive)
  ) {
    playPetPackMood();
  }
}

// Navigation can start before the next ordinary status refresh. The same
// timer is cancelled here without attaching another pointer listener.
new MutationObserver(() => {
  if (petPackState.visible && !petPackVisibleNow()) pausePetPack();
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-secondary', 'data-navigating'],
});
