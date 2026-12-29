// Trava de deploy v1.97 (C4) + v1.100 (auditoria v1.99 cruzamento M3):
// CI vermelho nao sobe, e pular deploy nunca e silencioso.
//
// Por que nao branch protection: o token GitHub conectado tem
// Contents/Workflows, mas nao Administration — PUT
// /branches/main/protection e POST /rulesets retornam 403
// "Resource not accessible by personal access token" (testado em
// 2026-12-21). Sem o dono conceder Administration ou ativar required
// checks manualmente no GitHub, nao ha trava nativa. Esta e a trava
// equivalente no repo: o ignoreCommand da Vercel chama este script.
//
// Semantica do ignoreCommand: exit 0 = pula o build; exit 1 = constroi.
// - Sem VERCEL_ENV (build local): constroi (comportamento anterior).
// - VERCEL_ENV != production (preview): pula (comportamento anterior:
//   so o projeto cuja branch de producao e a atual constroi).
// - production: espera os check-runs obrigatorios do commit
//   (VERCEL_GIT_COMMIT_SHA) ficarem verdes na API publica do GitHub.
//   Verde -> constroi. Vermelho/cancelado/timeout/erro de API ->
//   pula (fail-closed): producao continua na versao anterior.
//   CI e Vercel comecam juntos no push, por isso a espera com poll.
// v1.100: poll 30s (metade das requisicoes), espera 22min (CI tem
// timeout de 15min no job + fila), token opcional
// GITHUB_TOKEN_READONLY nas envs da Vercel sai do rate limit anonimo
// (60/h por IP compartilhado -> 5.000/h; sem token segue funcionando),
// e todo "pular" em producao imprime ALERTA destacado no log do build.
// O workflow .github/workflows/conferir-deploy.yml confere depois se o
// dominio serve a versao do commit e FALHA (e-mail do GitHub) se o
// deploy pulou. Escape do dono: TRAVA_DEPLOY=off nas envs do projeto
// Vercel desliga a trava (constroi sem esperar).
// v1.117 (M2): smoke de navegador tambem trava o deploy -- tela
// quebrada no Chromium real nao sobe mesmo com Jest verde.
// v1.121 (auditoria v1.118 cruzamento M3): E2E RLS real contra o
// dev tambem trava -- regressao de isolamento nao espera mais a
// rodada semanal (ate 7 dias). O job e2e-rls-dev existe em todo
// push (passa direto sem mudanca de banco; executa o E2E quando
// docs/banco, supabase/ ou o proprio script mudam), entao a trava
// nunca espera check que nao vai aparecer.
export const OBRIGATORIOS = ["testes-e-build", "sql-executado", "e2e-navegador", "e2e-rls-dev"];
const REPO = "NerdDoCampo/nerd-do-campo";
export const ESPERA_MAX_MS = 22 * 60 * 1000;
export const POLL_MS = 30 * 1000;
// v1.113 (auditoria v1.112 cruzamento M4): fetch sem timeout podia
// pendurar o ignoreCommand alem da espera maxima (a checagem de
// prazo so roda entre tentativas). 15s por chamada, bem abaixo do
// poll de 30s.
export const TIMEOUT_FETCH_MS = 15 * 1000;

// checkRuns: [{name, status, conclusion, id}] -> {acao, motivo}
// acao: "build" | "pular" | "esperar"
export function decidir(checkRuns, obrigatorios = OBRIGATORIOS) {
  for (const nome of obrigatorios) {
    // v1.132 (cruzamento B3): casa nome E app -- check homonimo de
    // outro app/workflow nao mascara nem bloqueia a trava. (O job
    // semanal foi renomeado p/ e2e-rls-dev-semanal pelo mesmo motivo.)
    const runs = checkRuns.filter((r) => r.name === nome
      && (!r.app || r.app.slug === "github-actions"));
    if (!runs.length) return { acao: "esperar", motivo: `${nome} ainda nao apareceu` };
    const ultimo = runs.reduce((a, b) => (b.id > a.id ? b : a));
    if (ultimo.status !== "completed")
      return { acao: "esperar", motivo: `${nome} ${ultimo.status}` };
    if (ultimo.conclusion !== "success")
      return { acao: "pular", motivo: `${nome} terminou ${ultimo.conclusion}` };
  }
  return { acao: "build", motivo: "CI verde" };
}

export async function buscarCheckRuns(sha, token = process.env.GITHUB_TOKEN_READONLY,
                                      fetchImpl = fetch, timeoutMs = TIMEOUT_FETCH_MS) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "nerd-do-campo-trava-deploy" };
  if (token) headers.Authorization = `Bearer ${token}`;
  // v1.113 (M4): paginacao -- per_page=100 sem page escondia check-run
  // obrigatorio alem dos 100 primeiros (re-runs acumulam) e a trava
  // esperava ate o timeout achando que ele nao tinha aparecido.
  const todos = [];
  for (let pagina = 1; ; pagina++) {
    const res = await fetchImpl(
      `https://api.github.com/repos/${REPO}/commits/${sha}/check-runs?per_page=100&page=${pagina}`,
      { headers, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    const dados = await res.json();
    const lote = dados.check_runs || [];
    todos.push(...lote);
    if (lote.length < 100 || todos.length >= (dados.total_count ?? todos.length))
      return todos;
  }
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// v1.100: pular deploy em producao grita no log (nunca silencioso).
export function alertaPular(log, motivo) {
  log("!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!");
  log(`!!! ALERTA DEPLOY PULADO (producao NAO atualizada): ${motivo}`);
  log("!!! Confira o CI do commit e faca redeploy manual na Vercel");
  log("!!! se o CI estiver verde. O workflow conferir-deploy tambem");
  log("!!! falha por e-mail se o dominio nao servir esta versao.");
  log("!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!");
}

export async function main(env = process.env, buscar = buscarCheckRuns, log = console.log,
                           opts = {}) {
  const esperaMaxMs = opts.esperaMaxMs ?? ESPERA_MAX_MS;
  const pollMs = opts.pollMs ?? POLL_MS;
  if (!env.VERCEL_ENV) { log("trava-deploy: sem VERCEL_ENV, constroi"); return 1; }
  if (env.VERCEL_ENV !== "production") { log("trava-deploy: preview, pula"); return 0; }
  if (env.TRAVA_DEPLOY === "off") {
    // v1.113 (M4): escape do dono continua, mas grita no log do build
    // (antes era uma linha discreta; desligada e esquecida = CI
    // vermelho subindo sem ninguem notar).
    log("!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!");
    log("!!! ALERTA TRAVA DE DEPLOY DESLIGADA (TRAVA_DEPLOY=off):");
    log("!!! constroi SEM esperar o CI. Remova a env da Vercel p/");
    log("!!! religar a trava.");
    log("!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!");
    return 1;
  }
  const sha = env.VERCEL_GIT_COMMIT_SHA;
  if (!sha) { alertaPular(log, "sem VERCEL_GIT_COMMIT_SHA (fail-closed)"); return 0; }
  const inicio = Date.now();
  let errosSeguidos = 0;
  for (;;) {
    try {
      const runs = await buscar(sha);
      errosSeguidos = 0;
      const { acao, motivo } = decidir(runs);
      log(`trava-deploy: ${motivo} (${Math.round((Date.now() - inicio) / 1000)}s)`);
      if (acao === "build") return 1;
      if (acao === "pular") { alertaPular(log, motivo); return 0; }
    } catch (e) {
      // v1.100: erro de API (rate limit 403 e o caso real, visto em
      // 2026-12-21) NAO pula apos N tentativas — retenta com backoff
      // ate a espera maxima, p/ a janela do rate limit virar e o CI
      // terminar. So o timeout pula (fail-closed, com ALERTA).
      errosSeguidos++;
      log(`trava-deploy: erro consultando GitHub (${e.message}), tentativa ${errosSeguidos}; retentando`);
    }
    if (Date.now() - inicio >= esperaMaxMs) {
      alertaPular(log, `timeout de ${Math.round(esperaMaxMs / 60000)}min esperando CI/API (fail-closed; rate limit sem token?)`);
      return 0;
    }
    await dormir(errosSeguidos ? Math.min(pollMs * 2 ** errosSeguidos, 5 * 60 * 1000) : pollMs);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await main();
}
