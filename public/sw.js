// Cache versionado: muda a cada release, forçando atualização.
const CACHE_NAME = 'nerd-do-campo-1.104.0';
const STATIC_ASSETS = ['/manifest.json', '/index.html', '/logo.webp'];
// v1.101 (T-1): teto do cache de imagens/estaticos (antes sem limite).
const MAX_ESTATICOS = 120;

async function podarCache(cache) {
  const chaves = await cache.keys();
  const estaticos = chaves.filter((r) => {
    const p = new URL(r.url).pathname;
    return !p.endsWith('.js') && !p.endsWith('.css') && !p.endsWith('.html');
  });
  for (const r of estaticos.slice(0, Math.max(0, estaticos.length - MAX_ESTATICOS))) {
    await cache.delete(r);
  }
}

// v1.101 (T-1): precache dos chunks do build no install. O index so
// referencia main+css; os pacotes lazy (admin-*, super, app...) moram
// no asset-manifest.json do CRA. Sem isto, modulo nunca aberto
// offline caia na tela fatal. Falha de um arquivo nao derruba o
// install (allSettled): o resto cai na tela offline propria do app.
async function precacheChunks(cache) {
  try {
    const resp = await fetch('/asset-manifest.json', { cache: 'no-cache' });
    if (!resp.ok) return;
    const manifesto = await resp.json();
    const arquivos = Object.values(manifesto.files || {})
      .filter((f) => typeof f === 'string' && (f.endsWith('.js') || f.endsWith('.css')));
    await Promise.allSettled(arquivos.map((f) => cache.add(f)));
  } catch (e) { /* offline no install: runtime cache cobre depois */ }
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => { await cache.addAll(STATIC_ASSETS); await precacheChunks(cache); })
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  // Só interceptamos GET. Métodos como POST/PATCH/DELETE não podem ir pro Cache
  // ('cache.put' rejeita não-GET) e devem seguir direto pra rede.
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // API Supabase — sempre rede, nunca cacheia
  if (url.hostname.includes('supabase.co')) {
    event.respondWith(fetch(event.request));
    return;
  }

  // HTML e JS/CSS — rede primeiro (deploy novo aparece na hora);
  // v1.99 (M6): resposta boa entra no cache p/ recarregar offline
  // abrir o shell em vez da tela de erro do navegador.
  if (event.request.mode === 'navigate' || url.pathname.endsWith('.html') ||
      url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) {
    event.respondWith(
      fetch(event.request)
        .then(response => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(async () => {
          const hit = await caches.match(event.request);
          if (hit) return hit;
          if (event.request.mode === 'navigate') {
            const shell = await caches.match('/index.html');
            if (shell) return shell;
          }
          throw new Error('offline');
        })
    );
    return;
  }

  // Demais estáticos (imagens, fontes, manifest) — rede com fallback
  // ao cache. v1.101 (T-1): so cacheia resposta ok (404 nao entra) e
  // poda acima do teto.
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response && response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(async (cache) => {
            await cache.put(event.request, clone);
            await podarCache(cache);
          });
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
