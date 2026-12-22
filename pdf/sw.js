// Hält die Dateien der PDF-Seite für den Fall ohne Internet bereit. Immer zuerst das Netz, der Speicher ist nur Ersatz.
// Der PDF-Anzeiger liegt deshalb in pdf/pdfjs/: Nur Dateien unter pdf/ erreicht dieses Skript auch im Hintergrundprozess.
const CACHE = 'fbg-pdf';
const plain = url => { const u = new URL(url); return u.origin + u.pathname; }; // ohne Zugangsschlüssel und Versionsnummer ablegen

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return; // Termine speichert die Seite selbst
  e.respondWith((async () => {
    try {
      const res = await fetch(r);
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(plain(r.url), copy))); }
      return res;
    } catch (err) {
      const hit = await (await caches.open(CACHE)).match(plain(r.url));
      if (hit) return hit;
      throw err;
    }
  })());
});
