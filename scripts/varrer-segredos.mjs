// v1.128 (auditoria v1.127 cruzamento M7): varredura de segredo no
// CI. Nenhum workflow rodava secret scanning; a varredura local da
// auditoria nao achou segredo rastreado, mas nada impedia o proximo
// commit de subir um. Padroes de credencial conhecida em arquivo
// rastreado reprovam, sem imprimir o valor achado (so arquivo:linha
// e o tipo). JWT com role=anon e a chave publica do Supabase (vai no
// bundle por desenho) e passa; service_role reprova.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PADROES = [
  ["chave privada", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["supabase secret", /\bsb_secret_[A-Za-z0-9_-]{10,}/],
  ["supabase access token", /\bsbp_[A-Za-z0-9]{20,}/],
  ["github token", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b/],
  ["aws access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["resend api key", /\bre_[A-Za-z0-9]{20,}\b/],
  ["slack token", /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/],
];
const JWT = /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;

export function achadosNoTexto(texto) {
  const achados = [];
  texto.split("\n").forEach((linha, i) => {
    for (const [tipo, padrao] of PADROES) {
      if (padrao.test(linha)) achados.push({ linha: i + 1, tipo });
    }
    for (const m of linha.matchAll(JWT)) {
      let payload = null;
      try {
        payload = JSON.parse(Buffer.from(m[0].split(".")[1], "base64url")
          .toString("utf8"));
      } catch { /* JWT ilegivel: nao e chave conhecida */ }
      // Chave real do Supabase carrega exp/ref; fixture de teste com
      // so {role} nao e credencial. Anon e publica por desenho.
      if (payload?.role && payload.role !== "anon" &&
          (payload.exp || payload.ref)) {
        achados.push({ linha: i + 1, tipo: `jwt role=${payload.role}` });
      }
    }
  });
  return achados;
}

export function varrer(raiz) {
  const arquivos = execFileSync("git", ["-C", raiz, "ls-files", "-z"],
    { encoding: "utf8" }).split("\0").filter(Boolean)
    .filter((f) => f !== "package-lock.json");
  const achados = [];
  for (const arquivo of arquivos) {
    let texto;
    try { texto = readFileSync(join(raiz, arquivo), "utf8"); }
    catch { continue; }
    if (texto.includes("\0")) continue; // binario
    for (const a of achadosNoTexto(texto)) {
      achados.push({ arquivo, ...a });
    }
  }
  return achados;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const raiz = process.argv[2] || process.cwd();
  const achados = varrer(raiz);
  if (achados.length) {
    for (const a of achados) {
      console.error(`SEGREDO? ${a.arquivo}:${a.linha} (${a.tipo})`);
    }
    console.error("Varredura de segredo reprovou: remova a credencial " +
      "do arquivo rastreado (valor nao impresso de proposito).");
    process.exit(1);
  }
  console.log("Varredura de segredo ok: nenhum padrao de credencial " +
    "em arquivo rastreado (JWT anon publico permitido).");
}
