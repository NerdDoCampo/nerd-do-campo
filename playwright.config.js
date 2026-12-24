// v1.117 (auditoria v1.115 cruzamento M2): smoke E2E de navegador
// real (Playwright/Chromium) contra o build local servido por
// e2e/servidor.mjs, com a API do Supabase interceptada na rede
// (build feito com REACT_APP_SUPABASE_URL=https://e2e.supabase.co e
// chave falsa -- nenhum segredo, nenhum banco tocado). O que ele
// prova e o que Jest/jsdom nao prova: roteamento real, chunk lazy
// em rede real, clique/teclado de verdade, service worker e a tela
// reagindo a resposta da API. Isolamento/RLS real segue no E2E
// semanal contra o dev (scripts/e2e-rls-dev.py).
//
// Cenario pulado nao sai verde: forbidOnly + trava em
// scripts/e2e-navegador.test.mjs (sem .skip/.only nos specs) e o job
// do CI sem continue-on-error.
const { defineConfig } = require("@playwright/test");

const porta = Number(process.env.E2E_PORT || 4173);

module.exports = defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.js",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${porta}`,
    locale: "pt-BR",
    trace: "retain-on-failure",
  },
  // v1.124 (cruzamento M4): os mesmos cenarios em desktop E mobile
  // (390x844, touch) -- a base real chega por link de WhatsApp no
  // celular e a gaveta mobile nao tinha prova em navegador.
  // Chromium nos dois (WebKit/Safari fora: custo de CI p/ sistema
  // gratis, declarado em docs/ci).
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 720 } } },
    {
      name: "mobile",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
        userAgent:
          "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 " +
          "(KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36",
      },
    },
  ],
  webServer: {
    command: "node e2e/servidor.mjs",
    url: `http://127.0.0.1:${porta}/conheca`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
