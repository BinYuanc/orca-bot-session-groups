const workshopMoodNames = { idle: '空闲', busy: '运行中', waiting: '等你', sleep: '睡眠' };
const workshopActionNames = { wave: '招手', point: '指向', book: '看书', sit: '坐下', blink: '眨眼', happy: '开心', thinking: '思考' };

function mountPetWorkshopPreview(host, pack, ownerLive) {
  const stage = tag('div', 'pet-workshop-stage'),
    image = petPackPreview(pack),
    moods = tag('div', 'pet-workshop-modes'),
    actions = tag('div', 'pet-workshop-actions');
  const player = { timer: null, generation: 0, playing: false, reduced: motionMedia.matches };
  let mood = 'idle',
    action = '',
    frame = pack.preview,
    disposed = false;
  const live = () => !disposed && ownerLive() && image.isConnected && !document.hidden && !pendingBot;
  const show = (id) => {
    if (!live() || frame === id) return;
    const source = packFrameSource(pack, id);
    if (!source) return;
    frame = id;
    image.src = source;
    stage.dataset.previewFrame = id;
  };
  const updateButtons = () => {
    stage.dataset.previewMood = mood;
    stage.dataset.previewAction = action;
    for (const b of moods.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.mood === mood));
    for (const b of actions.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.action === action));
  };
  const playMood = () => {
    action = '';
    player.reduced = motionMedia.matches;
    updateButtons();
    if (
      !playPetSequence(player, {
        pack,
        name: mood,
        maxLoops: 2,
        isLive: live,
        showFrame: show,
      })
    )
      show(pack.gaze?.center || pack.preview);
  };
  const playAction = (name) => {
    if (!live()) return;
    action = name;
    player.reduced = motionMedia.matches;
    updateButtons();
    if (
      !playPetSequence(player, {
        pack,
        name,
        oneShot: true,
        isLive: live,
        showFrame: show,
        onFinish: playMood,
      })
    )
      playMood();
  };
  stage.dataset.previewFrame = frame;
  stage.append(image);
  moods.setAttribute('role', 'group');
  moods.setAttribute('aria-label', '预览宠物状态');
  for (const [key, label] of Object.entries(workshopMoodNames)) {
    const button = btn(
      label,
      () => {
        mood = key;
        playMood();
      },
      '',
      '预览' + label,
    );
    button.dataset.mood = key;
    moods.append(button);
  }
  actions.setAttribute('role', 'group');
  actions.setAttribute('aria-label', '预览点击动作');
  for (const name of pack.clickActions || []) {
    if (!pack.animations?.[name]) continue;
    const label = workshopActionNames[name] || name;
    const button = btn(label, () => playAction(name), '', '预览动作 ' + label);
    button.dataset.action = name;
    actions.append(button);
  }
  host.append(stage, moods);
  if (actions.children.length) host.append(tag('div', 'pet-workshop-caption', '点击动作'), actions);
  playMood();
  return {
    pause() {
      stopPetSequence(player);
      action = '';
    },
    resume() {
      if (live()) playMood();
    },
    dispose() {
      disposed = true;
      stopPetSequence(player);
      image.removeAttribute('src');
    },
  };
}
