/** All resources are build-owned, same-origin assets. No external runtime caching. */
export function serviceWorkerSource(version, urls) {
  return `const CACHE=${JSON.stringify(`readspeed-${version}`)};
const URLS=${JSON.stringify(urls)};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(URLS)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('readspeed-') && key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  // These static files never vary by user. Preview servers may send Vary: Origin.
  const cached = path => caches.open(CACHE).then(cache => cache.match(path, { ignoreVary: true }));
  if (event.request.mode === 'navigate') {
    // Keep the shell coherent with this worker's manifest until the waiting release activates.
    event.respondWith(cached('/index.html').then(response => response || fetch(event.request)));
  } else if (URLS.includes(url.pathname)) {
    event.respondWith(cached(url.pathname).then(response => response || fetch(event.request)));
  }
});`;
}
