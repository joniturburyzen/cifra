const CACHE = 'cifra-v1';
const CACHE_FILES = [
  '.',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'vendor/argon2.min.js',
  'src/app.js',
  'src/crypto.js',
  'src/key-store.js',
  'src/stego-lsb.js',
  'src/stego-text.js',
  'src/stego-braille.js',
  'src/viewer.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(CACHE_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request))
  );
});
