// Vigia de deploy (v1.100/v1.111; v1.113 auditoria v1.112 cruzamento
// M4 parcial). Roda no workflow .github/workflows/conferir-deploy.yml
// depois do CI verde de main/dev: confere se o dominio serve a versao
// do package.json daquele commit (CACHE_NAME do /sw.js) E se o app
// esta de pe de verdade:
//   - pagina com raiz do app (id="root");
//   - TODOS os chunks .js/.css do asset-manifest baixando com 200 e
//     corpo nao-vazio (chunk lazy quebrado/404 nao passa mais);
//   - bundle principal referenciando o projeto Supabase do ambiente
//     e com anon key extraivel (chave errada/ausente nao passa);
//   - API publica do Supabase do ambiente respondendo 200 com dado
//     no catalogo publico (tipo_time), usando a anon do bundle (ou
//     SUPABASE_ANON_KEY_LEITURA, secret de leitura opcional, se o
//     dono preferir nao depender da extracao). Projeto pausado/RLS
//     quebrado nao passa mais. A chave nunca e impressa.
// v1.122 (auditoria v1.121 cruzamento M3): alem do front, o vigia
// prova que SQL e Edge pousaram na mesma janela -- le o carimbo
// config_sistema.versao_banco com a anon do bundle e exige
// versao_banco e sonda a Edge manual-super sem token esperando
// 401/403 (404 = Edge nao deployada; a sonda prova existencia, o
// conteudo/hash segue na conferencia banco vivo). O carimbo so e
// cobrado de commit >= 1.122.0: producao ainda na v1.121 (sem a
// chave) nao alarma falso antes da promocao; a partir da v1.122
// todo delta atualiza o carimbo.
// v1.125 (auditoria v1.124 cruzamento B2): sonda as 5 Edge (antes
// so manual-super; as outras podiam estar ausentes/velhas sem
// alarme) e o carimbo tem que ser IGUAL a versao servida no sw.js
// (antes >= mascarava promocao parcial: front novo + banco velho,
// ou SQL novo + front velho, passavam). Versao servida MAIOR que a
// esperada continua passando (release seguinte pousou; nao alarma
// versao superada) desde que o banco esteja na MESMA versao servida.
// Janela ~25min (25 tentativas x 60s):
// cota/fila da Vercel pode gerar e-mail falso -- conferir o dominio e
// re-rodar o workflow antes de redeploy manual.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const AMBIENTES = {
  main: { dominio: "https://www.nerddocampo.com.br", ref: "nxztffulmvohduvudbhg" },
  dev: { dominio: "https://nerd-do-campo-dev.vercel.app", ref: "rvkzzmguvooeqjossjzb" },
};
export const TIMEOUT_MS = 20 * 1000;
// Primeira versao com carimbo versao_banco no banco (delta v1122).
export const VERSAO_BANCO_DESDE = "1.122.0";
// As 5 Edge Functions do repo (supabase/functions/); sonda do vigia.
export const EDGES = ["criar-time-self", "criar-usuario-time",
  "notificar-solicitacao", "manual-super", "contato-email"];

// "1.113.0" >= "1.112.0"? Comparacao numerica por parte.
export function versaoMaiorOuIgual(servida, esperada) {
  const a = String(servida).split(".").map(Number);
  const b = String(esperada).split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}

// Commit anterior ao carimbo nao cobra versao_banco (compatibilidade
// com producao v1.121 vigente antes da promocao da v1.122).
export function exigeVersaoBanco(versaoEsperada) {
  return versaoMaiorOuIgual(versaoEsperada, VERSAO_BANCO_DESDE);
}

export function versaoDoSw(texto) {
  return texto.match(/nerd-do-campo-(\d+\.\d+\.\d+)/)?.[1] ?? null;
}

// Chunks que o navegador pode pedir: .js/.css do manifest, sem .map
// (sourcemap quebrado nao quebra o app; nao e prova de nada aqui).
export function arquivosDoManifest(manifest) {
  const arquivos = Object.values(manifest?.files ?? {});
  return [...new Set(arquivos.filter((a) => /\.(js|css)$/.test(a)))];
}

// Anon key embutida no bundle: JWT (eyJ... . ... . ...) ou chave
// publicavel nova (sb_publishable_...). Devolve null se nao achar --
// env ausente no build (a quebra da v1.88) cai aqui.
export function extrairAnon(bundle) {
  return bundle.match(/sb_publishable_[A-Za-z0-9_-]{10,}/)?.[0]
    ?? bundle.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/)?.[0]
    ?? null;
}

async function buscar(fetchImpl, url, opts = {}) {
  const res = await fetchImpl(url, { ...opts, signal: AbortSignal.timeout(TIMEOUT_MS) });
  return { status: res.status, texto: await res.text() };
}

// Uma conferencia completa. Devolve {ok, motivo, servida}.
// fetchImpl injetavel p/ teste sem rede.
export async function conferirUmaVez({ dominio, ref, versaoEsperada, anonLeitura = "",
                                       fetchImpl = fetch, cacheBuster = "" }) {
  const q = cacheBuster ? `?confere=${cacheBuster}` : "";
  const semCache = { headers: { "Cache-Control": "no-cache" } };
  let sw;
  try {
    sw = await buscar(fetchImpl, `${dominio}/sw.js${q}`, semCache);
  } catch (e) {
    return { ok: false, servida: null, motivo: `sw.js nao baixou (${e.message})` };
  }
  const servida = sw.status === 200 ? versaoDoSw(sw.texto) : null;
  if (!servida || !versaoMaiorOuIgual(servida, versaoEsperada))
    return { ok: false, servida, motivo: `servindo '${servida ?? "nada"}', esperado v${versaoEsperada}` };

  const falha = (motivo) => ({ ok: false, servida, motivo });
  try {
    const pagina = await buscar(fetchImpl, `${dominio}/${q}`, semCache);
    if (pagina.status !== 200 || !pagina.texto.includes('id="root"'))
      return falha(`pagina sem raiz do app (status ${pagina.status})`);

    const manifestRes = await buscar(fetchImpl, `${dominio}/asset-manifest.json${q}`, semCache);
    let manifest;
    try { manifest = JSON.parse(manifestRes.texto); } catch { manifest = null; }
    const arquivos = arquivosDoManifest(manifest);
    if (!arquivos.length || !manifest?.files?.["main.js"])
      return falha("asset-manifest sem main.js/chunks");

    let bundlePrincipal = "";
    for (const arquivo of arquivos) {
      const url = arquivo.startsWith("http") ? arquivo : dominio + arquivo;
      const r = await buscar(fetchImpl, url);
      if (r.status !== 200 || !r.texto.length)
        return falha(`chunk nao baixou: ${arquivo} (status ${r.status}, ${r.texto.length} bytes)`);
      if (arquivo === manifest.files["main.js"]) bundlePrincipal = r.texto;
    }
    if (!bundlePrincipal.includes(ref))
      return falha("bundle sem o projeto Supabase do ambiente (env ausente/errada?)");

    const anon = anonLeitura || extrairAnon(bundlePrincipal);
    if (!anon)
      return falha("anon key nao encontrada no bundle (env REACT_APP_SUPABASE_ANON ausente no build?)");

    // API publica de verdade: catalogo tipo_time e leitura anon
    // (provado no E2E dev); 200 + lista com linha = projeto de pe,
    // chave certa e RLS publica funcionando.
    const api = await buscar(fetchImpl,
      `https://${ref}.supabase.co/rest/v1/tipo_time?select=id_tipo_time&limit=1`,
      { headers: { apikey: anon, Authorization: `Bearer ${anon}` } });
    let linhas = null;
    try { linhas = JSON.parse(api.texto); } catch { /* nao-json cai abaixo */ }
    if (api.status !== 200 || !Array.isArray(linhas) || !linhas.length)
      return falha(`API publica do Supabase nao respondeu dado (status ${api.status})`);

    // v1.122 M3 + v1.125 B2: carimbo do banco == versao servida.
    // Delta esquecido/atrasado (ou front atrasado do SQL) reprova
    // aqui, nao na tela.
    let carimbo = "";
    if (exigeVersaoBanco(versaoEsperada)) {
      const cfg = await buscar(fetchImpl,
        `https://${ref}.supabase.co/rest/v1/config_sistema?chave=eq.versao_banco&select=valor&limit=1`,
        { headers: { apikey: anon, Authorization: `Bearer ${anon}` } });
      let rows = null;
      try { rows = JSON.parse(cfg.texto); } catch { /* nao-json cai abaixo */ }
      const versaoBanco = Array.isArray(rows) ? rows[0]?.valor : null;
      if (cfg.status !== 200 || !versaoBanco
          || !/^\d+\.\d+\.\d+$/.test(String(versaoBanco))
          || String(versaoBanco) !== servida)
        return falha(`versao_banco '${versaoBanco ?? "ausente"}' != versao servida v${servida} (promocao parcial: delta SQL ou front nao pousou?)`);
      carimbo = ` + versao_banco v${versaoBanco}`;
    }

    // v1.122 M3 + v1.125 B2: sonda das 5 Edge sem token. As 4 com
    // verify_jwt respondem 401 no gateway; notificar-solicitacao
    // (verify_jwt=false) responde 401 do handler sem o segredo.
    // 404 = nao deployada, 200/405 = config fora do esperado -- os
    // dois reprovam. Nenhum segredo envolvido, GET sem corpo.
    for (const nome of EDGES) {
      const edge = await buscar(fetchImpl,
        `https://${ref}.supabase.co/functions/v1/${nome}`);
      if (edge.status !== 401 && edge.status !== 403)
        return falha(`Edge ${nome} respondeu ${edge.status} sem token (esperado 401/403; 404 = nao deployada)`);
    }

    return { ok: true, servida,
             motivo: `${arquivos.length} chunks + API publica${carimbo} + 5 Edges ok` };
  } catch (e) {
    return falha(`erro conferindo app (${e.message})`);
  }
}

export async function main(env = process.env, fetchImpl = fetch, log = console.log,
                           opts = {}) {
  const branch = env.BRANCH || "main";
  const ambiente = AMBIENTES[branch] ?? AMBIENTES.dev;
  const versao = opts.versao
    ?? JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
  const tentativas = opts.tentativas ?? 25;
  const esperaMs = opts.esperaMs ?? 60 * 1000;
  log(`branch=${branch} dominio=${ambiente.dominio} versao_esperada=${versao}`);
  for (let i = 1; i <= tentativas; i++) {
    const r = await conferirUmaVez({
      ...ambiente, versaoEsperada: versao,
      // secret de leitura e POR AMBIENTE (anon de prod != anon de dev)
      anonLeitura: (branch === "main"
        ? env.SUPABASE_ANON_KEY_LEITURA_MAIN
        : env.SUPABASE_ANON_KEY_LEITURA_DEV) || "",
      fetchImpl, cacheBuster: `${env.GITHUB_RUN_ID || "local"}-${i}`,
    });
    if (r.ok) {
      log(r.servida === versao
        ? `OK: ${ambiente.dominio} serve v${versao} com app de pe (${r.motivo}, tentativa ${i})`
        : `OK: ${ambiente.dominio} ja serve v${r.servida}, mais nova que a v${versao} deste commit (superada, sem alarme; ${r.motivo})`);
      return 0;
    }
    log(`tentativa ${i}/${tentativas}: ${r.motivo}` +
        (i < tentativas ? `; esperando ${Math.round(esperaMs / 1000)}s` : ""));
    if (i < tentativas) await new Promise((res) => setTimeout(res, esperaMs));
  }
  log(`::error::Deploy nao pousou ou app nao esta de pe: ${ambiente.dominio} nao serve v${versao} (ou mais nova) com pagina+chunks+API do Supabase do ambiente apos ~25min do CI verde (branch ${branch}). Pode ser trava pulando (rate limit/timeout), cota da Vercel, fila ou env faltando. Confira o log do build na Vercel e faca redeploy manual se o CI estiver verde.`);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
