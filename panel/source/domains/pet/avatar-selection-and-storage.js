const avatarLabels = { default: '默认形象', busy: '忙碌形象', waiting: '等你形象', sleep: '睡眠形象' },
  blankAvatar = () => ({ default: '', busy: '', waiting: '', sleep: '' }),
  avatarValue = () => ({ ...blankAvatar(), ...(prefs.avatar || {}) });
let avatarRendered = null;
function avatarFor(mood, config = avatarValue()) {
  const candidate = config[mood] || config.default || '';
  return isImageIcon(candidate) ? candidate : '';
}
function syncRobotAvatar(mood, visible = true) {
  const robot = $('pixel-robot'),
    mount = $('robot-avatar');
  if (!robot || !mount) return;
  const selectedCustomId = syncSelectedCustomPetId();
  if (selectedCustomId && visible && !selectedCustomPet.pack) requestSelectedCustomPet();
  const pack = selectedPetPack();
  if (pack) {
    if (robot.dataset.greet === 'true') stopGreet();
    avatarRendered = null;
    syncPetPack(pack, mood, visible);
    return;
  }
  if (petPackState.pack || robot.dataset.petPack) {
    clearPetPack();
    delete robot.dataset.petPack;
    mount.style.transform = '';
    avatarRendered = null;
  }
  // While a selected custom pack is loading, show the original SVG rather
  // than unexpectedly switching to the user's separately stored static avatar.
  const value = selectedCustomId ? '' : avatarFor(mood);
  if (value === avatarRendered) return;
  avatarRendered = value;
  mount.replaceChildren();
  mount.hidden = !value;
  robot.dataset.custom = String(!!value);
  if (value) mount.append(icon(value));
}
async function saveAvatar(key, value) {
  if (settingsMode !== 'avatar') return;
  if (key !== '*' && !Object.hasOwn(avatarLabels, key)) return;
  if (value !== '' && !isImageIcon(value)) return;
  const avatar = key === '*' ? blankAvatar() : { ...avatarValue(), [key]: value };
  await savePetPreferences({ avatar }, '机器人形象已保存');
}
async function selectPetPack(id, redraw = true) {
  if (id !== 'classic' && !isCustomPetId(id) && !builtInPetPacks.some((pack) => pack.id === id)) return false;
  if ((prefs.selectedPetId || 'classic') === id) return true;
  return savePetPreferences({ selectedPetId: id }, '机器人形象已切换', redraw);
}
async function savePetPreferences(patch, message, redraw = true) {
  if (busy || !view || !['avatar', 'petWorkshop'].includes(settingsMode)) return false;
  const source = view,
    bot = current,
    ticket = serial,
    live = () => view === source && current === bot && serial === ticket;
  lock(true);
  try {
    const next = await api('saveSettings', { preferences: { ...prefs, ...patch }, basePreferences: prefs });
    if (live() && next) {
      prefs = next;
      settingsDraft = { ...prefs };
      settingsBase = { ...prefs };
      syncSelectedCustomPetId();
      if (redraw) draw();
      else renderDecor();
      say(message, false, true);
      return true;
    }
  } catch (e) {
    if (live()) say(e.message || '形象未保存，请重试', true);
  } finally {
    if (live()) lock(false);
  }
  return false;
}
