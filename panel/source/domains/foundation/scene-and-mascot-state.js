/* Pure pixel-banner state. No DOM, timers, persistence, or networking. */
(function expose(g) {
  'use strict';
  const MAX_AGE = 90000,
    METEOR_GAP = 5000;
  const sources = { working: 'Orca 报告正在运行', done: 'Orca 报告已完成', idle: 'Orca 明确报告空闲' };
  const needsSources = new Set(['待办明确需要你', 'Orca 明确报告等待用户']);
  function sceneAt(now = Date.now()) {
    const hour = new Date(now).getHours();
    return hour >= 6 && hour < 9
      ? 'sunrise'
      : hour >= 9 && hour < 17
        ? 'day'
        : hour >= 17 && hour < 20
          ? 'dusk'
          : 'night';
  }
  function fresh(snapshot, now) {
    return (
      !!snapshot &&
      !snapshot.failed &&
      Number.isFinite(snapshot.at) &&
      snapshot.at <= now + 1000 &&
      now - snapshot.at <= MAX_AGE &&
      Array.isArray(snapshot.bots)
    );
  }
  function rows(snapshot) {
    return snapshot.bots.flatMap((b) =>
      typeof b?.bot === 'string' && Array.isArray(b.chats)
        ? b.chats
            .filter((c) => typeof c?.id === 'string')
            .map((c) => ({ key: JSON.stringify([b.bot, c.id]), c }))
        : [],
    );
  }
  const confirms = (c, state) => c.state === state && c.source === sources[state];
  function mood(snapshot, now) {
    if (!fresh(snapshot, now)) return 'idle';
    const r = rows(snapshot),
      coverage = snapshot.coverage;
    if (
      r.some(
        ({ c }) =>
          c.state === 'needs' &&
          c.dismissed !== true &&
          (needsSources.has(c.source) || c.needsCount > 0 || c.waiting === true),
      )
    )
      return 'waiting';
    if (r.some(({ c }) => confirms(c, 'working'))) return 'busy';
    if (
      !snapshot.partial &&
      coverage?.chatsComplete === true &&
      coverage?.agentComplete === true &&
      coverage?.itemsComplete === true &&
      r.length > 0 &&
      r.every(({ c }) => c.itemComplete === true && (confirms(c, 'done') || confirms(c, 'idle')))
    )
      return 'sleep';
    return 'idle';
  }
  function createTracker() {
    let lastAt = null,
      lastBot = null,
      last = new Map(),
      lastMeteor = -Infinity;
    function reset() {
      lastAt = null;
      lastBot = null;
      last = new Map();
    }
    function sample(snapshot, { activeBot = null, visible = true, reduced = false, now = Date.now() } = {}) {
      now = Number(now);
      const scene = sceneAt(now),
        m = mood(snapshot, now),
        result = { mood: m, meteor: false, scene };
      if (
        !visible ||
        reduced ||
        !fresh(snapshot, now) ||
        snapshot.coverage?.chatsComplete !== true ||
        snapshot.coverage?.agentComplete !== true
      ) {
        reset();
        return result;
      }
      const at = snapshot.at,
        next = new Map(),
        duplicate = new Set();
      for (const { key, c } of rows(snapshot)) {
        if (next.has(key)) {
          duplicate.add(key);
          continue;
        }
        next.set(
          key,
          c.itemComplete === true && confirms(c, 'working')
            ? 'working'
            : c.itemComplete === true && confirms(c, 'done')
              ? 'done'
              : null,
        );
      }
      for (const key of duplicate) next.delete(key);
      if (lastBot !== activeBot) {
        lastAt = null;
        last = new Map();
        lastBot = activeBot;
      }
      if (lastAt !== null && at < lastAt) {
        reset();
        return result;
      }
      if (lastAt !== null && at === lastAt) return result;
      const completion =
        lastAt !== null &&
        at - lastAt <= MAX_AGE &&
        [...next].some(([key, state]) => state === 'done' && last.get(key) === 'working');
      lastAt = at;
      last = next;
      if (completion && now - lastMeteor >= METEOR_GAP) {
        lastMeteor = now;
        result.meteor = true;
      }
      return result;
    }
    return { sample, reset };
  }
  g.PixelState = Object.freeze({ sceneAt, createTracker });
})(globalThis);
