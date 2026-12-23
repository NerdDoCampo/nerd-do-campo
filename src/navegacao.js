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

// v1.120 (auditoria v1.118 telas M-T7): sessao expirada preserva o
// digitado e a rota. Antes limparIdentidade derrubava formulario
// longo sem rascunho e voltava p/ Inicio. O rascunho guarda valor
// dos campos visiveis (main/modal) por rotulo+ocorrencia -- senha,
// arquivo e busca NUNCA entram -- em sessionStorage (morre com a
// aba), amarrado ao e-mail: relogin de outra conta descarta.
export const RASCUNHO_SESSAO_CHAVE = "ndc_rascunho_sessao_expirada";

function rotuloDoCampo(el, doc) {
  if (el.id) {
    const lab = doc.querySelector(`label[for="${el.id}"]`);
    if (lab && lab.textContent.trim()) return lab.textContent.trim();
  }
  return (el.getAttribute && (el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.getAttribute("name"))) || "";
}
function camposDoFormulario(doc) {
  const raizes = doc.querySelectorAll('main, [role="dialog"]');
  const vistos = new Set();
  const campos = [];
  raizes.forEach((raiz) => {
    raiz.querySelectorAll("input, select, textarea").forEach((el) => {
      if (vistos.has(el)) return;
      vistos.add(el);
      const tipo = String(el.type || "text").toLowerCase();
      if (["password", "file", "hidden", "button", "submit", "search"].includes(tipo)) return;
      if (el.disabled) return;
      campos.push(el);
    });
  });
  return campos;
}
export function capturarCamposFormulario(doc = document) {
  const contagem = {};
  const saida = [];
  camposDoFormulario(doc).forEach((el) => {
    const rotulo = rotuloDoCampo(el, doc);
    if (!rotulo) return;
    const ocorrencia = contagem[rotulo] || 0;
    contagem[rotulo] = ocorrencia + 1;
    const tipo = String(el.type || "text").toLowerCase();
    if (tipo === "checkbox" || tipo === "radio") {
      saida.push({ rotulo, ocorrencia, tipo, marcado: !!el.checked });
    } else if (String(el.value ?? "") !== "") {
      saida.push({ rotulo, ocorrencia, tipo, valor: String(el.value) });
    }
  });
  return saida;
}
function restaurarCamposInterno(campos, doc) {
  if (!Array.isArray(campos) || !campos.length) return [];
  const contagem = {};
  const porChave = {};
  camposDoFormulario(doc).forEach((el) => {
    const rotulo = rotuloDoCampo(el, doc);
    if (!rotulo) return;
    const ocorrencia = contagem[rotulo] || 0;
    contagem[rotulo] = ocorrencia + 1;
    porChave[`${rotulo}#${ocorrencia}`] = el;
  });
  const restaurados = [];
  campos.forEach((c) => {
    const el = porChave[`${c.rotulo}#${c.ocorrencia}`];
    if (!el) return;
    try {
      if (c.tipo === "checkbox" || c.tipo === "radio") {
        if (el.checked === c.marcado) return;
        el.click();
      } else if (el.tagName === "SELECT") {
        // Select nasce com a 1a opcao: "vazio" nao existe; restaura
        // uma vez se difere (o agendamento nao repete campo feito).
        if (String(el.value ?? "") === String(c.valor ?? "")) return;
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLSelectElement.prototype, "value")?.set;
        if (setter) setter.call(el, c.valor); else el.value = c.valor;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      } else {
        // v1.122 (auditoria v1.121 telas M-T3): so campo VAZIO.
        // Antes restaurava 3x por cima: correcao digitada em <3s
        // apos o relogin era revertida pelo timer seguinte e o
        // toast repetia. Campo ja preenchido (servidor ou
        // correcao do usuario) nunca e sobrescrito.
        if (String(el.value ?? "") !== "") return;
        const proto = el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        if (setter) setter.call(el, c.valor); else el.value = c.valor;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      restaurados.push(c);
    } catch (e) { /* campo sumiu no caminho: segue os outros */ }
  });
  return restaurados;
}
export function restaurarCamposFormulario(campos, doc = document) {
  return restaurarCamposInterno(campos, doc).length;
}
// v1.122 (M-T3): agenda a restauracao do rascunho UMA vez por
// campo. As tentativas (modulo lazy pode montar depois do login)
// so preenchem campo ainda vazio e param quando tudo restaurou;
// aoRestaurar (toast) dispara uma unica vez e aoTerminar (limpar
// o rascunho) tambem. Correcao digitada entre tentativas fica.
export function agendarRestauracaoRascunho(campos, {
  aoRestaurar, aoTerminar, intervalos = [600, 1500, 3000],
  doc = document, agendar = setTimeout,
} = {}) {
  const total = Array.isArray(campos) ? campos.length : 0;
  if (!total) { if (aoTerminar) aoTerminar(0); return; }
  let restaurados = 0;
  let avisou = false;
  let pendentes = [...campos];
  const tentar = (i) => {
    // Campo ja restaurado sai da lista: select/checkbox corrigidos
    // pelo usuario depois nao sao revertidos na tentativa seguinte.
    const feitos = restaurarCamposInterno(pendentes, doc);
    restaurados += feitos.length;
    pendentes = pendentes.filter((c) => !feitos.includes(c));
    if (restaurados > 0 && !avisou) {
      avisou = true;
      if (aoRestaurar) aoRestaurar(restaurados);
    }
    if (restaurados >= total || i >= intervalos.length - 1) {
      if (aoTerminar) aoTerminar(restaurados);
      return;
    }
    agendar(() => tentar(i + 1), intervalos[i + 1] - intervalos[i]);
  };
  agendar(() => tentar(0), intervalos[0]);
}
export function salvarRascunhoSessao(dados, storage = sessionStorage) {
  try { storage.setItem(RASCUNHO_SESSAO_CHAVE, JSON.stringify({ ...dados, em: Date.now() })); return true; }
  catch (e) { return false; }
}
export function lerRascunhoSessao(storage = sessionStorage) {
  try {
    const bruto = storage.getItem(RASCUNHO_SESSAO_CHAVE);
    if (!bruto) return null;
    const dados = JSON.parse(bruto);
    // Rascunho velho (mais de 2h) nao ressuscita formulario esquecido.
    if (!dados || Date.now() - (dados.em || 0) > 2 * 60 * 60 * 1000) return null;
    return dados;
  } catch (e) { return null; }
}
export function limparRascunhoSessao(storage = sessionStorage) {
  try { storage.removeItem(RASCUNHO_SESSAO_CHAVE); } catch (e) { /* best-effort */ }
}

// v1.122 (auditoria v1.121 telas B-T6): mes/ano "atual" pela parede
// America/Sao_Paulo (mesma referencia do hojeLocalYMD), nao pelo
// relogio/fuso do aparelho -- gestor viajando ou com fuso errado
// abria mensalidades/visao geral no mes errado na virada.
export function mesAnoParede(agora = new Date()) {
  try {
    const partes = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit",
    }).formatToParts(agora);
    const ano = Number(partes.find((x) => x.type === "year")?.value);
    const mes = Number(partes.find((x) => x.type === "month")?.value);
    if (ano && mes) return { mes, ano };
  } catch (e) { /* sem Intl/fuso: cai no relogio local abaixo */ }
  return { mes: agora.getMonth() + 1, ano: agora.getFullYear() };
}
