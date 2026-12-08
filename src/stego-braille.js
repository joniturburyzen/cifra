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

export function encodeToBrailleSVG(payload, { cols = 48 } = {}) {
  const rows = Math.ceil(payload.length / cols);
  const svgW = cols * CELL_W + PAD * 2;
  const svgH = rows * CELL_H + PAD * 2;

  let textLines = '';
  for (let row = 0; row < rows; row++) {
    const y = PAD + row * CELL_H + CELL_H - 4;
    // Slight opacity variation per row for artistic look
    const opacity = (0.72 + ((row * 7 + 13) % 29) / 100).toFixed(2);
    // Slight hue shift: alternate between near-white and slight blue tint
    const hue = row % 2 === 0 ? '#d8d8f0' : '#c8c8e8';

    let chars = '';
    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      if (idx >= payload.length) break;
      // Deterministic per-char x jitter: no random, reproducible
      const jitter = ((idx * 7919) % 3) - 1;
      const x = PAD + col * CELL_W + jitter;
      chars += `<tspan x="${x}" dy="0">${byteToChar(payload[idx])}</tspan>`;
    }

    if (chars) {
      textLines += `<text y="${y}" fill="${hue}" opacity="${opacity}" font-family="monospace" font-size="13">${chars}</text>\n`;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" data-cifra="c2">
<rect width="${svgW}" height="${svgH}" fill="#0a0a0a"/>
${textLines}</svg>`;
}

export function decodeFromBrailleSVG(svgString) {
  // Parse SVG and extract braille chars from <text> nodes
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgString, 'image/svg+xml');

  const parserError = doc.querySelector('parsererror');
  if (parserError) throw new Error('INVALID_SVG');

  const textNodes = doc.querySelectorAll('text, tspan');
  let allChars = '';
  for (const node of textNodes) {
    allChars += node.textContent;
  }

  const brailleChars = Array.from(allChars).filter(isBraille);
  if (brailleChars.length === 0) throw new Error('NO_BRAILLE');

  return new Uint8Array(brailleChars.map(charToByte));
}
