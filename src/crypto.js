// AES-256-GCM + Argon2id crypto layer
// Blob format v1 (password-based, unused in final app — kept for key-setup):
//   [0x01 0x00][16B salt][12B nonce][N ciphertext+GCM-tag]
// Blob format v2 (raw key, used for all messages):
//   [0x02 0x00][12B nonce][N ciphertext+GCM-tag]

export function generateSalt() {
  const s = new Uint8Array(16);
  crypto.getRandomValues(s);
  return s;
}

export async function deriveKey(password, salt) {
  // argon2-browser UMD exposed as window.argon2
  const result = await window.argon2.hash({
    pass: password,
    salt,
    type: window.argon2.ArgonType.Argon2id,
    hashLen: 32,
    mem: 65536,
    time: 3,
    parallelism: 1,
  });
  return crypto.subtle.importKey('raw', result.hash, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encrypt(key, plaintext) {
  const salt = generateSalt();
  const nonce = new Uint8Array(12);
  crypto.getRandomValues(nonce);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plaintext);
  const blob = new Uint8Array(2 + 16 + 12 + ct.byteLength);
  blob[0] = 0x01; blob[1] = 0x00;
  blob.set(salt, 2);
  blob.set(nonce, 18);
  blob.set(new Uint8Array(ct), 30);
  return blob;
}

export async function decrypt(key, blob) {
  if (blob[0] !== 0x01 || blob[1] !== 0x00) throw new Error('BAD_VERSION');
  const nonce = blob.slice(18, 30);
  const ct = blob.slice(30);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct);
    return new Uint8Array(pt);
  } catch {
    throw new Error('BAD_TAG');
  }
}

export async function encryptWithPassword(password, plaintext) {
  const salt = generateSalt();
  const key = await deriveKey(password, salt);
  const nonce = new Uint8Array(12);
  crypto.getRandomValues(nonce);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plaintext);
  const blob = new Uint8Array(2 + 16 + 12 + ct.byteLength);
  blob[0] = 0x01; blob[1] = 0x00;
  blob.set(salt, 2);
  blob.set(nonce, 18);
  blob.set(new Uint8Array(ct), 30);
  return blob;
}

export async function decryptWithPassword(password, blob) {
  if (blob[0] !== 0x01 || blob[1] !== 0x00) throw new Error('BAD_VERSION');
  const salt = blob.slice(2, 18);
  const key = await deriveKey(password, salt);
  const nonce = blob.slice(18, 30);
  const ct = blob.slice(30);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct);
    return new Uint8Array(pt);
  } catch {
    throw new Error('BAD_TAG');
  }
}

// Raw key variants (v2) — used for all message encrypt/decrypt
export async function importRawKey(keyBytes) {
  return crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptWithKey(key, plaintext) {
  const nonce = new Uint8Array(12);
  crypto.getRandomValues(nonce);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plaintext);
  const blob = new Uint8Array(2 + 12 + ct.byteLength);
  blob[0] = 0x02; blob[1] = 0x00;
  blob.set(nonce, 2);
  blob.set(new Uint8Array(ct), 14);
  return blob;
}

export async function decryptWithKey(key, blob) {
  if (blob[0] !== 0x02 || blob[1] !== 0x00) throw new Error('BAD_VERSION');
  const nonce = blob.slice(2, 14);
  const ct = blob.slice(14);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct);
    return new Uint8Array(pt);
  } catch {
    throw new Error('BAD_TAG');
  }
}
