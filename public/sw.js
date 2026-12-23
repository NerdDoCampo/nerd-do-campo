// Cache versionado: muda a cada release, forçando atualização.
const CACHE_NAME = 'nerd-do-campo-1.122.0';
const STATIC_ASSETS = ['/manifest.json', '/index.html', '/logo.webp'];
// v1.101 (T-1): teto do cache de imagens/estaticos (antes sem limite).
const MAX_ESTATICOS = 120;
// v1.116 (auditoria v1.115 cruzamento M5): teto tambem p/ JS/CSS de
// runtime (antes chunks acumulavam sem limite dentro da versao; hoje
// sao ~20 arquivos, teto com folga) e prazo da rede antes de cair p/
// cache em navegacao/JS/CSS (antes rede lenta = tela esperando, o
// offline so valia sem rede nenhuma).
const MAX_CODIGO = 80;
const TIMEOUT_REDE_MS = 3000;

async function podarCache(cache) {
  const chaves = await cache.keys();
  const grupos = [
    [chaves.filter((r) => /\.(js|css)$/.test(new URL(r.url).pathname)), MAX_CODIGO],
    [chaves.filter((r) => {
      const p = new URL(r.url).pathname;
      return !p.endsWith('.js') && !p.endsWith('.css') && !p.endsWith('.html');
    }), MAX_ESTATICOS],
  ];
  for (const [grupo, teto] of grupos) {
    // keys() vem em ordem de insercao: poda os mais antigos. HTML
    // (shell) nunca poda -- e o fallback de navegacao offline.
    for (const r of grupo.slice(0, Math.max(0, grupo.length - teto))) {
      await cache.delete(r);
    }
  }
}

// v1.114 (auditoria v1.112 telas M-T3): pre-cache ENXUTO -- so o
// shell (index + main + css principal, via entrypoints do
// asset-manifest). Antes baixava TODOS os chunks (~2,0MB: Super,
// planilha xlsx, i18n en/es, admin-*) p/ todo visitante, inclusive
// link de confirmacao no 4G, anulando o lazy por rota. Chunk de
// rota/modulo entra no runtime cache ao ser usado (fetch abaixo);
// modulo nunca aberto offline segue na tela offline propria do app.
async function precacheShell(cache) {
  try {
    const resp = await fetch('/asset-manifest.json', { cache: 'no-cache' });
    if (!resp.ok) return;
    const manifesto = await resp.json();
    const entradas = (manifesto.entrypoints || [])
      .map((f) => (f.startsWith('/') ? f : '/' + f))
      .filter((f) => f.endsWith('.js') || f.endsWith('.css'));
    await Promise.allSettled(entradas.map((f) => cache.add(f)));
  } catch (e) { /* offline no install: runtime cache cobre depois */ }
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        // v1.116 (M5): allSettled -- um 404 (ex. /logo.webp) nao
        // reprova o install inteiro como o addAll fazia.
        await Promise.allSettled(STATIC_ASSETS.map((a) => cache.add(a)));
        await precacheShell(cache);
      })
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
  // v1.116 (M5): rede com prazo -- passou de TIMEOUT_REDE_MS e ha
  // cache, responde o cache (a rede segue e atualiza o cache ao
  // chegar); sem cache, espera a rede de verdade em vez de falhar.
  if (event.request.mode === 'navigate' || url.pathname.endsWith('.html') ||
      url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) {
    const daRede = fetch(event.request)
      .then(response => {
        if (response && response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(async (cache) => {
            await cache.put(event.request, clone);
            await podarCache(cache);
          });
        }
        return response;
      });
    daRede.catch(() => {}); // consumida abaixo; sem unhandled se o cache responder
    const comPrazo = Promise.race([
      daRede,
      new Promise((_, rejeitar) =>
        setTimeout(() => rejeitar(new Error('rede-lenta')), TIMEOUT_REDE_MS)),
    ]);
    event.respondWith(
      comPrazo.catch(async () => {
        const hit = await caches.match(event.request);
        if (hit) return hit;
        try {
          return await daRede;
        } catch (e) {
          if (event.request.mode === 'navigate') {
            const shell = await caches.match('/index.html');
            if (shell) return shell;
          }
          throw new Error('offline');
        }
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
