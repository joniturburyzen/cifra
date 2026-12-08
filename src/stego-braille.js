// Braille SVG steganography
// 1 byte → 1 braille char: String.fromCharCode(0x2800 + byte)
// Carrier image guides visual density (luminosity → font size/opacity)
// Char values encode the encrypted payload — no image data stored in SVG

const BRAILLE_BASE = 0x2800;
const CELL_W = 14;
const CELL_H = 20;
const PAD = 12;

function byteToChar(b) {
  return String.fromCharCode(BRAILLE_BASE + b);
}

function charToByte(c) {
  return c.charCodeAt(0) - BRAILLE_BASE;
}

function isBraille(c) {
  const cp = c.charCodeAt(0);
  return cp >= BRAILLE_BASE && cp <= BRAILLE_BASE + 255;
}

async function getCarrierLuminosity(carrierFile, cols, rows) {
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
      const grid = new Float32Array(cols * rows);
      for (let i = 0; i < cols * rows; i++) {
        const r = data[i*4], g = data[i*4+1], b = data[i*4+2];
        grid[i] = (0.299*r + 0.587*g + 0.114*b) / 255;
      }
      resolve(grid);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('IMAGE_LOAD')); };
    img.src = url;
  });
}

export async function encodeToBrailleSVG(payload, carrierFile, { cols = 40 } = {}) {
  const rows = Math.ceil(payload.length / cols);
  const svgW = cols * CELL_W + PAD * 2;
  const svgH = rows * CELL_H + PAD * 2 + 10;

  // Load carrier luminosity grid (guides visual density)
  let lum = null;
  if (carrierFile) {
    lum = await getCarrierLuminosity(carrierFile, cols, rows);
  }

  let items = '';
  for (let i = 0; i < payload.length; i++) {
    const b = payload[i];
    const row = Math.floor(i / cols);
    const col = i % cols;

    // Luminosity from carrier (or fallback to byte-derived value)
    const l = lum ? lum[i] : (b / 255);

    // Font size 7–18 driven by luminosity (bright = big, dark = small)
    const fs = Math.round(7 + l * 11);
    // Opacity 0.3–1.0 driven by luminosity
    const opacity = (0.3 + l * 0.7).toFixed(2);
    // Color: fixed blue/purple palette, brightness from luminosity
    const light = Math.round(40 + l * 45);
    const hue = 220 + Math.round(((col * 3 + row * 7) % 40) - 20);
    // Slight wave for organic feel
    const wave = Math.round(Math.sin(i * 0.41 + col * 0.3) * 2);
    // Deterministic x jitter
    const jitter = ((i * 7919) % 5) - 2;

    const x = PAD + col * CELL_W + jitter;
    const y = PAD + row * CELL_H + CELL_H - 4 + wave;

    items += `<text x="${x}" y="${y}" font-family="monospace" font-size="${fs}" fill="hsl(${hue},55%,${light}%)" opacity="${opacity}">${byteToChar(b)}</text>\n`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" data-cifra="c2">
<defs><radialGradient id="g" cx="50%" cy="40%" r="65%"><stop offset="0%" stop-color="#1a0a2e"/><stop offset="100%" stop-color="#06060e"/></radialGradient></defs>
<rect width="${svgW}" height="${svgH}" fill="url(#g)"/>
${items}</svg>`;
}

export function decodeFromBrailleSVG(svgString) {
  // Extract braille chars directly from raw SVG string — no DOMParser needed.
  // Braille chars U+2800–U+28FF only appear as payload, never in SVG markup.
  const brailleChars = Array.from(svgString).filter(isBraille);
  if (brailleChars.length === 0) throw new Error('NO_BRAILLE');
  return new Uint8Array(brailleChars.map(charToByte));
}
