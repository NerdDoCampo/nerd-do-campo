// v1.101 (T-1/T-2): helpers puros de URL/historico e de erro de chunk.
// Separados das telas para testar comportamento (push x replace, nao
// empilhar duplicado, aba valida) sem montar Admin/App/Super inteiros.

// Monta "pathname?search#hash" aplicando mudancas de query:
// valor null/undefined/"" remove o parametro; resto grava String(valor).
export function urlComParams(atual, mudancas) {
  const u = new URL(atual, "http://local");
  for (const [chave, valor] of Object.entries(mudancas || {})) {
    if (valor === null || valor === undefined || valor === "") u.searchParams.delete(chave);
    else u.searchParams.set(chave, String(valor));
  }
  return u.pathname + u.search + u.hash;
}

// Aplica push/replace sem empilhar entrada identica a atual.
// Retorna true se escreveu no historico.
export function aplicarHistorico(modo, url, win) {
  const w = win === undefined ? (typeof window !== "undefined" ? window : null) : win;
  if (!w || !w.history || !w.location) return false;
  const atual = w.location.pathname + w.location.search + w.location.hash;
  if (url === atual) return false;
  if (modo === "replace") w.history.replaceState(null, "", url);
  else w.history.pushState(null, "", url);
  return true;
}

// Falha ao baixar pacote lazy (modulo nunca aberto + offline, ou deploy
// novo trocou o hash do chunk). Nao e erro de render: merece tela
// offline propria com retry, nao a tela fatal generica.
export function ehErroChunk(erro) {
  const msg = String((erro && (erro.name + " " + erro.message)) || erro || "");
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i.test(msg);
}

export const ABAS_SUPER = ["visao", "times", "mensalidades", "solicitacoes", "solic_admin", "avaliacoes", "erros", "tipos", "cidades", "config", "ajuda"];
export function abaSuperValida(valor) {
  return ABAS_SUPER.includes(valor) ? valor : "times";
}

// Aba publica compartilhavel (?aba=calendario). Indice 0 = visao geral,
// sem parametro (URL limpa do link ja compartilhado ?time=).
export const ABAS_PUBLICAS = ["visao", "calendario", "elenco", "estatisticas", "gols"];
export function abaPublicaValida(valor) {
  const i = ABAS_PUBLICAS.indexOf(valor);
  return i >= 0 ? i : 0;
}

// v1.115 (auditoria v1.112 telas B-T10): parametro presente mas fora
// da lista nao some em silencio -- quem chama avisa e cai no padrao.
export function parametroInvalido(valor, validos) {
  return valor != null && valor !== "" && !validos.includes(valor);
}
