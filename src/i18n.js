import { createContext, useContext, useState, useCallback, useMemo, useEffect, useRef } from "react";
import PT from "./i18n/pt";

// ── Idiomas suportados ──────────────────────────────────────────
// Adicionar um novo idioma: (1) incluir aqui, (2) criar a chave em
// src/i18n/<codigo>.js e registrar em CARREGADORES abaixo, (3) nas telas que usam arrays de
// conteúdo por idioma (ex: SECOES/FAQ do Conheca), adicionar a nova
// chave lá também. Uma chave ausente sempre cai no português (nunca
// mostra a chave crua pro usuário).
export const IDIOMAS = [
  { codigo: "pt", bandeira: "🇧🇷", nome: "Português" },
  { codigo: "en", bandeira: "🇺🇸", nome: "English" },
  { codigo: "es", bandeira: "🇪🇸", nome: "Español" },
];
const IDIOMA_PADRAO = "pt";
const CHAVE_STORAGE = "nerd_idioma";
export function localeAtual(codigo) {
  const mapa = { pt: "pt-BR", es: "es-ES", en: "en-US" };
  return mapa[codigo] || mapa.pt;
}
// Idioma por aba: sessionStorage guarda a escolha DESTA aba; localStorage
// é só a preferência inicial de aba nova. Sem isso, trocar o idioma numa
// aba (ex.: /confirmar em EN) vazava a data formatada pra outra aba em PT.
export function idiomaDoNavegador() {
  const nav = String(navigator.language || "").slice(0, 2).toLowerCase();
  return IDIOMAS.some(i => i.codigo === nav) ? nav : IDIOMA_PADRAO;
}
export function idiomaSalvo() {
  try { return sessionStorage.getItem(CHAVE_STORAGE) || localStorage.getItem(CHAVE_STORAGE) || idiomaDoNavegador(); }
  catch (e) { return idiomaDoNavegador(); }
}
export function localeSalvo() { return localeAtual(idiomaSalvo()); }
// Manual do usuário por idioma (v1.70): EN/ES têm PDF próprio.
export function manualDoIdioma(codigo, versao = process.env.REACT_APP_VERSION || "1.127.0") {
  const arquivo = codigo === "en" ? "manual-en.pdf" : codigo === "es" ? "manual-es.pdf" : "manual.pdf";
  return `/${arquivo}?v=${versao}`;
}

// ── Dicionários por idioma (v1.57) ──────────────────────────────
// Português vai no pacote principal: é o padrão e o fallback de
// qualquer chave ausente. Inglês e espanhol são chunks próprios,
// baixados só quando o idioma é usado pela primeira vez — quem usa
// PT não baixa EN/ES. Troca de idioma espera o chunk chegar (sem
// flash de português); se o download falhar, cai no PT.
const CARREGADORES = {
  en: () => import(/* webpackChunkName: "i18n-en" */ "./i18n/en"),
  es: () => import(/* webpackChunkName: "i18n-es" */ "./i18n/es"),
};
const cache = { pt: PT };
const pendentes = {};
export function carregarIdioma(codigo) {
  if (cache[codigo]) return Promise.resolve(cache[codigo]);
  if (!CARREGADORES[codigo]) return Promise.resolve(PT);
  if (!pendentes[codigo]) {
    pendentes[codigo] = CARREGADORES[codigo]()
      .then(m => { cache[codigo] = m.default || m; return cache[codigo]; })
      .catch(() => { delete pendentes[codigo]; return PT; });
  }
  return pendentes[codigo];
}
// v1.78: placeholder repetido substitui todos e valor com $&/{x} nao
// corrompe nem reexpande (replacer como funcao, uma passada so).
export function aplicarVars(texto, vars) {
  if (!vars) return texto;
  return String(texto).replace(/\{(\w+)\}/g, (m, k) =>
    Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k] ?? "") : m);
}
function textoDe(idioma, chave, vars) {
  const texto = (cache[idioma] && cache[idioma][chave]) ?? PT[chave] ?? chave;
  return aplicarVars(texto, vars);
}

// ── Contexto ─────────────────────────────────────────────────────
const IdiomaContext = createContext(null);

export function IdiomaProvider({ children }) {
  const [idioma, setIdiomaState] = useState(idiomaSalvo);
  const [, setVersao] = useState(0);

  // Idioma salvo EN/ES: baixa o chunk e rerenderiza quando chegar.
  // Até lá t() cai no PT (nunca chave crua).
  useEffect(() => {
    if (!cache[idioma]) carregarIdioma(idioma).then(() => setVersao(v => v + 1));
  }, [idioma]);

  const seqIdioma = useRef(0);
  const setIdioma = useCallback((novo) => {
    const seq = ++seqIdioma.current;
    const aplicar = () => {
      if (seq !== seqIdioma.current) return; // troca mais nova venceu
      setIdiomaState(novo);
      try { sessionStorage.setItem(CHAVE_STORAGE, novo); } catch (e) { /* segue só na memória */ }
      try { localStorage.setItem(CHAVE_STORAGE, novo); } catch (e) { /* preferência inicial indisponível */ }
    };
    if (cache[novo] || !CARREGADORES[novo]) aplicar();
    else carregarIdioma(novo).then(aplicar);
  }, []);

  const t = useCallback((chave, vars) => textoDe(idioma, chave, vars), [idioma]);

  const value = useMemo(() => ({ idioma, setIdioma, t }), [idioma, setIdioma, t]);
  try { document.documentElement.lang = ({ pt:"pt-BR", en:"en", es:"es" })[idioma] || idioma; } catch (e) {}
  // v1.127 (M10): idioma salvo EN/ES nao pinta em portugues ate o
  // chunk chegar (flash). Segura com placeholder neutro sem texto;
  // PT (padrao, no bundle) pinta na hora como antes.
  if (!cache[idioma]) {
    return (
      <IdiomaContext.Provider value={value}>
        <div aria-busy="true" style={{ minHeight: "100dvh", background: "#0B3D2E" }} />
      </IdiomaContext.Provider>
    );
  }
  return <IdiomaContext.Provider value={value}>{children}</IdiomaContext.Provider>;
}

// Tradução fora do React (helpers globais sem hook: cards, planilhas,
// mensagens de regra). Se o chunk ainda não chegou, dispara o
// download e devolve o fallback PT nesta chamada.
export function traduzirSalvo(chave, vars) {
  const idioma = idiomaSalvo();
  if (!cache[idioma]) carregarIdioma(idioma);
  return textoDe(idioma, chave, vars);
}

export function useIdioma() {
  const ctx = useContext(IdiomaContext);
  if (!ctx) throw new Error("useIdioma precisa ser usado dentro de <IdiomaProvider>");
  return ctx;
}

// ── Seletor visual (bandeiras) ────────────────────────────────────
// C = paleta de cores do arquivo que está chamando (cada app tem a sua,
// mas todas usam os mesmos nomes: gold, dim, border, cream, surf2).
function BandeiraIdioma({ codigo, tamanho = 20 }) {
  // SVGs próprios evitam que as bandeiras sejam exibidas como letras (BR/US/ES)
  // em computadores Windows sem suporte a emojis de bandeira.
  const comum = { width: tamanho, height: Math.round(tamanho * 0.68), viewBox: "0 0 30 20", role: "img", "aria-hidden": true, focusable: "false" };
  if (codigo === "pt") return (
    <svg {...comum}>
      <rect width="30" height="20" rx="2" fill="#009739" />
      <path d="M15 2.3 27 10 15 17.7 3 10Z" fill="#FFDF00" />
      <circle cx="15" cy="10" r="4.4" fill="#002776" />
      <path d="M11.2 8.9 Q15 7.8 18.8 10.3" fill="none" stroke="#FFFFFF" strokeWidth="0.75" />
    </svg>
  );
  if (codigo === "en") return (
    <svg {...comum}>
      <rect width="30" height="20" rx="2" fill="#FFFFFF" />
      <path d="M0 0H30V2H0ZM0 4H30V6H0ZM0 8H30V10H0ZM0 12H30V14H0ZM0 16H30V18H0Z" fill="#B22234" />
      <rect width="13" height="10.8" rx="1" fill="#3C3B6E" />
      {Array.from({ length: 9 }, (_, n) => <circle key={n} cx={1.7 + (n % 3) * 4} cy={1.6 + Math.floor(n / 3) * 3.2} r="0.55" fill="#FFFFFF" />)}
    </svg>
  );
  return (
    <svg {...comum}>
      <rect width="30" height="20" rx="2" fill="#AA151B" />
      <path d="M0 5H30V15H0Z" fill="#F1BF00" />
    </svg>
  );
}

export function SeletorIdioma({ C, tamanho = 15 }) {
  const { idioma, setIdioma, t } = useIdioma();
  return (
    <div role="group" aria-label={t("comum.selecionar_idioma")} style={{ display: "flex", alignItems: "center", gap: 5 }}>
      {IDIOMAS.map(i => (
        <button key={i.codigo} type="button" onClick={() => setIdioma(i.codigo)} title={i.nome} aria-label={i.nome}
          aria-pressed={idioma === i.codigo}
          style={{
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            minWidth: 44, minHeight: 44,
            background: idioma === i.codigo ? `${C.gold}22` : "transparent",
            border: `1px solid ${idioma === i.codigo ? C.gold : "transparent"}`, borderRadius: 7,
            padding: "4px 6px", cursor: "pointer", opacity: idioma === i.codigo ? 1 : 0.82,
          }}>
          <BandeiraIdioma codigo={i.codigo} tamanho={tamanho + 5} />
        </button>
      ))}
    </div>
  );
}

// ── PENDÊNCIAS (próximas versões) ───────────────────────────────
// - Super.jsx: não migrado, por decisão do dono (foco por último,
//   talvez nem traduzir).
// - Dado gravado (nome de posição/tipo/time, observações) segue como
//   cadastrado, sem tradução.
