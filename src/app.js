import { encryptWithKey, decryptWithKey, importRawKey } from './crypto.js';
import { setKey, getKeyHex, hasKey, clearKey, hexToBytes, bytesToHex } from './key-store.js';
import { encodeInImage, decodeFromImage } from './stego-lsb.js';
import { encodeInText, decodeFromText } from './stego-text.js';
import { encodeToBrailleSVG, decodeFromBrailleSVG } from './stego-braille.js';
import { initViewer, armViewer, disarmViewer } from './viewer.js';

// Register service worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// --- State ---
let sessionKey = null;
let currentMode = 'B';
let carrierFile = null;
let c1Blob = null;
let c2SVG = null;
let decryptFile = null;

// --- DOM refs ---
const keySetupOverlay = document.getElementById('key-setup-overlay');
const keyPhotoInput = document.getElementById('key-photo-input');
const keySetupError = document.getElementById('key-setup-error');
const app = document.getElementById('app');

const tabs = document.querySelectorAll('.tab');
const cifrarPanel = document.getElementById('cifrar-panel');
const descifrarPanel = document.getElementById('descifrar-panel');

const settingsBtn = document.getElementById('settings-btn');
const settingsPanel = document.getElementById('settings-panel');
const changeKeyInput = document.getElementById('change-key-input');
const clearKeyBtn = document.getElementById('clear-key-btn');

const msgInput = document.getElementById('msg-input');
const modeButtons = document.querySelectorAll('.mode-btn');
const carrierRow = document.getElementById('carrier-row');
const carrierHint = document.getElementById('carrier-hint');
const carrierInput = document.getElementById('carrier-input');
const carrierName = document.getElementById('carrier-name');
const cifrarBtn = document.getElementById('cifrar-btn');
const cifrarError = document.getElementById('cifrar-error');
const outputArea = document.getElementById('output-area');
const outputB = document.getElementById('output-B');
const outputText = document.getElementById('output-text');
const copyBtn = document.getElementById('copy-btn');
const outputC1 = document.getElementById('output-C1');
const downloadC1 = document.getElementById('download-c1');
const outputC2 = document.getElementById('output-C2');
const downloadC2 = document.getElementById('download-c2');

const decryptInput = document.getElementById('decrypt-input');
const decryptFileInput = document.getElementById('decrypt-file');
const decryptFileName = document.getElementById('decrypt-file-name');
const descifrarBtn = document.getElementById('descifrar-btn');
const descifrarError = document.getElementById('descifrar-error');
const holdHint = document.getElementById('hold-hint');

// --- Helpers ---
function showError(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
}
function clearError(el) { el.classList.add('hidden'); }

async function loadSessionKey() {
  if (!hasKey()) return false;
  const bytes = hexToBytes(getKeyHex());
  sessionKey = await importRawKey(bytes);
  return true;
}

// --- Key setup ---
async function handleKeyPhoto(file) {
  try {
    const payload = await decodeFromImage(file);
    if (payload.length !== 32) throw new Error('La imagen no contiene una clave válida (esperados 32 bytes)');
    setKey(bytesToHex(payload));
    await loadSessionKey();
    keySetupOverlay.classList.add('hidden');
    app.classList.remove('hidden');
    clearError(keySetupError);
  } catch (e) {
    showError(keySetupError, e.message === 'NO_PAYLOAD'
      ? 'No se encontró clave en esta imagen'
      : (e.message || 'Error al leer la imagen'));
  }
}

async function generateKeyInPhoto(carrierFile, errorEl) {
  try {
    const rawKey = new Uint8Array(32);
    crypto.getRandomValues(rawKey);
    const encoded = await encodeInImage(carrierFile, rawKey);
    // Download key-photo
    const url = URL.createObjectURL(encoded);
    const a = document.createElement('a');
    a.href = url; a.download = 'clave_cifra.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    // Set as active key
    setKey(bytesToHex(rawKey));
    await loadSessionKey();
    keySetupOverlay.classList.add('hidden');
    app.classList.remove('hidden');
    if (errorEl) clearError(errorEl);
  } catch (e) {
    if (errorEl) showError(errorEl, 'Error al generar clave: ' + (e.message || e));
  }
}

keyPhotoInput.addEventListener('change', e => {
  if (e.target.files[0]) handleKeyPhoto(e.target.files[0]);
});

document.getElementById('gen-key-setup-input').addEventListener('change', e => {
  if (e.target.files[0]) generateKeyInPhoto(e.target.files[0], keySetupError);
});

changeKeyInput.addEventListener('change', async e => {
  if (e.target.files[0]) {
    clearKey();
    sessionKey = null;
    await handleKeyPhoto(e.target.files[0]);
    settingsPanel.classList.add('hidden');
  }
});

document.getElementById('gen-key-input').addEventListener('change', async e => {
  if (e.target.files[0]) {
    clearKey();
    sessionKey = null;
    await generateKeyInPhoto(e.target.files[0], null);
    settingsPanel.classList.add('hidden');
  }
});

clearKeyBtn.addEventListener('click', () => {
  clearKey();
  sessionKey = null;
  app.classList.add('hidden');
  keySetupOverlay.classList.remove('hidden');
  settingsPanel.classList.add('hidden');
});

// --- Tabs ---
tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    tabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    const target = tab.dataset.tab;
    cifrarPanel.classList.toggle('hidden', target !== 'cifrar');
    descifrarPanel.classList.toggle('hidden', target !== 'descifrar');
    disarmViewer();
    clearError(cifrarError);
    clearError(descifrarError);
    holdHint.classList.add('hidden');
  });
});

// --- Settings ---
settingsBtn.addEventListener('click', () => settingsPanel.classList.toggle('hidden'));
document.addEventListener('click', e => {
  if (!settingsPanel.contains(e.target) && e.target !== settingsBtn) {
    settingsPanel.classList.add('hidden');
  }
});

// --- Mode selector ---
modeButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    modeButtons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentMode = btn.dataset.mode;
    carrierRow.classList.toggle('hidden', currentMode === 'B');
    carrierHint.classList.toggle('hidden', currentMode !== 'C2');
    outputArea.classList.add('hidden');
    clearError(cifrarError);
  });
});

// --- Carrier file ---
carrierInput.addEventListener('change', e => {
  carrierFile = e.target.files[0] || null;
  carrierName.textContent = carrierFile ? carrierFile.name : '';
});

// --- CIFRAR ---
cifrarBtn.addEventListener('click', async () => {
  clearError(cifrarError);
  outputArea.classList.add('hidden');
  c1Blob = null; c2SVG = null;

  const text = msgInput.value.trim();
  if (!text) return showError(cifrarError, 'Escribe un mensaje');
  if (!sessionKey) return showError(cifrarError, 'No hay clave cargada');

  const plaintext = new TextEncoder().encode(text);

  try {
    const blob = await encryptWithKey(sessionKey, plaintext);

    if (currentMode === 'B') {
      // Use message input as carrier (replace with a neutral carrier if needed)
      const carrier = 'Hola! Aquí te mando lo que quedamos. Cuídate mucho y ya hablamos pronto. Un saludo.';
      const encoded = encodeInText(carrier, blob);
      outputText.value = encoded;
      outputB.classList.remove('hidden');
      outputC1.classList.add('hidden');
      outputC2.classList.add('hidden');

    } else if (currentMode === 'C1') {
      if (!carrierFile) return showError(cifrarError, 'Carga una imagen base primero');
      const encoded = await encodeInImage(carrierFile, blob);
      c1Blob = encoded;
      outputC1.classList.remove('hidden');
      outputB.classList.add('hidden');
      outputC2.classList.add('hidden');

    } else if (currentMode === 'C2') {
      if (!carrierFile) return showError(cifrarError, 'Carga una imagen base primero');
      const svg = await encodeToBrailleSVG(blob, carrierFile);
      c2SVG = svg;
      outputC2.classList.remove('hidden');
      outputB.classList.add('hidden');
      outputC1.classList.add('hidden');
    }

    outputArea.classList.remove('hidden');
  } catch (e) {
    showError(cifrarError, e.message === 'CAPACITY'
      ? 'Imagen demasiado pequeña para este mensaje'
      : ('Error al cifrar: ' + (e.message || e)));
  }
});

copyBtn.addEventListener('click', () => {
  navigator.clipboard.writeText(outputText.value).then(() => {
    copyBtn.textContent = '¡Copiado!';
    setTimeout(() => { copyBtn.textContent = 'Copiar'; }, 1500);
  });
});

downloadC1.addEventListener('click', () => {
  if (!c1Blob) return;
  const url = URL.createObjectURL(c1Blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'cifra.png'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

downloadC2.addEventListener('click', () => {
  if (!c2SVG) return;
  const blob = new Blob([c2SVG], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'cifra.svg'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// --- DESCIFRAR ---
decryptFileInput.addEventListener('change', e => {
  decryptFile = e.target.files[0] || null;
  decryptFileName.textContent = decryptFile ? decryptFile.name : '';
  if (decryptFile) decryptInput.value = '';
});

decryptInput.addEventListener('input', () => {
  if (decryptInput.value) { decryptFile = null; decryptFileName.textContent = ''; }
});

async function detectAndDecode(text, file) {
  // Returns Uint8Array (the encrypted blob)
  if (file) {
    const name = file.name.toLowerCase();
    const type = file.type;
    if (name.endsWith('.svg') || type === 'image/svg+xml' || type === 'text/plain') {
      const svgText = await file.text();
      return decodeFromBrailleSVG(svgText);
    }
    // Image file → C1
    return decodeFromImage(file);
  }
  // Text input → mode B
  if (!text) throw new Error('Pega un texto o sube un archivo');
  return decodeFromText(text);
}

descifrarBtn.addEventListener('click', async () => {
  clearError(descifrarError);
  holdHint.classList.add('hidden');
  disarmViewer();

  if (!sessionKey) return showError(descifrarError, 'No hay clave cargada');

  const text = decryptInput.value;
  try {
    const encBlob = await detectAndDecode(text, decryptFile);
    const plaintext = await decryptWithKey(sessionKey, encBlob);
    armViewer(plaintext);
    holdHint.classList.remove('hidden');
  } catch (e) {
    const msg = e.message === 'BAD_TAG' ? 'Clave incorrecta o mensaje corrupto'
      : e.message === 'NO_PAYLOAD' ? 'No se encontró mensaje cifrado'
      : e.message === 'NO_BRAILLE' ? 'No se encontró payload braille en el SVG'
      : e.message === 'BAD_VERSION' ? 'Formato de blob no reconocido'
      : ('Error: ' + (e.message || e));
    showError(descifrarError, msg);
  }
});

// --- Init ---
(async () => {
  initViewer();
  if (await loadSessionKey()) {
    keySetupOverlay.classList.add('hidden');
    app.classList.remove('hidden');
  }
})();
