// Braille SVG steganography
// VISUAL layer: SVG circles (real dot art, independent of system fonts)
// DATA layer:   Unicode braille chars in a hidden <g opacity="0"> element
//               — invisible but extractable by the app
// PAYLOAD:      hidden in LSBs of each braille char value
//
// Braille U+2800–U+28FF: 8-dot mask. Dot positions (2×4 grid):
//   col 0: dots 1,2,3,7  (bits 0,1,2,6)
//   col 1: dots 4,5,6,8  (bits 3,4,5,7)
// LSB = bit 0 = dot 1 (top-left).

const BRAILLE_BASE = 0x2800;

// Dot positions within a cell (col×row in a 2×4 grid), indexed by bit 0–7
const DOT_POS = [
  [0, 0], [0, 1], [0, 2],  // bits 0,1,2 → col 0, rows 0,1,2
  [1, 0], [1, 1], [1, 2],  // bits 3,4,5 → col 1, rows 0,1,2
  [0, 3],                   // bit 6     → col 0, row 3
  [1, 3],                   // bit 7     → col 1, row 3
];

const CELL_W = 18;   // px per cell
const CELL_H = 26;   // px per cell
const DOT_R  = 3.2;  // dot radius
const PAD    = 14;

// --- Braille char pools by dot count and LSB ---
const pools = (() => {
  const p = {};
  for (let v = 0; v <= 255; v++) {
    let dots = 0, x = v;
    while (x) { dots += x & 1; x >>= 1; }
    const lsb = v & 1;
    if (!p[dots]) p[dots] = [[], []];
    p[dots][lsb].push(v);
  }
  return p;
})();

function pickChar(dotCount, lsb) {
  for (let delta = 0; delta <= 4; delta++) {
    for (const d of [dotCount + delta, dotCount - delta]) {
      if (d < 0 || d > 8) continue;
      const pool = pools[d]?.[lsb];
      if (pool?.length) return pool[0];
    }
  }
  return lsb;
}

function isBraille(c) {
  const cp = c.charCodeAt(0);
  return cp >= BRAILLE_BASE && cp <= BRAILLE_BASE + 255;
}

function getCarrierDotCounts(carrierFile, cols, rows) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(carrierFile);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = cols; c.height = rows;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, cols, rows);
      URL.revokeObjectURL(url);
      const data = ctx.getImageData(0, 0, cols, rows).data;
      const grid = new Uint8Array(cols * rows);
      for (let i = 0; i < cols * rows; i++) {
        const r = data[i*4], g = data[i*4+1], b = data[i*4+2];
        const lum = (0.299*r + 0.587*g + 0.114*b) / 255;
        grid[i] = Math.round(lum * 8);
      }
      resolve(grid);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('IMAGE_LOAD')); };
    img.src = url;
  });
}

export async function encodeToBrailleSVG(payload, carrierFile, { cols = 36 } = {}) {
  if (!carrierFile) throw new Error('CARRIER_REQUIRED');

  const rows = Math.ceil((payload.length * 8) / cols);
  const totalCells = cols * rows;

  const dotCounts = await getCarrierDotCounts(carrierFile, cols, rows);

  // Build bit stream
  const bits = [];
  for (const byte of payload) for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1);
  while (bits.length < totalCells) bits.push(0);

  const svgW = cols * CELL_W + PAD * 2;
  const svgH = rows * CELL_H + PAD * 2;

  let circles = '';
  let hiddenChars = '';

  for (let i = 0; i < totalCells; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const charVal = pickChar(dotCounts[i], bits[i]);
    const cellX = PAD + col * CELL_W;
    const cellY = PAD + row * CELL_H;

    // Render dots as circles
    const colSpacing = CELL_W * 0.45;
    const rowSpacing = CELL_H * 0.26;
    const dotOffX = CELL_W * 0.22;
    const dotOffY = CELL_H * 0.1;

    // Color: subtle variation per cell
    const hue = 210 + ((col * 5 + row * 11) % 50) - 25;
    const light = 65 + ((i * 7) % 25);
    const opacity = 0.75 + ((charVal % 25) / 100);

    for (let bit = 0; bit < 8; bit++) {
      if (!((charVal >> bit) & 1)) continue;
      const [dc, dr] = DOT_POS[bit];
      const cx = (cellX + dotOffX + dc * colSpacing).toFixed(1);
      const cy = (cellY + dotOffY + dr * rowSpacing).toFixed(1);
      circles += `<circle cx="${cx}" cy="${cy}" r="${DOT_R}" fill="hsl(${hue},50%,${light}%)" opacity="${opacity.toFixed(2)}"/>\n`;
    }

    // Hidden data layer: Unicode braille char (opacity 0, font-size 1)
    hiddenChars += String.fromCharCode(BRAILLE_BASE + charVal);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" data-cifra="c2">
<rect width="${svgW}" height="${svgH}" fill="#07070e"/>
${circles}<g opacity="0" font-size="1"><text>${hiddenChars}</text></g>
</svg>`;
}

export function decodeFromBrailleSVG(svgString) {
  const chars = Array.from(svgString).filter(isBraille);
  if (chars.length === 0) throw new Error('NO_BRAILLE');

  const bits = chars.map(c => (c.charCodeAt(0) - BRAILLE_BASE) & 1);
  const byteCount = Math.floor(bits.length / 8);
  const payload = new Uint8Array(byteCount);
  for (let i = 0; i < byteCount; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    payload[i] = b;
  }
  return payload;
}
