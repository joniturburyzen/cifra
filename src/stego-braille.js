// Braille SVG steganography
// Pipeline exacto de CARA EN CRISTAL:
//   imagen → escala de grises → enhance (unsharp) → Atkinson dithering → chars braille
// + capa stego: LSB de cada char value codifica 1 bit del payload
// + hidden layer: chars Unicode en <text opacity="0"> para decode sin la imagen original

// ─── Grid utilities (inline de cara-en-cristal/src/core/grid.js) ──────────────
function makeGrid(w, h) { return { w, h, data: new Float32Array(w * h) }; }

function boxWeights(n, m) {
  const scale = n / m, out = [];
  for (let i = 0; i < m; i++) {
    const a = i * scale, b = (i + 1) * scale, taps = [];
    for (let j = Math.floor(a); j < Math.min(n, Math.ceil(b)); j++) {
      const ov = Math.min(b, j + 1) - Math.max(a, j);
      if (ov > 0) taps.push([j, ov / scale]);
    }
    out.push(taps);
  }
  return out;
}

function separable(g, w, h, wfn) {
  const wx = wfn(g.w, w), wy = wfn(g.h, h);
  const tmp = new Float32Array(w * g.h);
  for (let y = 0; y < g.h; y++) {
    const row = y * g.w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (const [j, k] of wx[x]) s += g.data[row + j] * k;
      tmp[y * w + x] = s;
    }
  }
  const out = makeGrid(w, h);
  for (let y = 0; y < h; y++)
    for (const [j, k] of wy[y]) {
      const sr = j * w, dr = y * w;
      for (let x = 0; x < w; x++) out.data[dr + x] += tmp[sr + x] * k;
    }
  return out;
}

function resizeBox(g, w, h) { return separable(g, w, h, boxWeights); }

function gaussianBlur(g, sigma) {
  if (sigma <= 0) return { w: g.w, h: g.h, data: g.data.slice() };
  const r = Math.max(1, Math.ceil(3 * sigma));
  const k = new Float32Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  const { w, h } = g;
  const tmp = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let i = -r; i <= r; i++) v += g.data[row + Math.max(0, Math.min(w - 1, x + i))] * k[i + r];
      tmp[row + x] = v;
    }
  }
  const out = makeGrid(w, h);
  for (let y = 0; y < h; y++)
    for (let i = -r; i <= r; i++) {
      const kv = k[i + r], sr = Math.max(0, Math.min(h - 1, y + i)) * w, dr = y * w;
      for (let x = 0; x < w; x++) out.data[dr + x] += tmp[sr + x] * kv;
    }
  return out;
}

// ─── Tone (inline de cara-en-cristal/src/core/tone.js) ────────────────────────
function toGray(rgba, w, h) {
  const g = makeGrid(w, h);
  for (let i = 0, j = 0; i < g.data.length; i++, j += 4)
    g.data[i] = (0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]) / 255;
  return g;
}

function enhance(g, amount, sigma) {
  const b = gaussianBlur(g, sigma);
  const out = makeGrid(g.w, g.h);
  for (let i = 0; i < g.data.length; i++) {
    const v = g.data[i] + amount * (g.data[i] - b.data[i]);
    out.data[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  return out;
}

// ─── Atkinson dither (inline de cara-en-cristal/src/core/dither.js) ───────────
const ATK = [[0, 1], [0, 2], [1, -1], [1, 0], [1, 1], [2, 0]];
function atkinson(t) {
  const { w, h } = t, d = t.data.slice(), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, v = d[i], o = v >= 0.5 ? 1 : 0;
      out[i] = o;
      const e = (v - o) / 8;
      for (const [dy, dx] of ATK) {
        const yy = y + dy, xx = x + dx;
        if (yy < h && xx >= 0 && xx < w) d[yy * w + xx] += e;
      }
    }
  return out;
}

// ─── Braille layout (inline de cara-en-cristal/src/core/braille.js) ───────────
// (fila, columna) → bit del carácter braille Unicode
const BMAP = [[0,0,0x01],[1,0,0x02],[2,0,0x04],[0,1,0x08],[1,1,0x10],[2,1,0x20],[3,0,0x40],[3,1,0x80]];
const BRAILLE_BASE = 0x2800;

// dotsPath compacto (inline de cara-en-cristal/src/core/svg.js)
function dotsPath(xs, ys) {
  const n = xs.length;
  if (!n) return '';
  const order = Array.from({ length: n }, (_, i) => i);
  order.sort((a, b) => (Math.round(ys[a] / 8) - Math.round(ys[b] / 8)) || (xs[a] - xs[b]));
  let s = '', px = 0, py = 0;
  for (let k = 0; k < n; k++) {
    const i = order[k];
    const x = Math.round(xs[i]), y = Math.round(ys[i]);
    if (k === 0) s += `M${x} ${y}h0`;
    else { const dy = y - py; s += `m${x - px} ${dy}h0`; }
    px = x; py = y;
  }
  return s;
}

// ─── Stego encode ─────────────────────────────────────────────────────────────
function getImagePixels(carrierFile) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(carrierFile);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const id = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      resolve({ rgba: id.data, w: c.width, h: c.height });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('IMAGE_LOAD')); };
    img.src = url;
  });
}

export async function encodeToBrailleSVG(payload, carrierFile, { cols = 60 } = {}) {
  if (!carrierFile) throw new Error('CARRIER_REQUIRED');

  // 4 bytes length prefix + payload
  const totalBytes = 4 + payload.length;
  const totalBits = totalBytes * 8;

  const { rgba, w, h } = await getImagePixels(carrierFile);
  const gray = toGray(rgba, w, h);
  const enh = enhance(gray, 2.0, 8);

  // Apply gamma (mismo que brailleBits con ink=false)
  const tone = makeGrid(w, h);
  for (let i = 0; i < tone.data.length; i++) tone.data[i] = Math.pow(enh.data[i], 1.4);

  // Rows: máximo entre aspecto de la imagen y lo necesario para el payload
  const pw = cols * 2;
  const rowsAspect = Math.max(1, Math.round((h / w) * (pw / 4) * 0.92));
  const rowsPayload = Math.ceil(totalBits / cols);
  const rows = Math.max(rowsAspect, rowsPayload);
  const ph = rows * 4;

  const bits = atkinson(resizeBox(tone, pw, ph));

  // Construir bitstream: [4 bytes longitud BE] + payload
  const lenbuf = new Uint8Array(4);
  lenbuf[0] = (payload.length >> 24) & 0xff;
  lenbuf[1] = (payload.length >> 16) & 0xff;
  lenbuf[2] = (payload.length >> 8) & 0xff;
  lenbuf[3] = payload.length & 0xff;
  const full = new Uint8Array(totalBytes);
  full.set(lenbuf); full.set(payload, 4);

  const payBits = [];
  for (const byte of full) for (let i = 7; i >= 0; i--) payBits.push((byte >> i) & 1);

  // Convertir pixel grid → chars braille, modificando LSBs para el payload
  const dot = 2.2, gap = 4.4, pad = 24, gy = gap * 1.05;
  const xs = [], ys = [];
  let hiddenChars = '';
  let bitIdx = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Valor braille de la imagen
      let v = 0;
      for (const [dy, dx, bit] of BMAP)
        if (bits[(r * 4 + dy) * pw + c * 2 + dx]) v |= bit;

      // Encodeamos el bit del payload en el LSB del char
      if (bitIdx < payBits.length) {
        const need = payBits[bitIdx++];
        if ((v & 1) !== need) v ^= 1; // flip dot 1 (posición [0,0])
      }

      hiddenChars += String.fromCharCode(BRAILLE_BASE + v);

      // Expandir v modificado a puntos individuales para el SVG
      for (const [dy, dx, bit] of BMAP) {
        if (!(v & bit)) continue;
        xs.push(pad + (c * 2 + dx) * gap);
        ys.push(pad + (r * 4 + dy) * gy);
      }
    }
  }

  const W = Math.round(pad * 2 + (pw - 1) * gap);
  const H = Math.round(pad * 2 + (ph - 1) * gy);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" data-cifra="c2">
<defs><radialGradient id="bg" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="#18212e"/><stop offset="1" stop-color="#05070a"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<path d="${dotsPath(xs, ys)}" stroke="#dff3ff" stroke-width="${(dot * 2).toFixed(1)}" stroke-linecap="round" fill="none"/>
<g opacity="0" font-size="1"><text x="0" y="0">${hiddenChars}</text></g>
</svg>`;
}

// ─── Stego decode ─────────────────────────────────────────────────────────────
function isBraille(c) {
  const cp = c.charCodeAt(0);
  return cp >= BRAILLE_BASE && cp <= BRAILLE_BASE + 255;
}

export function decodeFromBrailleSVG(svgString) {
  const chars = Array.from(svgString).filter(isBraille);
  if (chars.length < 32) throw new Error('NO_BRAILLE');

  const bits = chars.map(c => (c.charCodeAt(0) - BRAILLE_BASE) & 1);

  // Primeros 32 bits = longitud del payload (uint32 BE)
  let len = 0;
  for (let i = 0; i < 32; i++) len = (len << 1) | bits[i];

  if (len < 0 || len > 1_000_000) throw new Error('NO_BRAILLE');
  if (bits.length < 32 + len * 8) throw new Error('NO_BRAILLE');

  const payload = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[32 + i * 8 + j];
    payload[i] = b;
  }
  return payload;
}
