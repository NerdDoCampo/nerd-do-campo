// v1.92: contrato tela x banco endurecido (parte B).
//
// O que valida, contra o schema ORDENADO de docs/banco (snapshot de
// producao v1.74 + deltas na mesma ordem do ensaio SQL do CI,
// scripts/ensaiar-sql.sh; seed nao muda estrutura e fica fora):
//   - tabela/view/RPC citada existe na definicao final da cadeia;
//   - colunas de select (incl. embeds aninhados e a relacao FK do
//     embed), filtros (incl. or=/and= e filtro em embed), order,
//     on_conflict e columns;
//   - chaves de insert/update (api.post/patch, sb/fetch POST/PATCH
//     com JSON.stringify), resolvendo `const body = {...}` local e
//     `.map(x => ({...}))` em lote;
//   - argumentos de RPC (desconhecido, obrigatorio ausente; default
//     dispensa), inclusive via rpc()/rpcTransacional()/fetch direto.
//
// Fail-closed: forma de DDL, parametro, operador ou chamada dinamica
// que o parser nao conhece QUEBRA o CI. Dinamico legitimo (fragmento
// de query montado em variavel, chave computada, corpo vindo de
// parametro) so passa pela ALLOWLIST_DINAMICOS abaixo, com contagem
// exata por arquivo/tipo/trecho: dinamico novo, a mais ou a menos
// (allowlist velha) tambem quebra. Alguns dinamicos sao ainda
// resolvidos e validados de verdade em validarDinamicosResolvidos.
//
// v1.97 (C5): Edge Functions (supabase/functions/*/index.ts) entram no
// contrato: cadeias supabase-js .from()/.rpc() (tabela, select, filtros,
// chaves de insert/update/upsert, args de RPC) e fetch REST. Jsonb
// parcial: chaves literais de p_dados/p_linhas conferidas contra as
// chaves que o corpo SQL da funcao le (->/->>/? 'chave'); chave que a
// funcao le por outro padrao nao entra (parcial de proposito).
//
// v1.115 (auditoria v1.112 cruzamento M5): furos declarados fechados
// no que da p/ provar sem banco vivo -- buckets literais e props
// bucket="..." contra os buckets da cadeia; endpoints auth/v1 contra
// lista fechada; functions/v1 contra as Edge versionadas; jsonb de
// funcao sem chaves extraidas vira erro contado (allowlist exata),
// nao silencio; tipos de valores LITERAIS em escrita nas tabelas
// criticas (financeiro/mensalidade/caixa) contra o tipo da coluna.
// Limites conhecidos (nao valida): payload completo de Auth (so o
// endpoint), valores dinamicos (so literais), tipos fora das tabelas
// criticas,
// grants/RLS (cobertos pelo ensaio SQL), DDL dentro de string de
// `execute format(...)` e nomes citados com maiuscula no SQL.
//
// Testes: scripts/validar-contrato.test.mjs (node --test), rodados
// no CI junto deste validador.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Cadeia ordenada: FONTE UNICA docs/banco/cadeia.json (v1.113, A1 da
// auditoria v1.112: as 3 copias divergiram e o delta v1.112 nunca foi
// executado no ensaio). Ensaio e conferencia banco-vivo leem o mesmo
// arquivo; delta novo entra la, nao aqui.
const _cadeiaJson = JSON.parse(readFileSync(
  new URL("../docs/banco/cadeia.json", import.meta.url), "utf8"));
export const CADEIA_BANCO = _cadeiaJson.cadeia;
// Arquivos de docs/banco fora da cadeia, contados: delta novo fora
// da cadeia quebra o CI ate entrar no cadeia.json (na ordem certa).
export const FORA_DA_CADEIA = _cadeiaJson.fora_da_cadeia;

// Dinamicos legitimos, contados. quantidade = ocorrencias exatas.
// tipo: encaminhamento (helper repassa caminho/corpo), estrutural
// (interpolacao em posicao de coluna/fragmento do caminho),
// corpo-dinamico, chave-dinamica, spread.
const din = (arquivo, tipo, trecho, quantidade, motivo) =>
  ({ arquivo, tipo, trecho, quantidade, motivo });
export const ALLOWLIST_DINAMICOS = [
  // Helpers que repassam caminho/corpo: o literal e validado no chamador.
  din("src/App.jsx", "encaminhamento", "path", 1, "sb() monta /rest/v1/${path}"),
  din("src/App.jsx", "encaminhamento", "sb(caminhoPagina(path, offset, pagina))", 1, "paginacao do sb()"),
  din("src/App.jsx", "encaminhamento", "rpc/${nome}", 1, "sbRpc contato; chamadores literais validados como rpc (v1.105)"),
  din("src/Conheca.jsx", "encaminhamento", "path", 1, "sb() monta /rest/v1/${path}"),
  din("src/Confirmar.jsx", "encaminhamento", "rpc/${fn}", 1, "helper rpc(); nomes literais validados"),
  din("src/Craque.jsx", "encaminhamento", "rpc/${fn}", 1, "helper rpc(); nomes literais validados"),
  din("src/Super.jsx", "encaminhamento", "fetchComTimeoutECorpo(url)", 1, "fetchSuperECorpo repassa url literal do chamador (v1.108)"),
  din("src/Super.jsx", "encaminhamento", "path", 1, "sb() monta /rest/v1/${path}"),
  din("src/Super.jsx", "encaminhamento", "sb(caminhoPagina(p, offset, pagina))", 1, "paginacao do api.getAll"),
  din("src/Super.jsx", "encaminhamento", "sb(caminhoPagina(path, offset, pagina))", 1, "paginacao do sb()"),
  din("src/Super.jsx", "encaminhamento", "sb(p)", 3, "api.get/post e _escrita repassam p"),
  din("src/Super.jsx", "encaminhamento", "sb(path)", 1, "retry de sessao do sb()"),
  din("src/admin/compartilhado.jsx", "encaminhamento", "fetch(url)", 2, "fetchComTimeout/ECorpo repassam url literal do chamador (v1.106)"),
  din("src/admin/compartilhado.jsx", "encaminhamento", "path", 1, "sb() monta /rest/v1/${path}"),
  din("src/admin/compartilhado.jsx", "encaminhamento", "rpc/${nome}", 1, "rpcTransacional; nomes literais validados"),
  din("src/admin/compartilhado.jsx", "encaminhamento", "sb(caminhoPagina(path, offset, pagina))", 2, "paginacao do sb()/api.getAll"),
  din("src/admin/compartilhado.jsx", "encaminhamento", "sb(path)", 4, "retry/_escrita/api.get/api.post repassam path"),
  din("src/regras.js", "encaminhamento", "fetch(url)", 2, "fetchComTimeout/ECorpo repassam url literal do chamador (v1.106)"),
  // Fragmentos estruturais resolvidos e validados em validarDinamicosResolvidos.
  din("src/Super.jsx", "estrutural", "cidadeEmbed", 2, "embed cidade validado nos extras (lista + CSV)"),
  din("src/Super.jsx", "estrutural", "idsFiltroQ", 2, "ids do filtro nivel/risco no servidor (v1.120), fragmento validado nos extras"),
  din("src/Super.jsx", "estrutural", "selectTimesSuper", 2, "select da lista/CSV do Super, colunas validadas nos extras"),
  din("src/Super.jsx", "estrutural", "filtroNomeMensQ", 1, "fragmento validado nos extras"),
  din("src/Super.jsx", "estrutural", "filtroNomeQ", 2, "fragmento validado nos extras"),
  din("src/Super.jsx", "estrutural", "filtroStatusQ", 2, "fragmento validado nos extras"),
  din("src/Super.jsx", "estrutural", "filtroUfQ", 2, "filtro em embed validado nos extras"),
  din("src/Super.jsx", "estrutural", "idsDoAdminQ", 1, "fragmento validado nos extras"),
  din("src/Super.jsx", "estrutural", "idsPorTelQ", 1, "fragmento validado nos extras"),
  din("src/Super.jsx", "estrutural", "ordemCampo", 2, "campos literais validados nos extras"),
  din("src/Super.jsx", "estrutural", "ordemDir", 2, "asc/desc do alternarOrdem"),
  din("src/admin/cadastros.jsx", "estrutural", "tabela", 1, "excluirCadastro; pares literais validados nos extras"),
  din("src/admin/cadastros.jsx", "estrutural", "idCol", 1, "excluirCadastro; pares literais validados nos extras"),
  din("src/admin/compartilhado.jsx", "estrutural", "coluna", 2, "sincronizarMovimentoUnico; chamador literal validado nos extras"),
  din("src/admin/compartilhado.jsx", "corpo-dinamico", "body", 3, "sincronizarMovimentoUnico; corpo do chamador validado nos extras"),
  din("src/admin/encontros.jsx", "chave-dinamica", "campo", 1, "atualizarCampo; campos literais validados nos extras"),
  din("src/admin/eventos.jsx", "chave-dinamica", "campo", 1, "atualizarCampo; campos literais validados nos extras"),
  din("src/admin/jogos.jsx", "chave-dinamica", "field", 2, "ToggleCell/NumCell; field literais validados nos extras"),
  din("src/admin/jogos.jsx", "estrutural", "tabela", 3, "partida|encontro validados nos extras"),
  din("src/admin/jogos.jsx", "estrutural", "idCol", 3, "id_partida|id_encontro validados nos extras"),
  din("src/admin/mensalidades.jsx", "corpo-dinamico", "body", 3, "salvarMensalidadeComCaixa; corpo dos chamadores validado nos extras"),
];

// ---------------------------------------------------------------- SQL
const MARCA_INI = "\u0002"; // inicio de corpo $$...$$
const MARCA_FIM = "\u0003";

// Apaga comentarios e strings (vira ''), mantem o corpo $$...$$ entre
// marcas para o parser enxergar DDL guardado em do $$ ... $$ (ex. FK
// criada so se nao existir), sem confundir com corpo de funcao.
export function limparSql(texto) {
  let out = "";
  let i = 0;
  const pilhaDollar = [];
  while (i < texto.length) {
    const c = texto[i], c2 = texto[i + 1] || "";
    if (c === "-" && c2 === "-") {
      while (i < texto.length && texto[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && c2 === "*") {
      i += 2;
      while (i < texto.length && !(texto[i] === "*" && texto[i + 1] === "/")) {
        if (texto[i] === "\n") out += "\n";
        i++;
      }
      i += 2;
      continue;
    }
    if (c === "'") {
      const ehE = /[eE]$/.test(out) && !/[a-zA-Z0-9_$][eE]$/.test(out);
      out += "''";
      i++;
      while (i < texto.length) {
        if (ehE && texto[i] === "\\") { i += 2; continue; }
        if (texto[i] === "'") {
          if (texto[i + 1] === "'") { i += 2; continue; }
          i++;
          break;
        }
        if (texto[i] === "\n") out += "\n";
        i++;
      }
      continue;
    }
    if (c === "$") {
      const m = /^\$[a-zA-Z_][a-zA-Z0-9_]*\$|^\$\$/.exec(texto.slice(i, i + 40));
      if (m) {
        const tag = m[0];
        if (pilhaDollar[pilhaDollar.length - 1] === tag) {
          pilhaDollar.pop();
          out += MARCA_FIM;
        } else {
          pilhaDollar.push(tag);
          out += MARCA_INI;
        }
        i += tag.length;
        continue;
      }
    }
    out += c;
    i++;
  }
  return out;
}

// Divide em statements por ';' fora de parenteses e de corpo $$.
function dividirStatements(sql) {
  const partes = [];
  let atual = "", prof = 0, dollar = 0;
  for (const c of sql) {
    if (c === MARCA_INI) dollar++;
    if (c === MARCA_FIM) dollar--;
    if (dollar === 0) {
      if (c === "(") prof++;
      if (c === ")") prof--;
      if (c === ";" && prof === 0) { partes.push(atual); atual = ""; continue; }
    }
    atual += c;
  }
  if (atual.trim()) partes.push(atual);
  return partes;
}

// Divide por separador no nivel zero de parenteses/colchetes.
function dividirTopo(s, sep = ",") {
  const partes = [];
  let atual = "", prof = 0;
  for (const c of s) {
    if (c === "(" || c === "[") prof++;
    if (c === ")" || c === "]") prof--;
    if (c === sep && prof === 0) { partes.push(atual); atual = ""; continue; }
    atual += c;
  }
  partes.push(atual);
  return partes;
}

// Conteudo do primeiro (...) balanceado a partir de `desde`.
function grupoParenteses(s, desde = 0) {
  const ini = s.indexOf("(", desde);
  if (ini < 0) return null;
  let prof = 0;
  for (let i = ini; i < s.length; i++) {
    if (s[i] === "(") prof++;
    if (s[i] === ")" && --prof === 0)
      return { conteudo: s.slice(ini + 1, i), ini, fim: i };
  }
  return null;
}

const NOME_SQL = String.raw`(?:"([^"]+)"|([a-z_][a-z0-9_$]*))`;
const nomeDe = (m, base) => (m[base] || m[base + 1] || "").toLowerCase();
// Nome qualificado opcional public.; devolve {schema, nome, resto}.
function lerNomeQualificado(s) {
  const m = new RegExp(String.raw`^\s*(?:${NOME_SQL}\s*\.\s*)?${NOME_SQL}`).exec(s);
  if (!m) return null;
  const temSchema = m[1] !== undefined || m[2] !== undefined;
  return {
    schema: temSchema ? nomeDe(m, 1) : "public",
    nome: nomeDe(m, temSchema ? 3 : 1),
    resto: s.slice(m[0].length),
  };
}

const TIPOS_SQL = new Set([
  "integer", "int", "int2", "int4", "int8", "bigint", "smallint",
  "text", "varchar", "char", "bpchar", "character", "boolean", "bool",
  "numeric", "decimal", "real", "double", "float4", "float8", "money",
  "date", "time", "timestamp", "timestamptz", "interval", "uuid",
  "json", "jsonb", "bytea", "inet", "cidr", "macaddr", "oid", "name",
  "serial", "bigserial", "smallserial", "void", "record", "trigger",
  "anyelement", "anyarray", "anynonarray",
]);

// Argumentos de CREATE FUNCTION: [{nome, padrao, modo}] + tipos (identidade).
function lerArgumentosFuncao(conteudo) {
  const args = [], tipos = [];
  if (!conteudo.trim()) return { args, tipos };
  for (const bruto of dividirTopo(conteudo)) {
    let item = bruto.trim();
    if (!item) continue;
    let corte = -1, prof = 0;
    for (let i = 0; i < item.length; i++) {
      if (item[i] === "(") prof++;
      if (item[i] === ")") prof--;
      if (prof === 0 && (item.startsWith(" default ", i) ||
          item.startsWith(":=", i) || item.startsWith(" = ", i))) { corte = i; break; }
    }
    const padrao = corte >= 0;
    if (padrao) item = item.slice(0, corte).trim();
    let modo = "in";
    const mm = /^(inout|in|out|variadic)\s+/.exec(item);
    if (mm) { modo = mm[1]; item = item.slice(mm[0].length).trim(); }
    const tokens = item.split(/\s+/);
    const primeiro = tokens[0].replace(/\(.*$/, "").replace(/\[\]$/, "");
    let nome = null, tipo = item;
    if (tokens.length > 1 && !TIPOS_SQL.has(primeiro) &&
        !/^(timestamp|time|character|double|bit|interval)\b/.test(item)) {
      nome = tokens[0].replace(/^"|"$/g, "");
      tipo = tokens.slice(1).join(" ");
    }
    tipo = tipo.replace(/\s+/g, " ").trim();
    if (modo !== "out") { tipos.push(tipo); args.push({ nome, padrao, modo }); }
  }
  return { args, tipos };
}

// Colunas da lista SELECT de uma view (query ja sem strings).
function colunasDaView(query, schema, erros, onde) {
  const q = query.trim();
  const posicoes = [];
  let prof = 0;
  for (let i = 0; i < q.length; i++) {
    if (q[i] === "(") prof++;
    else if (q[i] === ")") prof--;
    else if (prof === 0 && /[a-z_]/.test(q[i])) {
      const mm = /^(select|from|union|intersect|except)\b/.exec(q.slice(i, i + 12));
      if (mm) { posicoes.push({ palavra: mm[1], i }); i += mm[1].length - 1; }
    }
  }
  const sel = posicoes.find((p) => p.palavra === "select");
  if (!sel) { erros.push(`${onde}: view sem SELECT de nivel zero reconhecivel`); return null; }
  const depois = posicoes.filter((p) => p.i > sel.i);
  const fim = depois.find((p) => ["from", "union", "intersect", "except"].includes(p.palavra));
  let lista = q.slice(sel.i + "select".length, fim ? fim.i : q.length).trim();
  lista = lista.replace(/^distinct\s+(on\s*\([^)]*\)\s*)?/, "").replace(/^all\s+/, "");
  const itens = dividirTopo(lista).map((x) => x.trim()).filter(Boolean);
  // relacoes do FROM/JOIN p/ expandir * e alias.*
  const aliasRel = new Map();
  const from = depois.find((p) => p.palavra === "from");
  if (from) {
    const trecho = q.slice(from.i);
    const reRel = new RegExp(
      String.raw`\b(?:from|join)\s+(?:only\s+)?(?:${NOME_SQL}\s*\.\s*)?${NOME_SQL}(?:\s+(?:as\s+)?([a-z_][a-z0-9_]*))?`, "g");
    let rm;
    while ((rm = reRel.exec(trecho))) {
      const temSchema = rm[1] !== undefined || rm[2] !== undefined;
      const rel = nomeDe(rm, temSchema ? 3 : 1);
      const alias = rm[5] && !["where", "join", "left", "right", "inner",
        "outer", "cross", "on", "group", "order", "limit", "union"].includes(rm[5])
        ? rm[5] : rel;
      aliasRel.set(alias, rel);
      if (!aliasRel.has(rel)) aliasRel.set(rel, rel);
    }
  }
  const colunas = [];
  for (const item of itens) {
    if (item === "*" || /^[a-z_][a-z0-9_]*\.\*$/.test(item)) {
      const alias = item === "*" ? null : item.slice(0, -2);
      const rels = alias ? [aliasRel.get(alias)] : [...new Set(aliasRel.values())];
      if (!rels.length || rels.some((r) => !r || !schema.relacoes.has(r))) {
        erros.push(`${onde}: view com '${item}' sem relacao conhecida no FROM (fail-closed)`);
        return null;
      }
      for (const r of rels) colunas.push(...schema.relacoes.get(r).colunas);
      continue;
    }
    const comAs = new RegExp(String.raw`\bas\s+${NOME_SQL}\s*$`).exec(item);
    if (comAs) { colunas.push(nomeDe(comAs, 1)); continue; }
    const simples = /^(?:[a-z_][a-z0-9_]*\.)?"?([a-z_][a-z0-9_]*)"?(\s*::\s*[a-z_][a-z0-9_ ]*(\([^)]*\))?(\[\])?)?$/.exec(item);
    if (simples) { colunas.push(simples[1]); continue; }
    erros.push(`${onde}: coluna de view sem alias reconhecivel: '${item.slice(0, 60)}' (fail-closed)`);
    return null;
  }
  return colunas;
}

// Statements que nao mudam o contrato de colunas/args (fail-closed:
// cabeca de statement fora desta lista e dos DDL tratados = erro).
const SQL_IGNORADO = [
  /^begin\b/, /^commit\b/, /^rollback\b/, /^set\b/, /^reset\b/,
  /^grant\b/, /^revoke\b/, /^comment on\b/, /^create extension\b/,
  /^create (unique )?index\b/, /^drop index\b/,
  /^create sequence\b/, /^alter sequence\b/, /^drop sequence\b/,
  /^create trigger\b/, /^drop trigger\b/, /^create policy\b/,
  /^drop policy\b/, /^alter policy\b/, /^create type\b/,
  /^alter type\b/, /^drop type\b/, /^create domain\b/,
  /^alter domain\b/, /^drop domain\b/, /^create schema\b/,
  /^alter default privileges\b/, /^insert into\b/, /^update\b/,
  /^delete from\b/, /^select\b/, /^with\b/, /^values\b/,
  /^create publication\b/, /^alter publication\b/,
  /^create cast\b/, /^create operator\b/, /^create aggregate\b/,
  /^alter owner\b/, /^vacuum\b/, /^analyze\b/, /^refresh\b/,
  // v1.112: opcao de view (security_invoker) nao muda colunas
  /^alter view\b[^;]*\bset\s*\(\s*security_(invoker|barrier)\b/,
  // v1.128 (banco B2): volatilidade de funcao nao muda assinatura
  /^alter function\b[^;]*\b(volatile|stable|immutable)\s*$/,
];
// create materialized view fora da lista de proposito: fail-closed

function registrarFk(schema, de, coluna, para, colunaPara, constraint) {
  schema.fks.push({ de, coluna, para, colunaPara, constraint: constraint || null });
}

// Extrai FKs de um item de CREATE TABLE / acao ADD CONSTRAINT.
function extrairFks(schema, tabela, texto, constraint) {
  const reFk = new RegExp(
    String.raw`foreign key\s*\(([^)]*)\)\s*references\s+(?:${NOME_SQL}\s*\.\s*)?${NOME_SQL}\s*(?:\(([^)]*)\))?`, "g");
  let m, achou = false;
  while ((m = reFk.exec(texto))) {
    achou = true;
    const para = nomeDe(m, 4); // grupos 2/3 = schema opcional, 4/5 = destino
    const colsDe = m[1].split(",").map((x) => x.trim().replace(/"/g, ""));
    const colsPara = (m[6] || "").split(",").map((x) => x.trim().replace(/"/g, ""));
    colsDe.forEach((c, idx) =>
      registrarFk(schema, tabela, c, para, colsPara[idx] || colsPara[0] || null, constraint));
  }
  return achou;
}

function processarCreateTable(schema, erros, onde, resto, seNaoExiste) {
  const alvo = lerNomeQualificado(resto);
  if (!alvo) { erros.push(`${onde}: create table sem nome reconhecivel`); return; }
  if (alvo.schema !== "public") return;
  const grupo = grupoParenteses(alvo.resto);
  if (!grupo) { erros.push(`${onde}: create table ${alvo.nome} sem lista de colunas`); return; }
  if (schema.relacoes.has(alvo.nome)) {
    if (seNaoExiste) return; // idempotente: mantem a definicao vigente
    erros.push(`${onde}: create table ${alvo.nome} duplicada sem if not exists`);
    return;
  }
  const colunas = [];
  let tiposColuna = null;
  for (const bruto of dividirTopo(grupo.conteudo)) {
    const item = bruto.trim();
    if (!item) continue;
    if (/^(constraint|primary key|foreign key|unique|check|exclude)\b/.test(item)) {
      const mc = new RegExp(String.raw`^constraint\s+${NOME_SQL}`).exec(item);
      extrairFks(schema, alvo.nome, item, mc ? nomeDe(mc, 1) : null);
      continue;
    }
    if (/^like\b/.test(item)) {
      erros.push(`${onde}: create table ${alvo.nome} com LIKE nao suportado (fail-closed)`);
      continue;
    }
    const mc = new RegExp(String.raw`^${NOME_SQL}`).exec(item);
    if (!mc) { erros.push(`${onde}: coluna irreconhecivel em ${alvo.nome}: '${item.slice(0, 50)}'`); continue; }
    const coluna = nomeDe(mc, 1);
    colunas.push(coluna);
    // v1.115 (M5): tipo da coluna p/ conferir literal em tabela critica
    const restoCol = item.slice(mc[0].length).trim();
    const mTipo = /^(character varying|timestamp with time zone|timestamp without time zone|time with time zone|double precision|[a-z_][a-z0-9_]*)/.exec(restoCol);
    if (mTipo) (tiposColuna ||= {})[coluna] = mTipo[1];
    const mref = new RegExp(
      String.raw`\breferences\s+(?:${NOME_SQL}\s*\.\s*)?${NOME_SQL}\s*(?:\(([^)]*)\))?`).exec(item);
    if (mref) {
      registrarFk(schema, alvo.nome, coluna, nomeDe(mref, 3),
        (mref[5] || "").trim().replace(/"/g, "") || null, null);
    }
  }
  schema.relacoes.set(alvo.nome, { tipo: "tabela", colunas: new Set(colunas), tipos: tiposColuna || {} });
}

function processarCreateView(schema, erros, onde, resto, orReplace) {
  const alvo = lerNomeQualificado(resto);
  if (!alvo) { erros.push(`${onde}: create view sem nome reconhecivel`); return; }
  if (alvo.schema !== "public") return;
  let resto2 = alvo.resto.trim();
  let colunasExplicitas = null;
  if (resto2.startsWith("(")) {
    const g = grupoParenteses(resto2);
    colunasExplicitas = dividirTopo(g.conteudo)
      .map((x) => x.trim().replace(/"/g, "")).filter(Boolean);
    resto2 = resto2.slice(g.fim + 1).trim();
  }
  resto2 = resto2.replace(/^with\s*\([^)]*\)\s*/, "");
  const mAs = /^as\s+/.exec(resto2);
  if (!mAs) { erros.push(`${onde}: create view ${alvo.nome} sem AS reconhecivel`); return; }
  if (schema.relacoes.has(alvo.nome) && !orReplace) {
    erros.push(`${onde}: create view ${alvo.nome} duplicada sem or replace`);
    return;
  }
  const colunas = colunasExplicitas ||
    colunasDaView(resto2.slice(mAs[0].length), schema, erros, `${onde} view ${alvo.nome}`);
  if (!colunas) return;
  schema.relacoes.set(alvo.nome, { tipo: "view", colunas: new Set(colunas) });
}

function processarCreateFunction(schema, erros, onde, resto, orReplace) {
  const alvo = lerNomeQualificado(resto);
  if (!alvo) { erros.push(`${onde}: create function sem nome reconhecivel`); return; }
  if (alvo.schema !== "public") return;
  const grupo = grupoParenteses(alvo.resto);
  if (!grupo) { erros.push(`${onde}: create function ${alvo.nome} sem argumentos`); return; }
  const { args, tipos } = lerArgumentosFuncao(grupo.conteudo);
  const lista = schema.funcoes.get(alvo.nome) || [];
  const idx = lista.findIndex((f) => f.tipos.join("|") === tipos.join("|"));
  if (idx >= 0 && !orReplace) {
    erros.push(`${onde}: create function ${alvo.nome}(${tipos.join(",")}) duplicada sem or replace`);
    return;
  }
  if (idx >= 0) lista[idx] = { args, tipos };
  else lista.push({ args, tipos });
  schema.funcoes.set(alvo.nome, lista);
}

const ALTER_IGNORADO = [
  /^alter column\b/, /^enable row level security\b/,
  /^disable row level security\b/, /^force row level security\b/,
  /^no force row level security\b/, /^enable trigger\b/,
  /^disable trigger\b/, /^enable rule\b/, /^disable rule\b/,
  /^validate constraint\b/, /^owner to\b/, /^set schema\b/,
  /^alter constraint\b/, /^cluster on\b/, /^set without cluster\b/,
  /^set tablespace\b/, /^replica identity\b/, /^set \(/,
  /^reset \(/, /^add primary key\b/, /^add unique\b/, /^add check\b/,
  /^add exclude\b/,
];

function processarAlterTable(schema, erros, onde, resto, seExiste) {
  const alvo = lerNomeQualificado(resto.replace(/^only\s+/, ""));
  if (!alvo) { erros.push(`${onde}: alter table sem nome reconhecivel`); return; }
  if (alvo.schema !== "public") return;
  const rel = schema.relacoes.get(alvo.nome);
  if (!rel) {
    if (!seExiste) erros.push(`${onde}: alter table ${alvo.nome} inexistente na cadeia ate aqui`);
    return;
  }
  for (const bruto of dividirTopo(alvo.resto)) {
    const acao = bruto.trim();
    if (!acao) continue;
    let m;
    if ((m = new RegExp(String.raw`^add column (if not exists )?${NOME_SQL}`).exec(acao))) {
      const coluna = nomeDe(m, 2);
      if (rel.colunas.has(coluna) && !m[1])
        erros.push(`${onde}: add column ${alvo.nome}.${coluna} duplicada sem if not exists`);
        rel.colunas.add(coluna);
        const restoAdd = acao.slice(m[0].length).trim();
        const mTipoAdd = /^(character varying|timestamp with time zone|timestamp without time zone|time with time zone|double precision|[a-z_][a-z0-9_]*)/.exec(restoAdd);
        if (mTipoAdd) (rel.tipos ||= {})[coluna] = mTipoAdd[1];
      const mref = new RegExp(
        String.raw`\breferences\s+(?:${NOME_SQL}\s*\.\s*)?${NOME_SQL}\s*(?:\(([^)]*)\))?`).exec(acao);
      if (mref) {
        registrarFk(schema, alvo.nome, coluna, nomeDe(mref, 3),
          (mref[5] || "").trim().replace(/"/g, "") || null, null);
      }
    } else if ((m = new RegExp(String.raw`^drop column (if exists )?${NOME_SQL}`).exec(acao))) {
      const coluna = nomeDe(m, 2);
      if (!rel.colunas.has(coluna) && !m[1])
        erros.push(`${onde}: drop column ${alvo.nome}.${coluna} inexistente`);
      rel.colunas.delete(coluna);
      schema.fks = schema.fks.filter(
        (f) => !(f.de === alvo.nome && f.coluna === coluna));
    } else if ((m = new RegExp(
        String.raw`^rename (?:column )?${NOME_SQL} to ${NOME_SQL}`).exec(acao))) {
      const de = nomeDe(m, 1), para = nomeDe(m, 3);
      if (!rel.colunas.has(de)) {
        erros.push(`${onde}: rename column ${alvo.nome}.${de} inexistente`);
      } else {
        rel.colunas.delete(de); rel.colunas.add(para);
        for (const f of schema.fks) {
          if (f.de === alvo.nome && f.coluna === de) f.coluna = para;
          if (f.para === alvo.nome && f.colunaPara === de) f.colunaPara = para;
        }
      }
    } else if ((m = new RegExp(String.raw`^rename to ${NOME_SQL}`).exec(acao))) {
      const novo = nomeDe(m, 1);
      schema.relacoes.delete(alvo.nome);
      schema.relacoes.set(novo, rel);
      for (const f of schema.fks) {
        if (f.de === alvo.nome) f.de = novo;
        if (f.para === alvo.nome) f.para = novo;
      }
      alvo.nome = novo;
    } else if ((m = new RegExp(
        String.raw`^add constraint ${NOME_SQL}\s+(.*)$`, "s").exec(acao))) {
      extrairFks(schema, alvo.nome, m[3], nomeDe(m, 1));
    } else if ((m = new RegExp(
        String.raw`^drop constraint (if exists )?${NOME_SQL}`).exec(acao))) {
      const nome = nomeDe(m, 2);
      schema.fks = schema.fks.filter((f) => f.constraint !== nome);
    } else if (ALTER_IGNORADO.some((re) => re.test(acao))) {
      // sem efeito no contrato de colunas
    } else {
      erros.push(`${onde}: alter table ${alvo.nome} acao nao reconhecida: '${acao.slice(0, 60)}' (fail-closed)`);
    }
  }
}

function processarDrop(schema, erros, onde, stmt) {
  let m;
  if ((m = /^drop (table|view) (if exists )?(.+)$/s.exec(stmt))) {
    for (const parte of dividirTopo(m[3].replace(/\s+(cascade|restrict)\s*$/, ""))) {
      const alvo = lerNomeQualificado(parte.trim());
      if (!alvo || alvo.schema !== "public") continue;
      if (!schema.relacoes.has(alvo.nome) && !m[2])
        erros.push(`${onde}: drop ${m[1]} ${alvo.nome} inexistente`);
      schema.relacoes.delete(alvo.nome);
      schema.fks = schema.fks.filter((f) => f.de !== alvo.nome && f.para !== alvo.nome);
    }
    return true;
  }
  if ((m = /^drop function (if exists )?(.+)$/s.exec(stmt))) {
    for (const parte of dividirTopo(m[2].replace(/\s+(cascade|restrict)\s*$/, ""))) {
      const alvo = lerNomeQualificado(parte.trim());
      if (!alvo || alvo.schema !== "public") continue;
      const grupo = grupoParenteses(alvo.resto);
      const lista = schema.funcoes.get(alvo.nome) || [];
      if (!grupo) {
        if (!m[1]) erros.push(`${onde}: drop function ${alvo.nome} sem assinatura`);
        continue;
      }
      const tipos = dividirTopo(grupo.conteudo).map((x) => x.trim()).filter(Boolean);
      const idx = lista.findIndex((f) => f.tipos.length === tipos.length &&
        f.tipos.every((t, i) => t === tipos[i] || tipos[i] === ""));
      if (idx < 0) {
        if (!m[1]) erros.push(`${onde}: drop function ${alvo.nome}(${tipos.join(",")}) inexistente`);
      } else lista.splice(idx, 1);
      if (!lista.length) schema.funcoes.delete(alvo.nome);
      else schema.funcoes.set(alvo.nome, lista);
    }
    return true;
  }
  return false;
}

function processarStatement(schema, erros, onde, bruto) {
  const stmt = bruto.replaceAll(MARCA_INI, " ").replaceAll(MARCA_FIM, " ")
    .trim().replace(/\s+/g, " ").toLowerCase();
  if (!stmt) return;
  let m;
  if ((m = /^create table (if not exists )?(.+)$/s.exec(stmt)))
    return processarCreateTable(schema, erros, onde, m[2], !!m[1]);
  if ((m = /^create (or replace )?view (.+)$/s.exec(stmt)))
    return processarCreateView(schema, erros, onde, m[2], !!m[1]);
  if ((m = /^create (or replace )?function (.+)$/s.exec(stmt)))
    return processarCreateFunction(schema, erros, onde, m[2], !!m[1]);
  if ((m = /^alter table (if exists )?(.+)$/s.exec(stmt)))
    return processarAlterTable(schema, erros, onde, m[2], !!m[1]);
  if (/^drop (table|view|function)\b/.test(stmt))
    return processarDrop(schema, erros, onde, stmt);
  if ((m = new RegExp(String.raw`^alter (view|function) (?:if exists )?(.+?) rename to ${NOME_SQL}$`).exec(stmt))) {
    const alvo = lerNomeQualificado(m[2]);
    if (alvo && alvo.schema === "public") {
      const novo = nomeDe(m, 3);
      if (m[1] === "view" && schema.relacoes.has(alvo.nome)) {
        schema.relacoes.set(novo, schema.relacoes.get(alvo.nome));
        schema.relacoes.delete(alvo.nome);
      }
      if (m[1] === "function" && schema.funcoes.has(alvo.nome)) {
        schema.funcoes.set(novo, schema.funcoes.get(alvo.nome));
        schema.funcoes.delete(alvo.nome);
      }
    }
    return;
  }
  if (SQL_IGNORADO.some((re) => re.test(stmt))) return;
  erros.push(`${onde}: statement SQL nao reconhecido: '${stmt.slice(0, 70)}' (fail-closed)`);
}

// Monta o schema final aplicando os arquivos NA ORDEM dada.
// arquivos: [{nome, texto}] -> {relacoes, funcoes, fks, erros}
export function montarSchema(arquivos) {
  const schema = { relacoes: new Map(), funcoes: new Map(), fks: [], jsonbChaves: new Map(), buckets: new Set() };
  const erros = [];
  for (const { nome, texto } of arquivos) {
    // v1.97: chaves jsonb lidas no corpo de cada funcao (texto bruto,
    // antes de limparSql apagar as strings). Or replace sobrescreve.
    const reFn = /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi;
    let mFn;
    while ((mFn = reFn.exec(texto))) {
      const resto = texto.slice(mFn.index, mFn.index + 200000);
      const mAbre = /\$(\w*)\$/.exec(resto);
      if (!mAbre) continue;
      const fecha = resto.indexOf(mAbre[0], mAbre.index + mAbre[0].length);
      if (fecha < 0) continue;
      const corpoSql = resto.slice(mAbre.index + mAbre[0].length, fecha);
      const chaves = new Set();
      for (const m of corpoSql.matchAll(/(?:->>?|\?)\s*'([a-z_][a-z0-9_]*)'/g))
        chaves.add(m[1]);
      schema.jsonbChaves.set(mFn[1].toLowerCase(), chaves);
    }
    // v1.115 (M5): buckets declarados na cadeia (insert storage.buckets)
    for (const m of texto.matchAll(/insert\s+into\s+storage\.buckets[^;]*?values\s*\(\s*'([a-z0-9_-]+)'/gi))
      schema.buckets.add(m[1]);
    const limpo = limparSql(texto);
    for (const stmtBruto of dividirStatements(limpo)) {
      const stmt = stmtBruto.trim();
      if (!stmt) continue;
      const mDo = new RegExp(
        String.raw`^do\s*${MARCA_INI}([\s\S]*)${MARCA_FIM}\s*(?:language\s+\w+)?$`, "i").exec(stmt);
      if (mDo) {
        // DDL guardado (if not exists (...) then alter/drop ... end if)
        for (const parte of mDo[1].split(";")) {
          const mm = /(alter table|drop table|drop view|drop function|create table|create or replace view|create view|create or replace function|create function)\b[\s\S]*$/i
            .exec(parte);
          if (mm) processarStatement(schema, erros, nome, mm[0]);
        }
        continue;
      }
      processarStatement(schema, erros, nome, stmt);
    }
  }
  return { ...schema, erros };
}

// ------------------------------------------------------------------ JS
const PLACEHOLDER = "\u0001";
const rePlaceholder = new RegExp(`${PLACEHOLDER}(\\d+)${PLACEHOLDER}`, "g");
const normalizarTrecho = (s) => String(s).replace(/\s+/g, " ").trim().slice(0, 90);

function pularEspacos(t, i) {
  for (;;) {
    while (i < t.length && /\s/.test(t[i])) i++;
    if (t.startsWith("//", i)) {
      while (i < t.length && t[i] !== "\n") i++;
      continue;
    }
    if (t.startsWith("/*", i)) {
      const fim = t.indexOf("*/", i + 2);
      i = fim < 0 ? t.length : fim + 2;
      continue;
    }
    return i;
  }
}

// String '...' ou "..." a partir de i. Devolve {valor, fim}.
function lerString(t, i) {
  const aspas = t[i];
  let valor = "";
  i++;
  while (i < t.length) {
    const c = t[i];
    if (c === "\\") { valor += t[i + 1] || ""; i += 2; continue; }
    if (c === aspas) return { valor, fim: i + 1 };
    if (c === "\n") break;
    valor += c;
    i++;
  }
  return { valor, fim: i };
}

// Fim de uma expressao: para em ',' ou fechamento no nivel zero.
function fimExpressao(t, i) {
  let prof = 0;
  let anterior = ""; // ultimo caractere significativo
  while (i < t.length) {
    const c = t[i];
    if (/\s/.test(c)) { i++; continue; }
    if (t.startsWith("//", i)) { while (i < t.length && t[i] !== "\n") i++; continue; }
    if (t.startsWith("/*", i)) {
      const fim = t.indexOf("*/", i + 2);
      i = fim < 0 ? t.length : fim + 2;
      continue;
    }
    if (c === "'" || c === '"') { i = lerString(t, i).fim; anterior = c; continue; }
    if (c === "`") { i = lerTemplate(t, i).fim; anterior = "`"; continue; }
    if (c === "/" && "(,=:[!&|?{};+-*%<>^~".includes(anterior || "(")) {
      // regex literal (heuristica pelo caractere anterior)
      i++;
      let classe = false;
      while (i < t.length && t[i] !== "\n") {
        if (t[i] === "\\") { i += 2; continue; }
        if (t[i] === "[") classe = true;
        if (t[i] === "]") classe = false;
        if (t[i] === "/" && !classe) { i++; break; }
        i++;
      }
      while (i < t.length && /[a-z]/i.test(t[i])) i++;
      anterior = "/";
      continue;
    }
    if (c === "(" || c === "[" || c === "{") prof++;
    else if (c === ")" || c === "]" || c === "}") {
      if (prof === 0) return i;
      prof--;
    } else if (c === "," && prof === 0) return i;
    else if (c === ";" && prof === 0) return i;
    anterior = c;
    i++;
  }
  return i;
}

// Template literal: partes + expressoes ${...}; reconstruido com
// placeholder \u0001N\u0001 no lugar de cada interpolacao.
function lerTemplate(t, i) {
  const partes = [], exprs = [];
  let atual = "";
  i++; // `
  while (i < t.length) {
    const c = t[i];
    if (c === "\\") { atual += t[i + 1] || ""; i += 2; continue; }
    if (c === "`") { i++; break; }
    if (c === "$" && t[i + 1] === "{") {
      partes.push(atual); atual = "";
      const ini = i + 2;
      let prof = 1;
      i = ini;
      while (i < t.length && prof > 0) {
        const ch = t[i];
        if (ch === "'" || ch === '"') { i = lerString(t, i).fim; continue; }
        if (ch === "`") { i = lerTemplate(t, i).fim; continue; }
        if (t.startsWith("//", i)) { while (i < t.length && t[i] !== "\n") i++; continue; }
        if (t.startsWith("/*", i)) {
          const fim = t.indexOf("*/", i + 2);
          i = fim < 0 ? t.length : fim + 2;
          continue;
        }
        if (ch === "{") prof++;
        else if (ch === "}") { prof--; if (prof === 0) break; }
        i++;
      }
      exprs.push(t.slice(ini, i));
      i++; // }
      continue;
    }
    atual += c;
    i++;
  }
  partes.push(atual);
  const reconstruido = partes
    .map((p, idx) => p + (idx < exprs.length ? `${PLACEHOLDER}${idx}${PLACEHOLDER}` : ""))
    .join("");
  return { partes, exprs, reconstruido, fim: i };
}

// Entradas de um objeto literal { ... } a partir da chave em i.
function analisarObjeto(t, i) {
  // acha o '}' que fecha o objeto
  let prof = 0, fim = i;
  for (; fim < t.length; fim++) {
    const c = t[fim];
    if (c === "'" || c === '"') { fim = lerString(t, fim).fim - 1; continue; }
    if (c === "`") { fim = lerTemplate(t, fim).fim - 1; continue; }
    if (t.startsWith("//", fim)) { while (fim < t.length && t[fim] !== "\n") fim++; continue; }
    if (t.startsWith("/*", fim)) {
      const f = t.indexOf("*/", fim + 2);
      fim = (f < 0 ? t.length : f + 2) - 1;
      continue;
    }
    if (c === "{" || c === "(" || c === "[") prof++;
    else if (c === "}" || c === ")" || c === "]") {
      prof--;
      if (prof === 0) break;
    }
  }
  const dentro = t.slice(i + 1, fim);
  const entradas = [];
  let pos = 0;
  for (const bruto of dividirTopoJs(dentro)) {
    const inicio = dentro.indexOf(bruto, pos);
    pos = inicio + bruto.length;
    let item = bruto.trim();
    while (item.startsWith("//") || item.startsWith("/*")) {
      item = item.startsWith("//")
        ? item.slice(item.indexOf("\n") + 1).trim()
        : item.slice(item.indexOf("*/") + 2).trim();
    }
    if (!item) continue;
    const desloc = bruto.indexOf(item);
    const base = i + 1 + inicio + desloc;
    if (item.startsWith("...")) {
      entradas.push({ tipo: "spread", expr: item.slice(3).trim(), base });
      continue;
    }
    if (item.startsWith("[")) {
      const fecha = item.indexOf("]");
      entradas.push({ tipo: "computada", expr: item.slice(1, fecha).trim(), base });
      continue;
    }
    let m = /^'([^']*)'\s*:|^"([^"]*)"\s*:/.exec(item);
    if (m) {
      entradas.push({ tipo: "fixa", nome: m[1] ?? m[2], base,
        valorIni: base + m[0].length, valorFim: base + item.length });
      continue;
    }
    m = /^(?:get\s+|set\s+|async\s+)?([a-zA-Z_$][a-zA-Z0-9_$]*)\s*(:|\(|=|$)/.exec(item);
    if (m) {
      entradas.push({ tipo: "fixa", nome: m[1], base,
        valorIni: m[2] === ":" ? base + m[0].length : null,
        valorFim: base + item.length });
      continue;
    }
    entradas.push({ tipo: "desconhecida", expr: normalizarTrecho(item), base });
  }
  return { entradas, fim: fim + 1 };
}

// Divide por virgula no nivel zero respeitando strings/templates.
function dividirTopoJs(s) {
  const partes = [];
  let atual = "", prof = 0, i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "'" || c === '"') {
      const f = lerString(s, i).fim;
      atual += s.slice(i, f); i = f; continue;
    }
    if (c === "`") {
      const f = lerTemplate(s, i).fim;
      atual += s.slice(i, f); i = f; continue;
    }
    if (s.startsWith("//", i)) {
      let f = i; while (f < s.length && s[f] !== "\n") f++;
      atual += s.slice(i, f); i = f; continue;
    }
    if (s.startsWith("/*", i)) {
      const f = s.indexOf("*/", i + 2);
      const fim = f < 0 ? s.length : f + 2;
      atual += s.slice(i, fim); i = fim; continue;
    }
    if (c === "(" || c === "[" || c === "{") prof++;
    if (c === ")" || c === "]" || c === "}") prof--;
    if (c === "," && prof === 0) { partes.push(atual); atual = ""; i++; continue; }
    atual += c;
    i++;
  }
  partes.push(atual);
  return partes;
}


// Indice de '?' de ternario ou ':' correspondente no nivel zero.
function acharTernario(t, i, fim) {
  let prof = 0, perguntas = 0;
  for (let j = i; j < fim; j++) {
    const c = t[j];
    if (c === "'" || c === '"') { j = lerString(t, j).fim - 1; continue; }
    if (c === "`") { j = lerTemplate(t, j).fim - 1; continue; }
    if (c === "(" || c === "[" || c === "{") prof++;
    else if (c === ")" || c === "]" || c === "}") prof--;
    else if (prof === 0 && c === "?" && t[j + 1] !== "." && t[j + 1] !== "?") {
      if (perguntas === 0) return j;
      perguntas++;
    }
  }
  return -1;
}
function acharDoisPontosTernario(t, i, fim) {
  let prof = 0, perguntas = 0;
  for (let j = i; j < fim; j++) {
    const c = t[j];
    if (c === "'" || c === '"') { j = lerString(t, j).fim - 1; continue; }
    if (c === "`") { j = lerTemplate(t, j).fim - 1; continue; }
    if (c === "(" || c === "[" || c === "{") prof++;
    else if (c === ")" || c === "]" || c === "}") prof--;
    else if (prof === 0 && c === "?" && t[j + 1] !== "." && t[j + 1] !== "?") perguntas++;
    else if (prof === 0 && c === ":") {
      if (perguntas === 0) return j;
      perguntas--;
    }
  }
  return -1;
}

// Analisa uma expressao JS na posicao i (argumento de chamada/corpo).
function analisarExpressao(t, i) {
  i = pularEspacos(t, i);
  const c = t[i];
  if (c === "'" || c === '"') {
    const s = lerString(t, i);
    return { tipo: "literal", valor: s.valor, exprs: [], fim: s.fim };
  }
  if (c === "`") {
    const tpl = lerTemplate(t, i);
    return { tipo: "template", valor: tpl.reconstruido, exprs: tpl.exprs, fim: tpl.fim };
  }
  if (c === "{") {
    const obj = analisarObjeto(t, i);
    return { tipo: "objeto", objeto: obj, fim: obj.fim };
  }
  if (c === "[") {
    const fim = fimExpressao(t, i);
    const dentro = t.slice(i + 1, fim - 1);
    const elementos = [];
    let pos = 0;
    for (const bruto of dividirTopoJs(dentro)) {
      const inicio = dentro.indexOf(bruto, pos);
      pos = inicio + bruto.length;
      if (!bruto.trim()) continue;
      elementos.push(analisarExpressao(t, i + 1 + inicio + (bruto.length - bruto.trimStart().length)));
    }
    return { tipo: "array", elementos, fim };
  }
  if (c === "(") {
    const inner = analisarExpressao(t, i + 1);
    if (["objeto", "array", "literal", "template"].includes(inner.tipo))
      return { ...inner, fim: fimExpressao(t, i) };
  }
  const fimTotal = fimExpressao(t, i);
  const posPergunta = acharTernario(t, i, fimTotal);
  if (posPergunta >= 0) {
    const posDois = acharDoisPontosTernario(t, posPergunta + 1, fimTotal);
    if (posDois >= 0) {
      const a = analisarExpressao(t, posPergunta + 1);
      const b = analisarExpressao(t, posDois + 1);
      if (["objeto", "array", "ident", "literal"].includes(a.tipo) &&
          ["objeto", "array", "ident", "literal"].includes(b.tipo))
        return { tipo: "uniao", elementos: [a, b], fim: fimTotal };
    }
  }
  const mIdent = /^[a-zA-Z_$][a-zA-Z0-9_$]*/.exec(t.slice(i));
  if (mIdent) {
    const nome = mIdent[0];
    const depois = pularEspacos(t, i + nome.length);
    if (nome === "JSON" && t.startsWith(".stringify", depois)) {
      const abre = t.indexOf("(", depois);
      if (abre >= 0) {
        const inner = analisarExpressao(t, abre + 1);
        return { ...inner, fim: fimExpressao(t, i) };
      }
    }
    if (t.startsWith(".map", depois) && t[pularEspacos(t, depois + 4)] === "(") {
      // lote: X.map(param => ({...})) ou { return {...} }
      const fim = fimExpressao(t, i);
      const trecho = t.slice(i, fim);
      const mSeta = trecho.indexOf("=>");
      if (mSeta >= 0) {
        const aposSeta = i + mSeta + 2;
        const j = pularEspacos(t, aposSeta);
        const iniObj = t[j] === "(" ? pularEspacos(t, j + 1)
          : t[j] === "{" ? (() => {
              const ret = t.indexOf("return", j);
              return ret >= 0 && ret < fim ? pularEspacos(t, ret + 6) : -1;
            })()
          : -1;
        if (iniObj >= 0 && t[iniObj] === "{")
          return { tipo: "objeto", objeto: analisarObjeto(t, iniObj), lote: true, fim };
      }
      return { tipo: "expressao", trecho: normalizarTrecho(trecho), fim };
    }
    const fim = fimExpressao(t, i);
    if (fim === i + nome.length)
      return { tipo: "ident", nome, fim };
    return { tipo: "expressao", trecho: normalizarTrecho(t.slice(i, fim)), fim };
  }
  const fim = fimExpressao(t, i);
  return { tipo: "expressao", trecho: normalizarTrecho(t.slice(i, fim)), fim };
}

// Resolve `const nome = {...}` / `nome = {...}` local antes da chamada.
// Devolve a analise da expressao do RHS ou null (parametro/desconhecido).
function resolverIdent(t, nome, antesDe, profundidade = 0) {
  if (profundidade > 4) return null;
  const re = new RegExp(
    String.raw`(?:\b(?:const|let|var)\s+${nome}\s*=(?!=)|^\s*${nome}\s*=(?!=))`, "gm");
  let ultimo = null, m;
  while ((m = re.exec(t)) && m.index < antesDe) ultimo = m;
  if (!ultimo) return null;
  const iniRhs = ultimo.index + ultimo[0].length;
  const rhs = analisarExpressao(t, iniRhs);
  // fronteira de funcao entre a atribuicao e a chamada: outro escopo
  const entre = t.slice(rhs.fim, antesDe);
  if (/(^|\n)\s*(export\s+)?(async\s+)?function\s+[a-zA-Z_$]/.test(entre) ||
      new RegExp(String.raw`\(\s*${nome}\s*[,)]\s*=>`).test(entre) ||
      new RegExp(String.raw`\b${nome}\s*=>`).test(entre))
    return null;
  if (rhs.tipo === "ident") return resolverIdent(t, rhs.nome, ultimo.index, profundidade + 1);
  // mutacoes nome.chave = / Object.assign(nome, {...}) ate a chamada
  const extras = [];
  const reMut = new RegExp(
    String.raw`\b${nome}\.([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=(?!=)|\b${nome}\[\s*'([^']+)'\s*\]\s*=(?!=)`, "g");
  reMut.lastIndex = rhs.fim;
  while ((m = reMut.exec(t)) && m.index < antesDe) extras.push(m[1] || m[2]);
  const reAssign = new RegExp(String.raw`Object\.assign\(\s*${nome}\s*,\s*\{`, "g");
  reAssign.lastIndex = rhs.fim;
  while ((m = reAssign.exec(t)) && m.index < antesDe) {
    const obj = analisarObjeto(t, m.index + m[0].length - 1);
    for (const e of obj.entradas) if (e.tipo === "fixa") extras.push(e.nome);
  }
  return { ...rhs, chavesExtras: extras };
}

// Chaves de um corpo de escrita/RPC: fixas + dinamicos (allowlist).
function chavesDoCorpo(t, analise, antesDe, profundidade = 0) {
  const chaves = new Set();
  const dinamicos = [];
  const literais = {}; // v1.115 (M5): chave -> tipo JS do valor literal
  if (!analise) return { chaves, dinamicos, resolvido: false };
  if (analise.tipo === "objeto") {
    for (const e of analise.objeto.entradas) {
      if (e.tipo === "fixa") {
        chaves.add(e.nome);
        if (e.valorIni != null) {
          const v = analisarExpressao(t, e.valorIni);
          if (v.tipo === "literal") literais[e.nome] = "string";
          else if (v.tipo === "expressao" && /^-?\d+(\.\d+)?$/.test((v.trecho || "").trim()))
            literais[e.nome] = "number";
          else if (v.tipo === "ident" && ["true", "false"].includes(v.nome))
            literais[e.nome] = "boolean";
          else if (v.tipo === "ident" && v.nome === "null")
            literais[e.nome] = "null";
        }
      }
      else if (e.tipo === "computada")
        dinamicos.push({ tipo: "chave-dinamica", trecho: normalizarTrecho(e.expr) });
      else if (e.tipo === "spread") {
        const resolvido = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(e.expr) && profundidade < 4
          ? resolverIdent(t, e.expr, antesDe, profundidade + 1) : null;
        if (resolvido) {
          const sub = chavesDoCorpo(t, resolvido, antesDe, profundidade + 1);
          sub.chaves.forEach((c) => chaves.add(c));
          Object.assign(literais, sub.literais || {});
          dinamicos.push(...sub.dinamicos);
        } else dinamicos.push({ tipo: "spread", trecho: normalizarTrecho(e.expr) });
      } else dinamicos.push({ tipo: "chave-dinamica", trecho: e.expr });
    }
    (analise.chavesExtras || []).forEach((c) => chaves.add(c));
    return { chaves, dinamicos, resolvido: true, literais };
  }
  if (analise.tipo === "array" || analise.tipo === "uniao") {
    let resolvido = analise.elementos.length > 0;
    for (const el of analise.elementos) {
      const sub = chavesDoCorpo(t, el, antesDe, profundidade + 1);
      sub.chaves.forEach((c) => chaves.add(c));
      Object.assign(literais, sub.literais || {});
      dinamicos.push(...sub.dinamicos);
      if (!sub.resolvido) resolvido = false;
    }
    return { chaves, dinamicos, resolvido, literais };
  }
  if (analise.tipo === "ident") {
    const resolvido = resolverIdent(t, analise.nome, antesDe, profundidade);
    if (resolvido) return chavesDoCorpo(t, resolvido, antesDe, profundidade + 1);
    dinamicos.push({ tipo: "corpo-dinamico", trecho: analise.nome });
    return { chaves, dinamicos, resolvido: false };
  }
  if (analise.tipo === "literal") {
    if (analise.valor.trim() === "{}" || analise.valor.trim() === "")
      return { chaves, dinamicos, resolvido: true, literais };
    dinamicos.push({ tipo: "corpo-dinamico", trecho: normalizarTrecho(analise.valor) });
    return { chaves, dinamicos, resolvido: false };
  }
  dinamicos.push({ tipo: "corpo-dinamico", trecho: analise.trecho || analise.tipo });
  return { chaves, dinamicos, resolvido: false };
}

// ------------------------------------------------------- caminho REST
const OPERADORES = new Set([
  "eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "match",
  "imatch", "in", "is", "isnot", "fts", "plfts", "phfts", "wfts",
  "cs", "cd", "ov", "sl", "sr", "nxr", "nxl", "adj",
]);
const PARAMS_RESERVADOS = new Set([
  "select", "order", "limit", "offset", "on_conflict", "or", "and", "columns",
]);

function fkEntre(schema, a, b) {
  return schema.fks.filter(
    (f) => (f.de === a && f.para === b) || (f.de === b && f.para === a));
}

// Resolve embed: nome de relacao c/ FK, coluna FK do pai, ou constraint.
function resolverEmbed(schema, pai, nome, hint, ctx) {
  if (hint && !["inner", "left", "right", "full"].includes(hint)) {
    const fk = schema.fks.find((f) => f.constraint === hint &&
      (f.de === pai || f.para === pai));
    if (!fk) {
      ctx.erro(`embed ${pai}.${nome}!${hint}: constraint de FK inexistente`);
      return null;
    }
    return fk.de === pai ? fk.para : fk.de;
  }
  if (schema.relacoes.has(nome)) {
    if (!fkEntre(schema, pai, nome).length) {
      ctx.erro(`embed ${pai} -> ${nome}: sem FK entre as relacoes`);
      return null;
    }
    return nome;
  }
  const porColuna = schema.fks.find((f) => f.de === pai && f.coluna === nome);
  if (porColuna) return porColuna.para;
  const porConstraint = schema.fks.find((f) => f.constraint === nome &&
    (f.de === pai || f.para === pai));
  if (porConstraint) return porConstraint.de === pai ? porConstraint.para : porConstraint.de;
  ctx.erro(`embed ${pai}.${nome}: relacao/coluna FK/constraint inexistente`);
  return null;
}

function validarSelect(schema, pai, texto, ctx) {
  const rel = schema.relacoes.get(pai);
  for (const bruto of dividirTopo(texto)) {
    const item = bruto.trim();
    if (!item) continue;
    if (item === "*") { ctx.contagens.select++; continue; }
    // alias:restante (dois-pontos fora de parenteses e sem ser ::cast)
    let resto = item;
    const mAlias = /^([a-z_][a-z0-9_]*):/.exec(item);
    // alias so se o que segue nao for cast da propria coluna (col::text)
    if (mAlias && !item.startsWith(mAlias[1] + "::")) resto = item.slice(mAlias[0].length);
    const m = /^([a-z_][a-z0-9_]*)(?:!([a-z_][a-z0-9_]*))?(?:\(([\s\S]*)\))?(?:::([a-z_][a-z0-9_ ]*))?$/.exec(resto);
    if (!m) { ctx.erro(`select em ${pai}: item nao reconhecido '${item}' (fail-closed)`); continue; }
    const [, nome, hint, sub] = m;
    if (sub !== undefined) {
      const alvo = resolverEmbed(schema, pai, nome, hint, ctx);
      if (!alvo) continue;
      ctx.contagens.embeds++;
      if (!schema.relacoes.has(alvo)) {
        ctx.erro(`embed ${pai}.${nome}: alvo ${alvo} fora do schema publico`);
        continue;
      }
      const subTrim = sub.trim();
      if (subTrim === "count" || subTrim === "*") { ctx.contagens.select++; continue; }
      validarSelect(schema, alvo, sub, ctx);
    } else {
      if (hint) { ctx.erro(`select em ${pai}: '${item}' com !${hint} sem embed`); continue; }
      if (!rel.colunas.has(nome))
        ctx.erro(`select em ${pai}: coluna '${nome}' inexistente`);
      else ctx.contagens.select++;
    }
  }
}

function validarColunaFiltro(schema, pai, nome, ctx, contexto) {
  const partes = nome.split(".");
  if (partes.length === 1) {
    if (!schema.relacoes.get(pai).colunas.has(partes[0]))
      ctx.erro(`${contexto} em ${pai}: coluna '${partes[0]}' inexistente`);
    else ctx.contagens.filtros++;
    return;
  }
  if (partes.length === 2) {
    const [embed, coluna] = partes;
    if (!schema.relacoes.has(embed)) {
      ctx.erro(`${contexto} em ${pai}: embed '${embed}' inexistente`);
      return;
    }
    if (!fkEntre(schema, pai, embed).length) {
      ctx.erro(`${contexto} em ${pai}: filtro em ${embed} sem FK entre as relacoes`);
      return;
    }
    if (!schema.relacoes.get(embed).colunas.has(coluna))
      ctx.erro(`${contexto} em ${pai}: coluna '${embed}.${coluna}' inexistente`);
    else ctx.contagens.filtros++;
    return;
  }
  ctx.erro(`${contexto} em ${pai}: nome '${nome}' nao reconhecido (fail-closed)`);
}

function validarOrAnd(schema, pai, valor, ctx, exprs) {
  const v = valor.trim();
  if (!v.startsWith("(") || !v.endsWith(")")) {
    ctx.erro(`or/and em ${pai}: valor '${v.slice(0, 50)}' nao reconhecido (fail-closed)`);
    return;
  }
  for (const bruto of dividirTopo(v.slice(1, -1))) {
    const item = bruto.trim();
    if (!item) continue;
    const mAninhado = /^(or|and)\(([\s\S]*)\)$/.exec(item);
    if (mAninhado) { validarOrAnd(schema, pai, `(${mAninhado[2]})`, ctx, exprs); continue; }
    if (item.includes(PLACEHOLDER)) {
      // placeholder na posicao da coluna = estrutural; no valor = ok
      const antesDoPonto = item.split(".")[0];
      if (antesDoPonto.includes(PLACEHOLDER)) {
        for (const pm of item.matchAll(rePlaceholder))
          ctx.dinamico("estrutural", exprs[Number(pm[1])]);
        continue;
      }
      ctx.contagens.valoresDinamicos++;
    }
    const partes = item.split(".");
    let idxOp = -1;
    for (let i = 1; i < partes.length; i++) {
      if (OPERADORES.has(partes[i]) ||
          (partes[i] === "not" && OPERADORES.has(partes[i + 1] || ""))) { idxOp = i; break; }
    }
    if (idxOp < 0) {
      ctx.erro(`or/and em ${pai}: item '${item.slice(0, 50)}' sem operador conhecido (fail-closed)`);
      continue;
    }
    validarColunaFiltro(schema, pai, partes.slice(0, idxOp).join("."), ctx, "or/and");
  }
}

// Valida caminho PostgREST (recurso?params). Devolve {recurso} ou
// {rpc} ou null (dinamico encaminhado/estrutural ja registrado).
function validarCaminho(schema, caminho, exprs, ctx) {
  const [recursoBruto, ...restoQuery] = caminho.split("?");
  const query = restoQuery.join("?");
  const placeholdersDe = (s) => [...s.matchAll(rePlaceholder)].map((m) => Number(m[1]));
  if (recursoBruto.includes(PLACEHOLDER)) {
    for (const idx of placeholdersDe(recursoBruto)) {
      const expr = normalizarTrecho(exprs[idx] || "");
      const encaminhamento = /^(path|p|fn|nome|url)$/.test(expr) ||
        recursoBruto.startsWith("rpc/");
      ctx.dinamico(encaminhamento ? "encaminhamento" : "estrutural",
        recursoBruto.startsWith("rpc/") ? `rpc/\${${expr}}` : expr);
    }
    for (const segmento of query.split("&")) {
      const nomeParam = segmento.split("=")[0];
      for (const idx of placeholdersDe(nomeParam))
        ctx.dinamico("estrutural", exprs[idx]);
    }
    return null;
  }
  const recurso = recursoBruto.replace(/^\/+/, "");
  if (recurso.startsWith("rpc/")) {
    const nome = recurso.slice(4);
    if (!/^[a-z_][a-z0-9_]*$/.test(nome)) {
      ctx.erro(`RPC '${nome}' nao reconhecida (fail-closed)`);
      return null;
    }
    // params de GET em RPC sao argumentos; tratados pelo chamador
    const params = query ? query.split("&").filter(Boolean) : [];
    return { rpc: nome, paramsRpc: params };
  }
  if (!schema.relacoes.has(recurso)) {
    ctx.erro(`recurso '${recurso}' inexistente no schema ordenado`);
    return null;
  }
  ctx.contagens.caminhos++;
  if (!query) return { recurso };
  for (const segmento of dividirTopo(query, "&")) {
    if (!segmento) continue;
    const eq = segmento.indexOf("=");
    if (eq < 0) {
      if (segmento.includes(PLACEHOLDER)) {
        for (const idx of placeholdersDe(segmento))
          ctx.dinamico("estrutural", exprs[idx]);
      } else ctx.erro(`parametro '${segmento}' sem '=' em ${recurso} (fail-closed)`);
      continue;
    }
    const nomeParam = segmento.slice(0, eq);
    const valor = segmento.slice(eq + 1);
    if (nomeParam.includes(PLACEHOLDER)) {
      for (const idx of placeholdersDe(nomeParam))
        ctx.dinamico("estrutural", exprs[idx]);
      for (const idx of placeholdersDe(valor)) ctx.contagens.valoresDinamicos++;
      continue;
    }
    if (nomeParam === "select") {
      for (const idx of placeholdersDe(valor))
        ctx.dinamico("estrutural", exprs[idx]);
      validarSelect(schema, recurso, valor.replace(rePlaceholder, ""), ctx);
    } else if (nomeParam === "order") {
      for (const idx of placeholdersDe(valor))
        ctx.dinamico("estrutural", exprs[idx]);
      const limpo = valor.replace(rePlaceholder, "");
      for (const bruto of limpo.split(",")) {
        const item = bruto.trim().replace(/^\.+|\.+$/g, "");
        if (!item) continue;
        const m = /^(?:([a-z_][a-z0-9_]*)\(([a-z_][a-z0-9_]*)\))?([a-z_][a-z0-9_]*)?((?:\.(?:asc|desc|nullsfirst|nullslast))*)$/
          .exec(item);
        if (!m || (!m[2] && !m[3])) {
          ctx.erro(`order em ${recurso}: item '${item}' nao reconhecido (fail-closed)`);
          continue;
        }
        if (m[2]) validarColunaFiltro(schema, recurso, `${m[1]}.${m[2]}`, ctx, "order");
        else if (!schema.relacoes.get(recurso).colunas.has(m[3]))
          ctx.erro(`order em ${recurso}: coluna '${m[3]}' inexistente`);
        else ctx.contagens.order++;
      }
    } else if (nomeParam === "on_conflict" || nomeParam === "columns") {
      for (const idx of placeholdersDe(valor))
        ctx.dinamico("estrutural", exprs[idx]);
      for (const coluna of valor.replace(rePlaceholder, "").split(",")) {
        const c = coluna.trim();
        if (!c) continue;
        if (!schema.relacoes.get(recurso).colunas.has(c))
          ctx.erro(`${nomeParam} em ${recurso}: coluna '${c}' inexistente`);
        else ctx.contagens.onConflict++;
      }
    } else if (nomeParam === "limit" || nomeParam === "offset") {
      if (valor.includes(PLACEHOLDER)) ctx.contagens.valoresDinamicos++;
      else if (!/^\d+$/.test(valor))
        ctx.erro(`${nomeParam} em ${recurso}: valor '${valor}' nao numerico (fail-closed)`);
    } else if (nomeParam === "or" || nomeParam === "and") {
      validarOrAnd(schema, recurso, valor, ctx, exprs);
    } else if (PARAMS_RESERVADOS.has(nomeParam)) {
      ctx.erro(`parametro reservado '${nomeParam}' nao tratado em ${recurso} (fail-closed)`);
    } else {
      // filtro coluna=op.valor (valor pode ter placeholder = dinamico ok)
      const mOp = /^(not\.)?([a-z]+)\./.exec(valor);
      if (!mOp || !OPERADORES.has(mOp[2])) {
        ctx.erro(`filtro em ${recurso}: '${nomeParam}=${valor.slice(0, 40)}' sem operador conhecido (fail-closed)`);
        continue;
      }
      for (const idx of placeholdersDe(valor)) ctx.contagens.valoresDinamicos++;
      validarColunaFiltro(schema, recurso, nomeParam, ctx, "filtro");
    }
  }
  return { recurso };
}

function validarArgsRpc(schema, nome, chaves, ctx) {
  const assinaturas = schema.funcoes.get(nome);
  if (!assinaturas) {
    ctx.erro(`RPC '${nome}' inexistente no schema ordenado`);
    return;
  }
  ctx.contagens.rpcChamadas++;
  ctx.contagens.rpcArgs += chaves.size;
  let melhor = null;
  for (const sig of assinaturas) {
    const nomes = new Set(sig.args.map((a) => a.nome).filter(Boolean));
    const desconhecidos = [...chaves].filter((c) => !nomes.has(c));
    const faltando = sig.args
      .filter((a) => a.nome && !a.padrao && !chaves.has(a.nome))
      .map((a) => a.nome);
    const semNome = sig.args.some((a) => !a.nome);
    if (!desconhecidos.length && !faltando.length && !semNome) return;
    const custo = desconhecidos.length + faltando.length;
    if (!melhor || custo < melhor.custo)
      melhor = { custo, desconhecidos, faltando, nomes: [...nomes] };
  }
  const partes = [];
  if (melhor.desconhecidos.length)
    partes.push(`argumento(s) desconhecido(s): ${melhor.desconhecidos.join(", ")}`);
  if (melhor.faltando.length)
    partes.push(`argumento(s) obrigatorio(s) ausente(s): ${melhor.faltando.join(", ")}`);
  ctx.erro(`RPC '${nome}': ${partes.join("; ")} (assinatura: ${melhor.nomes.join(", ") || "sem args"})`);
}

// v1.115 (M5): tabelas onde tipo errado custa dinheiro/relatorio.
// Literal string em coluna numerica/booleana (ou numero em texto) e
// erro; null e dinamico passam (null e valido em qualquer tipo).
export const TABELAS_TIPO_CRITICO = new Set([
  "movimento_caixa", "mensalidade_time", "mensalidade",
  "mensalidade_vigencia", "jogador_mensalidade_vigencia",
  "evento", "evento_vendedor",
]);
const TIPO_NUMERICO = new Set(["integer", "int", "int2", "int4", "int8",
  "bigint", "smallint", "numeric", "decimal", "real", "double",
  "double precision", "float4", "float8", "money", "serial",
  "bigserial", "smallserial"]);
const TIPO_TEXTO = new Set(["text", "varchar", "character varying",
  "char", "bpchar", "character", "uuid", "date", "time",
  "timestamp", "timestamptz", "timestamp with time zone",
  "timestamp without time zone"]);
function validarEscrita(schema, recurso, chaves, ctx, literais = {}) {
  const rel = schema.relacoes.get(recurso);
  if (!rel) return;
  if (rel.tipo !== "tabela") {
    ctx.erro(`escrita em view '${recurso}' (fail-closed)`);
    return;
  }
  for (const chave of chaves) {
    if (!rel.colunas.has(chave))
      ctx.erro(`insert/update em ${recurso}: chave '${chave}' inexistente`);
    else ctx.contagens.escrita++;
  }
  if (TABELAS_TIPO_CRITICO.has(recurso) && rel.tipos) {
    for (const [chave, tipoJs] of Object.entries(literais || {})) {
      const tipoSql = rel.tipos[chave];
      if (!tipoSql || tipoJs === "null") continue;
      const ok = (TIPO_NUMERICO.has(tipoSql) && tipoJs === "number") ||
        (TIPO_TEXTO.has(tipoSql) && tipoJs === "string") ||
        ((tipoSql === "boolean" || tipoSql === "bool") && tipoJs === "boolean") ||
        (!TIPO_NUMERICO.has(tipoSql) && !TIPO_TEXTO.has(tipoSql) &&
          tipoSql !== "boolean" && tipoSql !== "bool");
      if (!ok)
        ctx.erro(`tipo literal em ${recurso}.${chave}: ${tipoJs} nao cabe em ${tipoSql} (v1.115 M5)`);
      else ctx.contagens.tiposLiterais = (ctx.contagens.tiposLiterais || 0) + 1;
    }
  }
}

// ------------------------------------------------------------ chamadas
const RE_CHAMADA = /\b(api\.(get|getAll|post|patch|delete)|sb|sbRpc|rpc|rpcTransacional|fetch|fetchSuperECorpo|fetchSuper|fetchComTimeoutECorpo|fetchComTimeout)\s*\(/g;

function linhaDe(t, indice) {
  return t.slice(0, indice).split("\n").length;
}


// v1.97 (C5) jsonb parcial: chaves literais dentro de p_dados/p_linhas
// contra as chaves que o corpo SQL le. Sem chaves extraidas da funcao
// (le por outro padrao) nao valida nada aqui — parcial declarado.
// v1.115 (M5): funcao que recebe p_dados/p_linhas mas le as chaves
// por padrao que o extrator nao ve: antes era silencio; agora vira
// dinamico contado nesta allowlist exata (crescer quebra o CI).
export const ALLOWLIST_JSONB_SEM_CHAVES = [];
function validarJsonbRpc(schema, nomeRpc, t, corpo, antesDe, ctx) {
  const lidas = schema.jsonbChaves?.get(nomeRpc);
  if (!corpo || corpo.tipo !== "objeto") return;
  if (!lidas || !lidas.size) {
    for (const e of corpo.objeto.entradas)
      if (e.tipo === "fixa" && ["p_dados", "p_linhas"].includes(e.nome))
        ctx.dinamico("jsonb-sem-chaves", `${nomeRpc}.${e.nome}`);
    return;
  }
  for (const e of corpo.objeto.entradas) {
    if (e.tipo !== "fixa" || !["p_dados", "p_linhas"].includes(e.nome) || e.valorIni == null) continue;
    const valor = analisarExpressao(t, e.valorIni);
    const { chaves } = chavesDoCorpo(t, valor, antesDe);
    for (const chave of chaves) {
      if (!lidas.has(chave))
        ctx.erro(`jsonb ${nomeRpc}.${e.nome}: chave '${chave}' nao e lida no corpo SQL da funcao`);
      else ctx.contagens.jsonbChaves = (ctx.contagens.jsonbChaves || 0) + 1;
    }
  }
}

// v1.97 (C5): contrato das Edge Functions (supabase-js). Cadeia
// .from("tabela").select/insert/update/upsert/delete + filtros e
// .rpc("nome", {...}). Metodo desconhecido = fail-closed. Spread nao
// resolvido vira dinamico contado (conferirAllowlist com ALLOWLIST_EDGE).
export const ALLOWLIST_EDGE = [
  din("supabase/functions/criar-time-self/index.ts", "spread", "paramsTipo", 1,
    "colunas do tipo_time selecionadas logo acima (numero_titulares etc.)"),
];
const METODOS_FILTRO_EDGE = new Set([
  "eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "in", "is",
  "contains", "containedBy", "overlaps", "match",
]);
const METODOS_IGNORADOS_EDGE = new Set([
  "limit", "range", "single", "maybeSingle", "csv", "returns",
  "throwOnError", "abortSignal", "explain",
]);
export function validarEdge(schema, fontes) {
  const erros = [];
  const dinamicos = [];
  const contagens = {
    chamadas: 0, select: 0, filtros: 0, order: 0, onConflict: 0,
    escrita: 0, embeds: 0, rpcChamadas: 0, rpcArgs: 0, caminhos: 0,
    valoresDinamicos: 0, jsonbChaves: 0,
  };
  for (const fonte of fontes) {
    const t = fonte.texto;
    const ctxDe = (ini) => ({
      contagens,
      erro: (msg) => erros.push(`${fonte.nome}:${linhaDe(t, ini)}: ${msg}`),
      dinamico: (tipo, trecho) => dinamicos.push({
        arquivo: fonte.nome, tipo, trecho: normalizarTrecho(trecho), linha: linhaDe(t, ini),
      }),
    });
    // argumentos de uma chamada a partir do '(' : lista de analises + fim
    const argumentos = (abre) => {
      const args = [];
      let pos = pularEspacos(t, abre + 1);
      if (t[pos] === ")") return { args, fim: pos + 1 };
      for (;;) {
        const arg = analisarExpressao(t, pos);
        args.push(arg);
        pos = pularEspacos(t, arg.fim);
        if (t[pos] === ",") { pos = pularEspacos(t, pos + 1); continue; }
        if (t[pos] === ")") return { args, fim: pos + 1 };
        return { args, fim: fimExpressao(t, abre) };
      }
    };
    let m;
    const reFrom = /\.from\s*\(/g;
    while ((m = reFrom.exec(t))) {
      const ini = m.index;
      const ctx = ctxDe(ini);
      const { args, fim } = argumentos(ini + m[0].length - 1);
      const tabela = args[0]?.tipo === "literal" ? args[0].valor : null;
      if (!tabela) { ctx.erro(".from() sem tabela literal (fail-closed)"); continue; }
      if (!schema.relacoes.has(tabela)) {
        ctx.erro(`.from("${tabela}"): relacao inexistente no schema ordenado`);
        continue;
      }
      contagens.chamadas++;
      let pos = fim;
      for (;;) {
        const resto = t.slice(pos);
        const mm = /^\s*\.\s*([a-zA-Z]+)\s*\(/.exec(resto);
        if (!mm) break;
        const metodo = mm[1];
        const abre = pos + mm[0].length - 1;
        const chamada = argumentos(abre);
        const [a1] = chamada.args;
        if (metodo === "select") {
          if (!a1) contagens.select++;
          else if (a1.tipo === "literal") validarSelect(schema, tabela, a1.valor, ctx);
          else ctx.erro(`.select() em ${tabela} sem literal (fail-closed)`);
        } else if (["insert", "update", "upsert"].includes(metodo)) {
          const { chaves, dinamicos: dins, literais } = chavesDoCorpo(t, a1, ini);
          for (const d of dins) ctx.dinamico(d.tipo, d.trecho);
          validarEscrita(schema, tabela, chaves, ctx, literais);
          const opcoes = chamada.args[1];
          if (opcoes?.tipo === "objeto") {
            for (const e of opcoes.objeto.entradas) {
              if (e.tipo === "fixa" && e.nome === "onConflict" && e.valorIni != null) {
                const v = analisarExpressao(t, e.valorIni);
                if (v.tipo === "literal")
                  for (const col of v.valor.split(",")) validarColunaFiltro(schema, tabela, col.trim(), ctx, "onConflict");
              }
            }
          }
        } else if (metodo === "delete") {
          // sem corpo: filtros da cadeia conferem as colunas
        } else if (METODOS_FILTRO_EDGE.has(metodo) || metodo === "order") {
          if (a1?.tipo === "literal") validarColunaFiltro(schema, tabela, a1.valor, ctx, metodo);
          else ctx.erro(`.${metodo}() em ${tabela} sem coluna literal (fail-closed)`);
        } else if (metodo === "or" || metodo === "and") {
          if (a1?.tipo === "literal") validarOrAnd(schema, tabela, a1.valor, ctx, []);
          else ctx.erro(`.${metodo}() em ${tabela} sem literal (fail-closed)`);
        } else if (metodo === "filter" || metodo === "not") {
          if (a1?.tipo === "literal") validarColunaFiltro(schema, tabela, a1.valor, ctx, metodo);
          else ctx.erro(`.${metodo}() em ${tabela} sem coluna literal (fail-closed)`);
        } else if (METODOS_IGNORADOS_EDGE.has(metodo)) {
          // sem coluna envolvida
        } else {
          ctx.erro(`metodo .${metodo}() em ${tabela} nao reconhecido (fail-closed)`);
        }
        pos = chamada.fim;
      }
    }
    const reRpc = /\.rpc\s*\(/g;
    while ((m = reRpc.exec(t))) {
      const ini = m.index;
      const ctx = ctxDe(ini);
      const { args } = argumentos(ini + m[0].length - 1);
      const nome = args[0]?.tipo === "literal" ? args[0].valor : null;
      if (!nome) { ctx.erro(".rpc() sem nome literal (fail-closed)"); continue; }
      const { chaves, dinamicos: dins } = chavesDoCorpo(t, args[1], ini);
      for (const d of dins) ctx.dinamico(d.tipo, d.trecho);
      validarArgsRpc(schema, nome, chaves, ctx);
      validarJsonbRpc(schema, nome, t, args[1], ini, ctx);
    }
  }
  return { erros, dinamicos, contagens };
}

// v1.115 (M5): contrato fora do REST.
export const ENDPOINTS_AUTH = new Set([
  "token", "logout", "user", "recover", "signup", "otp", "verify",
]);
export function validarForaRest(schema, caminho, exprs, ctx, contagens) {
  const limpo = caminho.replace(rePlaceholder, (m, i) => `\u0002${exprs[Number(i)] || ""}\u0003`);
  let m;
  if ((m = /\/auth\/v1\/([^/?\u0002]+)/.exec(limpo))) {
    if (!ENDPOINTS_AUTH.has(m[1]))
      ctx.erro(`auth/v1/${m[1]}: endpoint fora da lista fechada (v1.115 M5)`);
    else contagens.authValidados = (contagens.authValidados || 0) + 1;
    return;
  }
  if (/\/auth\/v1\/\u0002/.test(limpo)) {
    // helper sbAuth(path): literais dos chamadores validados a parte
    contagens.authValidados = (contagens.authValidados || 0) + 1;
    return;
  }
  if ((m = /\/functions\/v1\/([a-z0-9-]+)/.exec(limpo))) {
    if (schema.edgeFunctions && !schema.edgeFunctions.has(m[1]))
      ctx.erro(`functions/v1/${m[1]}: Edge nao versionada em supabase/functions (v1.115 M5)`);
    else contagens.edgeValidadas = (contagens.edgeValidadas || 0) + 1;
    return;
  }
  if ((m = /\/storage\/v1\/object\/(?:public\/|sign\/)?([a-z0-9_-]+)\//.exec(limpo))) {
    if (schema.buckets && schema.buckets.size && !schema.buckets.has(m[1]))
      ctx.erro(`storage/v1 bucket '${m[1]}' inexistente na cadeia (v1.115 M5)`);
    else contagens.bucketsValidados = (contagens.bucketsValidados || 0) + 1;
    return;
  }
  if (/\/storage\/v1\/object\/(?:public\/)?\u0002/.test(limpo)) {
    // bucket dinamico (prop): literais bucket="..." validados a parte
    contagens.bucketsValidados = (contagens.bucketsValidados || 0) + 1;
    return;
  }
  if (/\/(auth|storage|functions)\/v1\//.test(limpo))
    ctx.erro(`caminho fora do REST nao reconhecido: ${limpo.slice(0, 80)} (fail-closed v1.115 M5)`);
  // fetch externo de verdade (sem /v1/ do Supabase) segue fora
}

// v1.115 (M5): literais que alimentam os helpers dinamicos --
// bucket="x" / bucket: "x" / agendarApagarImagem("x", ...) e
// sbAuth("endpoint..."). Padrao sumido = erro (nao passa em silencio).
export function validarLiteraisForaRest(schema, fontes) {
  const erros = [];
  let buckets = 0, auth = 0;
  for (const fonte of fontes) {
    for (const m of fonte.texto.matchAll(/bucket\s*=\s*"([a-z0-9_-]+)"/g)) {
      buckets++;
      if (schema.buckets?.size && !schema.buckets.has(m[1]))
        erros.push(`${fonte.nome}: bucket="${m[1]}" inexistente na cadeia (v1.115 M5)`);
    }
    for (const m of fonte.texto.matchAll(/sbAuth\(\s*"([a-z]+)/g)) {
      auth++;
      if (!ENDPOINTS_AUTH.has(m[1]))
        erros.push(`${fonte.nome}: sbAuth("${m[1]}...") fora da lista fechada (v1.115 M5)`);
    }
  }
  if (!buckets) erros.push('literais fora do REST: nenhum bucket="..." achado (padrao sumiu?)');
  if (!auth) erros.push('literais fora do REST: nenhum sbAuth("...") achado (padrao sumiu?)');
  return { erros, buckets, auth };
}

// fontes: [{nome, texto}] -> {erros, dinamicos, contagens}
export function validarFontes(schema, fontes) {
  const erros = [];
  const dinamicos = [];
  const contagens = {
    chamadas: 0, caminhos: 0, select: 0, filtros: 0, order: 0,
    onConflict: 0, escrita: 0, embeds: 0, rpcChamadas: 0, rpcArgs: 0,
    valoresDinamicos: 0, corposResolvidos: 0, foraEscopo: 0, jsonbChaves: 0,
  };
  for (const fonte of fontes) {
    const t = fonte.texto;
    RE_CHAMADA.lastIndex = 0;
    let m;
    while ((m = RE_CHAMADA.exec(t))) {
      const chamada = m[1];
      const ini = m.index;
      const antes = t.slice(Math.max(0, ini - 30), ini);
      if (/function\s*$/.test(antes)) continue; // definicao do helper
      if (!chamada.startsWith("api.") && antes.endsWith(".")) continue;
      const linhaIni = t.lastIndexOf("\n", ini) + 1;
      if (/^\s*(\/\/|\*)/.test(t.slice(linhaIni, ini))) continue; // comentario
      const linha = linhaDe(t, ini);
      const ctx = {
        contagens,
        erro: (msg) => erros.push(`${fonte.nome}:${linha}: ${msg}`),
        dinamico: (tipo, trecho) => dinamicos.push({
          arquivo: fonte.nome, tipo, trecho: normalizarTrecho(trecho), linha,
        }),
      };
      const iniArg = ini + m[0].length;
      const arg1 = analisarExpressao(t, iniArg);
      let arg2 = null;
      const aposArg1 = pularEspacos(t, arg1.fim);
      if (t[aposArg1] === ",") arg2 = analisarExpressao(t, aposArg1 + 1);
      contagens.chamadas++;

      // corpo a partir de opts {method, body} (sb/fetch) ou direto (api/rpc)
      const corpoDeOpts = () => {
        if (!arg2 || arg2.tipo !== "objeto") return { metodo: "GET", corpo: null };
        let metodo = "GET", corpo = null;
        for (const e of arg2.objeto.entradas) {
          if (e.tipo !== "fixa" || e.valorIni == null) continue;
          if (e.nome === "method") {
            const v = analisarExpressao(t, e.valorIni);
            if (v.tipo === "literal") metodo = v.valor.toUpperCase();
            else ctx.dinamico("estrutural", `method:${v.trecho || v.nome || v.tipo}`);
          }
          if (e.nome === "body") corpo = analisarExpressao(t, e.valorIni);
        }
        return { metodo, corpo };
      };
      const registrarCorpo = (corpo) => {
        const r = chavesDoCorpo(t, corpo, ini);
        const { chaves, dinamicos: dins, resolvido } = r;
        for (const d of dins) ctx.dinamico(d.tipo, d.trecho);
        if (resolvido) contagens.corposResolvidos++;
        return { chaves, resolvido, literais: r.literais || {} };
      };

      if (chamada === "rpc" || chamada === "rpcTransacional" || chamada === "sbRpc") {
        if (arg1.tipo !== "literal") {
          ctx.dinamico("encaminhamento",
            `${chamada}(${arg1.nome || arg1.trecho || arg1.tipo})`);
          continue;
        }
        const { chaves } = registrarCorpo(arg2);
        validarArgsRpc(schema, arg1.valor, chaves, ctx);
        validarJsonbRpc(schema, arg1.valor, t, arg2, ini, ctx);
        continue;
      }

      // caminho (api/sb/fetch)
      let caminho = null, exprs = [];
      if (arg1.tipo === "literal") caminho = arg1.valor;
      else if (arg1.tipo === "template") { caminho = arg1.valor; exprs = arg1.exprs; }
      if (caminho === null) {
        ctx.dinamico("encaminhamento",
          `${chamada}(${arg1.nome || arg1.trecho || arg1.tipo})`);
        continue;
      }
      if (chamada.startsWith("fetch")) {
        const marca = "/rest/v1/";
        const pos = caminho.indexOf(marca);
        if (pos < 0) {
          // v1.115 (M5): fora do REST nao e mais terra de ninguem --
          // auth/v1, storage/v1 e functions/v1 tem contrato proprio.
          contagens.foraEscopo++;
          validarForaRest(schema, caminho, exprs, ctx, contagens);
          continue;
        }
        // placeholders antes da marca sao a base (SUPABASE_URL etc.)
        const base = caminho.slice(0, pos);
        const usadosBase = new Set(
          [...base.matchAll(rePlaceholder)].map((x) => Number(x[1])));
        caminho = caminho.slice(pos + marca.length);
        exprs = exprs.map((e, idx) => (usadosBase.has(idx) ? "" : e));
      }
      let metodo = "GET", corpo = null;
      if (chamada === "api.post") { metodo = "POST"; corpo = arg2; }
      else if (chamada === "api.patch") { metodo = "PATCH"; corpo = arg2; }
      else if (chamada === "api.delete") metodo = "DELETE";
      else if (chamada === "sb" || chamada.startsWith("fetch"))
        ({ metodo, corpo } = corpoDeOpts());

      const destino = validarCaminho(schema, caminho, exprs, ctx);
      if (!destino) continue;
      if (destino.rpc) {
        if (metodo === "GET" && destino.paramsRpc.length) {
          const chaves = new Set(destino.paramsRpc.map((p) => p.split("=")[0]));
          validarArgsRpc(schema, destino.rpc, chaves, ctx);
        } else {
          const { chaves } = registrarCorpo(corpo);
          validarArgsRpc(schema, destino.rpc, chaves, ctx);
          validarJsonbRpc(schema, destino.rpc, t, corpo, ini, ctx);
        }
      } else if (metodo === "POST" || metodo === "PATCH" || metodo === "PUT") {
        if (!corpo) {
          ctx.erro(`${metodo} em ${destino.recurso} sem corpo reconhecivel (fail-closed)`);
          continue;
        }
        const { chaves, literais } = registrarCorpo(corpo);
        validarEscrita(schema, destino.recurso, chaves, ctx, literais);
      }
    }
  }
  return { erros, dinamicos, contagens };
}

// Dinamicos encontrados x allowlist contada: divergencia = erro.
export function conferirAllowlist(dinamicos, allowlist = ALLOWLIST_DINAMICOS) {
  const erros = [];
  const chave = (d) => `${d.arquivo}|${d.tipo}|${d.trecho}`;
  const encontrados = new Map();
  for (const d of dinamicos) {
    if (!encontrados.has(chave(d))) encontrados.set(chave(d), []);
    encontrados.get(chave(d)).push(d);
  }
  const permitidos = new Map(allowlist.map((a) => [chave(a), a]));
  for (const [k, lista] of encontrados) {
    const a = permitidos.get(k);
    if (!a) {
      erros.push(`dinamico sem allowlist (${lista.length}x): ${k} ` +
        `(linhas ${lista.map((d) => d.linha).join(",")})`);
    } else if (a.quantidade !== lista.length) {
      erros.push(`dinamico com contagem divergente: ${k} ` +
        `esperado ${a.quantidade}, encontrado ${lista.length}`);
    }
  }
  for (const [k, a] of permitidos) {
    if (!encontrados.has(k))
      erros.push(`allowlist velha (dinamico sumiu): ${k} esperado ${a.quantidade}`);
  }
  return erros;
}

// Dinamicos da allowlist que da para resolver e validar de verdade:
// fragmentos do Super, coluna/tabela vindas de literais dos chamadores
// e chaves computadas vindas de props literais. Padrao sumido = erro
// (extra velho nao passa em silencio).
export function validarDinamicosResolvidos(schema, fontes) {
  const erros = [];
  let validados = 0;
  const porNome = new Map(fontes.map((f) => [f.nome, f.texto]));
  const ctxExtra = (onde) => ({
    contagens: { select: 0, filtros: 0, order: 0, onConflict: 0,
      escrita: 0, embeds: 0, caminhos: 0, valoresDinamicos: 0 },
    erro: (msg) => erros.push(`dinamico resolvido ${onde}: ${msg}`),
    dinamico: (tipo, trecho) =>
      erros.push(`dinamico resolvido ${onde}: fragmento com ${tipo} '${trecho}'`),
  });
  const exigirColuna = (rel, coluna, onde) => {
    if (!schema.relacoes.get(rel)?.colunas.has(coluna))
      erros.push(`dinamico resolvido ${onde}: coluna '${coluna}' inexistente em ${rel}`);
    else validados++;
  };

  // Super: fragmentos de filtro/embed da lista de times
  const superTexto = porNome.get("src/Super.jsx");
  if (superTexto) {
    for (const nome of ["filtroNomeQ", "filtroStatusQ", "filtroUfQ", "cidadeEmbed", "idsFiltroQ"]) {
      const re = new RegExp(String.raw`const ${nome}\s*=[^;]*`, "s");
      const m = re.exec(superTexto);
      if (!m) { erros.push(`dinamico resolvido Super.${nome}: atribuicao sumiu`); continue; }
      const templates = [...m[0].matchAll(/`([^`]*)`/g)].map((x) => x[1]);
      if (!templates.length) {
        erros.push(`dinamico resolvido Super.${nome}: sem fragmento literal`);
        continue;
      }
      for (const frag of templates) {
        const exprs = [];
        const caminho = `time?select=id_time${frag.replace(/\$\{[^}]*\}/g, () => {
          exprs.push("valor");
          return `${PLACEHOLDER}${exprs.length - 1}${PLACEHOLDER}`;
        })}`;
        validarCaminho(schema, caminho, exprs, ctxExtra(`Super.${nome}`));
        validados++;
      }
    }
    for (const nome of ["filtroNomeMensQ", "idsDoAdminQ", "idsPorTelQ"]) {
      const re = new RegExp(String.raw`const ${nome}\s*=[\s\S]*?(?=\n  const |\n  useEffect|\n  const \{)`);
      const m = re.exec(superTexto);
      if (!m) { erros.push(`dinamico resolvido Super.${nome}: atribuicao sumiu`); continue; }
      const templates = [...m[0].matchAll(/`([^`]*)`/g)].map((x) => x[1])
        .filter((frag) => frag.startsWith("&"));
      if (!templates.length) {
        erros.push(`dinamico resolvido Super.${nome}: sem fragmento literal`);
        continue;
      }
      for (const frag of templates) {
        const exprs = [];
        const caminho = `time?select=id_time${frag.replace(/\$\{[^}]*\}/g, () => {
          exprs.push("valor");
          return `${PLACEHOLDER}${exprs.length - 1}${PLACEHOLDER}`;
        })}`;
        validarCaminho(schema, caminho, exprs, ctxExtra(`Super.${nome}`));
        validados++;
      }
    }
    // v1.120: selectTimesSuper (lista + CSV) -- colunas de topo
    // existem em time; embeds (temporada/usuario_time/observacao)
    // validados pelo caminho completo nas chamadas literais.
    const mSel = /const selectTimesSuper\s*=\s*`([^`]*)`/.exec(superTexto);
    if (!mSel) erros.push("dinamico resolvido Super.selectTimesSuper: atribuicao sumiu");
    else {
      let resto = mSel[1];
      let nivel = 0; let atual = "";
      const colunas = [];
      for (const ch of resto) {
        if (ch === "(") nivel++;
        if (ch === ")") nivel--;
        if (ch === "," && nivel === 0) { colunas.push(atual); atual = ""; }
        else atual += ch;
      }
      if (atual) colunas.push(atual);
      for (const col of colunas) {
        const nome = col.trim().split("(")[0];
        if (nome && !col.includes("(")) exigirColuna("time", nome, "Super.selectTimesSuper");
        else if (nome) validados++;
      }
    }
    // Super: ordemCampo (inicial + cabecalhos clicaveis)
    const camposOrdem = new Set();
    const mIni = /const \[ordemCampo[^\]]*\]\s*=\s*useState\("([a-z_]+)"\)/.exec(superTexto);
    if (mIni) camposOrdem.add(mIni[1]);
    for (const m of superTexto.matchAll(/\[\s*"[^"]*"\s*,\s*"([a-z_]+)"\s*\]/g))
      camposOrdem.add(m[1]);
    if (!camposOrdem.size)
      erros.push("dinamico resolvido Super.ordemCampo: nenhum campo literal achado");
    for (const campo of camposOrdem) exigirColuna("time", campo, "Super.ordemCampo");
  }

  // sincronizarMovimentoUnico(coluna, id, body): literais dos chamadores
  let chamadoresColuna = 0;
  for (const fonte of fontes) {
    for (const m of fonte.texto.matchAll(
        /sincronizarMovimentoUnico\(\s*"([a-z_]+)"\s*,\s*[^,]+,\s*([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\)/g)) {
      chamadoresColuna++;
      exigirColuna("movimento_caixa", m[1], `${fonte.nome} sincronizarMovimentoUnico`);
      const corpo = resolverIdent(fonte.texto, m[2], m.index);
      if (!corpo) {
        erros.push(`dinamico resolvido ${fonte.nome}: corpo '${m[2]}' do movimento nao resolvido`);
        continue;
      }
      const { chaves, dinamicos } = chavesDoCorpo(fonte.texto, corpo, m.index);
      for (const d of dinamicos)
        erros.push(`dinamico resolvido ${fonte.nome}: corpo do movimento com ${d.tipo} '${d.trecho}'`);
      for (const chave of chaves)
        exigirColuna("movimento_caixa", chave, `${fonte.nome} corpo movimento`);
    }
  }
  if (!chamadoresColuna)
    erros.push("dinamico resolvido sincronizarMovimentoUnico: nenhum chamador literal");

  // jogos: ${tabela}?${idCol}= (partida|encontro) + field="..." 
  const jogos = porNome.get("src/admin/jogos.jsx");
  if (jogos) {
    const tabelas = [...jogos.matchAll(
      /const tabela = tipo === "partida" \? "partida" : "encontro";\s*const idCol = tipo === "partida" \? "id_partida" : "id_encontro";/g)];
    if (!tabelas.length)
      erros.push("dinamico resolvido jogos.tabela/idCol: padrao sumiu");
    for (const rel of ["partida", "encontro"]) {
      exigirColuna(rel, "votacao_craque", "jogos.tabela");
      exigirColuna(rel, "id_craque", "jogos.tabela");
    }
    exigirColuna("partida", "id_partida", "jogos.idCol");
    exigirColuna("encontro", "id_encontro", "jogos.idCol");
    const fields = [...jogos.matchAll(/\bfield="([a-z_]+)"/g)].map((m) => m[1]);
    if (!fields.length)
      erros.push("dinamico resolvido jogos.field: nenhum field literal");
    for (const f of new Set(fields)) exigirColuna("participacao", f, "jogos.field");
  }

  // encontros/eventos: atualizarCampo(x, "coluna", ...) e lista de campos
  const encontros = porNome.get("src/admin/encontros.jsx");
  if (encontros) {
    const cols = new Set(
      [...encontros.matchAll(/atualizarCampo\(\s*[a-zA-Z_$][\w$]*\s*,\s*"([a-z_]+)"/g)]
        .map((m) => m[1]));
    const mLista = /\[\s*("[a-z_]+ "(?:\s*,\s*"[a-z_]+")*)\s*\]\.map\(campo/.exec(
      encontros.replace(/"([a-z_]+)"/g, '"$1 "'));
    if (mLista)
      for (const m of mLista[1].matchAll(/"([a-z_]+) /g)) cols.add(m[1]);
    if (!cols.size)
      erros.push("dinamico resolvido encontros.campo: nenhum campo literal");
    for (const c of cols) exigirColuna("encontro_participacao", c, "encontros.campo");
  }
  const eventos = porNome.get("src/admin/eventos.jsx");
  if (eventos) {
    const cols = new Set(
      [...eventos.matchAll(/atualizarCampo\(\s*[a-zA-Z_$][\w$]*\s*,\s*"([a-z_]+)"/g)]
        .map((m) => m[1]));
    if (!cols.size)
      erros.push("dinamico resolvido eventos.campo: nenhum campo literal");
    for (const c of cols) exigirColuna("evento_vendedor", c, "eventos.campo");
  }

  // excluirCadastro({tabela, idCol}): pares literais dos chamadores
  let paresExclusao = 0;
  for (const fonte of fontes) {
    for (const m of fonte.texto.matchAll(
        /excluirCadastro\(\{tabela:"([a-z_]+)",idCol:"([a-z_]+)"/g)) {
      paresExclusao++;
      if (!schema.relacoes.has(m[1]))
        erros.push(`dinamico resolvido excluirCadastro: tabela '${m[1]}' inexistente`);
      else exigirColuna(m[1], m[2], `${fonte.nome} excluirCadastro`);
    }
  }
  if (!paresExclusao)
    erros.push("dinamico resolvido excluirCadastro: nenhum chamador literal");

  // salvarMensalidadeComCaixa(body, ...): chaves do body dos chamadores
  let chamadoresMens = 0;
  for (const fonte of fontes) {
    for (const m of fonte.texto.matchAll(
        /salvarMensalidadeComCaixa\(\s*([a-zA-Z_$][a-zA-Z0-9_$]*)\s*,/g)) {
      if (/function\s*$/.test(fonte.texto.slice(Math.max(0, m.index - 20), m.index)))
        continue;
      chamadoresMens++;
      const corpo = resolverIdent(fonte.texto, m[1], m.index);
      if (!corpo) {
        erros.push(`dinamico resolvido ${fonte.nome}: corpo '${m[1]}' da mensalidade nao resolvido`);
        continue;
      }
      const { chaves, dinamicos } = chavesDoCorpo(fonte.texto, corpo, m.index);
      for (const d of dinamicos)
        erros.push(`dinamico resolvido ${fonte.nome}: corpo da mensalidade com ${d.tipo} '${d.trecho}'`);
      for (const chave of chaves)
        exigirColuna("mensalidade", chave, `${fonte.nome} corpo mensalidade`);
    }
  }
  if (!chamadoresMens)
    erros.push("dinamico resolvido salvarMensalidadeComCaixa: nenhum chamador");

  return { erros, validados };
}

// ------------------------------------------------------------------ CLI
function lerFontes(dir, base = dir) {
  return readdirSync(dir).sort().flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return lerFontes(caminho, base);
    if (!/\.(js|jsx)$/.test(nome) || /\.test\.(js|jsx)$/.test(nome)) return [];
    return [{ nome: caminho.replaceAll("\\", "/"), texto: readFileSync(caminho, "utf8") }];
  });
}

// v1.118 (auditoria v1.115 banco M3): default do supabase_admin
// concede tudo a anon/authenticated p/ objeto futuro e nao da p/
// revogar (42501). Delta que cria tabela public tem de ligar RLS
// no MESMO arquivo -- tabela nova nunca nasce aberta esperando o
// proximo delta. Snapshot (1o arquivo da cadeia) fica fora: ele
// reproduz o estado fotografado, com RLS no proprio arquivo.
export function conferirRlsDeltas(arquivos) {
  const erros = [];
  for (const { nome, texto } of arquivos) {
    const limpo = limparSql(texto).toLowerCase();
    for (const m of limpo.matchAll(
      /create table (?:if not exists )?(?:public\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/g)) {
      const tabela = m[1];
      const reRls = new RegExp(
        `alter table (?:if exists )?(?:public\\.)?"?${tabela}"?\\s+enable row level security`);
      if (!reRls.test(limpo))
        erros.push(`${nome}: create table ${tabela} sem enable row ` +
          `level security no mesmo delta (v1.118 M3)`);
    }
  }
  return erros;
}

export function validarRepo(raiz = ".") {
  const erros = [];
  const dirBanco = join(raiz, "docs/banco");
  const presentes = readdirSync(dirBanco).filter((n) => n.endsWith(".sql.txt"));
  for (const nome of CADEIA_BANCO)
    if (!existsSync(join(dirBanco, nome)))
      erros.push(`cadeia do banco: arquivo ausente ${nome}`);
  for (const nome of presentes)
    if (!CADEIA_BANCO.includes(nome) && !(nome in FORA_DA_CADEIA))
      erros.push(`cadeia do banco: ${nome} fora da cadeia ordenada ` +
        `(entrar em docs/banco/cadeia.json na ordem certa ou em fora_da_cadeia)`);
  for (const nome of Object.keys(FORA_DA_CADEIA))
    if (!presentes.includes(nome))
      erros.push(`cadeia do banco: FORA_DA_CADEIA velho, ${nome} sumiu`);
  const arquivos = CADEIA_BANCO
    .filter((nome) => existsSync(join(dirBanco, nome)))
    .map((nome) => ({ nome, texto: readFileSync(join(dirBanco, nome), "utf8") }));
  const schema = montarSchema(arquivos);
  erros.push(...schema.erros);
  erros.push(...conferirRlsDeltas(arquivos.slice(1)));
  const dirEdgeNomes = join(raiz, "supabase/functions");
  schema.edgeFunctions = new Set(existsSync(dirEdgeNomes)
    ? readdirSync(dirEdgeNomes).filter((n) =>
        statSync(join(dirEdgeNomes, n)).isDirectory() && n !== "node_modules")
    : []);
  const fontes = lerFontes(join(raiz, "src")).map((f) => ({
    ...f,
    nome: f.nome.startsWith(raiz) && raiz !== "."
      ? f.nome.slice(raiz.length).replace(/^\//, "")
      : f.nome.replace(/^\.\//, ""),
  }));
  const frente = validarFontes(schema, fontes);
  erros.push(...frente.erros);
  erros.push(...conferirAllowlist(
    frente.dinamicos.filter((d) => d.tipo !== "jsonb-sem-chaves")));
  erros.push(...conferirAllowlist(
    frente.dinamicos.filter((d) => d.tipo === "jsonb-sem-chaves"),
    ALLOWLIST_JSONB_SEM_CHAVES));
  const literais = validarLiteraisForaRest(schema, fontes);
  erros.push(...literais.erros);
  const extras = validarDinamicosResolvidos(schema, fontes);
  erros.push(...extras.erros);
  // v1.97 (C5): Edge Functions no mesmo contrato (supabase-js + fetch REST)
  const dirEdge = join(raiz, "supabase/functions");
  const fontesEdge = existsSync(dirEdge)
    ? readdirSync(dirEdge).sort()
        .filter((n) => statSync(join(dirEdge, n)).isDirectory())
        .map((n) => join(dirEdge, n, "index.ts"))
        .filter((caminho) => existsSync(caminho))
        .map((caminho) => ({
          nome: caminho.replaceAll("\\", "/").replace(/^\.\//, ""),
          texto: readFileSync(caminho, "utf8"),
        }))
    : [];
  const edge = validarEdge(schema, fontesEdge);
  erros.push(...edge.erros);
  erros.push(...conferirAllowlist(edge.dinamicos, ALLOWLIST_EDGE));
  const edgeFetch = validarFontes(schema, fontesEdge);
  erros.push(...edgeFetch.erros);
  return { erros, schema, frente, extras, edge, edgeFetch, literais };
}

function main() {
  const { erros, schema, frente, extras, edge, edgeFetch, literais } = validarRepo(".");
  const tabelas = [...schema.relacoes.values()].filter((r) => r.tipo === "tabela").length;
  const views = [...schema.relacoes.values()].filter((r) => r.tipo === "view").length;
  const c = frente.contagens;
  const porTipo = {};
  for (const d of frente.dinamicos) porTipo[d.tipo] = (porTipo[d.tipo] || 0) + 1;
  if (erros.length) {
    console.error(`Contrato QUEBRADO (${erros.length} erro(s)):`);
    for (const e of erros) console.error(` - ${e}`);
    process.exit(1);
  }
  console.log(
    `Contrato ok: schema ordenado ${CADEIA_BANCO.length} arquivos, ` +
    `${tabelas} tabelas + ${views} views, ${schema.funcoes.size} funcoes, ` +
    `${schema.fks.length} FKs. Front: ${c.chamadas} chamadas, ` +
    `${c.caminhos} caminhos, ${c.select} colunas select, ${c.embeds} embeds, ` +
    `${c.filtros} filtros, ${c.order} order, ${c.onConflict} on_conflict/columns, ` +
    `${c.escrita} chaves insert/update, ${c.rpcChamadas} chamadas RPC ` +
    `(${c.rpcArgs} args), ${c.corposResolvidos} corpos resolvidos, ` +
    `${c.valoresDinamicos} valores dinamicos. Dinamicos na allowlist contada: ` +
    `${frente.dinamicos.length} (${Object.entries(porTipo)
      .map(([k, v]) => `${k}=${v}`).join(", ")}), ` +
    `${extras.validados} resolvidos e validados, ${c.foraEscopo} fetch fora do REST, ` +
    `${c.jsonbChaves} chaves jsonb, ${c.tiposLiterais || 0} tipos literais criticos, ` +
    `${c.authValidados || 0} auth + ${c.bucketsValidados || 0} storage + ` +
    `${c.edgeValidadas || 0} functions fora do REST validados ` +
    `(${literais.buckets} bucket= + ${literais.auth} sbAuth literais, ` +
    `${schema.buckets.size} buckets na cadeia). Edge: ${edge.contagens.chamadas} .from(), ` +
    `${edge.contagens.select} colunas select, ${edge.contagens.filtros} filtros, ` +
    `${edge.contagens.escrita} chaves insert/update, ${edge.contagens.rpcChamadas} RPC, ` +
    `${edgeFetch.contagens.chamadas} fetch REST validados.`);
}

if (process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href) main();
