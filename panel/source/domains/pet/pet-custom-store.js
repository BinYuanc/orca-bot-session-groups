// The ordinary header owns at most one custom pack. The full catalogue is
// never requested here: an inactive/unselected custom pack consumes no frames.
const selectedCustomPet = {
  id: '',
  pack: null,
  pending: null,
  generation: 0,
  error: '',
  retryAt: 0,
};

function isCustomPetId(id) {
  return typeof id === 'string' && id.length <= 48 && /^custom-[a-z][a-z0-9-]*$/.test(id);
}

function selectedCustomPetPack() {
  return selectedCustomPet.id === prefs.selectedPetId ? selectedCustomPet.pack : null;
}

function syncSelectedCustomPetId() {
  const id = isCustomPetId(prefs.selectedPetId) ? prefs.selectedPetId : '';
  const state = selectedCustomPet;
  if (id !== state.id) {
    state.id = id;
    state.pack = null;
    state.pending = null;
    state.error = '';
    state.retryAt = 0;
    state.generation++;
  }
  return id;
}

function rememberSelectedCustomPet(pack) {
  const id = syncSelectedCustomPetId();
  if (id && pack?.id === id) {
    // The workshop already fetched or validated these exact saved frames.
    selectedCustomPet.generation++;
    selectedCustomPet.pending = null;
    selectedCustomPet.pack = pack;
    selectedCustomPet.error = '';
    selectedCustomPet.retryAt = 0;
  }
}

function requestSelectedCustomPet(force = false) {
  const id = syncSelectedCustomPetId();
  const state = selectedCustomPet;
  if (!id) return Promise.resolve(null);
  if (state.pack) return Promise.resolve(state.pack);
  if (state.pending) return state.pending;
  if (!force && Date.now() < state.retryAt) return Promise.resolve(null);
  const generation = state.generation;
  const live = () => state.generation === generation && prefs.selectedPetId === id;
  state.error = '';
  state.pending = api('petWorkshopGet', { id })
    .then((pack) => {
      if (!live()) return null;
      if (pack?.id !== id || !pack.frames || !pack.animations || !pack.gaze) throw Error('宠物素材不可用');
      state.pack = pack;
      return pack;
    })
    .catch((error) => {
      if (live()) {
        state.error = error?.message || '宠物加载失败';
        state.retryAt = Date.now() + 10000;
      }
      return null;
    })
    .finally(() => {
      if (!live()) return;
      state.pending = null;
      if (document.hidden || busy || pendingBot) return;
      if (settingsMode === 'avatar') draw();
      else if (document.documentElement.dataset.secondary !== 'true') renderDecor();
    });
  return state.pending;
}

async function getWorkshopPetPack(id) {
  const builtIn = builtInPetPacks.find((pack) => pack.id === id);
  if (builtIn) return builtIn;
  if (!isCustomPetId(id)) throw Error('未知宠物');
  if (id === prefs.selectedPetId) {
    const pack = await requestSelectedCustomPet(true);
    if (!pack) throw Error(selectedCustomPet.error || '宠物加载已取消');
    return pack;
  }
  const pack = await api('petWorkshopGet', { id });
  if (pack?.id !== id || !pack.frames || !pack.animations || !pack.gaze) throw Error('宠物素材不可用');
  return pack;
}
