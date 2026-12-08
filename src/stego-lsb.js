// LSB image steganography — 1 bit per channel (R,G,B), skip alpha
// Format: 4-byte big-endian length prefix, then payload bits, row-major

export function imageCapacityBytes(width, height) {
  return Math.floor((width * height * 3) / 8) - 4;
}

function loadImageData(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      resolve({ canvas: c, ctx, w: c.width, h: c.height });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('IMAGE_LOAD')); };
    img.src = url;
  });
}

// Write a bit (0 or 1) into pixel channel at bitIndex
// bitIndex maps to: pixel = floor(bitIndex/3), channel = bitIndex%3 → 0=R,1=G,2=B in RGBA
function writeBit(data, bitIndex, bit) {
  const pixel = Math.floor(bitIndex / 3);
  const channel = bitIndex % 3; // 0=R, 1=G, 2=B
  const offset = pixel * 4 + channel;
  data[offset] = (data[offset] & 0xFE) | (bit & 1);
}

function readBit(data, bitIndex) {
  const pixel = Math.floor(bitIndex / 3);
  const channel = bitIndex % 3;
  return data[pixel * 4 + channel] & 1;
}

export async function encodeInImage(carrierFile, payload) {
  const { canvas, ctx, w, h } = await loadImageData(carrierFile);
  const cap = imageCapacityBytes(w, h);
  if (payload.length > cap) throw new Error('CAPACITY');

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Write 32-bit length prefix
  const len = payload.length;
  for (let i = 0; i < 32; i++) {
    writeBit(d, i, (len >>> (31 - i)) & 1);
  }

  // Write payload bits
  for (let byteIdx = 0; byteIdx < payload.length; byteIdx++) {
    for (let bit = 0; bit < 8; bit++) {
      const bitIndex = 32 + byteIdx * 8 + bit;
      writeBit(d, bitIndex, (payload[byteIdx] >>> (7 - bit)) & 1);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('BLOB')), 'image/png'));
}

export async function decodeFromImage(imageFile) {
  const { ctx, w, h } = await loadImageData(imageFile);
  const d = ctx.getImageData(0, 0, w, h).data;
  const totalBits = w * h * 3;

  if (totalBits < 32) throw new Error('NO_PAYLOAD');

  // Read 32-bit length
  let len = 0;
  for (let i = 0; i < 32; i++) len = (len << 1) | readBit(d, i);

  if (len === 0 || len > imageCapacityBytes(w, h)) throw new Error('NO_PAYLOAD');

  const payload = new Uint8Array(len);
  for (let byteIdx = 0; byteIdx < len; byteIdx++) {
    let byte = 0;
    for (let bit = 0; bit < 8; bit++) {
      byte = (byte << 1) | readBit(d, 32 + byteIdx * 8 + bit);
    }
    payload[byteIdx] = byte;
  }
  return payload;
}
