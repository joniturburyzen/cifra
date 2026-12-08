// Hold-to-view secure canvas viewer
// Mobile: ≥2 simultaneous touch points → show; <2 → hide immediately
// Desktop: mousedown + Space held → show; mouseup OR Space keyup → hide immediately
// visibilitychange (hidden) → hide immediately
// Text rendered to canvas — DOM never holds plaintext

let armed = null; // Uint8Array | null
let overlay, canvas, ctx;
const activeTouches = new Set();
let mouseDown = false;
let spaceDown = false;

function _show() {
  if (!armed) return;
  const text = new TextDecoder().decode(armed);

  // Size canvas to overlay
  canvas.width = Math.min(window.innerWidth * 0.9, 600);
  canvas.height = Math.min(window.innerHeight * 0.6, 400);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Background
  ctx.fillStyle = '#0d0d1a';
  ctx.roundRect(0, 0, canvas.width, canvas.height, 12);
  ctx.fill();

  // Text rendering with word-wrap
  ctx.fillStyle = '#e8e8ff';
  ctx.font = '16px monospace';
  const lineH = 22;
  const pad = 20;
  const maxW = canvas.width - pad * 2;
  const words = text.split(/\s+/);
  let line = '';
  let y = pad + lineH;

  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, pad, y);
      y += lineH;
      line = word;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, pad, y);

  overlay.style.display = 'flex';
}

function _hide() {
  if (!overlay) return;
  overlay.style.display = 'none';
  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  // Flush — cosmetic, not cryptographic
  const tmp = new Uint8Array(64);
  crypto.getRandomValues(tmp);
}

export function armViewer(plaintextBytes) {
  armed = plaintextBytes;
}

export function disarmViewer() {
  armed = null;
  _hide();
}

export function initViewer() {
  overlay = document.getElementById('viewer-overlay');
  canvas = document.getElementById('viewer-canvas');
  ctx = canvas.getContext('2d');

  // --- MOBILE: touch ---
  document.addEventListener('touchstart', e => {
    for (const t of e.changedTouches) activeTouches.add(t.identifier);
    if (activeTouches.size >= 2) _show();
  }, { passive: true });

  document.addEventListener('touchend', e => {
    for (const t of e.changedTouches) activeTouches.delete(t.identifier);
    if (activeTouches.size < 2) _hide();
  }, { passive: true });

  document.addEventListener('touchcancel', e => {
    for (const t of e.changedTouches) activeTouches.delete(t.identifier);
    if (activeTouches.size < 2) _hide();
  }, { passive: true });

  // --- DESKTOP: mouse + Space ---
  document.addEventListener('mousedown', () => {
    mouseDown = true;
    if (spaceDown) _show();
  });

  document.addEventListener('mouseup', () => {
    mouseDown = false;
    _hide();
  });

  document.addEventListener('keydown', e => {
    if (e.code === 'Space' && !e.repeat) {
      spaceDown = true;
      if (mouseDown) _show();
    }
  });

  document.addEventListener('keyup', e => {
    if (e.code === 'Space') {
      spaceDown = false;
      _hide();
    }
  });

  // --- Visibility ---
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) _hide();
  });
}
