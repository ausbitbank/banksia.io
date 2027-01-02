/*
 * Lightweight offline shell for Banksia.
 *
 * The app remains a static SPA. Navigations are network-first with a cached
 * index.html fallback; same-origin assets and API-independent images use
 * stale-while-revalidate. Chain data is intentionally not cached here — the app
 * has its own read cache and offline snapshots. A waiting worker activates
 * naturally when its tabs close, so an open tab is never reloaded mid-action.
 */
// scripts/stamp-build.mjs replaces the placeholder on every production build.
// The changed worker refreshes the offline cache on the next deploy.
const CACHE = 'banksia-shell-__HIVE_BUILD_ID__'
const SHELL = ['/', '/index.html', '/offline.html', '/manifest.webmanifest', '/statics/offline-i18n.js', '/statics/boot-i18n.js']
const OFFLINE_FALLBACK = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Offline — Banksia</title><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#121212;color:#e4eaed;font-family:Roboto,Helvetica,Arial,sans-serif}main{max-width:32rem;padding:2rem;text-align:center}a{color:#4fc3f7}</style><script src="/statics/offline-i18n.js" defer></script></head><body><main><h1 data-i18n="offline.fallbackTitle">Offline</h1><p data-i18n="offline.fallbackDescription">Banksia could not load this page. Reconnect and try again.</p><p><a href="/" data-i18n="offline.retry">Retry</a></p></main></body></html>'

function textResponse (status) {
  return new Response(OFFLINE_FALLBACK, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  })
}

async function cachedResponse (path) {
  try {
    const cache = await caches.open(CACHE)
    return (await cache.match(path)) || null
  } catch {
    return null
  }
}

async function offlineResponse () {
  return (await cachedResponse('/index.html')) ||
    (await cachedResponse('/offline.html')) ||
    textResponse(503)
}

async function cachePut (request, response) {
  if (!response || !response.ok) return
  try {
    const cache = await caches.open(CACHE)
    await cache.put(request, response)
  } catch {
    // Quota, opaque responses and private-mode failures are non-fatal.
    void 0
  }
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL).catch(() => undefined))
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      // Only retire old shell caches. TTS model downloads live in separate
      // Cache Storage buckets and must survive a service-worker update.
      .then(keys => Promise.all(keys.filter(key => key.startsWith('banksia-shell-') && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('message', event => {
  // Kept for pages loaded from builds that still requested an immediate update.
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const path = new URL(request.url).pathname
      try {
        const response = await fetch(request)
        if (response.ok) {
          // Static articles are their own offline document. SPA navigations all
          // return the app shell, so they keep refreshing /index.html.
          if (path.startsWith('/articles/')) {
            cachePut(request, response.clone())
          } else {
            cachePut('/index.html', response.clone())
          }
        }
        return response
      } catch {
        return (await cachedResponse(request)) || offlineResponse()
      }
    })())
    return
  }

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Local model runtime assets are large and versioned with the build, not the
  // app shell. Let the browser HTTP cache handle them and keep them out of the
  // offline shell cache.
  if (
    url.pathname.startsWith('/statics/ort/') ||
    url.pathname.startsWith('/statics/vad/') ||
    url.pathname.startsWith('/statics/harper/') ||
    url.pathname.endsWith('.wasm')
  ) return

  // Build metadata must always come from the network: the About build panel and
  // footer build stamp compare it with the running commit, so a cached copy
  // would hide a deploy. The same applies to the generated changelog.
  if (url.pathname === '/version.json' || url.pathname === '/changelog.json') return

  // API responses are dynamic and can be account-scoped or operator-only
  // (analytics summaries, entitlement status, custom-domain admin views). Keep
  // them out of the shared offline cache so a later visitor on this browser
  // cannot read a stale copy.
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return

  // Vite writes /assets/* (JS, CSS, and the hashed Material Icons font) with a
  // content hash in the filename, so a URL's bytes never change between
  // deploys. Treat those (and the stable font directory) as immutable:
  // cache-first, network only on a miss, instead of revalidating on every visit.
  const immutableAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/statics/fonts/') ||
    url.pathname.endsWith('.woff2')

  if (immutableAsset) {
    event.respondWith((async () => {
      const cached = await cachedResponse(request)
      if (cached) return cached
      try {
        const response = await fetch(request)
        if (response && response.ok) cachePut(request, response.clone())
        return response
      } catch {
        return new Response('', { status: 504, statusText: 'Gateway Timeout' })
      }
    })())
    return
  }

  event.respondWith((async () => {
    const cached = await cachedResponse(request)
    const network = fetch(request)
      .then(response => {
        cachePut(request, response.clone())
        return response
      })

    if (cached) {
      // Refresh in the background; a failed refresh must never reject the
      // response the page is already receiving from the cache.
      network.catch(() => {})
      return cached
    }

    try {
      return await network
    } catch {
      return new Response('', { status: 504, statusText: 'Gateway Timeout' })
    }
  })())
})
