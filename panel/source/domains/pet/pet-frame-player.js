// One finite/looping frame scheduler, shared by the header and the workshop.
// Its owner supplies visibility, frame binding and completion behavior.
function stopPetSequence(state) {
  if (state.timer !== null) clearTimeout(state.timer);
  state.timer = null;
  state.generation++;
  state.playing = false;
}

function playPetSequence(state, options) {
  stopPetSequence(state);
  const {
    pack,
    name,
    oneShot = false,
    maxLoops = Infinity,
    isLive,
    showFrame,
    onFinish = () => {},
  } = options;
  if (!isLive()) return false;
  const animation = pack?.animations?.[name];
  const frames = animation?.frames?.filter((id) => packFrameSource(pack, id)) || [];
  if (!frames.length) return false;
  const frameMs = Number.isFinite(animation.frameMs) ? Math.max(40, animation.frameMs) : 120;
  const repeated = !oneShot && !!animation.loop && frames.length > 1;
  const generation = state.generation;
  let index = 0,
    loops = 0;
  const live = () => state.generation === generation && isLive();
  const finish = () => {
    if (state.generation !== generation) return;
    state.timer = null;
    state.playing = false;
    if (isLive()) onFinish();
  };
  const tick = () => {
    if (state.generation !== generation) return;
    state.timer = null;
    if (!live()) {
      state.playing = false;
      return;
    }
    index++;
    if (index >= frames.length) {
      loops++;
      if (!repeated || loops >= maxLoops) return finish();
      index = 0;
    }
    showFrame(frames[index]);
    state.timer = setTimeout(tick, frameMs);
  };
  showFrame(frames[0]);
  if (state.reduced) {
    // A static action pose acknowledges a click without running animation.
    if (oneShot) state.timer = setTimeout(finish, Math.min(2000, Math.max(350, frameMs * frames.length)));
    return true;
  }
  if (!oneShot && frames.length === 1) {
    onFinish();
    return true;
  }
  state.playing = true;
  state.timer = setTimeout(tick, frameMs);
  return true;
}
