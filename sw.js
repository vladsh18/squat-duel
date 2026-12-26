// Some simple servers do not send the headers the game wants: two that let speech recognition
// use several processor cores, and the one that keeps the background worker from contacting
// anything outside this computer (the page has that rule built in, a worker needs the header).
// This adds them, on this computer. It stores nothing and changes nothing else.
const LOCAL_ONLY = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' data: blob:; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; style-src 'self' 'unsafe-inline'";
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  if (new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    const headers = new Headers(r.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin'); headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    if (!headers.has('Content-Security-Policy')) headers.set('Content-Security-Policy', LOCAL_ONLY);
    return new Response(r.status === 304 || r.status === 204 ? null : r.body, { status: r.status, statusText: r.statusText, headers });
  }));
});
