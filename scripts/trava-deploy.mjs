// Trava de deploy v1.97 (C4): CI vermelho nao sobe.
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
// Limites: API publica sem token tem rate limit por IP (compartilhado
// na Vercel); se pular por timeout/rate limit com CI verde, redeploy
// manual na Vercel resolve. Escape do dono: TRAVA_DEPLOY=off nas envs
// do projeto Vercel desliga a trava (constroi sem esperar).
export const OBRIGATORIOS = ["testes-e-build", "sql-executado"];
const REPO = "NerdDoCampo/nerd-do-campo";
const ESPERA_MAX_MS = 14 * 60 * 1000;
const POLL_MS = 15 * 1000;

// checkRuns: [{name, status, conclusion, id}] -> {acao, motivo}
// acao: "build" | "pular" | "esperar"
export function decidir(checkRuns, obrigatorios = OBRIGATORIOS) {
  for (const nome of obrigatorios) {
    const runs = checkRuns.filter((r) => r.name === nome);
    if (!runs.length) return { acao: "esperar", motivo: `${nome} ainda nao apareceu` };
    const ultimo = runs.reduce((a, b) => (b.id > a.id ? b : a));
    if (ultimo.status !== "completed")
      return { acao: "esperar", motivo: `${nome} ${ultimo.status}` };
    if (ultimo.conclusion !== "success")
      return { acao: "pular", motivo: `${nome} terminou ${ultimo.conclusion}` };
  }
  return { acao: "build", motivo: "CI verde" };
}

async function buscarCheckRuns(sha) {
  const res = await fetch(
    `https://api.github.com/repos/${REPO}/commits/${sha}/check-runs?per_page=100`,
    { headers: { Accept: "application/vnd.github+json", "User-Agent": "nerd-do-campo-trava-deploy" } });
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  const dados = await res.json();
  return dados.check_runs || [];
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

export async function main(env = process.env, buscar = buscarCheckRuns, log = console.log) {
  if (!env.VERCEL_ENV) { log("trava-deploy: sem VERCEL_ENV, constroi"); return 1; }
  if (env.VERCEL_ENV !== "production") { log("trava-deploy: preview, pula"); return 0; }
  if (env.TRAVA_DEPLOY === "off") { log("trava-deploy: desligada por TRAVA_DEPLOY=off"); return 1; }
  const sha = env.VERCEL_GIT_COMMIT_SHA;
  if (!sha) { log("trava-deploy: sem VERCEL_GIT_COMMIT_SHA, pula (fail-closed)"); return 0; }
  const inicio = Date.now();
  let errosSeguidos = 0;
  for (;;) {
    try {
      const runs = await buscar(sha);
      errosSeguidos = 0;
      const { acao, motivo } = decidir(runs);
      log(`trava-deploy: ${motivo} (${Math.round((Date.now() - inicio) / 1000)}s)`);
      if (acao === "build") return 1;
      if (acao === "pular") return 0;
    } catch (e) {
      errosSeguidos++;
      log(`trava-deploy: erro consultando GitHub (${e.message}), tentativa ${errosSeguidos}`);
      if (errosSeguidos >= 5) { log("trava-deploy: API inacessivel, pula (fail-closed)"); return 0; }
    }
    if (Date.now() - inicio >= ESPERA_MAX_MS) {
      log("trava-deploy: timeout esperando CI, pula (fail-closed); redeploy manual apos CI verde");
      return 0;
    }
    await dormir(POLL_MS);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await main();
}
