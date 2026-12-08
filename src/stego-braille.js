// Braille SVG steganography
// 1 byte → 1 braille char: String.fromCharCode(0x2800 + byte)
// SVG preserves <text> nodes → extractable without OCR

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

export function encodeToBrailleSVG(payload, { cols = 40 } = {}) {
  const rows = Math.ceil(payload.length / cols);
  const svgW = cols * CELL_W + PAD * 2;
  const svgH = rows * CELL_H + PAD * 2 + 10;

  let items = '';
  for (let i = 0; i < payload.length; i++) {
    const b = payload[i];
    const row = Math.floor(i / cols);
    const col = i % cols;

    // Wave: y offset based on sine of position (deterministic)
    const wave = Math.round(Math.sin(i * 0.37) * 3);
    // Font size 10–17 based on high nibble
    const fs = 10 + Math.round((b >> 4) / 15 * 7);
    // Color: hue based on low nibble, brightness based on row
    const hue = Math.round((b & 0x0F) / 15 * 60) + 200; // 200–260 (blues/purples)
    const light = 55 + Math.round(((row * 13 + col * 7) % 30));
    // Opacity based on byte value
    const opacity = (0.55 + (b % 45) / 100).toFixed(2);
    // X jitter deterministic
    const jitter = ((i * 7919) % 5) - 2;

    const x = PAD + col * CELL_W + jitter;
    const y = PAD + row * CELL_H + CELL_H - 4 + wave;

    items += `<text x="${x}" y="${y}" font-family="monospace" font-size="${fs}" fill="hsl(${hue},60%,${light}%)" opacity="${opacity}">${byteToChar(b)}</text>\n`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" data-cifra="c2">
<rect width="${svgW}" height="${svgH}" fill="#07070f"/>
<rect width="${svgW}" height="${svgH}" fill="url(#g)" opacity="0.3"/>
<defs><radialGradient id="g" cx="50%" cy="50%" r="60%"><stop offset="0%" stop-color="#2a1a4a"/><stop offset="100%" stop-color="#07070f"/></radialGradient></defs>
${items}</svg>`;
}

export function decodeFromBrailleSVG(svgString) {
  // Extract braille chars directly from raw SVG string — no DOMParser needed.
  // Braille chars U+2800–U+28FF only appear as payload, never in SVG markup.
  const brailleChars = Array.from(svgString).filter(isBraille);
  if (brailleChars.length === 0) throw new Error('NO_BRAILLE');
  return new Uint8Array(brailleChars.map(charToByte));
}
