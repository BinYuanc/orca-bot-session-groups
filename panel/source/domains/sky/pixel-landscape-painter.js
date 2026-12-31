let bannerStyle = (() => {
    try {
      return localStorage.getItem('orca-banner-style') === 'art' ? 'art' : 'pixel';
    } catch {
      return 'pixel';
    }
  })(),
  skyRaf = 0,
  skyStars = [],
  skyTower = { x: 198, y: 28 },
  skyRenderedKey = '';
function paintPixelSky(mode, canvas = $('pixel-sky-canvas')) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width,
    H = canvas.height,
    bgHex = themeValue() === 'dark' ? '#131625' : '#ffffff';
  const pals = {
    sunrise: {
      stops: ['#6e90d8', '#c7a6e0', '#ffbca8', '#ffe5b8'],
      glow: ['#fff0bd', '#ffab8000'],
      ridge1: '#9a83c8',
      ridge2: '#6c62a6',
      pine: '#3f4478',
      cloud: '#fff2ea88',
      tower: '#ff7d61',
      celestial: 'sun',
    },
    day: {
      stops: ['#7caee8', '#a8d1f7', '#dceeff', '#eef7ff'],
      glow: ['#fff8d6', '#ffffff00'],
      ridge1: '#8fb0dc',
      ridge2: '#6c90c2',
      pine: '#3f6a99',
      cloud: '#ffffffa8',
      tower: '#ff7056',
      celestial: 'clouds',
    },
    dusk: {
      stops: ['#221536', '#5e2e56', '#c45c5a', '#ffb874'],
      glow: ['#ffd28c', '#ff855500'],
      ridge1: '#7d435c',
      ridge2: '#4b2742',
      pine: '#2d1b30',
      cloud: '#ffd4b06b',
      tower: '#ffdd85',
      celestial: 'sun',
    },
    night: {
      stops: ['#151836', '#333576', '#8a58b2', '#e99b95'],
      glow: ['#ffb098', '#fe929000'],
      ridge1: '#644e92',
      ridge2: '#3b3572',
      pine: '#252654',
      cloud: '#ffc1cb55',
      tower: '#ff9172',
      celestial: 'saturn',
    },
  };
  const pal = pals[mode] || pals.night;
  let seed = mode === 'sunrise' ? 511 : mode === 'day' ? 733 : mode === 'dusk' ? 919 : 397;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const px = (x, y, c, w = 1, h = 1) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
  };
  const g = ctx.createLinearGradient(0, 0, 0, H);
  pal.stops.forEach((c, i) => g.addColorStop(i / 3, c));
  px(0, 0, g, W, H);
  const gx = pal.celestial === 'sun' ? 168 : 172,
    gy = mode === 'sunrise' ? 34 : mode === 'dusk' ? 38 : 30;
  const glow = ctx.createRadialGradient(gx, gy, 1, gx, gy, 72);
  glow.addColorStop(0, pal.glow[0]);
  glow.addColorStop(1, pal.glow[1]);
  px(0, 0, glow, W, H);
  const localStars = [];
  if (mode !== 'day') {
    for (let i = 0; i < (mode === 'night' ? 84 : 42); i++) {
      const x = rnd() * W,
        y = rnd() * 34;
      if (x < 84 && y > 4 && y < 26) continue;
      px(x, y, rnd() < 0.32 ? '#fff0cc' : '#ffffff66');
    }
    for (const [x, y] of [
      [14, 6],
      [78, 12],
      [102, 22],
      [174, 8],
      [164, 24],
      [214, 20],
    ]) {
      px(x - 1, y, '#fff3d4', 3, 1);
      px(x, y - 1, '#fff3d4', 1, 3);
      localStars.push({ x, y, phase: rnd() * Math.PI * 2 });
    }
  }
  for (let i = 0; i < (mode === 'day' ? 28 : 20); i++) {
    const x = rnd() * W,
      y = 18 + rnd() * 18;
    px(x, y, pal.cloud, 3 + rnd() * 19, 2);
    if (i % 3 === 0) px(x + 4, y - 1, mode === 'day' ? '#ffffffcc' : '#fff3f540', 6, 1);
  }
  if (pal.celestial === 'saturn') {
    for (let y = -14; y < 15; y++)
      for (let x = -18; x < 19; x++) {
        const r = x * x + y * y,
          ring = (x * 0.94 - y * 0.34) ** 2 / 290 + (y * 0.94 + x * 0.34) ** 2 / 15;
        let col = '';
        if (r <= 98)
          col =
            r > 80 && x + y < 0
              ? '#ffefc3'
              : x * 0.72 + y > 6
                ? '#a46cc0'
                : y + x * 0.4 > 2
                  ? '#e48ba8'
                  : y + x * 0.4 > -4
                    ? '#ffb493'
                    : '#ffdaae';
        if (ring < 1.16 && ring > 0.68 && (r > 98 || y * 0.94 + x * 0.34 > 0))
          col = ring > 0.97 ? '#ffe6bf' : '#fff4cc';
        if (col) px(154 + x, 19 + y, col);
      }
  } else if (pal.celestial === 'sun') {
    const sy = mode === 'sunrise' ? 33 : 35;
    for (let y = -10; y < 11; y++)
      for (let x = -10; x < 11; x++) {
        const d = x * x + y * y;
        if (d <= 68) px(166 + x, sy + y, d > 42 ? '#ffd28c' : '#fff4cc');
      }
    if (mode === 'sunrise')
      for (const [bx, by] of [
        [190, 17],
        [198, 14],
        [207, 19],
      ]) {
        px(bx, by, '#4d3b69');
        px(bx + 1, by + 1, '#4d3b69');
        px(bx + 2, by, '#4d3b69');
      }
  }
  const ridge = (pts, col, jit) => {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = pts[i - 1],
        [c, d] = pts[i];
      for (let x = a; x < c; x++) {
        const y = Math.round(b + ((d - b) * (x - a)) / (c - a) + rnd() * jit);
        px(x, y, col, 1, H - y);
      }
    }
  };
  ridge(
    [
      [0, 32],
      [24, 36],
      [56, 28],
      [78, 36],
      [104, 28],
      [124, 36],
      [140, 31],
      [162, 38],
      [186, 29],
      [202, 33],
      [228, 25],
      [240, 28],
    ],
    pal.ridge1,
    1.6,
  );
  ridge(
    [
      [0, 33],
      [26, 39],
      [58, 36],
      [72, 40],
      [98, 33],
      [126, 41],
      [144, 38],
      [160, 42],
      [184, 35],
      [205, 37],
      [226, 31],
      [240, 33],
    ],
    pal.ridge2,
    1.3,
  );
  for (let x = 0; x < W; x++) {
    const y = Math.floor(45 + Math.sin(x / 18) * 1.6 - 3.8 * Math.cos(x / 39) + rnd() * 1.5);
    px(x, y, pal.pine, 1, 14);
    if (x % 3 === 0) {
      const h = Math.floor(rnd() * 6 + 2);
      for (let n = 0; n < h; n++) {
        const w = Math.floor(n * 0.25);
        px(x - w, y - h + n, pal.pine, 1 + w * 2);
      }
    }
  }
  // Seamless physical bottom ridge painted in EXACT panel var(--bg) color
  ridge(
    [
      [0, 44],
      [18, 45],
      [52, 50],
      [74, 48],
      [102, 52],
      [128, 49],
      [158, 52],
      [182, 48],
      [198, 46],
      [214, 47],
      [240, 41],
    ],
    bgHex,
    0.9,
  );
  px(190, 41, bgHex, 13, 8);
  px(194, 38, bgHex, 6, 4);
  px(196, 31, bgHex, 1, 8);
  px(191, 43, '#ffbc83', 2, 2);
  px(195, 43, '#ffbc83', 2, 2);
  px(199, 43, '#ffbc83', 2, 2);
  px(0, H - 2, bgHex, W, 3);
  if (canvas.id === 'pixel-sky-canvas') {
    skyStars = localStars;
    skyTower = { x: 196, y: 30 };
    skyRenderedKey = mode + '|' + bgHex;
  }
}
