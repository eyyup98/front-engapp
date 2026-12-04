const shellCache = 'engapp-shell-v1'

function isShell(url) {
  return url.origin === self.location.origin
    && (url.pathname === '/' || /^\/(?:assets\/|src\/|node_modules\/|@)/.test(url.pathname))
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_SHELL' || !event.ports[0]) return

  event.waitUntil((async () => {
    try {
      const urls = event.data.paths.map((path) => new URL(path))
      if (!urls.every(isShell)) throw new Error('Unexpected shell resource')
      const cache = await caches.open(shellCache)
      await cache.addAll(urls.map((url) => new Request(url, { cache: 'reload' })))
      event.ports[0].postMessage({ ok: true })
    } catch {
      event.ports[0].postMessage({ ok: false })
    }
  })())
})

async function shellResponse(request) {
  const cache = await caches.open(shellCache).catch(() => null)
  if (!cache) return fetch(request)

  try {
    const response = await fetch(request)
    if (response.ok) await cache.put(request, response.clone()).catch(() => undefined)
    if (response.status < 500) return response
  } catch {
    // The application shell can be opened from Cache Storage while offline.
  }

  // Vite varies responses by Origin, and module requests can send a different Origin than precaching.
  const cached = await cache.match(request, { ignoreVary: true })
  if (cached) return cached
  if (request.mode === 'navigate') {
    return (await cache.match(new URL('/', self.location.origin), { ignoreVary: true })) ?? Response.error()
  }
  return Response.error()
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method === 'GET' && isShell(new URL(request.url))) {
    event.respondWith(shellResponse(request))
  }
})
