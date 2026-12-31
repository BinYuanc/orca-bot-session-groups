const avatarLabels = { default: '默认形象', busy: '忙碌形象', waiting: '等你形象', sleep: '睡眠形象' },
  blankAvatar = () => ({ default: '', busy: '', waiting: '', sleep: '' }),
  avatarValue = () => ({ ...blankAvatar(), ...(prefs.avatar || {}) });
let avatarRendered = null;
function avatarFor(mood, config = avatarValue()) {
  const candidate = config[mood] || config.default || '';
  return isImageIcon(candidate) ? candidate : '';
}
function syncRobotAvatar(mood) {
  const robot = $('pixel-robot'),
    mount = $('robot-avatar');
  if (!robot || !mount) return;
  const value = avatarFor(mood);
  if (value === avatarRendered) return;
  avatarRendered = value;
  mount.replaceChildren();
  mount.hidden = !value;
  robot.dataset.custom = String(!!value);
  if (value) mount.append(icon(value));
}
async function saveAvatar(key, value) {
  if (busy || !view || !settingsMode || (key !== '*' && !Object.hasOwn(avatarLabels, key))) return;
  if (value !== '' && !isImageIcon(value)) return;
  const source = view,
    bot = current,
    ticket = serial,
    live = () => view === source && current === bot && serial === ticket,
    avatar = key === '*' ? blankAvatar() : { ...avatarValue(), [key]: value };
  lock(true);
  try {
    const next = await api('saveSettings', { preferences: { ...prefs, avatar }, basePreferences: prefs });
    if (live() && next) {
      prefs = next;
      settingsDraft = { ...prefs };
      settingsBase = { ...prefs };
      draw();
      say('机器人形象已保存', false, true);
    }
  } catch (e) {
    if (live()) say(e.message || '形象未保存，请重试', true);
  } finally {
    if (live()) lock(false);
  }
}
