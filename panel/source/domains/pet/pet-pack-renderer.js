// A pack owns artwork only. Status is supplied by the existing header controller.
const petPackState = {
  pack: null,
  scope: null,
  mood: 'idle',
  visible: false,
  reduced: false,
  image: null,
  blend: null,
  frame: '',
  direction: 'center',
  gazeActive: false,
  action: '',
  actionCursor: 0,
  playing: false,
  timer: null,
  generation: 0,
};

function selectedPetPack() {
  return builtInPetPacks.find((pack) => pack.id === prefs.selectedPetId) || null;
}

function packFrameSource(pack, frame) {
  const src = pack?.frames?.[frame];
  return typeof src === 'string' && /^data:image\/(?:webp|png);base64,/.test(src) ? src : '';
}

function petPackPreview(pack) {
  const image = tag('img', 'pet-pack-frame');
  image.alt = '';
  image.draggable = false;
  image.decoding = 'async';
  const src = packFrameSource(pack, pack.preview);
  if (src) image.src = src;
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
  const state = petPackState;
  if (state.timer !== null) clearTimeout(state.timer);
  state.timer = null;
  state.generation++;
  state.playing = false;
}

function pausePetPack() {
  stopPetPackTimer();
  petPackState.visible = false;
  petPackState.action = '';
  petPackState.direction = 'center';
  petPackState.gazeActive = false;
  petPackState.blend?.hide();
  const mount = $('robot-avatar');
  if (petPackState.pack && mount) mount.style.transform = '';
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
  state.frame = frame;
  state.image.src = source;
}

function showPetPackGaze() {
  const { pack, direction, reduced } = petPackState;
  if (pack) showPetPackFrame(pack.gaze?.[reduced ? 'center' : direction] || pack.preview);
}

function setPetPackGaze(x, y) {
  const state = petPackState;
  if (!petPackVisibleNow() || state.reduced || !state.gazeActive) return;
  const directions = ['right', 'downRight', 'down', 'downLeft', 'left', 'upLeft', 'up', 'upRight'];
  const angle = Math.atan2(y, x);
  const step = Math.round(angle / (Math.PI / 4));
  const radius = Math.hypot(x, y);
  let direction =
    radius < (state.direction === 'center' ? 0.2 : 0.12) ? 'center' : directions[(step + 8) % 8];
  // The hidden fallback bitmap has a small hysteresis band at sector boundaries;
  // the visible composite still interpolates continuously, without a dead-angle jump.
  if (state.direction !== 'center' && direction !== 'center' && state.direction !== direction) {
    const previousAngle = (directions.indexOf(state.direction) * Math.PI) / 4;
    const distance = Math.abs(Math.atan2(Math.sin(angle - previousAngle), Math.cos(angle - previousAngle)));
    if (distance < Math.PI / 8 + Math.PI / 24) direction = state.direction;
  }
  state.direction = direction;
  if (state.gazeActive && !state.action) {
    state.blend?.update(x, y);
    showPetPackGaze();
  }
}

function endPetPackGaze() {
  const state = petPackState;
  if (!state.gazeActive) return;
  state.gazeActive = false;
  state.blend?.hide();
  state.direction = 'center';
  const mount = $('robot-avatar');
  if (mount) mount.style.transform = '';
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
  stopPetPackTimer();
  if (!petPackVisibleNow()) return false;
  const animation = state.pack.animations?.[name];
  const frames = animation?.frames?.filter((id) => packFrameSource(state.pack, id)) || [];
  if (!frames.length) return false;
  const frameMs = Number.isFinite(animation.frameMs) ? Math.max(40, animation.frameMs) : 120;
  const repeated = !click && !!animation.loop && frames.length > 1;
  const generation = state.generation;
  let index = 0;
  const live = () => state.generation === generation && petPackVisibleNow();
  const finish = () => {
    if (!live()) return;
    state.timer = null;
    state.playing = false;
    if (click) {
      state.action = '';
      playPetPackMood();
    } else if (state.mood === 'idle') showPetPackGaze();
  };
  const tick = () => {
    if (state.generation !== generation) return;
    state.timer = null;
    if (!live()) {
      if (state.generation === generation) state.playing = false;
      return;
    }
    index++;
    if (index >= frames.length) {
      if (!repeated) return finish();
      index = 0;
    }
    showPetPackFrame(frames[index]);
    state.timer = setTimeout(tick, frameMs);
  };
  showPetPackFrame(frames[0]);
  if (state.reduced) {
    // An optional static pose still acknowledges a click without animating.
    if (click) state.timer = setTimeout(finish, Math.min(2000, Math.max(350, frameMs * frames.length)));
    return true;
  }
  if (!click && frames.length === 1) {
    if (state.mood === 'idle') showPetPackGaze();
    return true;
  }
  state.playing = true;
  state.timer = setTimeout(tick, frameMs);
  return true;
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
  const mount = $('robot-avatar');
  if (mount) mount.style.transform = '';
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
    mount.replaceChildren(image, state.blend.canvas);
    mount.hidden = false;
    mount.style.transform = '';
    robot.style.transform = '';
    robot.dataset.custom = 'true';
    robot.dataset.petPack = pack.id;
  }
  if (moodChanged && mood === 'sleep' && state.gazeActive) {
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
