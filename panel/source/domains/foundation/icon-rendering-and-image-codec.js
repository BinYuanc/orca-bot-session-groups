const emojiSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const isEmojiIcon = (v) => typeof v === 'string' && v.startsWith('emoji:') && validEmoji(v.slice(6));
function validEmoji(v) {
  return (
    typeof v === 'string' &&
    v.length > 0 &&
    [...v].length <= 32 &&
    [...emojiSegmenter.segment(v)].length === 1 &&
    (/^\p{Regional_Indicator}{2}$/u.test(v) ||
      /^[#*0-9]\uFE0F?\u20E3$/u.test(v) ||
      /^\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\uFE0E\u200D\u{E0020}-\u{E007F}]*$/u.test(
        v,
      ))
  );
}
const isImageIcon = (v) =>
  typeof v === 'string' && v.length <= 32790 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
function icon(n, cl = '') {
  if (isEmojiIcon(n) || isImageIcon(n)) {
    const e = tag('span', 'user-icon ' + cl);
    e.setAttribute('aria-hidden', 'true');
    if (isEmojiIcon(n)) e.textContent = n.slice(6);
    else {
      const img = tag('img');
      img.src = n;
      img.alt = '';
      img.draggable = false;
      e.append(img);
    }
    return e;
  }
  if (!n) return tag('span', 'no-icon ' + cl);
  const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  e.setAttribute('viewBox', '0 0 24 24');
  e.setAttribute('class', cl);
  e.setAttribute('aria-hidden', 'true');
  e.innerHTML = glyphs[n] || '';
  return e;
}
async function localIconImage(file) {
  if (!file || file.size < 12 || file.size > 2 * 1024 * 1024)
    throw Error('请选择不超过 2 MB 的静态 PNG / JPEG / WebP');
  const u = new Uint8Array(await file.arrayBuffer()),
    dv = new DataView(u.buffer),
    word = (o, n) => String.fromCharCode(...u.slice(o, o + n));
  let w = 0,
    h = 0,
    mime = '';
  if (
    u[0] === 137 &&
    word(1, 3) === 'PNG' &&
    u[4] === 13 &&
    u[5] === 10 &&
    u[6] === 26 &&
    u[7] === 10 &&
    u.length >= 33
  ) {
    mime = 'image/png';
    w = dv.getUint32(16);
    h = dv.getUint32(20);
    for (let i = 8; i + 12 <= u.length; ) {
      const len = dv.getUint32(i),
        type = word(i + 4, 4);
      if (len > u.length - i - 12) throw Error('PNG 文件格式异常');
      if (type === 'acTL' || type === 'fcTL' || type === 'fdAT') throw Error('仅支持静态图片');
      i += 12 + len;
      if (type === 'IEND') break;
    }
  } else if (u[0] === 255 && u[1] === 216) {
    mime = 'image/jpeg';
    let i = 2;
    while (i < u.length) {
      if (u[i++] !== 255) break;
      while (u[i] === 255) i++;
      const m = u[i++];
      if (m === 217 || m === 218) break;
      if (m === 1 || (m >= 208 && m <= 215)) continue;
      if (i + 2 > u.length) break;
      const n = dv.getUint16(i);
      if (n < 2 || i + n > u.length) break;
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(m) && n >= 7) {
        h = dv.getUint16(i + 3);
        w = dv.getUint16(i + 5);
        break;
      }
      i += n;
    }
  } else if (word(0, 4) === 'RIFF' && word(8, 4) === 'WEBP') {
    mime = 'image/webp';
    for (let i = 12; i + 8 <= u.length; ) {
      const t = word(i, 4),
        n = dv.getUint32(i + 4, true),
        a = i + 8;
      if (n > u.length - a) throw Error('WebP 文件格式异常');
      if (t === 'ANIM' || t === 'ANMF') throw Error('仅支持静态图片');
      if (t === 'VP8X' && n >= 10) {
        if (u[a] & 2) throw Error('仅支持静态图片');
        w = 1 + (u[a + 4] | (u[a + 5] << 8) | (u[a + 6] << 16));
        h = 1 + (u[a + 7] | (u[a + 8] << 8) | (u[a + 9] << 16));
      } else if (t === 'VP8 ' && n >= 10 && !w && u[a + 3] === 157 && u[a + 4] === 1 && u[a + 5] === 42) {
        w = dv.getUint16(a + 6, true) & 16383;
        h = dv.getUint16(a + 8, true) & 16383;
      } else if (t === 'VP8L' && n >= 5 && !w && u[a] === 47) {
        const bits = dv.getUint32(a + 1, true);
        w = (bits & 16383) + 1;
        h = ((bits >>> 14) & 16383) + 1;
      }
      i = a + n + (n & 1);
    }
  }
  if (!mime || !w || !h || w > 4096 || h > 4096 || w * h > 8388608 || (file.type && file.type !== mime))
    throw Error('仅支持真实静态 PNG、JPEG、WebP，尺寸不超过 4096×4096');
  let bitmap;
  try {
    bitmap = await createImageBitmap(new Blob([u], { type: mime }));
    if (bitmap.width > 4096 || bitmap.height > 4096 || bitmap.width * bitmap.height > 8388608)
      throw Error('原始图片尺寸过大');
    const canvas = tag('canvas');
    canvas.width = canvas.height = 64;
    const c = canvas.getContext('2d');
    if (!c) throw Error('无法生成图标');
    const scale = Math.min(64 / bitmap.width, 64 / bitmap.height),
      x = bitmap.width * scale,
      y = bitmap.height * scale;
    c.drawImage(bitmap, (64 - x) / 2, (64 - y) / 2, x, y);
    const encoded = canvas.toDataURL('image/png');
    if (!isImageIcon(encoded)) throw Error('图标编码过大或格式异常');
    return encoded;
  } finally {
    bitmap?.close();
  }
}
