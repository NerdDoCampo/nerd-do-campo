// v1.113 (M4 parcial): negativos do vigia de deploy sem rede --
// chunk lazy 404, anon ausente/errada, API fora e versao velha tem
// que reprovar; app saudavel (e versao superada) passa.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  arquivosDoManifest, conferirUmaVez, exigeVersaoBanco, extrairAnon,
  versaoMaiorOuIgual,
} from "./conferir-deploy.mjs";

const REF = "rvkzzmguvooeqjossjzb";
const ANON = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.assinatura123456";
const MANIFEST = { files: {
  "main.js": "/static/js/main.abc.js",
  "admin.js": "/static/js/admin.def.chunk.js",
  "main.css": "/static/css/main.ghi.css",
  "main.abc.js.map": "/static/js/main.abc.js.map",
  "index.html": "/index.html",
} };

// fetch saudavel simulado; `quebrar` troca uma resposta.
function fetchSaudavel(quebrar = {}) {
  return async (url, opts = {}) => {
    const responder = (status, texto) =>
      ({ status, text: async () => texto });
    for (const [trecho, [status, texto]] of Object.entries(quebrar))
      if (url.includes(trecho)) return responder(status, texto);
    if (url.includes("/sw.js"))
      return responder(200, "const CACHE_NAME='nerd-do-campo-1.113.0';");
    if (url.includes("asset-manifest"))
      return responder(200, JSON.stringify(MANIFEST));
    if (url.includes("main.abc.js"))
      return responder(200, `url=https://${REF}.supabase.co key=${ANON}`);
    if (url.includes("/static/")) return responder(200, "chunk-ok");
    if (url.includes("/rest/v1/config_sistema"))
      return responder(200, '[{"valor":"1.122.0"}]');
    if (url.includes("/functions/v1/"))
      return responder(401, '{"message":"sem token"}');
    if (url.includes("/rest/v1/tipo_time")) {
      // API so responde dado com a anon certa nos dois cabecalhos
      const ok = opts.headers?.apikey === ANON
        && opts.headers?.Authorization === `Bearer ${ANON}`;
      return ok ? responder(200, '[{"id_tipo_time":1}]')
                : responder(401, '{"message":"Invalid API key"}');
    }
    return responder(200, '<div id="root"></div>');
  };
}
const conferir = (fetchImpl, extra = {}) => conferirUmaVez({
  dominio: "https://dev.example", ref: REF, versaoEsperada: "1.113.0",
  fetchImpl, ...extra,
});

test("versao: maior-ou-igual numerica, nao lexicografica", () => {
  assert.ok(versaoMaiorOuIgual("1.113.0", "1.113.0"));
  assert.ok(versaoMaiorOuIgual("1.114.0", "1.113.0"));
  assert.ok(!versaoMaiorOuIgual("1.99.0", "1.113.0"));
  assert.ok(!versaoMaiorOuIgual("1.112.9", "1.113.0"));
});

test("manifest: so js/css, sem map/html, sem duplicado", () => {
  assert.deepEqual(arquivosDoManifest(MANIFEST), [
    "/static/js/main.abc.js", "/static/js/admin.def.chunk.js",
    "/static/css/main.ghi.css",
  ]);
  assert.deepEqual(arquivosDoManifest(null), []);
});

test("anon: extrai JWT e sb_publishable, ausente vira null", () => {
  assert.equal(extrairAnon(`k="${ANON}"`), ANON);
  assert.equal(extrairAnon('k="sb_publishable_abc123XYZ_-"'),
               "sb_publishable_abc123XYZ_-");
  assert.equal(extrairAnon("sem chave"), null);
});

test("app saudavel passa (chunks + API com anon do bundle)", async () => {
  const r = await conferir(fetchSaudavel());
  assert.equal(r.ok, true, r.motivo);
  assert.match(r.motivo, /3 chunks \+ API publica \+ 5 Edges ok/);
});

test("chunk lazy 404 reprova", async () => {
  const r = await conferir(fetchSaudavel({ "admin.def": [404, "not found"] }));
  assert.equal(r.ok, false);
  assert.match(r.motivo, /chunk nao baixou/);
});

test("anon ausente no bundle reprova (env faltando)", async () => {
  const r = await conferir(fetchSaudavel({
    "main.abc.js": [200, `url=https://${REF}.supabase.co key=`],
  }));
  assert.equal(r.ok, false);
  assert.match(r.motivo, /anon key nao encontrada/);
});

test("anon errada / API fora reprova", async () => {
  const errada = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZSJ9.outraassinatura1";
  const r = await conferir(fetchSaudavel({
    "main.abc.js": [200, `url=https://${REF}.supabase.co key=${errada}`],
  }));
  assert.equal(r.ok, false);
  assert.match(r.motivo, /API publica/);
  const fora = await conferir(fetchSaudavel({ "/rest/v1/": [503, "paused"] }));
  assert.equal(fora.ok, false);
});

test("secret de leitura substitui a extracao do bundle", async () => {
  const r = await conferir(fetchSaudavel({
    "main.abc.js": [200, `url=https://${REF}.supabase.co`],
  }), { anonLeitura: ANON });
  assert.equal(r.ok, true, r.motivo);
});

test("versao velha no sw.js reprova sem baixar chunk", async () => {
  let baixouChunk = false;
  const base = fetchSaudavel({ "/sw.js": [200, "nerd-do-campo-1.112.0"] });
  const r = await conferir(async (url, opts) => {
    if (url.includes("/static/")) baixouChunk = true;
    return base(url, opts);
  });
  assert.equal(r.ok, false);
  assert.equal(r.servida, "1.112.0");
  assert.equal(baixouChunk, false);
});

// v1.122 (cruzamento M3): carimbo versao_banco + sonda Edge.
test("versao_banco: so cobra de commit >= 1.122.0 (v1.121 nao alarma)", async () => {
  assert.equal(exigeVersaoBanco("1.121.0"), false);
  assert.equal(exigeVersaoBanco("1.122.0"), true);
  assert.equal(exigeVersaoBanco("1.123.0"), true);
  // Commit v1.121 contra banco sem carimbo: passa (producao vigente).
  const r121 = await conferir(fetchSaudavel({
    "/rest/v1/config_sistema": [200, "[]"],
  }));
  assert.equal(r121.ok, true, r121.motivo);
});

test("versao_banco ausente/menor reprova commit v1.122 (delta esquecido)", async () => {
  const sw122 = { "/sw.js": [200, "nerd-do-campo-1.122.0"] };
  const conferir122 = (f) => conferirUmaVez({
    dominio: "https://dev.example", ref: REF,
    versaoEsperada: "1.122.0", fetchImpl: f,
  });
  const ok = await conferir122(fetchSaudavel(sw122));
  assert.equal(ok.ok, true, ok.motivo);
  assert.match(ok.motivo, /versao_banco v1\.122\.0/);
  const ausente = await conferir122(fetchSaudavel({
    ...sw122, "/rest/v1/config_sistema": [200, "[]"],
  }));
  assert.equal(ausente.ok, false);
  assert.match(ausente.motivo, /versao_banco 'ausente'/);
  const menor = await conferir122(fetchSaudavel({
    ...sw122,
    "/rest/v1/config_sistema": [200, '[{"valor":"1.121.0"}]'],
  }));
  assert.equal(menor.ok, false);
  assert.match(menor.motivo, /promocao parcial/);
  // B2 v1.125: carimbo MAIOR que o front servido tambem e parcial
  // (SQL pousou, front nao) -- antes o >= deixava passar.
  const maior = await conferir122(fetchSaudavel({
    ...sw122,
    "/rest/v1/config_sistema": [200, '[{"valor":"1.123.0"}]'],
  }));
  assert.equal(maior.ok, false);
  assert.match(maior.motivo, /promocao parcial/);
  // Release seguinte inteira (front+banco na v1.123) = superada, passa.
  const superada = await conferir122(fetchSaudavel({
    "/sw.js": [200, "nerd-do-campo-1.123.0"],
    "/rest/v1/config_sistema": [200, '[{"valor":"1.123.0"}]'],
  }));
  assert.equal(superada.ok, true, superada.motivo);
});

test("Edge manual-super 404/200 sem token reprova, 401/403 passa", async () => {
  const semEdge = await conferir(fetchSaudavel({
    "/functions/v1/manual-super": [404, "not found"],
  }));
  assert.equal(semEdge.ok, false);
  assert.match(semEdge.motivo, /Edge manual-super respondeu 404/);
  const vazando = await conferir(fetchSaudavel({
    "/functions/v1/manual-super": [200, "<html>manual</html>"],
  }));
  assert.equal(vazando.ok, false);
  const proibido = await conferir(fetchSaudavel({
    "/functions/v1/manual-super": [403, "acesso negado"],
  }));
  assert.equal(proibido.ok, true, proibido.motivo);
});

test("qualquer das 5 Edge ausente reprova (B2 v1.125)", async () => {
  for (const nome of ["criar-time-self", "criar-usuario-time",
                      "notificar-solicitacao", "contato-email"]) {
    const r = await conferir(fetchSaudavel({
      [`/functions/v1/${nome}`]: [404, "not found"],
    }));
    assert.equal(r.ok, false, nome);
    assert.match(r.motivo, new RegExp(`Edge ${nome} respondeu 404`));
  }
});
