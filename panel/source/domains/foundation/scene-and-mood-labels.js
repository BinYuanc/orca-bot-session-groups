const sceneLabels = { sunrise: '日出', day: '白天', dusk: '晚霞', night: '夜空' },
  sceneOptions = { auto: '自动（按本机时间）', ...sceneLabels },
  resolveScene = (pref, now = Date.now()) =>
    pref && pref !== 'auto' && Object.hasOwn(sceneLabels, pref) ? pref : globalThis.PixelState.sceneAt(now),
  moodLabels = {
    waiting: '有已确认事项等你决定',
    busy: '有会话正在运行',
    sleep: '已确认会话均完成或空闲',
    idle: '状态未完全确认',
  };
