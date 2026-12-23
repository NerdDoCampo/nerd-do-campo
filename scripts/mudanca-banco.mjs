// v1.122 (auditoria v1.121 cruzamento M1): o job e2e-rls-dev
// decidia "mudou banco?" com diff so do ultimo commit
// (HEAD^..HEAD): push multi-commit com delta SQL no commit 1 e
// ajuste de tela/docs no commit 2 saia mudou=false, passava verde
// sem E2E RLS real e a trava de deploy liberava. Agora o diff e
// contra o SHA anterior do push (github.event.before) ou a base
// do PR (pull_request.base.sha), e mudanca no proprio ci.yml
// tambem dispara (job/gatilho alterado se prova executando).
// before zerado (branch nova), SHA ausente ou diff que falha
// (force-push/history reescrita) = trata como mudanca (fail-closed:
// roda o E2E, nunca pula por duvida).
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const PADRAO_BANCO =
  /^(docs\/banco\/|supabase\/|\.github\/workflows\/ci\.yml$|scripts\/e2e-rls-dev\.py$|scripts\/mudanca-banco\.mjs$|scripts\/fixture-resposta\.sql\.txt$)/;

export function mudouBanco(arquivos) {
  return (arquivos || []).some((a) => PADRAO_BANCO.test(String(a).trim()));
}

// Base do diff a partir do evento. Retorna null quando nao ha base
// confiavel (before zerado/ausente) -- quem chama trata como
// mudanca. PR: base.sha; push: event.before.
export function baseDoDiff(env = {}) {
  const candidato = env.EVENT_NAME === "pull_request"
    ? env.BASE_SHA
    : env.BEFORE_SHA;
  const sha = String(candidato || "").trim();
  if (!/^[0-9a-f]{40}$/i.test(sha)) return null;
  if (/^0+$/.test(sha)) return null; // branch nova: before zerado
  return sha;
}

export function decidir({ env = {}, listarArquivos }) {
  const base = baseDoDiff(env);
  if (!base)
    return { mudou: true, motivo: "sem base confiavel (before zerado/ausente): trata como mudanca de banco" };
  let arquivos;
  try {
    arquivos = listarArquivos(base);
  } catch (e) {
    return { mudou: true, motivo: `diff contra ${base} falhou (${e.message}): trata como mudanca de banco` };
  }
  const mudou = mudouBanco(arquivos);
  return {
    mudou,
    arquivos,
    motivo: mudou
      ? `mudanca de banco/CI entre ${base} e HEAD`
      : `sem mudanca de banco/CI entre ${base} e HEAD: E2E RLS nao executa neste push`,
  };
}

function main() {
  const { mudou, arquivos, motivo } = decidir({
    env: process.env,
    listarArquivos: (base) =>
      execFileSync("git", ["diff", "--name-only", base, "HEAD"],
        { encoding: "utf8" }).split("\n").filter(Boolean),
  });
  if (arquivos?.length) console.log(arquivos.join("\n"));
  console.log(motivo);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `mudou=${mudou}\n`);
  else console.log(`mudou=${mudou}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
