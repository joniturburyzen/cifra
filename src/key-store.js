const KEY = 'cifra_key';

export function bytesToHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function setKey(hexString) {
  localStorage.setItem(KEY, hexString);
}

export function getKeyHex() {
  return localStorage.getItem(KEY);
}

export function hasKey() {
  const v = localStorage.getItem(KEY);
  return v !== null && v.length === 64; // 32 bytes = 64 hex chars
}

export function clearKey() {
  localStorage.removeItem(KEY);
}
