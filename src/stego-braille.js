// Braille SVG steganography — two independent layers:
//   VISUAL: image luminosity → dot count per cell (looks like a braille portrait)
//   HIDDEN: payload bits → LSB of each braille char's Unicode value
//
// Braille U+2800–U+28FF: value = 8-bit dot mask. LSB = dot 1 (top-left).
// Flipping 1 dot out of 8 is visually imperceptible.
// Decode: extract LSBs of all braille chars → bits → bytes → decrypt.
// Receiver does NOT need the original image.

const BRAILLE_BASE = 0x2800;
const CELL_W = 11;
const CELL_H = 16;
const PAD = 10;
const FONT_SIZE = 14;

// --- Braille char pools by dot count and LSB ---
// pools[dotCount][lsb 0|1] = array of byte values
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

// Fallback: if a dot count has no char with the needed LSB, use adjacent count
function pickChar(dotCount, lsb) {
  for (let delta = 0; delta <= 4; delta++) {
    for (const d of [dotCount + delta, dotCount - delta]) {
      if (d < 0 || d > 8) continue;
      const pool = pools[d]?.[lsb];
      if (pool && pool.length > 0) return pool[0];
    }
  }
  return lsb; // last resort: 0x00 or 0x01
}

function byteToChar(b) { return String.fromCharCode(BRAILLE_BASE + b); }
function isBraille(c) { const cp = c.charCodeAt(0); return cp >= BRAILLE_BASE && cp <= BRAILLE_BASE + 255; }

// Convert image to per-cell dot counts (0–8) based on luminosity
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
        // Invert: bright areas → more dots (like ink on paper)
        grid[i] = Math.round(lum * 8);
      }
      resolve(grid);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('IMAGE_LOAD')); };
    img.src = url;
  });
}

export async function encodeToBrailleSVG(payload, carrierFile, { cols = 48 } = {}) {
  const rows = Math.ceil((payload.length * 8) / cols);
  const totalCells = cols * rows;

  if (!carrierFile) throw new Error('CARRIER_REQUIRED');

  // Get visual dot counts from image
  const dotCounts = await getCarrierDotCounts(carrierFile, cols, rows);

  // Build bit stream from payload (LSB of each braille char)
  const bits = [];
  for (const byte of payload) {
    for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1);
  }
  // Pad to totalCells with zeros
  while (bits.length < totalCells) bits.push(0);

  // For each cell: pick a braille char that visually matches dotCounts[i]
  // AND has LSB matching bits[i]
  let svgChars = '';
  for (let i = 0; i < totalCells; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const charVal = pickChar(dotCounts[i], bits[i]);
    const x = PAD + col * CELL_W;
    const y = PAD + row * CELL_H + FONT_SIZE - 2;
    // Slight color variation for natural look
    const light = 60 + ((row * 11 + col * 7) % 30);
    const hue = 210 + ((i * 3) % 40) - 20;
    svgChars += `<text x="${x}" y="${y}" fill="hsl(${hue},45%,${light}%)">${byteToChar(charVal)}</text>\n`;
  }

  const svgW = cols * CELL_W + PAD * 2;
  const svgH = rows * CELL_H + PAD * 2;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" data-cifra="c2" font-family="monospace" font-size="${FONT_SIZE}">
<rect width="${svgW}" height="${svgH}" fill="#080810"/>
${svgChars}</svg>`;
}

export function decodeFromBrailleSVG(svgString) {
  // Extract braille chars → take LSB of each value → reconstruct bytes
  const chars = Array.from(svgString).filter(isBraille);
  if (chars.length === 0) throw new Error('NO_BRAILLE');

  const bits = chars.map(c => (c.charCodeAt(0) - BRAILLE_BASE) & 1);

  // Reconstruct bytes (8 bits each)
  const byteCount = Math.floor(bits.length / 8);
  const payload = new Uint8Array(byteCount);
  for (let i = 0; i < byteCount; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    payload[i] = b;
  }
  return payload;
}
