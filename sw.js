// மூணு விதை – offline cache. Bump VERSION on every release so phones pick up the update.
const VERSION = "mv-2026-12-30-3";
const FILES = [
 "./",
 "index.html",
 "voice.js",
 "config.js",
 "supabase.js",
 "cloud.js",
 "lucide.min.js",
 "manifest.webmanifest",
 "fonts/fonts.css",
 "fonts/fonts_anek_Medium.ttf",
 "fonts/fonts_anek_Bold.ttf",
 "fonts/fonts_anek_ExtraBold.ttf",
 "fonts/HindMadurai-Regular.ttf",
 "fonts/HindMadurai-Medium.ttf",
 "fonts/HindMadurai-SemiBold.ttf",
 "fonts/HindMadurai-Bold.ttf",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/maskable-512.png",
 "icons/badge-96.png"
];
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url); if (url.origin !== location.origin) return;   // YouTube, WhatsApp, Supabase: always live
  e.respondWith(caches.match(req, {ignoreSearch:true}).then(hit => {
    const net = fetch(req).then(res => { if (res && res.ok) caches.open(VERSION).then(c => c.put(req, res.clone())); return res; }).catch(() => hit);
    return hit || net;
  }));
});
