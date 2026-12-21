import { SUPABASE_URL as ERR_URL, SUPABASE_KEY as ERR_KEY, SUPABASE_CONFIGURADO } from './supabaseConfig';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { sanitizarTextoLog as _sanitizarTextoLog, urlSegura, rotaPermiteAnalytics, classificarRota } from './regras';
import { traduzirSalvo, IdiomaProvider, useIdioma } from './i18n';
// v1.52 performance: cada rota baixa só o seu pacote (React.lazy).
// Antes era um bundle único: link de confirmação baixava Admin+Super.
const App = React.lazy(() => import(/* webpackChunkName: "app" */ './App'));
const AdminApp = React.lazy(() => import(/* webpackChunkName: "admin" */ './Admin'));
const SuperApp = React.lazy(() => import(/* webpackChunkName: "super" */ './Super'));
const RecuperarSenha = React.lazy(() => import(/* webpackChunkName: "recuperar" */ './RecuperarSenha'));
const Confirmar = React.lazy(() => import(/* webpackChunkName: "confirmar" */ './Confirmar'));
const Craque = React.lazy(() => import(/* webpackChunkName: "craque" */ './Craque'));
const Conheca = React.lazy(() => import(/* webpackChunkName: "conheca" */ './Conheca'));

// Detecção de rota inline (mesma regra dos ehLink* de cada tela) para não
// importar os módulos só para decidir qual carregar.
const ehLinkRecuperacao = () => { const h = window.location.hash || ''; return h.includes('type=recovery') && h.includes('access_token='); };
const path = window.location.pathname;
const rota = classificarRota(path);
const isAdmin = rota === 'admin';
const isSuper = rota === 'super';
const isConheca = rota === 'conheca';
const isRecuperacao = ehLinkRecuperacao();
const isConfirmacao = rota === 'confirmar';
const isCraque = rota === 'craque';
const is404 = rota === '404' && !ehLinkRecuperacao();

// ── Monitor de erros ─────────────────────────────────────────────
// Captura erros não tratados de TODOS os apps e grava em log_erro no
// Supabase (fire-and-forget). O Super mostra tudo na aba 🐞 Erros.
const ERR_APP = isCraque ? 'craque' : isConfirmacao ? 'confirmar' : isRecuperacao ? 'recuperar' : isSuper ? 'super' : isAdmin ? 'admin' : isConheca ? 'conheca' : 'publico';

const _errVistos = new Set(); // dedup por sessão
let _errCota = 5;             // no máx. 5 registros por sessão (evita loop gravar milhares)

// v1.55: token de confirmar/craque (?t=) e de recuperação (#access_token=)
// nunca pode ir para o log de erros — nem na URL, nem dentro de mensagem/stack.
function _urlSeguraLog() { return (urlSegura(window.location.href).page_location || window.location.pathname || '').slice(0, 500); }

function _hashErr(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h >>> 0); }

// Ruído de EXTENSÕES/RECURSOS do navegador (não é erro do nosso código).
// Ex.: carteira cripto do Brave (window.ethereum), modo leitor/tradutor
// (__firefox__), e o "Script error." genérico de scripts de outra origem.
const _RUIDO = [
  'window.ethereum', 'ethereum.selectedAddress', 'selectedAddress',
  '__firefox__', 'firefox__reader', 'reader',
  'evmAsk', 'web3', 'metamask', 'solana', 'phantom',
  'chrome-extension://', 'moz-extension://', 'safari-extension://', 'safari-web-extension://',
  'ResizeObserver loop', 'Non-Error promise rejection',
];
function _ehRuido(msg, stack) {
  const alvo = (msg + ' ' + stack).toLowerCase();
  // "Script error." puro (sem stack útil) = erro de script de outra origem (extensão)
  if (/^script error\.?$/i.test(String(msg || '').trim()) && !stack) return true;
  return _RUIDO.some((p) => alvo.includes(p.toLowerCase()));
}

export function reportarErro(mensagem, stack, origem) {
  try {
    // v1.86: demo nao polui o log de erros do Super.
    try { const tok = sessionStorage.getItem('ndc_token') || '';
      const payload = tok.split('.')[1];
      if (payload && JSON.parse(decodeURIComponent(escape(atob(payload.replace(/-/g,'+').replace(/_/g,'/'))))).email === 'vemtestar@nerddocampo.com.br') return;
    } catch { /* segue */ }
    const msg = _sanitizarTextoLog(mensagem || 'erro desconhecido').slice(0, 500);
    const st = _sanitizarTextoLog(stack || '').slice(0, 4000);
    if (_ehRuido(msg, st)) return; // ignora ruído de extensão de navegador
    const hash = _hashErr(ERR_APP + '|' + msg + '|' + st.split('\n')[0]);
    if (_errVistos.has(hash) || _errCota <= 0) return;
    _errVistos.add(hash); _errCota--;
    let idTime = null;
    try { idTime = Number(sessionStorage.getItem('ndc_id_time')) || null; } catch { /* best-effort */ }
    if (!SUPABASE_CONFIGURADO) return;
    fetch(`${ERR_URL}/rest/v1/log_erro`, {
      method: 'POST',
      headers: { apikey: ERR_KEY, Authorization: `Bearer ${ERR_KEY}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({
        app: ERR_APP,
        hash,
        versao: (typeof window !== 'undefined' && window.__NDC_VERSAO) || process.env.REACT_APP_VERSION || null,
        mensagem: msg,
        stack: st,
        origem: origem ? _sanitizarTextoLog(origem).slice(0, 200) : null,
        url: _urlSeguraLog(),
        navegador: String(navigator.userAgent).slice(0, 300),
        id_time: idTime,
      }),
    }).catch(() => { /* best-effort: monitor nunca pode quebrar o app */ });
  } catch { /* best-effort */ }
}

window.addEventListener('error', (e) => reportarErro(e?.message, e?.error?.stack, 'window.onerror'));
window.addEventListener('unhandledrejection', (e) => reportarErro(e?.reason?.message || String(e?.reason || ''), e?.reason?.stack, 'promise'));

// Textos da tela fatal/carregamento no idioma salvo (fora do React,
// sem dicionário: são só 4 frases).
const _TEXTOS_FATAL = {
  pt: { titulo: 'Ops! Algo deu errado por aqui.', texto: 'O erro já foi registrado automaticamente e vamos corrigir. Recarregar a página geralmente resolve — seus dados estão salvos na nuvem.', recarregar: '🔄 Recarregar', carregando: 'CARREGANDO…' },
  en: { titulo: 'Oops! Something went wrong here.', texto: 'The error was logged automatically and we will fix it. Reloading the page usually solves it — your data is saved in the cloud.', recarregar: '🔄 Reload', carregando: 'LOADING…' },
  es: { titulo: '¡Uy! Algo salió mal por acá.', texto: 'El error ya se registró automáticamente y lo vamos a corregir. Recargar la página suele resolverlo: tus datos están guardados en la nube.', recarregar: '🔄 Recargar', carregando: 'CARGANDO…' },
};
function _textoFatal() {
  let idioma = 'pt';
  try { idioma = sessionStorage.getItem('nerd_idioma') || localStorage.getItem('nerd_idioma') || 'pt'; } catch (e) { /* padrão pt */ }
  return _TEXTOS_FATAL[idioma] || _TEXTOS_FATAL.pt;
}

// Error Boundary: erro de renderização não vira tela branca — mostra uma tela
// amigável, registra o erro e oferece recarregar.
class ErroFatal extends React.Component {
  constructor(props) { super(props); this.state = { erro: null }; }
  static getDerivedStateFromError(erro) { return { erro }; }
  componentDidCatch(erro, info) {
    reportarErro(erro?.message, (erro?.stack || '') + '\n[componente]' + String(info?.componentStack || '').slice(0, 1200), 'render');
  }
  render() {
    if (this.state.erro) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#0B3D2E', color: '#F0E8D0', fontFamily: "'Oswald','Arial Narrow',Arial,sans-serif", padding: 24, textAlign: 'center' }}>
          <div style={{ fontSize: 54, marginBottom: 14 }}>😵‍💫</div>
          <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 10 }}>{_textoFatal().titulo}</div>
          <div style={{ fontSize: 14, color: '#A8C3B2', maxWidth: 430, lineHeight: 1.6, marginBottom: 24 }}>
            {_textoFatal().texto}
          </div>
          <button onClick={() => window.location.reload()}
            style={{ background: '#E8A020', color: '#0B3D2E', border: 'none', borderRadius: 10, fontFamily: 'inherit', fontWeight: 800, fontSize: 15, padding: '13px 32px', cursor: 'pointer', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            {_textoFatal().recarregar}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function Pagina404() {
  return (
    <main id="conteudo" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#0B3D2E', color: '#F0E8D0', fontFamily: "'Oswald','Arial Narrow',Arial,sans-serif", padding: 24, textAlign: 'center' }}>
      <div style={{ fontSize: 54, marginBottom: 14 }}>🧭</div>
      <h1 style={{ fontSize: 26, fontWeight: 800, margin: '0 0 10px' }}>{traduzirSalvo('rota404.titulo')}</h1>
      <p style={{ fontSize: 15, color: '#A8C3B2', maxWidth: 440, lineHeight: 1.6, margin: '0 0 24px' }}>{traduzirSalvo('rota404.texto')}</p>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
        <a href="/" style={{ background: '#E8A020', color: '#0B3D2E', borderRadius: 10, fontWeight: 800, fontSize: 15, padding: '13px 28px', textDecoration: 'none', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{traduzirSalvo('link.ir_inicio')}</a>
        <a href="/conheca" style={{ background: 'none', border: '1px solid #E8A020', color: '#E8A020', borderRadius: 10, fontWeight: 800, fontSize: 15, padding: '13px 28px', textDecoration: 'none', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{traduzirSalvo('link.conhecer')}</a>
      </div>
    </main>
  );
}

// v1.99 (M6): aviso de offline em qualquer rota (antes: silencio e
// erro cru nas telas). Some sozinho quando a conexao volta.
function AvisoOffline() {
  const { t } = useIdioma();
  const [offline, setOffline] = React.useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  React.useEffect(() => {
    const off = () => setOffline(true);
    const on = () => setOffline(false);
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on); };
  }, []);
  if (!offline) return null;
  return (
    <div role="alert" style={{ position: 'fixed', left: 12, right: 12, bottom: 12, zIndex: 10001, background: '#E8A020', color: '#0B3D2E', borderRadius: 10, padding: '12px 16px', fontFamily: "'Oswald','Arial Narrow',Arial,sans-serif", fontWeight: 700, fontSize: 14, textAlign: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.35)' }}>
      📴 {t('comum.sem_conexao')}
    </div>
  );
}

// v1.89 skip-link: primeiro Tab pula menu/cabecalho direto pro conteudo.
function SkipLink() {
  return (
    <a href="#conteudo" className="ndc-skip-link"
      onClick={(e) => { const alvo = document.getElementById('conteudo') || document.querySelector('main, h1'); if (alvo) { e.preventDefault(); alvo.setAttribute('tabIndex', '-1'); alvo.focus(); } }}>
      {traduzirSalvo('comum.pular_conteudo')}
    </a>
  );
}

// v1.90 titulo por rota (App publico sobrescreve com o nome do time).
try {
  const _titulos = { admin: 'titulo_rota.admin', super: 'titulo_rota.super', conheca: 'titulo_rota.conheca', confirmar: 'titulo_rota.confirmar', craque: 'titulo_rota.craque', '404': 'titulo_rota.404' };
  document.title = traduzirSalvo(isRecuperacao ? 'titulo_rota.recuperar' : (_titulos[rota] || 'publico.titulo_site'));
} catch (e) { /* titulo padrao do HTML */ }
const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <ErroFatal>
      <React.Suspense fallback={<div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', justifyContent: 'center', background: '#0B3D2E', color: '#A8C3B2', fontFamily: "'Oswald','Arial Narrow',Arial,sans-serif", fontSize: 15, letterSpacing: '0.06em' }}><img src="/logo.webp" alt="" width="72" height="72" style={{ borderRadius: '50%', animation: 'pulse 1.2s ease-in-out infinite' }} />{_textoFatal().carregando}</div>}>
        <SkipLink /><IdiomaProvider><AvisoOffline /></IdiomaProvider>{is404 ? <Pagina404 /> : isCraque ? <Craque /> : isConfirmacao ? <Confirmar /> : isRecuperacao ? <RecuperarSenha /> : isSuper ? <SuperApp /> : isAdmin ? <AdminApp /> : isConheca ? <Conheca /> : <App />}
      </React.Suspense>
    </ErroFatal>
  </React.StrictMode>
);


// v1.72: service worker registrado pelo bundle (antes era script inline,
// o que obrigava CSP script-src 'unsafe-inline').
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* best-effort */ });
  });
}

// v1.72/v1.86.2: Google Analytics só no domínio oficial, em rota pública
// sem token e sem sessão logada. Dev/preview/local, rota logada (/admin,
// /super) e link com token (/confirmar, /craque, recuperação) nunca
// carregam script de terceiro nem contam como usuário. Page_view
// sanitizado (v1.55): só caminho e parâmetros públicos time/cadastro.
(function carregarAnalyticsPublico() {
  try {
    let logado = false;
    try { logado = !!(sessionStorage.getItem('ndc_token') || sessionStorage.getItem('ndc_super_token')); } catch { logado = true; }
    if (!rotaPermiteAnalytics(window.location.pathname, window.location.hash, window.location.hostname, logado)) return;
    if (window.__ndcAnalytics) return;
    window.__ndcAnalytics = true;
    const segura = urlSegura(window.location.href);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', 'G-QVW29B1FDL', {
      send_page_view: false,
      page_location: segura.page_location,
      page_path: segura.page_path,
      page_referrer: segura.page_referrer || '',
    });
    window.gtag('event', 'page_view', segura);
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=G-QVW29B1FDL';
    document.head.appendChild(script);
  } catch (e) { /* analytics nunca pode quebrar o app */ }
})();
