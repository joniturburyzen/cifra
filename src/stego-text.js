// Zero-width steganography
// 2 bits per ZW char: U+200B=00, U+200C=01, U+200D=10, U+FEFF=11
// Format: 32-bit big-endian length prefix (4 bytes = 16 ZW chars), then payload

const ZW = ['​', '‌', '‍', '﻿'];
const ZW_SET = new Set(ZW);

function bitsToZW(bits) {
  // bits: array of 0/1; must be even length
  const out = [];
  for (let i = 0; i < bits.length; i += 2) {
    out.push(ZW[(bits[i] << 1) | bits[i + 1]]);
  }
  return out;
}

function zwToBits(chars) {
  const bits = [];
  for (const c of chars) {
    const idx = ZW.indexOf(c);
    if (idx < 0) continue;
    bits.push((idx >> 1) & 1, idx & 1);
  }
  return bits;
}

function uint32ToBits(n) {
  const bits = [];
  for (let i = 31; i >= 0; i--) bits.push((n >>> i) & 1);
  return bits;
}

function bytesToBits(bytes) {
  const bits = [];
  for (const b of bytes) for (let i = 7; i >= 0; i--) bits.push((b >>> i) & 1);
  return bits;
}

function bitsToBytes(bits) {
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | (bits[i * 8 + j] || 0);
    out[i] = b;
  }
  return out;
}

export function encodeInText(carrier, payload) {
  if (carrier.length < 10) throw new Error('CARRIER_TOO_SHORT');

  const allBits = [...uint32ToBits(payload.length), ...bytesToBits(payload)];
  const zwChars = bitsToZW(allBits.length % 2 === 0 ? allBits : [...allBits, 0]);
  const total = zwChars.length;

  // Distribute ZW chars evenly across carrier positions
  const carriers = Array.from(carrier);
  const step = Math.max(1, Math.floor(carriers.length / (total + 1)));
  let pos = step;
  for (let i = 0; i < total; i++) {
    carriers.splice(Math.min(pos, carriers.length), 0, zwChars[i]);
    pos += step + 1; // +1 because we just inserted one char
  }
  return carriers.join('');
}

export function decodeFromText(text) {
  const zwChars = Array.from(text).filter(c => ZW_SET.has(c));
  if (zwChars.length === 0) throw new Error('NO_PAYLOAD');

  const bits = zwToBits(zwChars);
  if (bits.length < 32) throw new Error('NO_PAYLOAD');

  // Read 32-bit length
  let len = 0;
  for (let i = 0; i < 32; i++) len = (len << 1) | bits[i];
  if (len === 0 || len > 1_000_000) throw new Error('NO_PAYLOAD');

  const payloadBits = bits.slice(32, 32 + len * 8);
  return bitsToBytes(payloadBits);
}
