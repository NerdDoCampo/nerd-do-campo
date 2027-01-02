import { SUPABASE_URL, SUPABASE_KEY } from "./supabaseConfig";
import { useRegistrarAtualizando, IndicadorAtualizando, SinalAtualizando, propsAtualizando } from "./atualizando";
import React, { useState, useEffect, useCallback, useRef, useMemo, useId } from "react";
import { useModalAcessivel } from "./modalAcessivel";
import { ModalBase, ToastBase, SpinnerBase, useConfirmBase, useToastBase } from "./modalBase";
import { montarCsv, planoPaginacao, caminhoPagina, fetchComTimeoutECorpo, criarErroSuper } from "./regras";
import { urlComParams, aplicarHistorico, abaSuperValida, capturarCamposFormulario, agendarRestauracaoRascunho, salvarRascunhoSessao, lerRascunhoSessao, limparRascunhoSessao, mesAnoParede } from "./navegacao";

// Formatação regional usada nos painéis do Super.
const localeNerd = () => {
  try {
    const idioma = localStorage.getItem("nerd_idioma");
    return idioma === "en" ? "en-US" : idioma === "es" ? "es-ES" : "pt-BR";
  } catch (e) {
    return "pt-BR";
  }
};

// ── Supabase ──────────────────────────────────────────────────

let SESSION_TOKEN = sessionStorage.getItem("ndc_super_token") || null;
let REFRESH_TOKEN = sessionStorage.getItem("ndc_super_refresh") || null;

const UFS_BR = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
// Nome comparável: sem acento/caixa/espaço repetido ("Futebol  de Campo" = "futebol de campo").
const nomeNormalizado = (s) => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
// Duplicada mesclada pelo SQL (inativa + sufixo no nome) não é posição de verdade:
// some da gestão e das seleções; o histórico continua no banco.
const RE_POSICAO_MESCLADA = /\s*\(duplicad[ao] mesclad[ao] em #\d+\)\s*$/i;
const posicaoMesclada = (pos) => RE_POSICAO_MESCLADA.test(String(pos?.nome || ""));
const posicaoAtivaLimpa = (pos) => !!pos && !pos.data_fim && !posicaoMesclada(pos);


// v1.55: senha provisória forte e aleatória (nunca padrão nome+4 dígitos).
// 16 caracteres sem ambíguos (0/O, 1/l/I), com maiúscula, minúscula, número
// e símbolo garantidos, sorteados com crypto.getRandomValues.
function gerarSenhaProvisoria() {
  const grupos = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "!@#$%*-_+"];
  const todos = grupos.join("");
  const sortear = (alfabeto) => {
    const limite = Math.floor(256 / alfabeto.length) * alfabeto.length;
    const buf = new Uint8Array(1);
    do { window.crypto.getRandomValues(buf); } while (buf[0] >= limite);
    return alfabeto[buf[0] % alfabeto.length];
  };
  const chars = grupos.map(sortear);
  while (chars.length < 16) chars.push(sortear(todos));
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint8Array(1); window.crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1); [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
function senhaProvisoriaForte(senha) {
  const s = String(senha || "");
  return s.length >= 12 && /[A-Z]/.test(s) && /[a-z]/.test(s) && /\d/.test(s) && /[^A-Za-z0-9]/.test(s);
}
const MSG_SENHA_FRACA = "Senha provisória fraca: use o botão Gerar (mínimo 12 caracteres, com maiúscula, minúscula, número e símbolo).";

// v1.91: toda chamada de rede do Super passa por aqui — falha de rede
// (Safari: "Load failed") vira PT amigavel com o detalhe preservado.
// v1.108: idem cobrindo a leitura do corpo (ler roda com o timer
// armado; cabecalho entregue + corpo pendurado nao prende a tela).
async function fetchSuperECorpo(url, opts, ler) {
  try { return await fetchComTimeoutECorpo(url, opts, ler); }
  catch (e) { throw criarErroSuper(e, 0); }
}

async function sbAuth(path, body) {
  return fetchSuperECorpo(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }, async (res) => res.json());
}

// Renova o access_token usando o refresh_token. Retorna true se renovou.
async function renovarToken() {
  if (!REFRESH_TOKEN) return false;
  try {
    const res = await sbAuth("token?grant_type=refresh_token", { refresh_token: REFRESH_TOKEN });
    if (res?.access_token) {
      SESSION_TOKEN = res.access_token;
      sessionStorage.setItem("ndc_super_token", res.access_token);
      if (res.refresh_token) { REFRESH_TOKEN = res.refresh_token; sessionStorage.setItem("ndc_super_refresh", res.refresh_token); }
      return true;
    }
  } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
  return false;
}

// Limpa a sessão e força relogin (chamado quando o refresh falha).
function encerrarSessao() {
  SESSION_TOKEN = null; REFRESH_TOKEN = null;
  sessionStorage.removeItem("ndc_super_token");
  sessionStorage.removeItem("ndc_super_refresh");
  window.dispatchEvent(new CustomEvent("ndc-sessao-expirada"));
}

// v1.66: sair revoga a sessão no Auth (refresh deixa de valer).
async function revogarSessaoSuper() {
  if (!SESSION_TOKEN) return;
  try {
    await Promise.race([
      fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SESSION_TOKEN}`, "Content-Type": "application/json" },
        body: "{}",
      }),
      new Promise(r => setTimeout(r, 2000)),
    ]);
  } catch (e) { /* limpeza local acontece de qualquer forma */ }
}

async function sb(path, opts = {}, _jaTentou = false) {
  // v1.77: lista sem limit (ou limit > 1.000) pagina até acabar — sem
  // truncamento silencioso nos contadores/listas do Super.
  const plano = planoPaginacao(path, opts.method);
  if (plano && !_jaTentou) {
    const todos = [];
    for (let offset = 0; ; offset += plano.pagina) {
      const pagina = plano.total === null ? plano.pagina
        : Math.min(plano.pagina, plano.total - todos.length);
      if (pagina <= 0) return todos;
      const lote = await sb(caminhoPagina(path, offset, pagina), opts);
      if (!Array.isArray(lote)) return lote;
      todos.push(...lote);
      if (lote.length < pagina) return todos;
    }
  }
  // v1.96 (C1): headers por ultimo — com ...opts depois, opts.headers
  // (upsert da observacao) substituia apikey/Authorization e dava 401.
  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SESSION_TOKEN || SUPABASE_KEY}`,
    "Content-Type": "application/json",
    Prefer: opts.prefer || "return=representation",
    ...opts.headers,
  };
  const pacote = await fetchSuperECorpo(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers },
    async (res) => ({ status: res.status, ok: res.ok, txt: await res.text() }));
  // Token expirado: tenta renovar UMA vez e repete a chamada.
  if (pacote.status === 401 && !_jaTentou && SESSION_TOKEN) {
    const renovou = await renovarToken();
    if (renovou) return sb(path, opts, true);
    encerrarSessao();
    throw new Error("Sua sessão expirou. Faça login novamente.");
  }
  if (!pacote.ok) throw criarErroSuper(pacote.txt, pacote.status);
  return pacote.txt ? JSON.parse(pacote.txt) : null;
}

async function _escrita(p, opts, permitirZero) {
  const res = await sb(p, { ...opts, prefer:"return=representation" });
  if (!permitirZero && (!Array.isArray(res) || res.length === 0))
    throw new Error("Nada foi alterado — você pode não ter permissão ou o registro já foi removido.");
  return res;
}
const api = {
  get:    (p)      => sb(p),
  getAll: async (p) => {
    const todos = []; const pagina = 1000;
    for (let offset = 0; ; offset += pagina) {
      const lote = await sb(caminhoPagina(p, offset, pagina));
      if (!Array.isArray(lote)) return lote;
      todos.push(...lote);
      if (lote.length < pagina) return todos;
    }
  },
  post:   (p, b)   => sb(p, { method:"POST",   body:JSON.stringify(b) }),
  patch:  (p, b, opts) => _escrita(p, { method:"PATCH", body:JSON.stringify(b) }, opts?.permitirZero),
  delete: (p, opts)    => _escrita(p, { method:"DELETE" }, opts?.permitirZero),
};

// v1.72: observação do Super mora em time_observacao_super (RLS só
// superadmin), não mais em time.observacao_super — qualquer membro do
// time lia a coluna via REST. Embed vem objeto ou array conforme o FK.
const achatarObservacaoSuper = (tm) => ({
  ...tm,
  observacao_super: (Array.isArray(tm?.time_observacao_super)
    ? tm.time_observacao_super[0]?.observacao
    : tm?.time_observacao_super?.observacao) || null,
});
async function salvarObservacaoSuper(idTime, valor) {
  const texto = String(valor || "").trim();
  if (!texto) {
    await api.delete(`time_observacao_super?id_time=eq.${idTime}`, { permitirZero: true });
    return;
  }
  await sb(`time_observacao_super?on_conflict=id_time`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify({ id_time: idTime, observacao: texto, atualizado_em: new Date().toISOString() }),
  });
}

// ── Paleta ────────────────────────────────────────────────────
const C = {
  bg:"#0B1A2E", surface:"#0F2340", surf2:"#163060",
  border:"#1E3A5F", borderCampo: "#5B84C4" /* v1.130 M4: >=3:1 sobre surf2 azul */, gold:"#E8A020", cream:"#F0E8D0",
  // v1.69 contraste AA sobre surf2 (fundo mais claro): dim 6,3:1,
  // win 6,4:1, loss 6,5:1. winBg/lossBg = fundo de botão c/ texto branco.
  dim:"#9DB8D9",
  win:"#81C784", winBg:"#2E7D32", loss:"#FF9E94", lossBg:"#C62828",
};

// ── Atoms (acessíveis — mesmo padrão do Admin v1.23.0, paleta azul) ──
function Card({ children, style: s = {}, className, ...p }) {
  return <div className={className} {...p} style={{ background:C.surface, borderRadius:12, border:`1px solid ${C.border}`, ...s }}>{children}</div>;
}
function Btn({ children, variant="primary", onClick, disabled, motivoTravado, style:s={}, type="button" }) {
  const motivoId = useId();
  // v1.77: trava de reentrada desde o primeiro clique (ação assíncrona
  // trava o próprio botão até terminar). v1.126 (telas M2): trava por
  // aria-disabled + guarda lógica, nunca disabled (foco não cai no body).
  const [ocupado, setOcupado] = useState(false);
  const travado = disabled || ocupado;
  const bg = travado?C.surf2:variant==="primary"?C.gold:variant==="danger"?C.lossBg:C.surf2;
  const color = travado?C.dim:variant==="primary"?"#0B1A2E":variant==="danger"?"#FFFFFF":C.cream;
  const clicar = async (e) => {
    if (travado) { e.preventDefault(); return; }
    if (!onClick) return;
    const r = onClick(e);
    if (r && typeof r.then === "function") {
      setOcupado(true);
      try { await r; } finally { setOcupado(false); }
    }
  };
  return (<>
    <button type={type} data-variant={variant} onClick={clicar} aria-disabled={travado || undefined} aria-busy={ocupado || undefined}
      aria-describedby={travado && motivoTravado ? motivoId : undefined}
      style={{ background:bg, color, border:"none", borderRadius:8, padding:"9px 18px", minHeight:44, fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:travado?"not-allowed":"pointer", textTransform:"uppercase", letterSpacing:"0.06em", ...s }}>{children}</button>
    {travado && motivoTravado && <span id={motivoId} style={{ position:"absolute", width:1, height:1, overflow:"hidden", clip:"rect(0 0 0 0)", whiteSpace:"nowrap" }}>{motivoTravado}</span>}
  </>);
}
function Input({ label, error, style:s={}, maxLength, ...p }) {
  const id = useId();
  const errId = `${id}-err`;
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:5, minWidth:0, ...s }}>
      {label && <label htmlFor={id} style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700 }}>{label}</label>}
      <input id={id} maxLength={maxLength ?? ((p.type === undefined || p.type === "text" || p.type === "search") ? 500 : undefined)} aria-invalid={error ? true : undefined} aria-describedby={error ? errId : undefined} {...p}
        style={{ background:C.surf2, border:`1px solid ${error?C.loss:C.border}`, borderRadius:8, padding:"9px 12px", minHeight:44, color:C.cream, fontFamily:"inherit", fontSize:14, width:"100%", boxSizing:"border-box" }}/>
      {error && <span id={errId} role="alert" style={{ color:C.loss, fontSize:13 }}>{error}</span>}
    </div>
  );
}
function Select({ label, children, style:s={}, ...p }) {
  const id = useId();
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:5, minWidth:0, ...s }}>
      {label && <label htmlFor={id} style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700 }}>{label}</label>}
      <select id={id} {...p} style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, padding:"9px 12px", minHeight:44, color:C.cream, fontFamily:"inherit", fontSize:14, width:"100%", boxSizing:"border-box" }}>{children}</select>
    </div>
  );
}
// v1.114 (M-T7): implementacao unica em ./modalBase.jsx (Admin x
// Super); aqui so paleta azul e textos pt fixos (Super fora do i18n).
function Spinner() {
  return <SpinnerBase paleta={C} rotulo="Carregando" />;
}
function Toast({ msg, type, onClose }) {
  return <ToastBase msg={msg} type={type} onClose={onClose} paleta={C} fecharRotulo="Fechar aviso" />;
}
function Modal({ title, children, onClose, size="md", bloqueado=false, ariaLabel, ariaDescribedby }) {
  return (
    <ModalBase title={title} onClose={onClose} size={size} bloqueado={bloqueado} paleta={C} Btn={Btn} Card={Card} ariaLabel={ariaLabel} ariaDescribedby={ariaDescribedby}
      textos={{ fechar: "Fechar", descartarTitulo: "Você alterou campos desta janela. Fechar agora descarta as alterações não salvas.", continuarEditando: "Continuar editando", descartar: "Descartar alterações" }}>
      {children}
    </ModalBase>
  );
}
// ── Confirmação estilizada: substitui o window.confirm() nativo ──
// Uso: const { confirmar, dialogo } = useConfirm();  →  renderize {dialogo} no JSX
function useConfirm() {
  return useConfirmBase({ Modal, Btn, paleta: C, textos: { titulo: "Confirmar", cancelar: "Cancelar", confirmar: "Confirmar" } });
}
// ── Copiar com fallback: clipboard falha em contexto não-seguro/iOS antigo ──
async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = texto; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.focus(); ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch { return false; }
  }
}

const _leiturasFalhadas = new Set();
function _avisarLeitura() { try { window.dispatchEvent(new CustomEvent("ndc-erro-leitura")); } catch(e) {} }
function useQuery(fetcher, deps=[], opts={}) {
  // v1.82: dado carrega a geração (identidade do load = dependências)
  // que o produziu. Trocar time/temporada/mês aposenta o dado anterior
  // já no render — ele nunca aparece como se fosse do novo — e reload
  // durante leitura em curso NÃO é ignorado: dispara leitura nova e
  // só a última geração escreve (resposta antiga que chega depois é
  // descartada pelo _seq). Erro de reload não zera dado da MESMA
  // geração (erro nunca vira vazio/zerado).
  const [estado, setEstado]   = useState({ chave: null, data: null });
  const [loading, setLoading] = useState(true);
  const [erroEstado, setErroEstado] = useState({ chave: null, msg: null });
  const _seq = useRef(0);
  const load = useCallback(() => {
    const seq = ++_seq.current;
    setLoading(true); setErroEstado({ chave: load, msg: null });
    return (async () => {
      try {
        const r = await fetcher();
        if (_seq.current === seq) { setEstado({ chave: load, data: r }); _leiturasFalhadas.delete(load); _avisarLeitura(); }
        return r;
      } catch (e) {
        if (_seq.current === seq) {
          // geração concluiu com erro: dado da MESMA geração fica,
          // de geração anterior não ressuscita como atual
          setEstado(prev => ({ chave: load, data: (prev.chave === load || opts.manterAnterior) ? prev.data : null }));
          setErroEstado({ chave: load, msg: e.message }); _leiturasFalhadas.add(load); _avisarLeitura();
        }
        return null;
      } finally {
        if (_seq.current === seq) setLoading(false);
      }
    })();
  }, deps);
  // v1.120 (auditoria v1.118 telas M-T1): reload nao desmonta a tela
  // (loading so sem dado; refreshing com dado). manterAnterior na
  // busca/filtro mantem a lista e o foco do campo ate a nova chegar.
  const data = estado.chave === load ? estado.data
    : (opts.manterAnterior ? estado.data : null);
  const carregando = loading || estado.chave !== load;
  const error = erroEstado.chave === load ? erroEstado.msg : null;
  useEffect(() => { load(); }, [load]);
  useEffect(() => () => { _leiturasFalhadas.delete(load); }, [load]);
  useEffect(() => {
    if (!opts.refetchInterval) return;
    const id = setInterval(() => { load(); }, opts.refetchInterval);
    return () => clearInterval(id);
  }, [load, opts.refetchInterval]);
  const refreshing = carregando && data !== null;
  useRegistrarAtualizando(refreshing); // v1.123 M-T2: barrinha global
  return { data, loading: carregando && data === null, refreshing, error, reload: load };
}

function AvisoErroLeitura() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const h = () => setTick(x => x + 1);
    window.addEventListener("ndc-erro-leitura", h);
    return () => window.removeEventListener("ndc-erro-leitura", h);
  }, []);
  if (_leiturasFalhadas.size === 0) return null;
  return (
    <div role="alert" style={{ position:"fixed", top:12, left:12, right:12, zIndex:10000, margin:"0 auto", maxWidth:720,
      background:"#3D1414", border:"1px solid #E53935", borderRadius:12, padding:"12px 16px",
      display:"flex", gap:12, alignItems:"center", justifyContent:"space-between", boxShadow:"0 8px 30px #00000088" }}>
      <span style={{ color:"#FFCDD2", fontSize:13, fontWeight:700 }}>⚠️ Não foi possível carregar os dados. Nada aqui deve ser lido como vazio ou zerado — tente de novo.</span>
      <Btn onClick={() => { [..._leiturasFalhadas].forEach(fn => fn()); }} style={{ flexShrink:0 }}>Tentar de novo</Btn>
    </div>
  );
}
function useToast() { return useToastBase(); }

// ── LOGIN SUPER ───────────────────────────────────────────────

// ── Badge de solicitações pendentes ──────────────────────────
function BadgePendentes() {
  const { data: pendentes } = useQuery(() =>
    api.get(`solicitacao_time?select=id&status=eq.pendente`),
    [], { refetchInterval: 20000 } // atualiza a cada 20s
  );
  const total = (pendentes||[]).length;
  if (!total) return null;
  return (
    <div style={{ display:"flex", alignItems:"center", gap:6,
      background:"#F4433622", border:"1px solid #F4433644",
      borderRadius:8, padding:"3px 10px", animation:"pulse 2s infinite" }}>
      <div style={{ width:8, height:8, borderRadius:"50%", background:"#F44336" }}/>
      <span style={{ fontSize:12, color:"#FF9E94", fontWeight:800 }}>
        {total} solicitação{total > 1 ? "ões" : ""} pendente{total > 1 ? "s" : ""}
      </span>
    </div>
  );
}

function LoginSuper({ onLogin, aviso }) {
  const [email, setEmail]   = useState("");
  const [senha, setSenha]   = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro]     = useState(aviso || "");
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    setErro(""); setLoading(true);
    let res;
    try { res = await sbAuth("token?grant_type=password", { email: email.trim().toLowerCase(), password: senha }); } // v1.122 B-T9: trim/caixa do e-mail
    catch (e) { setLoading(false); setErro(e.message); return; } // v1.91 rede amigavel, sem travar no loading
    setLoading(false);
    if (res.access_token) {
      SESSION_TOKEN = res.access_token;
      sessionStorage.setItem("ndc_super_token", res.access_token);
      if (res.refresh_token) { REFRESH_TOKEN = res.refresh_token; sessionStorage.setItem("ndc_super_refresh", res.refresh_token); }
      // Verificar se é superadmin
      try {
        const check = await api.get(`usuario_time?user_id=eq.${res.user.id}&role=eq.superadmin`);
        if (check?.length > 0) { onLogin(res); }
        else { SESSION_TOKEN = null; sessionStorage.removeItem("ndc_super_token"); setErro("Acesso negado. Você não é super-admin."); }
      } catch(e) { setErro("Erro ao verificar permissões."); }
    } else { setErro("E-mail ou senha incorretos."); }
  }

  return (
    <main id="conteudo" style={{ minHeight:"100dvh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", padding:16, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif" }}>
      <style>{`html,body{overflow-x:clip;max-width:100vw;} @media(max-width:768px){button{min-height:44px;} input,select,textarea{min-height:44px;max-width:100%;box-sizing:border-box;}}`}</style>
      <style>{`:focus-visible{outline:2px solid ${C.gold} !important;outline-offset:2px;border-radius:8px;}`}</style>
      <Card style={{ width:"100%", maxWidth:380, padding:"32px 24px" }}>
        <div style={{ textAlign:"center", marginBottom:32 }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:12, marginBottom:4 }}>
            <img src="/logo.webp" alt="Nerd do Campo" style={{ width:64, height:64, borderRadius:"50%", objectFit:"cover" }}/>
          </div>
          <div style={{ fontSize:24, fontWeight:800, color:C.cream, textTransform:"uppercase", letterSpacing:"0.08em" }}>Super Admin</div>
          <div style={{ fontSize:13, color:C.gold, marginTop:4, textTransform:"uppercase", letterSpacing:"0.12em" }}>Nerd do Campo</div>
        </div>
        <form onSubmit={e=>{e.preventDefault();handleLogin();}} style={{ display:"flex", flexDirection:"column", gap:16 }}>
          <Input label="E-mail" type="email" name="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="seu@email.com"/>
          <div style={{ position:"relative" }}>
            <Input label="Senha" type={mostrarSenha ? "text" : "password"} name="senha" autoComplete="current-password" value={senha} onChange={e=>setSenha(e.target.value)} style={{ width:"100%" }}/>
            <button type="button" onClick={() => setMostrarSenha(v => !v)}
              aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"} title={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
              style={{ position:"absolute", right:2, bottom:0, background:"none", border:"none", cursor:"pointer", fontSize:17, padding:4, minWidth:44, minHeight:44, lineHeight:1, color:C.dim }}>
              {mostrarSenha ? "🧤" : "⚽"}
            </button>
          </div>
          {erro && <div role="alert" style={{ color:C.loss, fontSize:13, textAlign:"center" }}>{erro}</div>}
          <Btn type="submit" disabled={loading} style={{ marginTop:8, padding:"12px" }}>{loading?"Entrando...":"Entrar"}</Btn>
        </form>
      </Card>
    </main>
  );
}

// ── DASHBOARD SUPER ───────────────────────────────────────────
// v1.122 (auditoria v1.121 telas M-T4): skeleton por card. Numero
// que ainda nao chegou e null (nao 0): card mostra bloco de
// carregando na identidade do Super, nunca zero/"tudo em dia"
// transitorio com cara de fato.
function SkeletonNumero({ largura = 72, altura = 34 }) {
  return <div data-skeleton="true" aria-hidden="true"
    style={{ width:largura, height:altura, borderRadius:8,
      background:C.surf2, border:`1px solid ${C.borderCampo}` }} />;
}
// ── Aba Visão Geral: painel-resumo do Super ──
function VisaoGeralSuper({ totalTimes, totalUsuarios, solPendentes, novosSelf, faixaAtivo=30, faixaRisco=90, onVerRisco }) {
  const hoje = new Date();
  // limites de atividade (configuráveis)
  const dAtivo = new Date(hoje.getTime() - faixaAtivo*24*60*60*1000).toISOString();
  const dRisco = new Date(hoje.getTime() - faixaRisco*24*60*60*1000).toISOString();
  // contagens leves (só ids) por faixa de atividade
  const { data: _resumoAtiv, loading: carregandoResumo } = useQuery(() => api.post(`rpc/times_super_resumo`, {}), []);
  const ativosRec = (_resumoAtiv||[]).filter(t => t.ultima_atividade && t.ultima_atividade >= dAtivo);
  const inativos90 = (_resumoAtiv||[]).filter(t => !t.ultima_atividade || t.ultima_atividade < dRisco);
  const nAtivos = (ativosRec||[]).length;
  const nInativos = (inativos90||[]).length;
  const saudeCarregando = carregandoResumo || _resumoAtiv === null || totalTimes === null;
  const nAtencao = saudeCarregando ? null
    : Math.max(0, totalTimes - nAtivos - nInativos);
  const { mes, ano } = mesAnoParede(hoje); // v1.122 B-T6
  const nomesMes = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  // totais financeiros do mês atual (mesma RPC da aba mensalidade)
  const { data: totaisRpc, loading } = useQuery(() => api.post(`rpc/totais_mensalidade_sistema`, { p_mes: mes, p_ano: ano }), [mes, ano]);
  const _tot = Array.isArray(totaisRpc) ? totaisRpc[0] : totaisRpc;
  const recebido = Number(_tot?.total_recebido || 0);
  const esperado = Number(_tot?.total_esperado || 0);
  const pendente = Number(_tot?.total_pendente || 0);
  const qtdPago = Number(_tot?.qtd_pago || 0);
  const qtdNaoPago = Number(_tot?.qtd_nao_pago || 0);
  const pctPago = esperado > 0 ? Math.round((recebido / esperado) * 100) : 0;
  const fmt = (n) => n.toLocaleString(localeNerd(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const cards = [
    { ic:"🛡️", num: totalTimes === null ? null : totalTimes.toLocaleString(localeNerd()), lbl:"Times cadastrados", cor:C.cream },
    { ic:"✅", num: loading ? null : qtdPago.toLocaleString(localeNerd()), lbl:`Pagantes em ${nomesMes[mes-1]}`, cor:C.win },
    { ic:"💰", num: loading ? null : `R$ ${fmt(recebido)}`, lbl:"Recebido este mês", cor:C.gold },
    { ic:"📬", num: solPendentes === null ? null : solPendentes.toLocaleString(localeNerd()), lbl:"Solicitações pendentes", cor: solPendentes > 0 ? C.loss : C.cream },
    { ic:"🆕", num: novosSelf === null ? null : novosSelf.toLocaleString(localeNerd()), lbl:"Times por autocadastro (7 dias)", cor: novosSelf > 0 ? C.gold : C.cream },
  ];
  const atencaoCarregando = loading || solPendentes === null;

  return (
    <div>
      <div style={{ fontSize:13, color:C.dim, textTransform:"uppercase", letterSpacing:"2px", marginBottom:6 }}>Painel Super Admin</div>
      <div style={{ fontSize:24, fontWeight:800, color:C.cream, marginBottom:22 }}>Visão Geral — {nomesMes[mes-1]} de {ano}</div>

      {/* cards de números */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(220px, 1fr))", gap:16, marginBottom:24 }}>
        {cards.map((c,i) => (
          <div key={i} aria-busy={c.num === null || undefined}
            style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:14, padding:22 }}>
            <div style={{ fontSize:26, marginBottom:12 }}>{c.ic}</div>
            {c.num === null
              ? <><SkeletonNumero /><span role="status" style={{ position:"absolute", width:1, height:1, overflow:"hidden", clip:"rect(0 0 0 0)" }}>Carregando {c.lbl}</span></>
              : <div style={{ fontSize:34, fontWeight:800, color:c.cor, lineHeight:1 }}>{c.num}</div>}
            <div style={{ fontSize:13, color:C.dim, marginTop:8 }}>{c.lbl}</div>
          </div>
        ))}
      </div>

      {/* arrecadação do mês */}
      <div aria-busy={loading || undefined} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:14, padding:24, marginBottom:16 }}>
        <div style={{ fontSize:14, fontWeight:700, textTransform:"uppercase", letterSpacing:"1px", color:C.cream, marginBottom:18 }}>💵 Arrecadação de {nomesMes[mes-1]}</div>
        {loading ? <SkeletonNumero largura={220} altura={20} /> : (
        <div style={{ display:"flex", justifyContent:"space-between", marginBottom:10, fontSize:13, color:C.dim }}>
          <span>Recebido: <b style={{ color:C.win }}>R$ {fmt(recebido)}</b></span>
          <span>Esperado: <b style={{ color:C.cream }}>R$ {fmt(esperado)}</b></span>
          <span>Pendente: <b style={{ color:C.loss }}>R$ {fmt(pendente)}</b></span>
        </div>)}
        <div style={{ height:22, background:C.bg, borderRadius:11, overflow:"hidden" }}>
          <div style={{ width:`${Math.min(100,pctPago)}%`, height:"100%", background:`linear-gradient(90deg, ${C.gold}, ${C.win})`, borderRadius:11, transition:"width 0.4s" }}/>
        </div>
        <div style={{ textAlign:"right", marginTop:8, fontSize:24, fontWeight:800, color:C.gold }}>{loading ? "…" : `${pctPago}%`}</div>
      </div>

      {/* precisa de atenção */}
      <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:14, padding:24 }}>
        <h2 style={{ fontSize:14, fontWeight:700, textTransform:"uppercase", letterSpacing:"1px", color:C.cream, margin:"0 0 16px" }}>⚠️ Precisa de atenção</h2>
        {[
          { nm:`${qtdNaoPago.toLocaleString(localeNerd())} times com mensalidade em aberto`, sub:`Referente a ${nomesMes[mes-1]}`, mostra: qtdNaoPago > 0, cor:C.loss },
          { nm:`${solPendentes} solicitações de cadastro`, sub:"Aguardando sua aprovação", mostra: solPendentes > 0, cor:C.gold },
        ].filter(x => x.mostra).map((x,i) => (
          <div key={i} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"12px 0", borderBottom: i===0 ? `1px solid ${C.border}` : "none" }}>
            <div>
              <div style={{ fontSize:14, color:C.cream, fontWeight:600 }}>{x.nm}</div>
              <div style={{ fontSize:13, color:C.dim }}>{x.sub}</div>
            </div>
            <span style={{ fontSize:12, fontWeight:700, padding:"4px 10px", borderRadius:12, background:x.cor+"22", color:x.cor }}>ver</span>
          </div>
        ))}
        {atencaoCarregando && qtdNaoPago === 0 && !(solPendentes > 0) && (
          <div aria-busy="true" style={{ padding:"8px 0" }}><SkeletonNumero largura={260} altura={18} /></div>
        )}
        {(!atencaoCarregando && qtdNaoPago === 0 && solPendentes === 0) && (
          <div style={{ fontSize:13, color:C.dim, padding:"8px 0" }}>✅ Tudo em dia — nenhuma pendência no momento.</div>
        )}
      </div>

      {/* saúde da base */}
      <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:14, padding:24, marginTop:16 }}>
        <h2 style={{ fontSize:14, fontWeight:700, textTransform:"uppercase", letterSpacing:"1px", color:C.cream, margin:"0 0 6px" }}>🩺 Saúde da base</h2>
        <div style={{ fontSize:13, color:C.dim, marginBottom:18 }}>Com base na última interação de cada time com o sistema.</div>
        {[
          { nm:"Times ativos", sub:`Interagiram nos últimos ${faixaAtivo} dias`, cnt:saudeCarregando ? null : nAtivos, cor:C.win, faixa:null },
          { nm:"Atenção", sub:`Entre ${faixaAtivo} e ${faixaRisco} dias sem interação`, cnt:nAtencao, cor:C.gold, faixa:null },
          { nm:"Em risco", sub:`Mais de ${faixaRisco} dias sem interação`, cnt:saudeCarregando ? null : nInativos, cor:C.loss, faixa:"risco" },
        ].map((x,i) => React.createElement(x.faixa && onVerRisco ? "button" : "div", {
            key: i, type: x.faixa && onVerRisco ? "button" : undefined,
            onClick: x.faixa && onVerRisco ? onVerRisco : undefined,
            "aria-label": x.faixa && onVerRisco ? `${x.nm}: ver lista` : undefined,
            style: { display:"flex", alignItems:"center", gap:14, padding:14, borderRadius:10, marginBottom:10, background:x.cor+"15", border:`1px solid ${x.cor}33`, cursor: x.faixa && onVerRisco ? "pointer" : "default", width:"100%", fontFamily:"inherit", textAlign:"left", color:"inherit" },
          }, <>
            <span style={{ width:12, height:12, borderRadius:"50%", background:x.cor, flexShrink:0 }}/>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:14, fontWeight:600, color:C.cream }}>{x.nm}{x.faixa && onVerRisco && <span style={{ fontSize:12, color:x.cor, marginLeft:8 }}>→ ver lista</span>}</div>
              <div style={{ fontSize:13, color:C.dim }}>{x.sub}</div>
            </div>
            {x.cnt === null ? <SkeletonNumero largura={44} altura={24} />
              : <div style={{ fontSize:22, fontWeight:800, color:x.cor }}>{x.cnt.toLocaleString(localeNerd())}</div>}
          </>))}
      }
      </div>
    </div>
  );
}

function DashboardSuper() {
  // v1.101 (T-2): aba na URL (?aba=) — refresh/deep-link nao perdem
  // o lugar (replace: nao polui o Voltar).
  const [aba, setAba] = useState(() => {
    try { return abaSuperValida(new URLSearchParams(window.location.search).get("aba")); } catch (e) { return "times"; }
  });
  // v1.123 (auditoria v1.121 telas M-T6): Configuracoes inline sem
  // guarda -- trocar de aba perdia nivel/faixas/raio/descricao
  // editados sem aviso. Pendencia sobe do ConfigSistema; sair pede
  // confirmacao (beforeunload mora no ConfigSistema).
  const configPendenteRef = useRef(false);
  const { confirmar: confirmarSaidaConfig, dialogo: dialogoSaidaConfig } = useConfirm();
  async function irAba(id) {
    if (id === aba) return;
    if (aba === "config" && configPendenteRef.current) {
      const sair = await confirmarSaidaConfig(
        "Você alterou configurações e ainda não salvou. Trocar de aba descarta as alterações. Sair mesmo assim?",
        { perigoso: true, textoOk: "Descartar e sair" });
      if (!sair) return;
      configPendenteRef.current = false;
    }
    setAba(id);
    try { aplicarHistorico("replace", urlComParams(window.location.href, { aba: id === "times" ? null : id })); } catch (e) { /* best-effort */ }
  }
  useEffect(() => {
    const onPop = () => {
      try { setAba(abaSuperValida(new URLSearchParams(window.location.search).get("aba"))); } catch (e) { /* mantem */ }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [filtroTime, setFiltroTime] = useState("");
  const [filtroUf, setFiltroUf] = useState("");       // estado
  const [filtroNivel, setFiltroNivel] = useState(""); // nível de mensalidade
  const [filtroStatusTime, setFiltroStatusTime] = useState(""); // ativo/inativo
  const [filtroAtividade, setFiltroAtividade] = useState(""); // "risco" = só times inativos
  const UFS_BR = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
  const [buscaTime, setBuscaTime] = useState(""); // termo efetivamente buscado (com debounce)
  const [limiteTimes, setLimiteTimes] = useState(100); // lote de exibição
  const LOTE_TIMES = 100;

  // debounce: só dispara a busca no servidor 400ms após parar de digitar
  useEffect(() => {
    const id = setTimeout(() => { setBuscaTime(filtroTime); setLimiteTimes(LOTE_TIMES); }, 400);
    return () => clearTimeout(id);
  }, [filtroTime]);

  // busca no servidor: filtra por nome (ilike) e traz só o lote atual
  const filtroNomeQ = buscaTime ? `&nome=ilike.*${encodeURIComponent(buscaTime.replace(/[%_\\]/g, "\\$&"))}*` : "";
  // v1.120 (M-T3): nivel/risco filtram no servidor (RPC super_times_ids
  // devolve os ids; a lista aplica id_time=in.(...) antes do limit).
  // Antes era filtro no cliente sobre o lote de 100: time alem do
  // lote sumia e o CSV parcial parecia total.
  const filtroStatusQ = filtroStatusTime ? `&status=eq.${encodeURIComponent(filtroStatusTime)}` : "";
  // estado fica na cidade-sede: usa embed filter (cidade!inner) quando há UF
  const filtroUfQ = filtroUf ? `&cidade.estado=eq.${filtroUf}` : "";
  const cidadeEmbed = filtroUf ? `,cidade:id_cidade_sede!inner(estado)` : `,cidade:id_cidade_sede(estado)`;
  // faixas de atividade (configuráveis no Super)
  // v1.127 (M10): consultas pesadas so da aba ativa -- abrir em
  // Configuracoes (deep-link) nao dispara times/usuarios/telefones.
  const precisaTimes = aba === "times" || aba === "visao";
  const { data: cfgFaixas } = useQuery(() => precisaTimes ? api.get(`config_sistema?chave=in.(atividade_dias_ativo,atividade_dias_risco)&select=chave,valor`) : Promise.resolve([]), [precisaTimes]);
  const faixaAtivo = Number((cfgFaixas||[]).find(c => c.chave === "atividade_dias_ativo")?.valor) || 30;
  const faixaRisco = Number((cfgFaixas||[]).find(c => c.chave === "atividade_dias_risco")?.valor) || 90;
  // filtro de atividade: "risco" = times sem interação há mais que a faixa de risco
  const _dRisco = new Date(Date.now() - faixaRisco*24*60*60*1000).toISOString();
  const [ordemCampo, setOrdemCampo] = useState("nome");
  const [ordemDir, setOrdemDir] = useState("asc");
  function alternarOrdem(campo) {
    if (ordemCampo === campo) { setOrdemDir(d => d === "asc" ? "desc" : "asc"); }
    else { setOrdemCampo(campo); setOrdemDir("asc"); }
    setLimiteTimes(LOTE_TIMES);
  }
  const filtroServidorAtivo = !!(filtroNivel || filtroAtividade === "risco");
  const { data: _idsFiltro } = useQuery(
    () => !precisaTimes ? Promise.resolve(null)
      : filtroServidorAtivo
      ? api.post(`rpc/super_times_ids`, {
          p_nivel: filtroNivel ? Number(filtroNivel) : null,
          p_risco_antes: filtroAtividade === "risco" ? _dRisco : null,
        })
      : Promise.resolve(null),
    [filtroNivel, filtroAtividade, faixaRisco, precisaTimes],
    { manterAnterior: true }
  );
  const idsFiltroQ = !filtroServidorAtivo ? ""
    : (_idsFiltro && _idsFiltro.length ? `&id_time=in.(${_idsFiltro.join(",")})` : "&id_time=eq.-1");
  const selectTimesSuper = `id_time,nome,escudo_url,id_campo,data_fundacao,numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos,data_fim,tecnico,presidente,vice_presidente,marca_jogos,resp_redes_sociais,resp_eventos,publico,id_tipo_time,id_cidade_sede,status,raio_busca_km,destaque,id_subtipo,modo_gol,temporada(id_temporada,nome),usuario_time(user_id,role),time_observacao_super(observacao)`;
  const { data: _timesRaw, loading, refreshing, reload } = useQuery(
    () => !precisaTimes || (filtroServidorAtivo && _idsFiltro === null)
      ? Promise.resolve([])
      : api.get(`time?select=${selectTimesSuper}${cidadeEmbed}${filtroNomeQ}${idsFiltroQ}${filtroStatusQ}${filtroUfQ}&order=${ordemCampo}.${ordemDir}&limit=${limiteTimes}`),
    [buscaTime, limiteTimes, ordemCampo, ordemDir, idsFiltroQ, filtroStatusTime, filtroUf, precisaTimes],
    { manterAnterior: true }
  );
  const { data: _resumoTimes } = useQuery(() => precisaTimes ? api.post(`rpc/times_super_resumo`, {}) : Promise.resolve([]), [precisaTimes]);
  const _mapaResumo = {}; (_resumoTimes||[]).forEach(r => { _mapaResumo[r.id_time] = r; });
  const times = (_timesRaw || []).map(t => achatarObservacaoSuper({ ...t, ...(_mapaResumo[t.id_time]||{}) }));
  // contagem total de times (query leve, sem trazer os dados) — usa header via select mínimo
  const { data: totalTimesData } = useQuery(() => precisaTimes ? api.getAll(`time?select=id_time&order=id_time.asc`) : Promise.resolve(null), [precisaTimes]);
  const { data: usuarios } = useQuery(() => precisaTimes ? api.getAll(`usuario_time?select=id,user_id,id_time,role,criado_em,telefone,deve_trocar_senha,eh_dono&order=criado_em.desc,id.desc`) : Promise.resolve(null), [precisaTimes]);
  const { data: solPendentes, reload: reloadPendentes } = useQuery(() => api.get(`solicitacao_time?select=id&status=eq.pendente`));
  const { data: solAdminPend, reload: reloadSolAdmin } = useQuery(() => api.get(`solicitacao_admin?select=id&status=eq.pendente`));
  const { data: errosAbertos, reload: reloadErros } = useQuery(() => api.getAll(`log_erro?select=hash&resolvido=eq.false&order=id.asc`));
  const { data: _novosSelf } = useQuery(() => api.get(`solicitacao_time?select=id&origem=eq.self&status=eq.aprovado&criado_em=gte.${new Date(Date.now()-7*86400000).toISOString()}`));
  const nErrosAbertos = useMemo(() => new Set((errosAbertos||[]).map(e=>e.hash)).size, [errosAbertos]);
  const { data: avalPendentes, reload: reloadAvalPend } = useQuery(() => api.get(`avaliacao?select=id&status=eq.pendente`));
  // Telefone e nome do responsável da solicitação (fallback p/ times sem esses dados gravados)
  const { data: _solTelefones } = useQuery(() => aba === "times" ? api.get(`solicitacao_time?select=telefone,nome_responsavel,id_time_criado&id_time_criado=not.is.null&order=id.asc`) : Promise.resolve([]), [aba]);
  const mapaSolTel = useMemo(() => {
    const m = {}; (_solTelefones||[]).forEach(s => { if (s.id_time_criado && s.telefone) m[s.id_time_criado] = s.telefone; });
    return m;
  }, [_solTelefones]);
  const mapaSolNome = useMemo(() => {
    const m = {}; (_solTelefones||[]).forEach(s => { if (s.id_time_criado && s.nome_responsavel) m[s.id_time_criado] = s.nome_responsavel; });
    return m;
  }, [_solTelefones]);
  const { toast, show, close } = useToast();
  const [modalNovoTime, setModalNovoTime]     = useState(false);
  const [modalNovoUser, setModalNovoUser]     = useState(false);
  const [timeSelecionado, setTimeSelecionado] = useState(null);
  const [modalPerms, setModalPerms]           = useState(null); // { user_id, id_time, nome }
  const [modalNivel, setModalNivel]           = useState(null); // time selecionado para editar nível

  const totalTimes    = totalTimesData === null ? null : totalTimesData.length; // v1.122 M-T4: null = carregando, nao 0
  // a lista já vem filtrada do servidor; saber se pode ter mais (lote cheio)
  const podeCarregarMais = (_timesRaw||[]).length >= limiteTimes;

  // v1.120 (M-T3): CSV busca TODOS os times dos filtros no servidor
  // (getAll pagina), nao so o lote carregado na tela.
  const [exportandoCsv, setExportandoCsv] = useState(false);
  async function exportarCSV() {
    if (exportandoCsv) return;
    setExportandoCsv(true);
    let todos;
    try {
      const brutos = await api.getAll(`time?select=${selectTimesSuper}${cidadeEmbed}${filtroNomeQ}${idsFiltroQ}${filtroStatusQ}${filtroUfQ}&order=${ordemCampo}.${ordemDir}`);
      todos = (brutos || []).map(t => achatarObservacaoSuper({ ...t, ...(_mapaResumo[t.id_time]||{}) }));
    } catch (e) {
      show("Erro ao exportar: " + e.message, "error");
      setExportandoCsv(false);
      return;
    }
    setExportandoCsv(false);
    const linhas = todos.map(t => ({
      Time: t.nome || "",
      Estado: t.cidade?.estado || "",
      Nivel: t.nivel_mensalidade ?? "",
      Status: t.status || "",
      Temporadas: (t.temporada||[]).length,
      Admins: (t.usuario_time||[]).length,
      UltimaAtividade: t.ultima_atividade ? new Date(t.ultima_atividade).toLocaleDateString(localeNerd()) : "",
      Fundacao: t.data_fundacao || "",
    }));
    if (!linhas.length) { show("Nada para exportar.", "error"); return; }
    const cols = Object.keys(linhas[0]);
    const csv = montarCsv(cols, linhas.map(l => cols.map(c => l[c])), ",");
    const blob = new Blob(["\ufeff"+csv], { type:"text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `times-nerd-do-campo-${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
    show(`${linhas.length} times exportados (todos os filtrados).`);
  }
  const totalUsuarios = usuarios === null ? null : usuarios.length;
  const totalAdmins   = usuarios === null ? null : usuarios.filter(u=>u.role==="admin").length;

  if (loading && aba === "times") return <Spinner/>; // M10: aba inteira nao espera a lista de times

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:24 }}>
      <Toast {...(toast||{msg:null})} onClose={close}/>
      {dialogoSaidaConfig}

      {/* Abas */}
      <nav aria-label="Seções do painel" style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        {[
          { id:"visao",        label:"📊 Visão Geral" },
          { id:"times",        label:"🏆 Times" },
          { id:"mensalidades", label:"💵 Mensalidades" },
          { id:"solicitacoes", label:`📋 Solicitações${(solPendentes||[]).length > 0 ? ` (${(solPendentes||[]).length})` : ""}` },
          { id:"solic_admin",  label:`👥 Novos Admins${(solAdminPend||[]).length > 0 ? ` (${(solAdminPend||[]).length})` : ""}` },
          { id:"avaliacoes",   label:`⭐ Avaliações${(avalPendentes||[]).length > 0 ? ` (${(avalPendentes||[]).length})` : ""}` },
          { id:"erros",        label:`🐞 Erros${nErrosAbertos > 0 ? ` (${nErrosAbertos})` : ""}` },
          { id:"tipos",        label:"⚽ Tipos de Time" },
          { id:"cidades",      label:"📍 Cidades" },
          { id:"config",       label:"⚙️ Configurações" },
          { id:"ajuda",        label:"❓ Ajuda" },
        ].map(a => {
          const temPendentes = (a.id === "solicitacoes" && (solPendentes||[]).length > 0)
                            || (a.id === "solic_admin" && (solAdminPend||[]).length > 0)
                            || (a.id === "avaliacoes" && (avalPendentes||[]).length > 0)
                            || (a.id === "erros" && nErrosAbertos > 0);
          const corFundo = aba===a.id ? (temPendentes ? C.lossBg : C.gold)
                                       : (temPendentes ? C.lossBg+"22" : C.surface);
          const corTexto = aba===a.id ? (temPendentes ? "#fff" : "#0B3D2E")
                                       : (temPendentes ? C.loss : C.dim);
          const corBorda = temPendentes ? C.lossBg : (aba===a.id ? C.gold : C.border);
          return (
          <button key={a.id} onClick={() => irAba(a.id)} aria-current={aba===a.id ? "page" : undefined}
            style={{ background: corFundo, color: corTexto,
              border:`1px solid ${corBorda}`, borderRadius:8, padding:"8px 18px",
              fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase",
              animation: temPendentes && aba!==a.id ? "pulse 2s infinite" : "none" }}>
            {a.label}
          </button>
        );})}
      </nav>

      {aba === "visao"        && <VisaoGeralSuper totalTimes={totalTimes} totalUsuarios={totalUsuarios} solPendentes={solPendentes === null ? null : solPendentes.length} novosSelf={_novosSelf === null ? null : _novosSelf.length} faixaAtivo={faixaAtivo} faixaRisco={faixaRisco} onVerRisco={()=>{irAba("times"); setFiltroAtividade("risco");}} />}
      {aba === "tipos"        && <CrudTipoTime show={show}/>}
      {aba === "cidades"      && <GestaoCidades show={show}/>}
      {aba === "config"       && <ConfigSistema show={show} onPendenteSemSalvar={(v) => { configPendenteRef.current = !!v; }}/>}
      {aba === "ajuda"        && <AjudaSuper/>}
      {aba === "mensalidades" && <CrudMensalidadeTimes show={show}/>}
      {aba === "solicitacoes" && <CrudSolicitacoes show={show} onMudou={reloadPendentes}/>}
      {aba === "solic_admin"  && <CrudSolicitacoesAdmin show={show} onMudou={reloadSolAdmin}/>}
      {aba === "erros"        && <CrudErros show={show} onMudou={reloadErros}/>}
      {aba === "avaliacoes"   && <GestaoAvaliacoes show={show} onMudou={reloadAvalPend}/>}
      {aba === "times" && <>

      {/* Stats */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(100px, 1fr))", gap:16 }}>
        {[
          { label:"Times cadastrados", value:totalTimes,    cor:C.gold },
          { label:"Usuários totais",   value:totalUsuarios, cor:C.win },
          { label:"Admins ativos",     value:totalAdmins,   cor:C.cream },
        ].map(s => (
          <Card key={s.label} style={{ padding:"20px 24px", textAlign:"center" }}>
            {s.value === null
              ? <div aria-busy="true" style={{ display:"flex", justifyContent:"center" }}><SkeletonNumero largura={64} altura={40} /></div>
              : <div style={{ fontSize:40, fontWeight:800, color:s.cor, lineHeight:1 }}>{s.value}</div>}
            <div style={{ fontSize:13, color:C.dim, marginTop:8, textTransform:"uppercase", letterSpacing:"0.08em" }}>{s.label}</div>
          </Card>
        ))}
      </div>

      {/* Times */}
      <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ padding:"18px 24px", borderBottom:`1px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"space-between" }}>
          <h2 style={{ fontSize:16, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", color:C.cream, margin:0 }}>Times Cadastrados{filtroAtividade === "risco" && <span style={{ fontSize:13, color:C.loss, marginLeft:10, textTransform:"none", letterSpacing:0 }}>⚠️ mostrando só times em risco (+{faixaRisco} dias sem atividade)</span>}</h2>
          <Btn onClick={()=>setModalNovoTime(true)}>+ Novo Time</Btn>
        </div>
        <div style={{ padding:"14px 24px", borderBottom:`1px solid ${C.border}` }}>
          <div style={{ display:"flex", gap:10, flexWrap:"wrap", alignItems:"center" }}>
            <input aria-label="Filtrar por nome do time"
              value={filtroTime}
              onChange={e => setFiltroTime(e.target.value)}
              placeholder="🔍 Filtrar por nome do time"
              style={{ flex:"1 1 240px", minWidth:200, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 14px" }}
            />
            <select value={filtroUf} aria-label="Filtrar por estado" onChange={e=>{setFiltroUf(e.target.value); setLimiteTimes(LOTE_TIMES);}}
              style={{ background:C.surf2, border:`1px solid ${filtroUf?C.gold:C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px", cursor:"pointer" }}>
              <option value="">Estado (todos)</option>
              {UFS_BR.map(uf => <option key={uf} value={uf}>{uf}</option>)}
            </select>
            <select value={filtroNivel} aria-label="Filtrar por nível" onChange={e=>{setFiltroNivel(e.target.value); setLimiteTimes(LOTE_TIMES);}}
              style={{ background:C.surf2, border:`1px solid ${filtroNivel?C.gold:C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px", cursor:"pointer" }}>
              <option value="">Nível (todos)</option>
              {[1,2,3,4,5,6,7,8,9,10].map(n => <option key={n} value={n}>Nível {n}</option>)}
            </select>
            <select value={filtroStatusTime} aria-label="Filtrar por status" onChange={e=>{setFiltroStatusTime(e.target.value); setLimiteTimes(LOTE_TIMES);}}
              style={{ background:C.surf2, border:`1px solid ${filtroStatusTime?C.gold:C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px", cursor:"pointer" }}>
              <option value="">Status (todos)</option>
              <option value="Ativo">Ativos</option>
              <option value="Inativo">Inativos</option>
            </select>
            {(filtroUf || filtroNivel || filtroStatusTime || filtroAtividade) && (
              <button onClick={()=>{setFiltroUf("");setFiltroNivel("");setFiltroStatusTime("");setFiltroAtividade("");setLimiteTimes(LOTE_TIMES);}}
                style={{ background:C.loss+"22", border:`1px solid ${C.loss}44`, borderRadius:8, color:C.loss, cursor:"pointer", fontSize:13, padding:"8px 14px", fontFamily:"inherit", fontWeight:700 }}>
                ✕ Limpar filtros
              </button>
            )}
            <button type="button" onClick={exportarCSV} aria-disabled={exportandoCsv || undefined} aria-busy={exportandoCsv || undefined}
              style={{ marginLeft:"auto", background:C.gold, border:"none", borderRadius:8, color:"#0B1A2E", cursor:"pointer", fontSize:13, padding:"10px 16px", fontFamily:"inherit", fontWeight:800 }}>
              {exportandoCsv ? "Exportando..." : "⬇ Exportar CSV"}
            </button>
          </div>
          {(filtroTime || filtroUf || filtroNivel || filtroStatusTime) && (
            <div style={{ marginTop:10, fontSize:13, color:C.dim }}>
              {(loading || refreshing || (filtroServidorAtivo && _idsFiltro === null)) ? "buscando..." : `${(times||[]).length} resultado(s)${podeCarregarMais ? "+" : ""}`}
            </div>
          )}
        </div>
        <div aria-busy={refreshing || undefined} style={{ overflowX:"auto", WebkitOverflowScrolling:"touch", opacity: refreshing ? 0.6 : 1 }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
          <thead><tr style={{ background:C.surf2 }}>
            {[["Time","nome"],["Status","status"],["Nível","nivel_mensalidade"],["Temporadas",null],["Admins",null],["Telefone",null],["Atividade","ultima_atividade"],["Fundação","data_fundacao"],["Observação",null],["Ações",null]].map(([h,campo]) => (
              <th key={h} scope="col" aria-sort={campo && ordemCampo===campo ? (ordemDir==="asc" ? "ascending" : "descending") : undefined}
                style={{ padding:0, textAlign:"left", background:C.surf2 }}>
                {campo ? (
                  <button type="button" onClick={() => alternarOrdem(campo)} aria-label={`Ordenar por ${h}`}
                    style={{ display:"block", width:"100%", padding:"10px 16px", background:"none", border:"none", textAlign:"left", fontSize:12, fontFamily:"inherit", color: ordemCampo===campo ? C.gold : C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, cursor:"pointer", userSelect:"none", whiteSpace:"nowrap" }}>
                    {h}{ordemCampo===campo ? <span aria-hidden="true" style={{ marginLeft:4 }}>{ordemDir==="asc"?"▲":"▼"}</span> : <span aria-hidden="true" style={{ marginLeft:4, opacity:0.4 }}>⇅</span>}
                  </button>
                ) : (
                  <span style={{ display:"block", padding:"10px 16px", fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, whiteSpace:"nowrap" }}>{h}</span>
                )}
              </th>
            ))}
          </tr></thead>
          <tbody>
            {(times||[]).map((t,i) => (
              <tr key={t.id_time} style={{ background:i%2===0?C.surface:C.bg }}>
                <td className="td-titulo" style={{ padding:"13px 16px", fontWeight:700, color:C.cream }}>
                  {t.nome}
                </td>
                <td data-label="Status" style={{ padding:"13px 16px" }}>
                  <span style={{ color: t.status==="Inativo" ? C.loss : C.win, fontWeight:700, fontSize:13 }}>
                    {t.status==="Inativo" ? "🔴 Inativo" : "🟢 Ativo"}
                  </span>
                </td>
                <td data-label="Nível" style={{ padding:"13px 16px", whiteSpace:"nowrap" }}>
                  <span style={{ background:C.gold+"22", color:C.gold, border:`1px solid ${C.gold}44`, borderRadius:6, padding:"2px 10px", fontSize:13, fontWeight:700, whiteSpace:"nowrap" }}>
                    Nível {t.nivel_mensalidade||1}
                  </span>
                </td>
                <td data-label="Temporadas" style={{ padding:"13px 16px", color:C.dim }}>{t.temporada?.length||0}</td>
                <td data-label="Admins" style={{ padding:"13px 16px", color:C.dim }}>{(t.usuario_time||[]).filter(u=>u.role==="admin").length}</td>
                <td data-label="Telefone" style={{ padding:"13px 16px", whiteSpace:"nowrap", fontSize:13 }}>{(() => {
                  const tel = t.telefone || mapaSolTel[t.id_time];
                  if (!tel) return <span style={{ color:C.dim }}>—</span>;
                  const dig = String(tel).replace(/\D/g, "");
                  const num = dig.startsWith("55") ? dig : "55" + dig;
                  return <a href={`https://wa.me/${num}`} target="_blank" rel="noopener noreferrer" style={{ color:C.win, textDecoration:"none", fontWeight:700 }}>📱 {tel}</a>;
                })()}</td>
                <td data-label="Atividade" style={{ padding:"13px 16px", fontSize:13 }}>{(() => {
                  if (!t.ultima_atividade) return <span style={{ color:C.dim }}>—</span>;
                  const dias = Math.floor((Date.now() - new Date(t.ultima_atividade).getTime()) / (24*60*60*1000));
                  const cor = dias <= faixaAtivo ? C.win : (dias <= faixaRisco ? C.gold : C.loss);
                  const txt = dias === 0 ? "hoje" : dias === 1 ? "ontem" : dias < 30 ? `há ${dias} dias` : dias < 60 ? "há ~1 mês" : dias < 365 ? `há ${Math.round(dias/30)} meses` : "há +1 ano";
                  return <span style={{ display:"inline-flex", alignItems:"center", gap:6, color:cor }}><span style={{ width:8, height:8, borderRadius:"50%", background:cor }}/>{txt}</span>;
                })()}</td>
                <td data-label="Fundação" style={{ padding:"13px 16px", color:C.dim, fontSize:13 }}>{t.data_fundacao?String(t.data_fundacao).slice(0, 4):"—"}</td>
                <td data-label="Observação" style={{ padding:"13px 16px", color:C.cream, fontSize:13, maxWidth:240 }}>
                  <CelulaObservacao time={t} show={show} reload={reload} />
                </td>
                <td className="td-acoes" style={{ padding:"13px 16px", display:"flex", gap:6, flexWrap:"wrap" }}>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px" }} onClick={()=>{ setTimeSelecionado(t); setModalNovoUser(true); }}>
                    + Admin
                  </Btn>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px" }} onClick={()=> setModalNivel(t)}>
                    ⚙️ Gerenciar
                  </Btn>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px", color: t.status==="Inativo" ? C.win : C.loss }}
                    onClick={async ()=>{
                      const novo = t.status==="Inativo" ? "Ativo" : "Inativo";
                      try {
                        await api.patch(`time?id_time=eq.${t.id_time}`, { status: novo });
                        show(`${t.nome}: ${novo}`); reload();
                      } catch(e) { show("Erro ao alterar status: " + e.message, "error"); }
                    }}>
                    {t.status==="Inativo" ? "Ativar" : "Inativar"}
                  </Btn>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px", color: t.destaque ? C.gold : C.dim }}
                    onClick={async ()=>{
                      try {
                        await api.patch(`time?id_time=eq.${t.id_time}`, { destaque: !t.destaque });
                        show(t.destaque ? `${t.nome}: destaque removido` : `${t.nome}: marcado como destaque`); reload();
                      } catch(e) { show("Erro ao alterar destaque: " + e.message, "error"); }
                    }}>
                    {t.destaque ? "★ Destaque" : "☆ Destaque"}
                  </Btn>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px", color:C.gold }}
                      onClick={async () => {
                        const primeiroNome = (mapaSolNome[t.id_time] || "").trim().split(/\s+/)[0];
                        const saudacao = primeiroNome ? `E aí, ${primeiroNome}!` : "E aí!";
                        const msg = `${saudacao} 👋\n\nDeu tudo certo com o cadastro do *${t.nome}* — o time já tá no ar no Nerd do Campo! 🎉\n\nVocê já pode entrar no painel com o *e-mail e a senha que criou* no cadastro:\n\n🔗 https://nerddocampo.com.br/admin\n\nUma dica: a plataforma é bem completa, mas não precisa usar tudo de uma vez. Dá pra começar simples — só com o calendário de jogos, ou só com a presença — e ir ativando o resto (estatísticas, mensalidades, financeiro) conforme a necessidade do time. O sistema se adapta ao que você quiser controlar.\n\nPra te ajudar nos primeiros passos, tem um *manual completo no módulo de Ajuda* do sistema. E qualquer dúvida, é só responder este zap que a gente te dá uma força.\n\n⭐ Ah, e quando pegar o jeito da casa, deixa uma *avaliação do app* ali dentro do sistema — teu retorno ajuda outros times a conhecerem o Nerd do Campo (e a gente a melhorar sempre).\n\nVai me contando também como o time tá evoluindo por aí e se está tudo funcionando como esperado — esse retorno pelo zap me ajuda demais a deixar o sistema cada vez melhor.\n\nBom jogo e bons números! ⚽\n\nAbraço,\n*Nerd do Campo*`;
                        (await copiarTexto(msg))
                          ? show("Boas-vindas copiada! Cole no WhatsApp do responsável.")
                          : show("Não deu pra copiar automático — selecione o texto manualmente.", "error");
                      }}>
                      👋 Boas-vindas
                    </Btn>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px", color:C.gold }}
                      onClick={async () => {
                        const msg = `E aí! Tudo certo? 👋\n\nAqui é o *Nerd do Campo* ⚽\n\nNotei que o teu time deu uma sumida do sistema (ou ainda não deu as caras) e fiquei na dúvida do que houve.\n\nSe você chegou a entrar e algo te travou, me conta que me ajuda demais:\n\n🔧 Se algo *não funcionou* ou ficou confuso, eu arrumo — o sistema evolui com esse retorno.\n\n🧭 Se pareceu *coisa demais*, dá pra usar bem simples: só o calendário de jogos, ou só a presença da galera. O resto liga quando quiser.\n\n💬 E se o time deu uma parada ou resolveram não usar, sem problema — só me diz que eu não te encho mais. 😄\n\nQualquer coisa, responde aqui mesmo. Abraço do Nerd!`;
                        // telefone do time, com fallback no telefone da solicitação original
                        const telSol = mapaSolTel[t.id_time];
                        const telEfetivo = t.telefone || telSol || "";
                        const dig = String(telEfetivo).replace(/\D/g, "");
                        if (dig.length >= 10) {
                          // backfill: se veio da solicitação, grava no cadastro do time pra próxima vez
                          if (!t.telefone && telSol) {
                            try { await api.patch(`time?id_time=eq.${t.id_time}`, { telefone: telSol }); reload(); } catch { /* best-effort: falha aqui não deve travar o fluxo */ }
                          }
                          const num = dig.startsWith("55") ? dig : "55" + dig;
                          window.open(`https://wa.me/${num}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
                        } else {
                          (await copiarTexto(msg))
                            ? show("Time sem telefone (nem na solicitação) — mensagem copiada, cole no WhatsApp.", "error")
                            : show("Time sem telefone e não foi possível copiar — selecione o texto manualmente.", "error");
                        }
                      }}>
                      📲 Win-back
                    </Btn>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
        {podeCarregarMais && (
          <div style={{ padding:"16px 24px", textAlign:"center", borderTop:`1px solid ${C.border}` }}>
            <Btn variant="secondary" onClick={()=>setLimiteTimes(l => l + LOTE_TIMES)} disabled={loading || refreshing}>
              {(loading || refreshing) ? "Carregando..." : `Carregar mais ${LOTE_TIMES} times`}
            </Btn>
          </div>
        )}
      </Card>

      {/* Usuários */}
      <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ padding:"18px 24px", borderBottom:`1px solid ${C.border}` }}>
          <h2 style={{ fontSize:16, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", color:C.cream, margin:0 }}>Usuários e Acessos</h2>
        </div>
        <UsuariosTable times={times||[]} reload={reload} show={show} onPermissoes={setModalPerms}/>
      </Card>

      {/* Modal Novo Time */}
      {modalNovoTime && (
        <Modal title="Novo Time" onClose={()=>setModalNovoTime(false)}>
          <FormNovoTime onSalvo={()=>{ setModalNovoTime(false); reload(); show("Time criado!"); }} show={show}/>
        </Modal>
      )}

      {/* Modal Novo Admin */}
      {modalNovoUser && timeSelecionado && (
        <Modal title={`Criar Admin — ${timeSelecionado.nome}`} onClose={()=>{ setModalNovoUser(false); setTimeSelecionado(null); }}>
          <FormNovoAdmin time={timeSelecionado} onSalvo={()=>{ setModalNovoUser(false); setTimeSelecionado(null); reload(); show("Admin criado! Envie o acesso para o time."); }} show={show}/>
        </Modal>
      )}
      {/* Modal Permissões */}
      {modalPerms && (
        <ModalPermissoes
          user_id={modalPerms.user_id}
          id_time={modalPerms.id_time}
          nomeUsuario={modalPerms.nome}
          onClose={() => setModalPerms(null)}
          show={show}/>
      )}

      {/* Modal Nível de Mensalidade */}
      {modalNivel && (
        <ModalNivelMensalidade time={modalNivel}
          onClose={() => setModalNivel(null)}
          onSalvo={() => { setModalNivel(null); reload(); show("Nível atualizado!"); }}
          show={show}/>
      )}
      </>}
    </div>
  );
}

// ── TABELA DE USUÁRIOS ────────────────────────────────────────
function UsuariosTable({ times, reload, show, onPermissoes }) {
  const { data: vinculos, loading, reload: reloadVinculos } = useQuery(() =>
    api.post(`rpc/listar_usuarios_time`, {})
  );
  // Telefone por admin (usuario_time.telefone) com fallback no telefone do time / da solicitação
  const { data: _telAdmins } = useQuery(() => api.getAll(`usuario_time?select=id,telefone&telefone=not.is.null&order=id.asc`));
  const { data: _telTimes } = useQuery(() => api.post(`rpc/times_super_resumo`, {}).then(r => (r||[]).filter(t => t.telefone)));
  const { data: _telSol } = useQuery(() => api.get(`solicitacao_time?select=telefone,id_time_criado&id_time_criado=not.is.null&telefone=not.is.null&order=id.asc`));
  const mapaTelAdmin = useMemo(() => {
    const m = {}; (_telAdmins||[]).forEach(u => { if (u.telefone) m[u.id] = u.telefone; });
    return m;
  }, [_telAdmins]);
  const mapaTelUsu = useMemo(() => {
    const m = {};
    (_telSol||[]).forEach(s => { m[s.id_time_criado] = s.telefone; });
    (_telTimes||[]).forEach(t => { m[t.id_time] = t.telefone; }); // telefone do time prevalece
    return m;
  }, [_telTimes, _telSol]);
  const [filtroEmail, setFiltroEmail] = useState("");
  const { confirmar, dialogo } = useConfirm();

  async function revogar(id) {
    if (!(await confirmar("Revogar acesso deste usuário?", { perigoso:true, textoOk:"Revogar" }))) return;
    try { await api.delete(`usuario_time?id=eq.${id}`); show("Acesso revogado."); reloadVinculos(); }
    catch(e) { show(e.message, "error"); }
  }

  if (loading) return <Spinner/>;

  return (
    <div>
      <div style={{ marginBottom:14 }}>
        <input aria-label="Filtrar por e-mail"
          value={filtroEmail}
          onChange={e => setFiltroEmail(e.target.value)}
          placeholder="🔍 Filtrar por e-mail (para descobrir de qual time é o usuário)"
          style={{ width:"100%", maxWidth:420, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 14px" }}
        />
        {filtroEmail && (
          <span style={{ marginLeft:12, fontSize:13, color:C.dim }}>
            {(vinculos||[]).filter(v => (v.email||"").toLowerCase().includes(filtroEmail.toLowerCase())).length} resultado(s)
          </span>
        )}
      </div>
      <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
      <thead><tr style={{ background:C.surf2 }}>
        {["E-mail","Último Acesso","Time","Telefone","Role","Criado em","Ações"].map(h => <th scope="col" key={h} style={{ padding:"10px 16px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700 }}>{h}</th>)}
      </tr></thead>
      <tbody>
        {(vinculos||[]).filter(v => !filtroEmail || (v.email||"").toLowerCase().includes(filtroEmail.toLowerCase())).map((v,i) => (
          <tr key={v.id} style={{ background:i%2===0?C.surface:C.bg }}>
            <td className="td-titulo" style={{ padding:"12px 16px", color:C.cream, fontSize:13 }}>{v.email || v.user_id?.substring(0,8)+"..."}</td>
            <td data-label="Último Acesso" style={{ padding:"12px 16px", color:C.dim, fontSize:13 }}>{v.last_sign_in_at ? new Date(v.last_sign_in_at).toLocaleDateString(localeNerd()) : "Nunca"}</td>
            <td data-label="Time" style={{ padding:"12px 16px", fontWeight:700, color:C.cream }}>{v.nome_time||"—"}</td>
            <td data-label="Telefone" style={{ padding:"12px 16px", whiteSpace:"nowrap", fontSize:13 }}>{(() => {
              const tel = mapaTelAdmin[v.id] || mapaTelUsu[v.id_time];
              if (!tel) return <span style={{ color:C.dim }}>—</span>;
              const dig = String(tel).replace(/\D/g, "");
              const num = dig.startsWith("55") ? dig : "55" + dig;
              return <a href={`https://wa.me/${num}`} target="_blank" rel="noopener noreferrer" style={{ color:C.win, textDecoration:"none", fontWeight:700 }}>📱 {tel}</a>;
            })()}</td>
            <td data-label="Role" style={{ padding:"12px 16px" }}>
              <span style={{ background:v.role==="superadmin"?C.gold+"33":v.role==="admin"?C.win+"33":C.surf2, color:v.role==="superadmin"?C.gold:v.role==="admin"?C.win:C.dim, border:`1px solid ${v.role==="superadmin"?C.gold:v.role==="admin"?C.win:C.border}55`, borderRadius:6, padding:"2px 10px", fontSize:12, fontWeight:700, textTransform:"uppercase" }}>
                {v.role}
              </span>
            </td>
            <td data-label="Criado em" style={{ padding:"12px 16px", color:C.dim, fontSize:13 }}>{new Date(v.criado_em).toLocaleDateString(localeNerd())}</td>
            <td className="td-acoes" style={{ padding:"12px 16px", display:"flex", gap:6 }}>
              {v.role !== "superadmin" && (
                <Btn variant="secondary" style={{ fontSize:12, padding:"4px 10px" }}
                  onClick={() => onPermissoes && onPermissoes({ user_id: v.user_id, id_time: v.id_time, nome: v.email || v.user_id })}>
                  🔐 Permissões
                </Btn>
              )}
              {v.role !== "superadmin" && (
                <Btn variant="danger" style={{ fontSize:12, padding:"4px 10px" }} onClick={()=>revogar(v.id)}>Revogar</Btn>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table></div>
    {dialogo}
    </div>
  );
}

// ── FORM NOVO TIME ────────────────────────────────────────────
function FormNovoTime({ onSalvo, show }) {
  const [form, setForm] = useState({ nome:"", data_fundacao:"", numero_titulares:"11", quantidade_periodos:"2", minutos_padrao_periodo:"45", permite_acrescimos:"N", tecnico:"", presidente:"", nivel_mensalidade:"1" });
  const [saving, setSaving] = useState(false);
  const set = (k,v) => setForm(f=>({...f,[k]:v}));

  async function salvar() {
    if (!form.nome) { show("Nome obrigatório.", "error"); return; }
    setSaving(true);
    try {
      const time = await api.post("time", {
        nome: form.nome,
        data_fundacao: form.data_fundacao||null,
        numero_titulares: Number(form.numero_titulares)||11,
        quantidade_periodos: Number(form.quantidade_periodos)||2,
        minutos_padrao_periodo: Number(form.minutos_padrao_periodo)||45,
        permite_acrescimos: form.permite_acrescimos,
        tecnico: form.tecnico||null,
        presidente: form.presidente||null,
        nivel_mensalidade: Number(form.nivel_mensalidade)||1,
      });
      // Criar temporada inicial automaticamente
      const novoIdTime = Array.isArray(time) ? time?.[0]?.id_time : time?.id_time;
      if (!novoIdTime) { show("Time criado, mas não foi possível criar a temporada inicial. Crie-a manualmente.", "error"); onSalvo?.(); return; }
      const ano = new Date().getFullYear();
      await api.post("temporada", {
        nome: `Temporada ${ano}`,
        id_time: novoIdTime,
        data_inicio: `${ano}-01-01`,
        data_fim: `${ano}-12-31`,
        tecnico: form.tecnico||null,
        presidente: form.presidente||null,
      });
      onSalvo();
    } catch(e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
      <Input label="Nome do Time *" value={form.nome} onChange={e=>set("nome",e.target.value)} placeholder="Ex: Flamengo FC Amador"/>
      <div style={{ display:"grid", gridTemplateColumns:"1fr", gap:12 }}>
        <Input label="Data Fundação" type="date" value={form.data_fundacao} onChange={e=>set("data_fundacao",e.target.value)}/>
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(130px, 1fr))", gap:12 }}>
        <Input label="Nº Titulares" type="number" value={form.numero_titulares} onChange={e=>set("numero_titulares",e.target.value)}/>
        <Input label="Períodos" type="number" value={form.quantidade_periodos} onChange={e=>set("quantidade_periodos",e.target.value)}/>
        <Input label="Min/Período" type="number" value={form.minutos_padrao_periodo} onChange={e=>set("minutos_padrao_periodo",e.target.value)}/>
      </div>
      <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
        <Input label="Técnico" value={form.tecnico} onChange={e=>set("tecnico",e.target.value)}/>
        <Input label="Presidente" value={form.presidente} onChange={e=>set("presidente",e.target.value)}/>
      </div>
      <Select label="Nível de Mensalidade do Sistema" value={form.nivel_mensalidade} onChange={e=>set("nivel_mensalidade",e.target.value)}>
        {[1,2,3,4,5,6,7,8,9,10].map(n => <option key={n} value={n}>Nível {n}</option>)}
      </Select>
      <div style={{ background:C.surf2, borderRadius:8, padding:"12px 16px", fontSize:13, color:C.dim }}>
        ℹ️ Uma <strong style={{color:C.cream}}>Temporada {new Date().getFullYear()}</strong> será criada automaticamente para este time.
      </div>
      <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
        <Btn onClick={salvar} disabled={saving}>{saving?"Criando...":"Criar Time"}</Btn>
      </div>
    </div>
  );
}

// ── FORM NOVO ADMIN ───────────────────────────────────────────
// Fluxo em 2 passos:
// 1. Super-admin cria o usuário manualmente no Supabase Auth
// 2. Super-admin digita o e-mail aqui para vincular ao time
function FormNovoAdmin({ time, onSalvo, show }) {
  const [step, setStep]     = useState(1); // 1=instrucoes, 2=vincular
  const [email, setEmail]   = useState("");
  const [telefone, setTelefone] = useState("");
  const [saving, setSaving] = useState(false);
  const [vinculado, setVinculado] = useState(null);

  async function vincular() {
    if (!email) { show("E-mail obrigatório.", "error"); return; }
    setSaving(true);
    try {
      const result = await fetchSuperECorpo(`${SUPABASE_URL}/rest/v1/rpc/vincular_admin_time`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SESSION_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_email: email, p_id_time: time.id_time, p_role: "admin" }),
      }, async (res) => res.json());
      if (result.success) {
        // grava o telefone (só dígitos) no vínculo do admin, se informado
        const telNorm = telefone.replace(/\D/g, "");
        if (telNorm && result.user_id) {
          try { await api.patch(`usuario_time?user_id=eq.${result.user_id}&id_time=eq.${time.id_time}`, { telefone: telNorm }); } catch { /* best-effort: falha aqui não deve travar o fluxo */ }
        }
        // v1.72 fail-closed: vínculo sem linhas não é mais dono. Admin
        // vinculado manualmente ganha linhas completas EXPLÍCITAS (sem
        // marca de dono); se já havia restrição, não sobrescreve.
        if (result.user_id) {
          const existentes = await api.get(`usuario_permissao?user_id=eq.${result.user_id}&id_time=eq.${time.id_time}&select=id`);
          if (!existentes?.length) {
            await api.post(`usuario_permissao`, MODULOS_ADMIN.map(m => ({
              user_id: result.user_id, id_time: time.id_time, modulo: m.id,
              pode_ver: true, pode_editar: true,
            })));
          }
        }
        setVinculado({ email, time: time.nome });
      } else {
        show(result.error || "Erro ao vincular usuário.", "error");
      }
    } catch(e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  if (vinculado) return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ background:C.win+"22", border:`1px solid ${C.win}55`, borderRadius:10, padding:20, textAlign:"center" }}>
        <div style={{ fontSize:32, marginBottom:8 }}>✅</div>
        <div style={{ fontWeight:700, color:C.win, fontSize:16, marginBottom:4 }}>Admin vinculado com sucesso!</div>
        <div style={{ color:C.dim, fontSize:13 }}>Envie os dados de acesso para o time</div>
      </div>
      <Card style={{ padding:20 }}>
        <div style={{ fontSize:13, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:12, fontWeight:700 }}>Dados de acesso</div>
        <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
          {[
            { label:"Time", value: vinculado.time, cor: C.cream },
            { label:"URL",  value: `${typeof window !== "undefined" ? window.location.origin : "https://nerddocampo.com.br"}/admin`, cor: C.gold },
            { label:"E-mail", value: vinculado.email, cor: C.cream },
          ].map(item => (
            <div key={item.label} style={{ display:"flex", justifyContent:"space-between", padding:"10px 14px", background:C.surf2, borderRadius:8 }}>
              <span style={{ color:C.dim }}>{item.label}</span>
              <span style={{ fontWeight:700, color:item.cor }}>{item.value}</span>
            </div>
          ))}
        </div>
      </Card>
      <Btn onClick={onSalvo}>Concluir</Btn>
    </div>
  );

  if (step === 1) return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ background:C.surf2, borderRadius:8, padding:"16px", fontSize:13, color:C.dim, lineHeight:1.6 }}>
        <div style={{ fontWeight:700, color:C.gold, marginBottom:10, fontSize:14 }}>📋 Passo 1 de 2 — Criar o usuário no Supabase</div>
        <div>Antes de vincular, você precisa criar o usuário no Supabase Auth:</div>
        <ol style={{ paddingLeft:20, marginTop:8, display:"flex", flexDirection:"column", gap:6 }}>
          <li>Acesse <strong style={{color:C.cream}}>supabase.com</strong> → seu projeto</li>
          <li>Vá em <strong style={{color:C.cream}}>Authentication → Users</strong></li>
          <li>Clique em <strong style={{color:C.cream}}>Add User</strong></li>
          <li>Preencha e-mail e senha do admin do time</li>
          <li>Clique <strong style={{color:C.cream}}>Create User</strong></li>
        </ol>
        <div style={{ marginTop:10, color:C.win }}>✅ Criou o usuário? Clique em Próximo.</div>
      </div>
      <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
        <Btn onClick={() => setStep(2)}>Próximo →</Btn>
      </div>
    </div>
  );

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
      <div style={{ background:C.surf2, borderRadius:8, padding:"12px 16px", fontSize:13, color:C.dim }}>
        <div style={{ fontWeight:700, color:C.gold, marginBottom:6, fontSize:14 }}>📋 Passo 2 de 2 — Vincular ao time</div>
        Vinculando admin ao time <strong style={{color:C.cream}}>{time.nome}</strong>.
      </div>
      <Input label="E-mail do Admin *" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="email@exemplo.com"/>
      <Input label="Telefone / WhatsApp" value={telefone} onChange={e=>setTelefone(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={13} placeholder="51999999999 (só números, com DDD)"/>
      <div style={{ display:"flex", justifyContent:"space-between", gap:10, marginTop:8 }}>
        <Btn variant="secondary" onClick={() => setStep(1)}>← Voltar</Btn>
        <Btn onClick={vincular} disabled={saving}>{saving?"Vinculando...":"Vincular ao Time"}</Btn>
      </div>
    </div>
  );
}

// ── APP SUPER ─────────────────────────────────────────────────


// ══════════════════════════════════════════════════════════════
// CONTROLE DE PERMISSÕES DE USUÁRIO
// ══════════════════════════════════════════════════════════════

const MODULOS_ADMIN = [
  { id:"inicio",       label:"🏠 Início" },
  { id:"app",          label:"👁️ Visão App" },
  { id:"partidas",     label:"📅 Partidas" },
  { id:"jogadores",    label:"👕 Jogadores" },
  { id:"adversarios",  label:"⚔️ Adversários" },
  { id:"campos",       label:"🏟️ Campos" },
  { id:"posicoes",     label:"🎯 Posições" },
  { id:"temporadas",   label:"📆 Temporadas" },
  { id:"time",         label:"⚙️ Meu Time" },
  { id:"mensalidades", label:"💰 Mensalidades" },
  { id:"caixa",        label:"💵 Caixa" },
  { id:"eventos",      label:"🎉 Eventos" },
  { id:"tiposmov",     label:"🏷️ Tipos de Movimento" },
  { id:"premiacao",    label:"🏆 Premiação" },
  { id:"times_internos", label:"🆚 Times Internos" },
];

function ModalPermissoes({ user_id, id_time, nomeUsuario, onClose, show }) {
  const { data: permissoes, reload } = useQuery(() =>
    api.get(`usuario_permissao?user_id=eq.${user_id}&id_time=eq.${id_time}&select=id,user_id,id_time,modulo,pode_ver,pode_editar,criado_em`)
  );
  const { data: vinculos } = useQuery(() =>
    api.get(`usuario_time?user_id=eq.${user_id}&id_time=eq.${id_time}&select=role,eh_dono`)
  );
  const vinculo = vinculos?.[0] || null;
  const [saving, setSaving] = useState(false);

  // Montar estado local com todas as permissões
  const [perms, setPerms] = useState(null);

  useEffect(() => {
    if (permissoes !== null && vinculos !== null) {
      const mapa = {};
      // v1.72 fail-closed: dono só com marca explícita eh_dono. Zero
      // linhas = tudo bloqueado; convidado vale a linha exata; viewer
      // nunca edita.
      const linhas = permissoes || [];
      const ehDono = vinculo?.eh_dono === true;
      const ehViewer = vinculo?.role === "viewer";
      MODULOS_ADMIN.forEach(m => {
        const p = linhas.find(p => p.modulo === m.id);
        mapa[m.id] = {
          pode_ver:    ehDono ? true : (p ? p.pode_ver : false),
          pode_editar: ehViewer ? false : (ehDono ? true : (p ? p.pode_editar : false)),
        };
      });
      setPerms(mapa);
    }
  }, [permissoes, vinculos, vinculo]);

  function toggle(modulo, campo) {
    setPerms(prev => ({
      ...prev,
      [modulo]: {
        ...prev[modulo],
        [campo]: !prev[modulo][campo],
        // Se desmarcar ver, desmarcar editar também
        ...(campo === 'pode_ver' && prev[modulo].pode_ver ? { pode_editar: false } : {}),
      }
    }));
  }

  async function salvar() {
    setSaving(true);
    try {
      for (const m of MODULOS_ADMIN) {
        const p = perms[m.id];
        const existe = (permissoes||[]).find(x => x.modulo === m.id);
        const body = {
          user_id, id_time, modulo: m.id,
          pode_ver:    p.pode_ver,
          pode_editar: p.pode_editar,
        };
        if (existe) {
          await api.patch(`usuario_permissao?id=eq.${existe.id}`, body);
        } else {
          await api.post(`usuario_permissao`, body);
        }
      }
      // Marca de dono acompanha a matriz: tudo ver+editar (e não viewer)
      // vira dono explícito; qualquer restrição remove a marca.
      const tudoLiberado = vinculo?.role !== "viewer"
        && MODULOS_ADMIN.every(m => perms[m.id].pode_ver && perms[m.id].pode_editar);
      await api.patch(`usuario_time?user_id=eq.${user_id}&id_time=eq.${id_time}`,
        { eh_dono: tudoLiberado });
      show("Permissões salvas!"); reload(); onClose();
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setSaving(false); }
  }

  async function liberarTudo() {
    const novo = {};
    MODULOS_ADMIN.forEach(m => { novo[m.id] = { pode_ver: true, pode_editar: true }; });
    setPerms(novo);
  }

  async function bloquearTudo() {
    const novo = {};
    MODULOS_ADMIN.forEach(m => { novo[m.id] = { pode_ver: false, pode_editar: false }; });
    setPerms(novo);
  }

  if (!perms) return <Spinner/>;

  return (
    <Modal title={`Permissões — ${nomeUsuario}`} onClose={onClose} bloqueado={saving}>
      <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
        {/* Ações rápidas */}
        <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
          <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px" }} onClick={liberarTudo}>✅ Liberar tudo</Btn>
          <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px", color:C.loss }} onClick={bloquearTudo}>🔒 Bloquear tudo</Btn>
        </div>

        {/* Tabela de permissões */}
        <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
          <thead>
            <tr style={{ background:C.surf2 }}>
              <th scope="col" style={{ padding:"10px 14px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>Módulo</th>
              <th scope="col" style={{ padding:"10px 14px", textAlign:"center", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700, width:90 }}>Ver</th>
              <th scope="col" style={{ padding:"10px 14px", textAlign:"center", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700, width:90 }}>Editar</th>
            </tr>
          </thead>
          <tbody>
            {MODULOS_ADMIN.map((m, i) => {
              const p = perms[m.id];
              return (
                <tr key={m.id} style={{ background: i%2===0 ? C.surface : C.bg }}>
                  <td style={{ padding:"11px 14px", fontWeight:600, color:C.cream }}>{m.label}</td>
                  <td style={{ padding:"11px 14px", textAlign:"center" }}>
                    <button type="button" role="switch" aria-checked={p.pode_ver} aria-label={`${m.label}: ver`} onClick={() => toggle(m.id, 'pode_ver')}
                      style={{ width:36, height:20, borderRadius:10, border:"none", cursor:"pointer",
                        background: p.pode_ver ? C.win : C.dim, position:"relative", transition:"background 0.2s" }}>
                      <span style={{ position:"absolute", top:2, left: p.pode_ver ? 18 : 2,
                        width:16, height:16, borderRadius:"50%", background:"white", transition:"left 0.2s", display:"block" }}/>
                    </button>
                  </td>
                  <td style={{ padding:"11px 14px", textAlign:"center" }}>
                    <button type="button" role="switch" aria-checked={!!(p.pode_editar && p.pode_ver)} aria-label={`${m.label}: editar`} aria-disabled={!p.pode_ver} onClick={() => p.pode_ver && toggle(m.id, 'pode_editar')}
                      style={{ width:36, height:20, borderRadius:10, border:"none",
                        cursor: p.pode_ver ? "pointer" : "not-allowed",
                        background: p.pode_editar && p.pode_ver ? C.gold : C.dim,
                        position:"relative", transition:"background 0.2s",
                        opacity: p.pode_ver ? 1 : 0.4 }}>
                      <span style={{ position:"absolute", top:2, left: p.pode_editar && p.pode_ver ? 18 : 2,
                        width:16, height:16, borderRadius:"50%", background:"white", transition:"left 0.2s", display:"block" }}/>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>

        <div style={{ fontSize:12, color:C.dim, fontStyle:"italic" }}>
          ℹ️ Desativar "Ver" remove o módulo do menu. "Editar" desativado mantém visível mas sem botões de salvar/editar.
        </div>

        <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
          <Btn variant="secondary" disabled={saving} onClick={onClose}>Cancelar</Btn>
          <Btn onClick={salvar} disabled={saving}>{saving ? "Salvando..." : "Salvar Permissões"}</Btn>
        </div>
      </div>
    </Modal>
  );
}


// ══════════════════════════════════════════════════════════════
// APROVAÇÃO DE SOLICITAÇÕES DE TIMES
// ══════════════════════════════════════════════════════════════
function GestaoAvaliacoes({ show, onMudou }) {
  const [filtro, setFiltro] = useState("pendente");
  const { data: avaliacoes, refreshing, reload } = useQuery(
    () => api.post(`rpc/avaliacoes_super`, {}),
    []
  );
  const [saving, setSaving] = useState(null);

  const lista = (avaliacoes || []).filter(a => filtro === "todas" ? true : a.status === filtro);

  async function mudarStatus(av, novoStatus) {
    setSaving(av.id);
    try {
      await api.patch(`avaliacao?id=eq.${av.id}`, { status: novoStatus, moderado_em: new Date().toISOString() });
      const msg = novoStatus === "aprovado" ? "Avaliação aprovada e publicada! ✅"
                : novoStatus === "recusado" ? "Avaliação recusada."
                : "Avaliação revogada (saiu do ar).";
      show(msg, "success");
      reload(); onMudou && onMudou();
    } catch (e) { show("Erro: " + (e.message || e), "error"); }
    finally { setSaving(null); }
  }

  const estrelas = (n) => "★".repeat(n) + "☆".repeat(5 - n);
  const statusCfg = {
    pendente: { label: "Pendente", cor: C.gold },
    aprovado: { label: "Publicada", cor: C.win },
    recusado: { label: "Recusada/Revogada", cor: C.loss },
  };

  return (
    <Card>
      <h2 style={{ fontSize:18, fontWeight:800, color:C.cream, margin:"0 0 16px" }}>⭐ Moderação de Avaliações</h2>
      {refreshing && <div style={{ marginBottom:12 }}><SinalAtualizando ativo rotulo="Atualizando…" fundo="#0B1A2E"/></div>}

      {/* filtros */}
      <div style={{ display:"flex", gap:8, marginBottom:20, flexWrap:"wrap" }}>
        {[["pendente","Pendentes"],["aprovado","Publicadas"],["recusado","Recusadas"],["todas","Todas"]].map(([id,lbl]) => (
          <button key={id} type="button" aria-pressed={filtro===id} onClick={() => setFiltro(id)}
            style={{ background: filtro===id ? C.gold : C.surface, color: filtro===id ? "#0B3D2E" : C.dim,
              border:`1px solid ${filtro===id ? C.gold : C.border}`, borderRadius:8, padding:"7px 16px",
              fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer" }}>{lbl}</button>
        ))}
      </div>

      {lista.length === 0 && (
        <div style={{ textAlign:"center", padding:"40px 20px", color:C.dim }}>
          <div style={{ fontSize:40, marginBottom:12 }}>💬</div>
          <div style={{ fontSize:14 }}>Nenhuma avaliação {filtro !== "todas" ? statusCfg[filtro]?.label.toLowerCase() : ""} por aqui.</div>
        </div>
      )}

      {lista.map(av => {
        const cfg = statusCfg[av.status] || statusCfg.pendente;
        const escudo = av.time?.escudo_url;
        const identidade = av.publicar_identidade
          ? `${av.nome_exibicao || "—"} · ${av.nome_time || av.time?.nome || "—"}`
          : "Anônimo (Gestor de time amador)";
        return (
          <div key={av.id} style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:12, padding:16, marginBottom:12 }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:8, flexWrap:"wrap", gap:8 }}>
              <span role="img" aria-label={`Nota ${av.nota} de 5`} style={{ fontSize:20, color:C.gold, letterSpacing:2 }}>{estrelas(av.nota)}</span>
              <span style={{ fontSize:12, fontWeight:800, color:cfg.cor, border:`1px solid ${cfg.cor}`, borderRadius:6, padding:"3px 10px" }}>{cfg.label}</span>
            </div>
            <div style={{ fontSize:14, color:C.cream, lineHeight:1.55, marginBottom:12 }}>"{av.texto}"</div>
            <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:12, paddingBottom:12, borderBottom:`1px solid ${C.border}` }}>
              {av.publicar_identidade && escudo
                ? <img loading="lazy" decoding="async" src={escudo} alt="" style={{ width:32, height:32, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }} onError={e=>{e.currentTarget.style.display="none";}}/>
                : <div style={{ width:32, height:32, borderRadius:"50%", background:C.surface, border:`2px solid ${C.dim}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:14, color:C.dim }}>?</div>}
              <div style={{ flex:1 }}>
                <div style={{ fontSize:13, color:C.cream, fontWeight:700 }}>{identidade}</div>
                <div style={{ fontSize:12, color:C.dim }}>
                  {av.publicar_identidade ? "🌐 identidade pública" : "🔒 identidade oculta"} · enviada {new Date(av.criado_em).toLocaleDateString(localeNerd())}
                </div>
              </div>
            </div>
            {/* ações conforme o status */}
            <div style={{ display:"flex", gap:8, justifyContent:"flex-end", flexWrap:"wrap" }}>
              {av.status === "pendente" && (
                <>
                  <Btn variant="danger" disabled={saving===av.id} onClick={() => mudarStatus(av, "recusado")} style={{ fontSize:13 }}>❌ Recusar</Btn>
                  <Btn disabled={saving===av.id} onClick={() => mudarStatus(av, "aprovado")} style={{ fontSize:13 }}>✅ Aprovar e publicar</Btn>
                </>
              )}
              {av.status === "aprovado" && (
                <Btn variant="danger" disabled={saving===av.id} onClick={() => mudarStatus(av, "recusado")} style={{ fontSize:13 }}>🚫 Revogar (tirar do ar)</Btn>
              )}
              {av.status === "recusado" && (
                <Btn disabled={saving===av.id} onClick={() => mudarStatus(av, "aprovado")} style={{ fontSize:13 }}>✅ Publicar</Btn>
              )}
            </div>
          </div>
        );
      })}
    </Card>
  );
}

// Monitor de erros: agrupa por hash, mostra contexto (app, versão, tela, navegador) e
// permite marcar como resolvido. Alimentado pelo coletor global do index.js.
function CrudErros({ show, onMudou }) {
  const { data: erros, reload } = useQuery(() => api.getAll(`log_erro?select=id,criado_em,app,hash,versao,mensagem,stack,origem,url,navegador,id_time,resolvido&order=criado_em.desc`));
  const [filtroStatus, setFiltroStatus] = useState("abertos");
  const [filtroApp, setFiltroApp] = useState("todos");
  const [aberto, setAberto] = useState(null); // hash expandido
  const [saving, setSaving] = useState(false);

  // agrupa por hash: 1 card por erro distinto, com contagem e última ocorrência
  const grupos = useMemo(() => {
    const m = {};
    (erros||[]).forEach(e => {
      if (!m[e.hash]) m[e.hash] = { ...e, qtd: 0, primeira: e.criado_em, ultima: e.criado_em, apps: new Set(), versoes: new Set(), times: new Set() };
      const g = m[e.hash];
      g.qtd++;
      if (e.criado_em < g.primeira) g.primeira = e.criado_em;
      if (e.criado_em > g.ultima) { g.ultima = e.criado_em; g.mensagem = e.mensagem; g.stack = e.stack; g.url = e.url; g.navegador = e.navegador; g.versao = e.versao; g.resolvido = e.resolvido; }
      if (e.app) g.apps.add(e.app);
      if (e.versao) g.versoes.add(e.versao);
      if (e.id_time) g.times.add(e.id_time);
    });
    return Object.values(m).sort((a,b) => (a.ultima < b.ultima ? 1 : -1));
  }, [erros]);

  const lista = grupos.filter(g =>
    (filtroStatus === "todos" || (filtroStatus === "abertos" ? !g.resolvido : g.resolvido)) &&
    (filtroApp === "todos" || g.apps.has(filtroApp))
  );

  async function marcar(g, resolvido) {
    setSaving(true);
    try {
      await api.patch(`log_erro?hash=eq.${encodeURIComponent(g.hash)}`, { resolvido });
      show(resolvido ? "Erro marcado como resolvido." : "Erro reaberto.");
      reload(); if (onMudou) onMudou();
    } catch (e) { show("Erro ao atualizar: " + e.message, "error"); }
    finally { setSaving(false); }
  }

  const fmtDT = (iso) => iso ? new Date(iso).toLocaleString(localeNerd(), { day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit" }) : "—";
  const APPS = [["todos","Todos"],["publico","🌐 Público"],["admin","🟢 Admin"],["super","👑 Super"],["confirmar","🙋 Confirmação"],["conheca","📣 Conheça"],["recuperar","🔑 Recuperar"]];

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <Card style={{ padding:"14px 18px", fontSize:13, color:C.dim, lineHeight:1.6 }}>
        🐞 Erros que aconteceram na tela dos usuários, capturados automaticamente. Cada card é um erro distinto (agrupado), com quantas vezes ocorreu e onde. Marque como <b style={{color:C.cream}}>resolvido</b> depois de corrigir — se voltar a acontecer, ele reaparece como novo registro.
      </Card>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        {[["abertos","🔴 Abertos"],["resolvidos","✅ Resolvidos"],["todos","Todos"]].map(([k,l]) => (
          <button key={k} type="button" aria-pressed={filtroStatus===k} onClick={() => setFiltroStatus(k)}
            style={{ background: filtroStatus===k ? C.gold : C.surface, color: filtroStatus===k ? "#0B1A2E" : C.dim,
              border:`1px solid ${filtroStatus===k ? C.gold : C.border}`, borderRadius:8, padding:"7px 14px", fontFamily:"inherit", fontSize:13, fontWeight:700, cursor:"pointer" }}>{l}</button>
        ))}
        <span style={{ width:1, background:C.border, margin:"0 4px" }}/>
        {APPS.map(([k,l]) => (
          <button key={k} type="button" aria-pressed={filtroApp===k} onClick={() => setFiltroApp(k)}
            style={{ background: filtroApp===k ? C.surf2 : "none", color: filtroApp===k ? C.cream : C.dim,
              border:`1px solid ${C.border}`, borderRadius:8, padding:"7px 12px", fontFamily:"inherit", fontSize:13, fontWeight:700, cursor:"pointer" }}>{l}</button>
        ))}
      </div>

      {lista.length === 0 ? (
        <Card style={{ padding:30, textAlign:"center", color:C.dim, fontSize:14 }}>
          {filtroStatus === "abertos" ? "🎉 Nenhum erro em aberto. Sistema saudável!" : "Nada por aqui."}
        </Card>
      ) : lista.map(g => (
        <Card key={g.hash} style={{ padding:18, border:`1px solid ${g.resolvido ? C.border : "#F4433666"}` }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:12, flexWrap:"wrap" }}>
            <div style={{ flex:1, minWidth:220 }}>
              <div style={{ fontSize:14, fontWeight:800, color:C.cream, wordBreak:"break-word" }}>{g.mensagem}</div>
              <div style={{ fontSize:13, color:C.dim, marginTop:6 }}>
                {[...g.apps].join(", ")} · v{g.versao || "?"} · <b style={{color:C.cream}}>{g.qtd}×</b> · última {fmtDT(g.ultima)}
                {g.times.size > 0 && <> · time(s): {[...g.times].join(", ")}</>}
              </div>
            </div>
            <span style={{ fontSize:12, fontWeight:700, color: g.resolvido ? "#81C784" : "#FF9E94", border:`1px solid ${g.resolvido ? "#4CAF50" : "#F44336"}55`, background:`${g.resolvido ? "#4CAF50" : "#F44336"}18`, borderRadius:6, padding:"3px 10px", whiteSpace:"nowrap" }}>{g.resolvido ? "✅ Resolvido" : "🔴 Aberto"}</span>
          </div>
          <div style={{ display:"flex", gap:8, marginTop:12, flexWrap:"wrap" }}>
            <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px" }} onClick={() => setAberto(aberto === g.hash ? null : g.hash)}>
              {aberto === g.hash ? "▲ Fechar detalhes" : "▼ Ver detalhes"}
            </Btn>
            {g.resolvido
              ? <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px" }} disabled={saving} onClick={() => marcar(g, false)}>↩️ Reabrir</Btn>
              : <Btn style={{ fontSize:12, padding:"5px 12px" }} disabled={saving} onClick={() => marcar(g, true)}>✔ Marcar resolvido</Btn>}
          </div>
          {aberto === g.hash && (
            <div style={{ marginTop:12, background:C.bg, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px", fontSize:13, color:C.dim, lineHeight:1.6, overflowX:"auto" }}>
              <div><b style={{color:C.cream}}>URL:</b> {g.url || "—"}</div>
              <div><b style={{color:C.cream}}>Navegador:</b> {g.navegador || "—"}</div>
              <div><b style={{color:C.cream}}>Origem:</b> {g.origem || "—"} · <b style={{color:C.cream}}>Primeira vez:</b> {fmtDT(g.primeira)} · <b style={{color:C.cream}}>Versões:</b> {[...g.versoes].join(", ") || "—"}</div>
              {g.stack && <pre style={{ marginTop:8, whiteSpace:"pre-wrap", wordBreak:"break-word", fontFamily:"monospace", fontSize:12, color:C.cream, background:"#00000033", borderRadius:8, padding:10, maxHeight:260, overflowY:"auto" }}>{g.stack}</pre>}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

function CrudSolicitacoesAdmin({ show, onMudou }) {
  const { data: solicitacoes, reload } = useQuery(() =>
    api.getAll(`solicitacao_admin?select=id,id_time,email,telefone,permissoes,status,solicitado_por,observacoes_admin,criado_em,time(nome)&order=criado_em.desc`)
  );
  const [modalSol, setModalSol] = useState(null);
  const [obs, setObs] = useState("");
  const [saving, setSaving] = useState(false);
  const [filtro, setFiltro] = useState("pendente");
  const [senhaInicial, setSenhaInicial] = useState("");
  const [emailPronto, setEmailPronto] = useState(null);

  function abrirAprovar(s) {
    setObs("");
    setSenhaInicial(gerarSenhaProvisoria());
    setModalSol(s);
  }

  async function aprovar() {
    if (!senhaProvisoriaForte(senhaInicial)) { show(MSG_SENHA_FRACA, "error"); return; }
    setSaving(true);
    try {
      const email = String(modalSol.email || "").trim().toLowerCase();
      const id_time = modalSol.id_time;
      if (!email || !id_time) throw new Error("Solicitação sem e-mail ou time.");

      // 1. Criar o usuário no Auth (Edge Function). Best-effort: se o e-mail já existe,
      //    o passo de vínculo resolve pelo e-mail (o usuário já tem senha própria).
      const efDataBruto = await fetchSuperECorpo(`${SUPABASE_URL}/functions/v1/criar-usuario-time`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SESSION_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email, senha: senhaInicial }),
      }, async (res) => res.json().catch(() => ({}))); // corpo ilegivel = {} (best-effort)
      const efData = efDataBruto || {};
      const usuarioNovo = !!(efData && efData.user_id && !efData.ja_existia);

      // 2. Vincular ao time (role admin). O user_id do vínculo é a fonte da verdade.
      const vincData = await fetchSuperECorpo(`${SUPABASE_URL}/rest/v1/rpc/criar_admin_time`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SESSION_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_email: email, p_id_time: id_time, p_role: "admin" }),
      }, async (res) => res.json());
      if (!vincData || vincData.success === false || !vincData.user_id) {
        throw new Error(`Não foi possível vincular o admin ao time: ${vincData?.error || efData?.error || "erro"}`);
      }
      const user_id = vincData.user_id;
      const vinculoExistia = !!vincData.ja_existia;

      // 2b. Usuário novo entra com senha provisória: troca obrigatória no
      // primeiro acesso (marca no vínculo; quem já tinha conta usa a própria).
      if (usuarioNovo && !vinculoExistia) await api.post("rpc/marcar_senha_provisoria", { p_user_id: user_id, p_id_time: id_time });

      // v1.81: vinculo que ja existia nao e tocado — aprovar de novo nao
      // apaga permissoes nem rebaixa dono. So vinculo novo recebe a matriz.
      if (!vinculoExistia) {
        // 3. Telefone no vínculo (só dígitos)
        try {
          const tel = String(modalSol.telefone || "").replace(/\D/g, "");
          if (tel) await api.patch(`usuario_time?user_id=eq.${user_id}&id_time=eq.${id_time}`, { telefone: tel });
        } catch { /* best-effort: falha aqui não deve travar o fluxo */ }

        // 4. Permissões escolhidas pelo admin solicitante
        const permsPedidas = Array.isArray(modalSol.permissoes) ? modalSol.permissoes : [];
        for (const m of MODULOS_ADMIN) {
          const p = permsPedidas.find(x => x.modulo === m.id);
          await api.post(`usuario_permissao`, {
            user_id, id_time, modulo: m.id,
            pode_ver:    p ? !!p.pode_ver    : false,
            pode_editar: p ? !!p.pode_editar : false,
          });
        }

        // Convidado nunca nasce dono (fail-closed v1.72).
        await api.patch(`usuario_time?user_id=eq.${user_id}&id_time=eq.${id_time}`, { eh_dono: false });
      }

      // 5. Status
      await api.patch(`solicitacao_admin?id=eq.${modalSol.id}`, { status: "aprovado", observacoes_admin: obs || null });

      // 6. E-mail pronto para copiar
      const timeNome = (modalSol.time?.nome || "seu time").toUpperCase();
      setEmailPronto({
        assunto: "Seu acesso ao Nerd do Campo tá pronto ⚽",
        corpo:
`E aí! Tudo certo?

Você foi adicionado como administrador do ${timeNome} no Nerd do Campo. 🎉

Pra entrar no painel:

🔗 Acesso: https://nerddocampo.com.br/admin
📧 Login: ${email}
${usuarioNovo ? `🔑 Senha provisória: ${senhaInicial}\n\nNo primeiro acesso, o sistema vai pedir para você trocar essa senha provisória por uma sua.` : `🔑 Senha: use a mesma senha que você já usa no Nerd do Campo (você já tinha cadastro).`}

P.S.: se este e-mail caiu no spam, marca como "não é spam" pra receber os próximos avisos na caixa de entrada. 👍

Abraço do Nerd!`,
      });

      show(`✅ Admin aprovado! Acesso criado para ${email}.`);
      setModalSol(null); reload(); if (onMudou) onMudou();
    } catch (e) { show("Erro ao aprovar: " + e.message, "error"); }
    finally { setSaving(false); }
  }

  async function recusar(s) {
    setSaving(true);
    try {
      await api.patch(`solicitacao_admin?id=eq.${s.id}`, { status: "recusado", observacoes_admin: obs || null });
      show("Solicitação recusada."); setModalSol(null); reload(); if (onMudou) onMudou();
    } catch (e) { show("Erro ao recusar: " + e.message, "error"); }
    finally { setSaving(false); }
  }

  const lista = (solicitacoes||[]).filter(s => filtro === "todos" || s.status === filtro);
  const STATUS_SOL = {
    pendente:  { label:"⏳ Pendente",  cor:"#E8A020" },
    aprovado:  { label:"✅ Aprovado",  cor:"#81C784" },
    recusado:  { label:"❌ Recusado",  cor:"#FF9E94" },
    cancelada: { label:"🚫 Cancelada", cor:"#A8C3B2" },
  };
  const fmtTel = (t) => { const d = String(t||"").replace(/\D/g,""); if (d.length < 10) return t||"—"; const ddd = d.slice(0, d.length-9 > 0 ? 2 : 2); return `(${d.slice(0,2)}) ${d.slice(2)}`; };

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        {[["todos","Todos"],["pendente","⏳ Pendentes"],["aprovado","✅ Aprovados"],["recusado","❌ Recusados"],["cancelada","🚫 Canceladas"]].map(([k,l]) => (
          <button key={k} type="button" aria-pressed={filtro===k} onClick={() => setFiltro(k)}
            style={{ background: filtro===k ? C.gold : C.surface, color: filtro===k ? "#0B3D2E" : C.dim,
              border:`1px solid ${filtro===k ? C.gold : C.border}`, borderRadius:8, padding:"7px 14px", fontFamily:"inherit", fontSize:13, fontWeight:700, cursor:"pointer" }}>
            {l} {k !== "todos" && `(${(solicitacoes||[]).filter(s=>s.status===k).length})`}
          </button>
        ))}
      </div>

      {lista.length === 0 ? (
        <Card style={{ padding:30, textAlign:"center", color:C.dim, fontSize:14 }}>Nenhuma solicitação de admin {filtro !== "todos" ? "nesse status" : "ainda"}.</Card>
      ) : lista.map(s => (
        <Card key={s.id} style={{ padding:18 }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:12, flexWrap:"wrap" }}>
            <div>
              <div style={{ fontSize:16, fontWeight:800, color:C.cream }}>{s.email}</div>
              <div style={{ fontSize:13, color:C.dim, marginTop:3 }}>
                Time: <b style={{color:C.cream}}>{s.time?.nome || "—"}</b> · 📱 {fmtTel(s.telefone)}
              </div>
              <div style={{ fontSize:12, color:C.dim, marginTop:2 }}>
                Pedido por {s.solicitado_por || "—"} · {s.criado_em ? new Date(s.criado_em).toLocaleDateString(localeNerd()) : ""}
              </div>
            </div>
            <span style={{ fontSize:12, fontWeight:700, color: STATUS_SOL[s.status]?.cor, border:`1px solid ${STATUS_SOL[s.status]?.cor}55`, background:`${STATUS_SOL[s.status]?.cor}18`, borderRadius:6, padding:"3px 10px", whiteSpace:"nowrap" }}>{STATUS_SOL[s.status]?.label || s.status}</span>
          </div>
          {/* Resumo das permissões pedidas */}
          <div style={{ marginTop:12, fontSize:13, color:C.dim }}>
            Permissões pedidas: {(Array.isArray(s.permissoes)?s.permissoes:[]).filter(p=>p.pode_ver).length} de {MODULOS_ADMIN.length} módulos visíveis, {(Array.isArray(s.permissoes)?s.permissoes:[]).filter(p=>p.pode_editar).length} com edição.
          </div>
          {s.status === "pendente" && (
            <div style={{ display:"flex", gap:8, marginTop:14 }}>
              <Btn onClick={() => abrirAprovar(s)}>✅ Aprovar e criar acesso</Btn>
              <Btn variant="danger" onClick={() => recusar(s)} disabled={saving}>❌ Recusar</Btn>
            </div>
          )}
        </Card>
      ))}

      {/* Modal de aprovação */}
      {modalSol && (
        <Modal title="Aprovar novo administrador" onClose={() => setModalSol(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div style={{ fontSize:13, color:C.dim }}>
              E-mail: <b style={{color:C.cream}}>{modalSol.email}</b><br/>
              Time: <b style={{color:C.cream}}>{modalSol.time?.nome || "—"}</b> · Telefone: <b style={{color:C.cream}}>{fmtTel(modalSol.telefone)}</b>
            </div>
            <div style={{ background:C.surf2, borderRadius:8, padding:"10px 12px", fontSize:13, color:C.dim, maxHeight:200, overflowY:"auto" }}>
              {MODULOS_ADMIN.map(m => {
                const p = (Array.isArray(modalSol.permissoes)?modalSol.permissoes:[]).find(x=>x.modulo===m.id);
                const ver = p ? p.pode_ver : true; const ed = p ? p.pode_editar : false;
                return <div key={m.id} style={{ display:"flex", justifyContent:"space-between", padding:"2px 0" }}>
                  <span style={{color:C.cream}}>{m.label}</span>
                  <span>{ver ? (ed ? "✏️ editar" : "👁️ ver") : <span style={{color:C.loss}}>bloqueado</span>}</span>
                </div>;
              })}
            </div>
            <div style={{ display:"flex", gap:8, alignItems:"flex-end" }}>
              <Input label="Senha provisória forte do novo admin *" value={senhaInicial} onChange={e=>setSenhaInicial(e.target.value)} style={{ flex:1 }}/>
              <Btn variant="secondary" onClick={() => setSenhaInicial(gerarSenhaProvisoria())} style={{ fontSize:12, whiteSpace:"nowrap" }}>🎲 Gerar</Btn>
            </div>
            <div style={{ fontSize:12, color:C.dim }}>Troca obrigatória no primeiro acesso. Mínimo 12 caracteres, com maiúscula, minúscula, número e símbolo.</div>
            <Input label="Observação (opcional)" value={obs} onChange={e=>setObs(e.target.value)} placeholder="Anotação interna"/>
            <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModalSol(null)}>Cancelar</Btn>
              <Btn onClick={aprovar} disabled={saving || !senhaProvisoriaForte(senhaInicial)}>{saving ? "Criando..." : "Aprovar e criar acesso"}</Btn>
            </div>
          </div>
        </Modal>
      )}

      {/* E-mail pronto após aprovar */}
      {emailPronto && (
        <Modal title="Acesso criado! Envie os dados" onClose={() => setEmailPronto(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
            <div style={{ fontSize:13, color:C.dim }}>Copie e envie por e-mail/WhatsApp para o novo admin:</div>
            <div style={{ fontSize:13, color:C.gold, fontWeight:700 }}>{emailPronto.assunto}</div>
            <textarea readOnly aria-label="Mensagem para o novo admin" value={emailPronto.corpo} style={{ width:"100%", minHeight:220, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:12, boxSizing:"border-box" }}/>
            <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
              <Btn onClick={async () => { (await copiarTexto(emailPronto.corpo)) ? show("Copiado!") : show("Selecione e copie manualmente.", "error"); }}>📋 Copiar mensagem</Btn>
              <Btn variant="secondary" onClick={() => setEmailPronto(null)}>Fechar</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function CrudSolicitacoes({ show, onMudou }) {
  const { data: solicitacoes, reload } = useQuery(() =>
    api.getAll(`solicitacao_time?select=id,nome_time,id_tipo_time,data_fundacao,cidade,campo_principal,redes_sociais,nome_responsavel,email_responsavel,telefone,status,observacoes_admin,criado_em,id_cidade,id_time_criado,id_subtipo,origem,ip&order=criado_em.desc`)
  );
  const { data: tipos } = useQuery(() => api.get(`tipo_time?select=id_tipo_time,descricao,status,numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos,eh_turma_fechada&status=eq.Ativo&order=descricao.asc`));
  const [modalSol, setModalSol] = useState(null);
  const [permsForm, setPermsForm] = useState({});
  const [obs, setObs]   = useState("");
  const [saving, setSaving] = useState(false);
  const [filtro, setFiltro] = useState("pendente");
  const [senhaInicial, setSenhaInicial] = useState("");
  const [emailPronto, setEmailPronto] = useState(null); // {assunto, corpo} após aprovar

  function abrirAprovar(s) {
    // Permissões padrão — tudo liberado
    const p = {};
    MODULOS_ADMIN.forEach(m => { p[m.id] = { ver: true, editar: true }; });
    setPermsForm(p);
    setObs("");
    // Senha provisória forte gerada; troca obrigatória no primeiro acesso.
    setSenhaInicial(gerarSenhaProvisoria());
    setModalSol(s);
  }

  function togglePerm(modulo, campo) {
    setPermsForm(prev => ({
      ...prev,
      [modulo]: {
        ...prev[modulo],
        [campo]: !prev[modulo][campo],
        ...(campo === 'ver' && prev[modulo].ver ? { editar: false } : {}),
      }
    }));
  }

  async function aprovar() {
    if (!senhaProvisoriaForte(senhaInicial)) { show(MSG_SENHA_FRACA, "error"); return; }
    setSaving(true);
    try {
      // 0. Buscar o raio padrão geral do sistema (semente para o novo time)
      let raioPadrao = 50;
      try {
        const cfg = await api.get(`config_sistema?chave=eq.raio_busca_padrao_km&select=valor&limit=1`);
        if (cfg?.[0]?.valor) raioPadrao = parseInt(cfg[0].valor) || 50;
      } catch { /* best-effort: falha aqui não deve travar o fluxo */ }

      // 1. Criar o time — mas se a solicitação já tem um time vinculado (retentativa
      //    após falha no vínculo do usuário), reusa em vez de duplicar.
      let id_time = modalSol.id_time_criado || null;
      if (!id_time) {
        // Buscar os parâmetros padrão do tipo de time escolhido (períodos, titulares etc.)
        // Se for turma fechada, os parâmetros vêm do SUBTIPO escolhido na solicitação.
        let paramsTipo = {};
        const idTipoParaParams = modalSol.id_subtipo || modalSol.id_tipo_time;
        if (idTipoParaParams) {
          try {
            const tt = await api.get(`tipo_time?id_tipo_time=eq.${idTipoParaParams}&select=numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos&limit=1`);
            if (tt?.[0]) paramsTipo = {
              numero_titulares: tt[0].numero_titulares ?? 11,
              quantidade_periodos: tt[0].quantidade_periodos ?? 2,
              minutos_padrao_periodo: tt[0].minutos_padrao_periodo ?? 45,
              permite_acrescimos: tt[0].permite_acrescimos ?? "S",
            };
          } catch { /* best-effort: falha aqui não deve travar o fluxo */ }
        }
        const timeRes = await api.post(`time`, {
          nome: modalSol.nome_time,
          id_tipo_time: modalSol.id_tipo_time || null,
          id_subtipo: modalSol.id_subtipo || null,
          data_fundacao: modalSol.data_fundacao || null,
          telefone: modalSol.telefone || null,
          id_cidade_sede: modalSol.id_cidade || null,
          raio_busca_km: raioPadrao,
          publico: false,
          ...paramsTipo,
        });
        // O POST retorna o registro criado (Prefer: return=representation)
        id_time = Array.isArray(timeRes) ? timeRes[0]?.id_time : timeRes?.id_time;
        // Fallback: buscar pelo nome se por algum motivo não veio no retorno
        if (!id_time) {
          const times = await api.get(`time?nome=eq.${encodeURIComponent(modalSol.nome_time)}&order=id_time.desc&limit=1`);
          id_time = times?.[0]?.id_time;
        }
      }
      if (!id_time) throw new Error("Não foi possível criar ou localizar o time.");
      // Marca na solicitação qual time foi criado, para uma eventual retentativa não duplicar
      if (!modalSol.id_time_criado) {
        try { await api.patch(`solicitacao_time?id=eq.${modalSol.id}`, { id_time_criado: id_time }); } catch { /* best-effort: falha aqui não deve travar o fluxo */ }
      }

      // 3. Criar o USUÁRIO no Auth com a senha definida (via Edge Function segura).
      //    A Edge Function usa a service_role no servidor — cria o usuário já
      //    confirmado com a senha escolhida e retorna o user_id.
      const efDataBruto = await fetchSuperECorpo(`${SUPABASE_URL}/functions/v1/criar-usuario-time`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SESSION_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email: modalSol.email_responsavel, senha: senhaInicial }),
      }, async (res) => res.json());
      const efData = efDataBruto;
      if (!efData || efData.success === false || !efData.user_id) {
        const motivo = efData?.error || "não foi possível criar o usuário.";
        throw new Error(`Time criado, mas o acesso do admin não foi criado: ${motivo}`);
      }
      const user_id = efData.user_id;
      const usuarioNovoTime = !efData.ja_existia;

      // 3b. Vincular o usuário ao time (role admin) via RPC existente.
      const vincData = await fetchSuperECorpo(`${SUPABASE_URL}/rest/v1/rpc/criar_admin_time`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SESSION_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_email: modalSol.email_responsavel, p_id_time: id_time, p_role: "admin" }),
      }, async (res) => res.json());
      if (!vincData || vincData.success === false || !vincData.user_id) {
        const motivo = vincData?.error || "não foi possível vincular o usuário ao time.";
        throw new Error(`Usuário criado, mas o vínculo com o time falhou: ${motivo}`);
      }

      const vinculoExistiaTime = !!vincData.ja_existia;
      // 3b2. Senha provisória só para conta nova em vínculo novo (v1.81:
      // aprovar quem já tem conta não troca senha nem força troca).
      if (usuarioNovoTime && !vinculoExistiaTime) await api.post("rpc/marcar_senha_provisoria", { p_user_id: user_id, p_id_time: id_time });

      if (!vinculoExistiaTime) {
        // 3c. Gravar o telefone (da solicitação) no vínculo do admin — só dígitos.
        try {
          const telAdmin = String(modalSol.telefone || "").replace(/\D/g, "");
          if (telAdmin) await api.patch(`usuario_time?user_id=eq.${user_id}&id_time=eq.${id_time}`, { telefone: telAdmin });
        } catch { /* best-effort: falha aqui não deve travar o fluxo */ }

        // 4. Salvar permissões do vínculo novo
        for (const m of MODULOS_ADMIN) {
          const p = permsForm[m.id];
          await api.post(`usuario_permissao`, {
            user_id, id_time, modulo: m.id,
            pode_ver: p.ver, pode_editar: p.editar,
          });
        }

        // Criador com tudo liberado vira dono explícito; se o Super
        // restringiu, vale só a matriz (fail-closed v1.72).
        await api.patch(`usuario_time?user_id=eq.${user_id}&id_time=eq.${id_time}`, {
          eh_dono: MODULOS_ADMIN.every(m => permsForm[m.id]?.ver && permsForm[m.id]?.editar),
        });
      }

      // 5. Atualizar status da solicitação
      await api.patch(`solicitacao_time?id=eq.${modalSol.id}`, {
        status: "aprovado", observacoes_admin: obs || null,
      });

      show(`✅ Time "${modalSol.nome_time}" aprovado! Acesso criado.`);

      // Monta o e-mail de boas-vindas pronto para copiar
      const primeiroNome = (modalSol.nome_responsavel || "").trim().split(/\s+/)[0] || "gestor";
      const timeMaiusculo = (modalSol.nome_time || "").toUpperCase();
      const assunto = "Seu time tá no ar! Bem-vindo ao Nerd do Campo ⚽";
      const corpo =
`E aí, ${primeiroNome}!

Deu tudo certo com a solicitação do ${timeMaiusculo} — o cadastro foi aprovado e o time já tá no ar no Nerd do Campo. 🎉

Pra começar a mexer, é só entrar no painel de administração com os dados abaixo:

🔗 Acesso: https://nerddocampo.com.br/admin
📧 Login: ${modalSol.email_responsavel}
${usuarioNovoTime ? `🔑 Senha provisória: ${senhaInicial}

No primeiro acesso, o sistema vai pedir para você trocar essa senha provisória por uma sua.` : `🔑 Senha: use a mesma senha que você já usa no Nerd do Campo (você já tinha cadastro).`}

Uma dica: a plataforma é bem completa, mas você não precisa usar tudo de uma vez. Dá pra começar simples — só com o calendário de jogos, ou só com a presença — e ir ativando o resto (estatísticas, mensalidades, financeiro) conforme a necessidade do time. O sistema se adapta ao que você quiser controlar.

Pra te ajudar nos primeiros passos, preparei um manual completo no módulo de Ajuda do sistema.
Qualquer dúvida, é só responder este e-mail que a gente te dá uma força.

P.S.: se este e-mail caiu na sua caixa de spam ou lixo eletrônico, marca ele como "não é spam" (ou "confiável"). Assim os próximos avisos do sistema chegam direto na tua caixa de entrada. 👍

Bom jogo e bons números! ⚽

Abraço,
Nerd do Campo
nerddocampo.com.br/admin`;

      setEmailPronto({ assunto, corpo });
      setModalSol(null);
      reload(); if (onMudou) onMudou();
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setSaving(false); }
  }

  async function recusar() {
    if (!obs.trim()) { show("Informe o motivo da recusa.", "error"); return; }
    setSaving(true);
    try {
      await api.patch(`solicitacao_time?id=eq.${modalSol.id}`, {
        status: "recusado", observacoes_admin: obs,
      });
      show("Solicitação recusada."); setModalSol(null); reload(); if (onMudou) onMudou();
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setSaving(false); }
  }

  const lista = (solicitacoes||[]).filter(s => filtro === "todos" || s.status === filtro);

  const STATUS_SOL = {
    pendente:  { label:"⏳ Pendente",  cor:"#E8A020" },
    aprovado:  { label:"✅ Aprovado",  cor:"#81C784" },
    recusado:  { label:"❌ Recusado",  cor:"#FF9E94" },
  };

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {/* Filtros */}
      <div style={{ display:"flex", gap:8 }}>
        {[["todos","Todos"],["pendente","⏳ Pendentes"],["aprovado","✅ Aprovados"],["recusado","❌ Recusados"]].map(([k,l]) => (
          <button key={k} type="button" aria-pressed={filtro===k} onClick={() => setFiltro(k)}
            style={{ background: filtro===k ? C.gold : C.surface, color: filtro===k ? "#0B3D2E" : C.dim,
              border:`1px solid ${filtro===k ? C.gold : C.border}`, borderRadius:8, padding:"7px 16px",
              fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>
            {l} {k !== "todos" && `(${(solicitacoes||[]).filter(s=>s.status===k).length})`}
          </button>
        ))}
      </div>

      <Card style={{ padding:0, overflow:"hidden" }}>
        {lista.length === 0 ? (
          <div style={{ padding:40, textAlign:"center", color:C.dim, fontSize:14 }}>
            Nenhuma solicitação {filtro !== "todos" ? filtro : ""} encontrada.
          </div>
        ) : (
          <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {["Data","Time","Tipo","Cidade","Responsável","E-mail","Telefone","Status","Ações"].map(h => (
                <th scope="col" key={h} style={{ padding:"10px 14px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {lista.map((s,i) => {
                const cfg = STATUS_SOL[s.status] || STATUS_SOL.pendente;
                const ehSelf = s.origem === "self";
                return (
                  <tr key={s.id} style={{ background:i%2===0?C.surface:C.bg }}>
                    <td data-label="Data" style={{ padding:"11px 14px", color:C.dim, fontSize:12, whiteSpace:"nowrap" }}>{new Date(s.criado_em).toLocaleDateString(localeNerd())}</td>
                    <td className="td-titulo" style={{ padding:"11px 14px", fontWeight:700, color:C.cream }}>{s.nome_time}</td>
                    <td data-label="Tipo" style={{ padding:"11px 14px", color:C.dim, fontSize:13 }}>{(tipos||[]).find(t => String(t.id_tipo_time) === String(s.id_tipo_time))?.descricao || "—"}</td>
                    <td data-label="Cidade" style={{ padding:"11px 14px", color:C.dim, fontSize:13 }}>{s.cidade || "—"}</td>
                    <td data-label="Responsável" style={{ padding:"11px 14px", color:C.dim }}>{s.nome_responsavel}</td>
                    <td data-label="E-mail" style={{ padding:"11px 14px", color:C.gold, fontSize:13 }}>{s.email_responsavel}</td>
                    <td data-label="Telefone" style={{ padding:"11px 14px", color:C.dim, fontSize:13 }}>{s.telefone}</td>
                    <td data-label="Status" style={{ padding:"11px 14px" }}>
                      <span style={{ background:cfg.cor+"22", color:cfg.cor, border:`1px solid ${cfg.cor}44`, borderRadius:6, padding:"2px 10px", fontSize:12, fontWeight:700 }}>
                        {cfg.label}
                      </span>
                      {ehSelf && <span title="Time criado por autocadastro (acesso na hora)" style={{ marginLeft:6, background:C.gold+"22", color:C.gold, border:`1px solid ${C.gold}44`, borderRadius:6, padding:"2px 8px", fontSize:12, fontWeight:700 }}>🆕 self</span>}
                    </td>
                    <td className="td-acoes" style={{ padding:"11px 14px" }}>
                      {s.status === "pendente" && (
                        <Btn style={{ fontSize:12, padding:"5px 12px" }} onClick={() => abrirAprovar(s)}>
                          Analisar
                        </Btn>
                      )}
                      {s.status !== "pendente" && s.observacoes_admin && (
                        <span style={{ fontSize:12, color:C.dim, fontStyle:"italic" }}>{s.observacoes_admin}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
      </Card>

      {/* Modal de análise */}
      {modalSol && (
        <Modal title={`Analisar Solicitação — ${modalSol.nome_time}`} size="lg" onClose={() => setModalSol(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:16 }}>

            {/* Dados da solicitação */}
            <div style={{ background:C.surf2, borderRadius:10, padding:16 }}>
              <div style={{ fontSize:12, color:C.gold, fontWeight:700, textTransform:"uppercase", marginBottom:10 }}>Dados da Solicitação</div>
              <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, fontSize:13 }}>
                {[
                  ["Time",          modalSol.nome_time],
                  ["Tipo",          (tipos||[]).find(t => String(t.id_tipo_time) === String(modalSol.id_tipo_time))?.descricao || "—"],
                  ...(modalSol.id_subtipo ? [["Modalidade (subtipo)", (tipos||[]).find(t => String(t.id_tipo_time) === String(modalSol.id_subtipo))?.descricao || "—"]] : []),
                  ["Cidade",        modalSol.cidade || "—"],
                  ["Fundação",      modalSol.data_fundacao ? new Date(modalSol.data_fundacao+"T12:00:00").toLocaleDateString(localeNerd()) : "—"],
                  ["Responsável",   modalSol.nome_responsavel],
                  ["E-mail",        modalSol.email_responsavel],
                  ["Telefone",      modalSol.telefone],
                ].map(([k,v]) => (
                  <div key={k}>
                    <span style={{ color:C.dim }}>{k}: </span>
                    <span style={{ color:C.cream, fontWeight:600 }}>{v}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Permissões */}
            <div>
              <div style={{ fontSize:12, color:C.gold, fontWeight:700, textTransform:"uppercase", marginBottom:8 }}>
                Permissões do Admin
              </div>
              <div style={{ display:"flex", gap:6, marginBottom:10 }}>
                <Btn variant="secondary" style={{ fontSize:12, padding:"4px 12px" }}
                  onClick={() => { const p={}; MODULOS_ADMIN.forEach(m=>{p[m.id]={ver:true,editar:true}}); setPermsForm(p); }}>
                  ✅ Liberar tudo
                </Btn>
                <Btn variant="secondary" style={{ fontSize:12, padding:"4px 12px", color:C.loss }}
                  onClick={() => { const p={}; MODULOS_ADMIN.forEach(m=>{p[m.id]={ver:false,editar:false}}); setPermsForm(p); }}>
                  🔒 Bloquear tudo
                </Btn>
              </div>
              <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
                <thead><tr style={{ background:C.surf2 }}>
                  {["Módulo","Ver","Editar"].map(h => (
                    <th scope="col" key={h} style={{ padding:"8px 12px", textAlign: h==="Módulo"?"left":"center", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {MODULOS_ADMIN.map((m,i) => {
                    const p = permsForm[m.id] || { ver:true, editar:true };
                    return (
                      <tr key={m.id} style={{ background:i%2===0?C.surface:C.bg }}>
                        <td style={{ padding:"8px 12px", color:C.cream, fontWeight:600 }}>{m.label}</td>
                        <td style={{ padding:"8px 12px", textAlign:"center" }}>
                          <button type="button" role="switch" aria-checked={p.ver} aria-label={`${m.label}: ver`} onClick={() => togglePerm(m.id, 'ver')}
                            style={{ width:32, height:18, borderRadius:9, border:"none", cursor:"pointer",
                              background:p.ver?C.win:C.dim, position:"relative" }}>
                            <span style={{ position:"absolute", top:1, left:p.ver?14:2,
                              width:14, height:14, borderRadius:"50%", background:"white", display:"block" }}/>
                          </button>
                        </td>
                        <td style={{ padding:"8px 12px", textAlign:"center" }}>
                          <button type="button" role="switch" aria-checked={!!(p.editar && p.ver)} aria-label={`${m.label}: editar`} aria-disabled={!p.ver} onClick={() => p.ver && togglePerm(m.id, 'editar')}
                            style={{ width:32, height:18, borderRadius:9, border:"none",
                              cursor:p.ver?"pointer":"not-allowed",
                              background:p.editar&&p.ver?C.gold:C.dim,
                              position:"relative", opacity:p.ver?1:0.4 }}>
                            <span style={{ position:"absolute", top:1, left:p.editar&&p.ver?14:2,
                              width:14, height:14, borderRadius:"50%", background:"white", display:"block" }}/>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            </div>

            {/* Senha inicial do admin do time */}
            <div>
              <div style={{ fontSize:12, color:C.dim, marginBottom:4 }}>Senha provisória forte do acesso (gerada — passe ao responsável)</div>
              <div style={{ display:"flex", gap:8 }}>
                <input aria-label="Senha provisória forte do acesso" value={senhaInicial} onChange={e => setSenhaInicial(e.target.value)}
                  placeholder="Senha inicial"
                  style={{ flex:1, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8,
                    color:C.cream, fontFamily:"inherit", fontSize:13, padding:"10px 12px",
                    boxSizing:"border-box" }}/>
                <Btn variant="secondary" onClick={() => setSenhaInicial(gerarSenhaProvisoria())} style={{ fontSize:12, whiteSpace:"nowrap" }}>🎲 Gerar</Btn>
              </div>
              <div style={{ fontSize:12, color:C.dim, marginTop:4 }}>Troca obrigatória no primeiro acesso. Mínimo 12 caracteres, com maiúscula, minúscula, número e símbolo. Anote antes de aprovar.</div>
            </div>

            {/* Observações */}
            <div>
              <div style={{ fontSize:12, color:C.dim, marginBottom:4 }}>Observações (obrigatório para recusar)</div>
              <textarea aria-label="Observações para o solicitante" value={obs} onChange={e => setObs(e.target.value)} rows={3}
                placeholder="Mensagem para o solicitante..."
                style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8,
                  color:C.cream, fontFamily:"inherit", fontSize:13, padding:"10px 12px",
                  resize:"vertical", boxSizing:"border-box" }}/>
            </div>

            <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
              <Btn variant="secondary" onClick={() => setModalSol(null)}>Cancelar</Btn>
              <Btn variant="danger" onClick={recusar} disabled={saving} style={{ fontSize:13 }}>
                ❌ Recusar
              </Btn>
              <Btn onClick={aprovar} disabled={saving || !senhaProvisoriaForte(senhaInicial)}>
                {saving ? "Processando..." : "✅ Aprovar e Criar Admin"}
              </Btn>
            </div>
          </div>
        </Modal>
      )}

      {/* E-mail de boas-vindas pronto (após aprovar) */}
      {emailPronto && (
        <Modal title="📧 E-mail de boas-vindas pronto" onClose={() => setEmailPronto(null)}>
          <div style={{ fontSize:13, color:C.dim, marginBottom:18, lineHeight:1.5 }}>
            Time aprovado e acesso criado! Copie o assunto e o corpo abaixo e mande pro responsável. Já vem tudo preenchido — confira antes de enviar.
          </div>
          <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:6 }}>Assunto</div>
          <div style={{ display:"flex", gap:8, marginBottom:16 }}>
            <div style={{ flex:1, background:C.bg, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 12px", fontSize:13, color:C.cream }}>{emailPronto.assunto}</div>
            <Btn variant="secondary" onClick={async () => { (await copiarTexto(emailPronto.assunto)) ? show("Assunto copiado!") : show("Não deu pra copiar automático — selecione o texto e copie manualmente.", "error"); }} style={{ fontSize:13, whiteSpace:"nowrap" }}>📋 Copiar</Btn>
          </div>
          <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:6 }}>Corpo do e-mail</div>
          <textarea readOnly aria-label="Corpo do e-mail" value={emailPronto.corpo}
            style={{ width:"100%", height:240, background:C.bg, border:`1px solid ${C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:12.5, padding:"12px 14px", boxSizing:"border-box", lineHeight:1.5, resize:"vertical", marginBottom:8 }}/>
          <Btn onClick={async () => { (await copiarTexto(emailPronto.corpo)) ? show("Corpo do e-mail copiado!") : show("Não deu pra copiar automático — toque no texto acima, selecione tudo e copie.", "error"); }} style={{ width:"100%", marginBottom:14 }}>📋 Copiar corpo do e-mail</Btn>
          <div style={{ display:"flex", justifyContent:"flex-end" }}>
            <Btn variant="secondary" onClick={() => setEmailPronto(null)} style={{ fontSize:13 }}>Fechar</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}


// ══════════════════════════════════════════════════════════════
// CONFIGURAÇÕES GLOBAIS DO SISTEMA
// ══════════════════════════════════════════════════════════════
const CONFIGS_LABEL = {
  "cadastro_time_ativo": {
    label: "Cadastro de Times",
    desc:  "Exibe o botão '🏆 Cadastrar meu Time' no app público",
    icon:  "🏆",
  },
  "autocadastro_ativo": {
    label: "Autocadastro (acesso na hora)",
    desc:  "Time novo entra sem aprovação: cria a senha e já cai no painel. Desligado, os pedidos caem como solicitação pendente para você aprovar (fluxo antigo).",
    icon:  "⚡",
  },
  "sistema_manutencao": {
    label: "Modo Manutenção",
    desc:  "Bloqueia TODO o acesso (público e admin) exibindo tela de manutenção",
    icon:  "🔧",
  },
  "filtro_data_publico_ativo": {
    label: "Filtro de Data no Público",
    desc:  "Exibe o filtro de data (temporada ativa) na lista de times do app público",
    icon:  "📅",
  },
};

function ConfigSistema({ show, onPendenteSemSalvar }) {
  const { data: configs, reload } = useQuery(() =>
    api.get(`config_sistema?select=chave,valor,descricao,atualizado_em&order=chave.asc`)
  );
  const [saving, setSaving] = useState(null);
  const [niveis, setNiveis] = useState({});
  const [raioPadrao, setRaioPadrao] = useState("");

  // Sincronizar valores de níveis para edição local
  useEffect(() => {
    if (configs) {
      const n = {};
      configs.filter(c => c.chave.startsWith("mensalidade_nivel_")).forEach(c => {
        n[c.chave] = c.valor;
      });
      setNiveis(n);
      const r = configs.find(c => c.chave === "raio_busca_padrao_km");
      if (r) setRaioPadrao(r.valor);
    }
  }, [configs]);

  async function salvarRaioPadrao() {
    setSaving("raio_busca_padrao_km");
    try {
      await api.patch(`config_sistema?chave=eq.raio_busca_padrao_km`, {
        valor: String(parseInt(raioPadrao) || 50), atualizado_em: new Date().toISOString(),
      });
      show("Raio padrão salvo!"); reload();
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setSaving(null); }
  }

  async function toggle(cfg) {
    setSaving(cfg.chave);
    try {
      const atual = String(cfg.valor ?? "").trim().toLowerCase();
      const estaAtivo = atual === "true" || atual === "1";
      const novoValor = estaAtivo ? "false" : "true";
      await api.patch(`config_sistema?chave=eq.${cfg.chave}`, {
        valor: novoValor, atualizado_em: new Date().toISOString(),
      });
      show(`${CONFIGS_LABEL[cfg.chave]?.label || cfg.chave}: ${novoValor === "true" ? "Ativado ✅" : "Desativado 🔒"}`);
      reload();
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setSaving(null); }
  }

  async function salvarNivel(chave) {
    setSaving(chave);
    try {
      await api.patch(`config_sistema?chave=eq.${chave}`, {
        valor: String(niveis[chave] || "0"), atualizado_em: new Date().toISOString(),
      });
      show("Valor salvo!"); reload();
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setSaving(null); }
  }

  // faixas de atividade (dias)
  const [faixas, setFaixas] = useState({ ativo:"", risco:"" });
  useEffect(() => {
    if (!configs) return;
    const a = configs.find(c => c.chave === "atividade_dias_ativo")?.valor;
    const r = configs.find(c => c.chave === "atividade_dias_risco")?.valor;
    setFaixas({ ativo: a ?? "30", risco: r ?? "90" });
  }, [configs]);
  async function salvarFaixas() {
    const a = Number(faixas.ativo), r = Number(faixas.risco);
    if (!a || !r || a < 1 || r <= a) { show("Verifique: 'ativo' deve ser ≥1 e 'risco' deve ser maior que 'ativo'.", "error"); return; }
    setSaving("faixas");
    try {
      await api.patch(`config_sistema?chave=eq.atividade_dias_ativo`, { valor: String(a), atualizado_em: new Date().toISOString() });
      await api.patch(`config_sistema?chave=eq.atividade_dias_risco`, { valor: String(r), atualizado_em: new Date().toISOString() });
      show("Faixas de atividade salvas!"); reload();
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setSaving(null); }
  }

  async function salvarDescNivel(n) {
    const chave = `mensalidade_nivel_${n}_desc`;
    setSaving(chave);
    try {
      await api.patch(`config_sistema?chave=eq.${chave}`, {
        valor: String(niveis[chave] ?? ""), atualizado_em: new Date().toISOString(),
      });
      show("Descrição salva!"); reload();
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setSaving(null); }
  }

  // v1.123 (M-T6): pendencia inline comparada com o servidor
  // (niveis/descricoes, raio, faixas); aviso visivel + beforeunload
  // + subida p/ a casca barrar a troca de aba.
  const valorServidor = (chave) => (configs||[]).find(c => c.chave === chave)?.valor;
  const pendenteConfig = !!configs && (
    Object.entries(niveis).some(([chave, v]) => String(v ?? "") !== String(valorServidor(chave) ?? "")) ||
    String(raioPadrao ?? "") !== String(valorServidor("raio_busca_padrao_km") ?? "") ||
    String(faixas.ativo ?? "") !== String(valorServidor("atividade_dias_ativo") ?? "30") ||
    String(faixas.risco ?? "") !== String(valorServidor("atividade_dias_risco") ?? "90"));
  const pendenteCbRef = useRef(onPendenteSemSalvar);
  pendenteCbRef.current = onPendenteSemSalvar;
  useEffect(() => { if (pendenteCbRef.current) pendenteCbRef.current(pendenteConfig); }, [pendenteConfig]);
  useEffect(() => () => { if (pendenteCbRef.current) pendenteCbRef.current(false); }, []);
  useEffect(() => {
    if (!pendenteConfig) return undefined;
    const avisar = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [pendenteConfig]);

  const ehBooleano = (v) => {
    const s = String(v ?? "").trim().toLowerCase();
    return s === "true" || s === "false" || s === "1" || s === "0";
  };
  const ehAtivo = (v) => {
    const s = String(v ?? "").trim().toLowerCase();
    return s === "true" || s === "1";
  };
  const toggles = (configs||[]).filter(c => !c.chave.startsWith("mensalidade_nivel_") && ehBooleano(c.valor));
  const niveisList = (configs||[]).filter(c => c.chave.startsWith("mensalidade_nivel_") && !c.chave.endsWith("_desc"))
    .sort((a,b) => parseInt(a.chave.split("_")[2]) - parseInt(b.chave.split("_")[2]));
  const descNivel = (n) => (configs||[]).find(c => c.chave === `mensalidade_nivel_${n}_desc`)?.valor || "";

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
      {pendenteConfig && (
        <div role="status" style={{ background:C.gold+"18", border:`1px solid ${C.gold}66`, borderRadius:10, padding:"12px 16px", fontSize:13, color:C.gold, fontWeight:700, maxWidth:600 }}>
          ⚠️ Alterações não salvas nesta tela — salve cada item antes de trocar de aba, senão a edição é descartada.
        </div>
      )}
      {/* Toggles */}
      <Card style={{ padding:24, maxWidth:600 }}>
        <div style={{ fontSize:15, fontWeight:700, color:C.cream, marginBottom:20,
          borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>
          ⚙️ Configurações Globais do Sistema
        </div>
        {toggles.length === 0 && (
          <div style={{ color:C.dim, fontSize:13 }}>Nenhuma configuração encontrada.</div>
        )}
        {toggles.map(cfg => {
          const meta = CONFIGS_LABEL[cfg.chave] || { label: cfg.chave, desc: cfg.descricao, icon: "⚙️" };
          const ativo = ehAtivo(cfg.valor);
          return (
            <div key={cfg.chave} style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
              padding:"16px 0", borderBottom:`1px solid ${C.border}` }}>
              <div>
                <div style={{ fontSize:14, fontWeight:700, color:C.cream }}>{meta.icon} {meta.label}</div>
                <div style={{ fontSize:13, color:C.dim, marginTop:2 }}>{meta.desc}</div>
              </div>
              <div style={{ display:"flex", alignItems:"center", gap:10, flexShrink:0 }}>
                <span style={{ fontSize:12, color: ativo ? C.win : C.dim, fontWeight:700 }}>{ativo ? "Ativo" : "Inativo"}</span>
                <button type="button" role="switch" aria-checked={ativo} aria-label={meta.label} onClick={() => toggle(cfg)} disabled={saving === cfg.chave}
                  style={{ width:48, height:26, borderRadius:13, border:"none", cursor:"pointer",
                    background: ativo ? C.win : C.dim, position:"relative", opacity: saving === cfg.chave ? 0.5 : 1 }}>
                  <span style={{ position:"absolute", top:3, left: ativo ? 24 : 3,
                    width:20, height:20, borderRadius:"50%", background:"white", display:"block" }}/>
                </button>
              </div>
            </div>
          );
        })}
      </Card>

      {/* Faixas de atividade */}
      <Card style={{ padding:24, maxWidth:600 }}>
        <div style={{ fontSize:15, fontWeight:700, color:C.cream, marginBottom:8, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>
          🩺 Faixas de atividade dos times
        </div>
        <div style={{ fontSize:13, color:C.dim, marginBottom:16, paddingLeft:10 }}>
          Define como a "Saúde da base" classifica os times pela última interação com o sistema.
        </div>
        <div style={{ display:"flex", gap:16, flexWrap:"wrap", alignItems:"flex-end", paddingLeft:10 }}>
          <div>
            <div style={{ fontSize:13, color:C.win, marginBottom:5 }}>● Ativo: até</div>
            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
              <input aria-label="Ativo até quantos dias" type="number" min="1" value={faixas.ativo} onChange={e=>setFaixas(f=>({...f, ativo:e.target.value}))}
                style={{ width:80, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"8px 12px" }}/>
              <span style={{ fontSize:13, color:C.dim }}>dias</span>
            </div>
          </div>
          <div>
            <div style={{ fontSize:13, color:C.loss, marginBottom:5 }}>● Em risco: acima de</div>
            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
              <input aria-label="Em risco acima de quantos dias" type="number" min="2" value={faixas.risco} onChange={e=>setFaixas(f=>({...f, risco:e.target.value}))}
                style={{ width:80, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"8px 12px" }}/>
              <span style={{ fontSize:13, color:C.dim }}>dias</span>
            </div>
          </div>
          <Btn onClick={salvarFaixas} disabled={saving==="faixas"}>{saving==="faixas"?"Salvando...":"Salvar faixas"}</Btn>
        </div>
        <div style={{ fontSize:12, color:C.dim, marginTop:12, paddingLeft:10 }}>
          Entre {faixas.ativo||"30"} e {faixas.risco||"90"} dias = "Atenção" (amarelo).
        </div>
      </Card>

      {/* Níveis de Mensalidade */}
      <Card style={{ padding:24, maxWidth:600 }}>
        <div style={{ fontSize:15, fontWeight:700, color:C.cream, marginBottom:8,
          borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>
          💰 Níveis de Mensalidade dos Times
        </div>
        <div style={{ fontSize:13, color:C.dim, marginBottom:16, paddingLeft:10 }}>
          Defina o valor mensal de cada nível. Cada time é associado a um nível no cadastro.
        </div>
        {niveisList.map(cfg => {
          const nivel = cfg.chave.split("_")[2];
          const chaveDesc = `mensalidade_nivel_${nivel}_desc`;
          return (
            <div key={cfg.chave} style={{ padding:"12px 0", borderBottom:`1px solid ${C.border}` }}>
              <div style={{ display:"flex", alignItems:"center", gap:12 }}>
                <div style={{ width:90, fontSize:13, fontWeight:700, color:C.cream }}>Nível {nivel}</div>
                <div style={{ display:"flex", alignItems:"center", gap:6, flex:1 }}>
                  <span style={{ fontSize:13, color:C.dim }}>R$</span>
                  <input aria-label={`Valor mensal do nível ${nivel} em reais`} type="number" min="0" step="0.01"
                    value={niveis[cfg.chave] ?? ""}
                    onChange={e => setNiveis(prev => ({ ...prev, [cfg.chave]: e.target.value }))}
                    style={{ width:120, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8,
                      color:C.cream, fontFamily:"inherit", fontSize:14, padding:"8px 12px" }}/>
                </div>
                <Btn variant="secondary" style={{ fontSize:12, padding:"6px 14px" }}
                  disabled={saving === cfg.chave}
                  onClick={() => salvarNivel(cfg.chave)}>
                  {saving === cfg.chave ? "..." : "Salvar"}
                </Btn>
              </div>
              <div style={{ display:"flex", alignItems:"center", gap:8, marginTop:8, paddingLeft:102 }}>
                <input aria-label={`Quando aplicar o nível ${nivel}`} type="text" placeholder="Quando aplicar este nível? (ex: times até 20 jogadores)"
                  value={niveis[chaveDesc] ?? ""}
                  onChange={e => setNiveis(prev => ({ ...prev, [chaveDesc]: e.target.value }))}
                  style={{ flex:1, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8,
                    color:C.dim, fontFamily:"inherit", fontSize:13, padding:"6px 10px" }}/>
                <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px" }}
                  disabled={saving === chaveDesc}
                  onClick={() => salvarDescNivel(nivel)}>
                  {saving === chaveDesc ? "..." : "Salvar desc."}
                </Btn>
              </div>
            </div>
          );
        })}
      </Card>

      {/* Raio de busca padrão */}
      <Card style={{ padding:24, maxWidth:600 }}>
        <div style={{ fontSize:15, fontWeight:700, color:C.cream, marginBottom:8,
          borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>
          📏 Raio de Busca de Adversários
        </div>
        <div style={{ fontSize:13, color:C.dim, marginBottom:16, paddingLeft:10 }}>
          Raio padrão (km) com que novos times nascem. Cada time pode ajustar o seu depois, em Meu Time.
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:12, padding:"10px 0" }}>
          <div style={{ width:90, fontSize:13, fontWeight:700, color:C.cream }}>Padrão</div>
          <div style={{ display:"flex", alignItems:"center", gap:6, flex:1 }}>
            <input aria-label="Raio de busca padrão em quilômetros" type="number" min="1" step="1"
              value={raioPadrao}
              onChange={e => setRaioPadrao(e.target.value)}
              style={{ width:120, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8,
                color:C.cream, fontFamily:"inherit", fontSize:14, padding:"8px 12px" }}/>
            <span style={{ fontSize:13, color:C.dim }}>km</span>
          </div>
          <Btn variant="secondary" style={{ fontSize:12, padding:"6px 14px" }}
            disabled={saving === "raio_busca_padrao_km"}
            onClick={salvarRaioPadrao}>
            {saving === "raio_busca_padrao_km" ? "..." : "Salvar"}
          </Btn>
        </div>
      </Card>
    </div>
  );
}
function CelulaObservacao({ time, show, reload }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(time.observacao_super || "");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => { setValor(time.observacao_super || ""); }, [time.observacao_super]);

  async function salvar() {
    setEditando(false);
    const novo = valor.trim();
    if (novo === (time.observacao_super || "")) return; // nada mudou
    setSalvando(true);
    try {
      await salvarObservacaoSuper(time.id_time, novo);
      show && show("Observação salva!");
      reload && reload();
    } catch (e) {
      show && show("Erro ao salvar: " + e.message, "error");
    } finally { setSalvando(false); }
  }

  if (editando) {
    return (
      <textarea
        autoFocus
        aria-label={`Observação interna de ${time.nome || "time"}`}
        value={valor}
        disabled={salvando}
        onChange={e => setValor(e.target.value)}
        onBlur={salvar}
        onKeyDown={e => { if (e.key === "Escape") { setValor(time.observacao_super||""); setEditando(false); } }}
        rows={2}
        placeholder="Anotação interna..."
        style={{ width:"100%", minWidth:200, background:C.surf2, border:`1px solid ${C.gold}`, borderRadius:6, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"6px 8px", resize:"vertical" }}
      />
    );
  }
  return (
    <button type="button" onClick={() => setEditando(true)} title="Clique para editar"
      aria-label={`Editar observação interna de ${time.nome || "time"}`}
      style={{ cursor:"text", minHeight:44, maxWidth:240, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap",
        color: time.observacao_super ? C.cream : C.dim, fontSize:13, padding:"2px 4px", borderRadius:4,
        background:"none", border:"none", fontFamily:"inherit", textAlign:"left" }}>
      {salvando ? "salvando..." : (time.observacao_super ? `📝 ${time.observacao_super}` : "✏️ adicionar")}
    </button>
  );
}

function ModalNivelMensalidade({ time, onClose, onSalvo, show }) {
  const { data: niveis } = useQuery(() =>
    api.get(`config_sistema?chave=like.mensalidade_nivel_*&select=chave,valor,descricao,atualizado_em`)
  );
  const [nivel, setNivel] = useState(String(time.nivel_mensalidade || 1));
  const [obsSuper, setObsSuper] = useState(time.observacao_super || "");
  const [saving, setSaving] = useState(false);

  function valorDoNivel(n) {
    const cfg = (niveis||[]).find(c => c.chave === `mensalidade_nivel_${n}`);
    return cfg ? Number(cfg.valor) : 0;
  }

  async function salvar() {
    setSaving(true);
    try {
      await api.patch(`time?id_time=eq.${time.id_time}`, { nivel_mensalidade: Number(nivel) });
      await salvarObservacaoSuper(time.id_time, obsSuper);
      onSalvo();
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setSaving(false); }
  }

  return (
    <Modal title={`Gerenciar time — ${time.nome}`} onClose={onClose} bloqueado={saving}>
      <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
        <div style={{ fontSize:13, color:C.dim }}>
          Selecione o nível de mensalidade que este time paga ao sistema.
        </div>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(2,1fr)", gap:8 }}>
          {[1,2,3,4,5,6,7,8,9,10].map(n => {
            const sel = String(n) === nivel;
            return (
              <button key={n} type="button" aria-pressed={sel} onClick={() => setNivel(String(n))}
                style={{ background: sel ? C.gold+"22" : C.surf2,
                  border:`2px solid ${sel ? C.gold : C.border}`, borderRadius:8,
                  padding:"12px", cursor:"pointer", textAlign:"left",
                  fontFamily:"inherit" }}>
                <div style={{ fontSize:13, fontWeight:700, color: sel ? C.gold : C.cream }}>Nível {n}</div>
                <div style={{ fontSize:13, color:C.dim, marginTop:2 }}>
                  R$ {valorDoNivel(n).toFixed(2).replace(".", ",")}
                </div>
              </button>
            );
          })}
        </div>
        <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
          <label style={{ fontSize:13, color:C.gold, fontWeight:700 }}>📝 Observação interna (só super admin)</label>
          <div style={{ fontSize:12, color:C.dim }}>Anotações sobre este time. Nunca visível para os admins do time.</div>
          <textarea aria-label="Observação interna do time" value={obsSuper} onChange={e => setObsSuper(e.target.value)} rows={3}
            placeholder="Ex: contato pelo WhatsApp, combinou desconto nos 3 primeiros meses..."
            style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:13, padding:"9px 12px", resize:"vertical" }}/>
        </div>
        <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
          <Btn variant="secondary" disabled={saving} onClick={onClose}>Cancelar</Btn>
          <Btn onClick={salvar} disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Btn>
        </div>
      </div>
    </Modal>
  );
}

// ══════════════════════════════════════════════════════════════
// CONTROLE DE MENSALIDADES DOS TIMES (cobrança do sistema)
// ══════════════════════════════════════════════════════════════
const STATUS_MT = {
  pago:     { label:"Pago",     cor:C.win,  icon:"✅" },
  parcial:  { label:"Parcial",  cor:C.gold, icon:"⚠️" },
  nao_pago: { label:"Não Pago", cor:C.loss, icon:"❌" },
  isento:   { label:"Isento",   cor:C.dim,  icon:"🔵" },
};
const MESES_MT = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho",
  "Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];

function fmtBRL(v) {
  return v != null ? `R$ ${Number(v).toFixed(2).replace(".", ",")}` : "—";
}

function CrudMensalidadeTimes({ show }) {
  const { confirmar, dialogo } = useConfirm();
  const hoje = new Date();
  const parede = mesAnoParede(hoje); // v1.122 B-T6
  const [mesSel, setMesSel] = useState(parede.mes);
  const [anoSel, setAnoSel] = useState(parede.ano);
  const [modalPag, setModalPag] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [uploadingComp, setUploadingComp] = useState(false);
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [filtroNomeMens, setFiltroNomeMens] = useState("");
  const [buscaMens, setBuscaMens] = useState(""); // termo com debounce
  const [selecionados, setSelecionados] = useState(() => new Set()); // id_time marcados p/ baixa em lote
  const [salvandoLote, setSalvandoLote] = useState(false);
  const [limiteMens, setLimiteMens] = useState(100);
  const LOTE_MENS = 100;
  const [abaRel, setAbaRel] = useState("mensal");

  // debounce da busca por nome
  useEffect(() => {
    const id = setTimeout(() => { setBuscaMens(filtroNomeMens); setLimiteMens(LOTE_MENS); }, 400);
    return () => clearTimeout(id);
  }, [filtroNomeMens]);

  // lista de times: busca no servidor + lote (não afeta os totais, que vêm da RPC)
  const filtroNomeMensQ = buscaMens ? `&nome=ilike.*${encodeURIComponent(buscaMens.replace(/[%_\\]/g, "\\$&"))}*` : "";
  // vínculos admin↔time (para filtrar/mostrar o admin de cada time) — relação N:N
  const { data: vinculosAdmin } = useQuery(() => api.post(`rpc/listar_usuarios_time`, {}), []);
  // mapa id_time -> lista de emails de admins (exclui superadmin)
  const mapaAdmins = useMemo(() => {
    const m = {};
    (vinculosAdmin||[]).forEach(v => {
      if (v.role === "superadmin") return;
      if (!v.id_time || !v.email) return;
      if (!m[v.id_time]) m[v.id_time] = [];
      if (!m[v.id_time].includes(v.email)) m[v.id_time].push(v.email);
    });
    return m;
  }, [vinculosAdmin]);
  const adminsDistintos = useMemo(() => {
    const s = new Set();
    (vinculosAdmin||[]).forEach(v => { if (v.role !== "superadmin" && v.email) s.add(v.email); });
    return [...s].sort();
  }, [vinculosAdmin]);
  const [filtroAdmin, setFiltroAdmin] = useState(""); // email do admin selecionado
  const [buscaTel, setBuscaTel] = useState("");       // número digitado para busca
  const [telConfirmado, setTelConfirmado] = useState(""); // número efetivamente buscado
  // só dígitos, para comparar telefones salvos em formatos diferentes
  const soDigitos = (v) => String(v||"").replace(/\D/g, "");
  // solicitações (têm telefone + id_time_criado) — segunda trilha
  const { data: solicitacoes } = useQuery(() => api.get(`solicitacao_time?select=telefone,id_time_criado&id_time_criado=not.is.null&order=id.asc`), []);
  // times com telefone (primeira trilha) — busca sob demanda quando há número confirmado
  const { data: timesPorTel } = useQuery(() => {
    const d = soDigitos(telConfirmado);
    if (d.length < 8) return Promise.resolve([]); // evita busca com número curto demais
    return api.post(`rpc/times_super_resumo`, {}).then(r => (r||[]).filter(t => t.telefone));
  }, [telConfirmado]);
  // resolve os id_time ligados ao número (união das duas trilhas)
  const idsPorTelefone = useMemo(() => {
    const d = soDigitos(telConfirmado);
    if (d.length < 8) return null;
    const ids = new Set();
    // trilha 1: telefone do próprio time
    (timesPorTel||[]).forEach(t => { if (soDigitos(t.telefone).includes(d) || d.includes(soDigitos(t.telefone))) ids.add(t.id_time); });
    // trilha 2: telefone na solicitação que originou o time
    (solicitacoes||[]).forEach(s => { if (s.id_time_criado && (soDigitos(s.telefone).includes(d) || d.includes(soDigitos(s.telefone)))) ids.add(s.id_time_criado); });
    return ids;
  }, [telConfirmado, timesPorTel, solicitacoes]);
  // ids de times do admin selecionado (para buscar direto, sem depender da paginação)
  const idsDoAdminQ = useMemo(() => {
    if (!filtroAdmin) return "";
    const ids = Object.entries(mapaAdmins).filter(([,emails]) => emails.includes(filtroAdmin)).map(([id]) => id);
    return ids.length ? `&id_time=in.(${ids.join(",")})` : "&id_time=eq.-1"; // -1 = nenhum, evita listar tudo
  }, [filtroAdmin, mapaAdmins]);
  // ids por telefone (busca direta também, para não depender da paginação)
  const idsPorTelQ = useMemo(() => {
    if (!idsPorTelefone) return "";
    const ids = [...idsPorTelefone];
    return ids.length ? `&id_time=in.(${ids.join(",")})` : "&id_time=eq.-1";
  }, [idsPorTelefone]);
  const filtroEspecialAtivo = !!(filtroAdmin || (idsPorTelefone));

  const { data: _timesMensRaw } = useQuery(() =>
    api.get(`time?select=id_time,nome,nivel_mensalidade,status,time_observacao_super(observacao)${filtroNomeMensQ}${idsDoAdminQ}${idsPorTelQ}&order=nome.asc&limit=${filtroEspecialAtivo ? 1000 : limiteMens}`),
    [buscaMens, limiteMens, idsDoAdminQ, idsPorTelQ],
    { manterAnterior: true }
  );
  const times = (_timesMensRaw || []).map(achatarObservacaoSuper);
  const podeCarregarMaisMens = (times||[]).length >= limiteMens;

  // TOTAIS via agregação no banco (corretos mesmo com a lista paginada)
  const { data: totaisRpc } = useQuery(() =>
    api.post(`rpc/totais_mensalidade_sistema`, { p_mes: mesSel, p_ano: anoSel }),
    [mesSel, anoSel]
  );
  const { data: niveis } = useQuery(() =>
    api.get(`config_sistema?chave=like.mensalidade_nivel_*&select=chave,valor,descricao,atualizado_em`)
  );
  const { data: pagamentos, reload: reloadPag } = useQuery(() =>
    api.getAll(`mensalidade_time?mes=eq.${mesSel}&ano=eq.${anoSel}&select=id_mensalidade_time,id_time,mes,ano,status,valor_esperado,valor_pago,data_pagamento,comprovante_url,observacoes,criado_em,atualizado_em&order=id_mensalidade_time.asc`),
    [mesSel, anoSel]
  );
  const { data: todasMensTimes } = useQuery(() =>
    api.getAll(`mensalidade_time?select=id_mensalidade_time,id_time,mes,ano,status,valor_esperado,valor_pago,data_pagamento,comprovante_url,observacoes,criado_em,atualizado_em&order=ano.desc,mes.desc,id_mensalidade_time.desc`)
  );

  function valorNivel(n) {
    const cfg = (niveis||[]).find(c => c.chave === `mensalidade_nivel_${n}`);
    return cfg ? Number(cfg.valor) : 0;
  }

  const timesComStatus = (times||[]).map(t => {
    const pag = (pagamentos||[]).find(p => p.id_time === t.id_time);
    const esperado = valorNivel(t.nivel_mensalidade || 1);
    return { ...t, pag: pag || null, status: pag?.status || "nao_pago", esperado };
  });

  const filtrados = filtroStatus === "todos"
    ? timesComStatus
    : timesComStatus.filter(t => t.status === filtroStatus);

  // Totais — vêm da agregação no banco (corretos com a lista paginada).
  // Trata resposta como objeto direto ou array[0] (PostgREST pode variar).
  const _tot = Array.isArray(totaisRpc) ? totaisRpc[0] : totaisRpc;
  const totalEsperado = Number(_tot?.total_esperado || 0);
  const totalRecebido = Number(_tot?.total_recebido || 0);
  const totalPendente = Number(_tot?.total_pendente || 0);

  function abrirModal(t) {
    setForm({
      id_time: t.id_time,
      mes: mesSel, ano: anoSel,
      status: t.pag?.status || "pago",
      valor_esperado: t.pag?.valor_esperado ?? t.esperado,
      valor_pago: t.pag?.valor_pago ?? t.esperado,
      data_pagamento: t.pag?.data_pagamento || new Date().toISOString().split("T")[0],
      comprovante_url: t.pag?.comprovante_url || "",
      observacoes: t.pag?.observacoes || "",
      _nome: t.nome,
      _id_mens: t.pag?.id_mensalidade_time,
    });
    setModalPag(t);
  }

  function setF(k, v) { setForm(f => ({ ...f, [k]: v })); }

  // v1.66: comprovante é privado. Banco guarda só o caminho no bucket;
  // ver = URL assinada de 5 minutos, pedida na hora pelo superadmin.
  // Valor antigo (URL pública completa) continua abrindo pelo caminho dela.
  function caminhoComprovante(valor) {
    const v = String(valor || "");
    const marca = "/comprovantes/";
    const k = v.indexOf(marca);
    return k >= 0 ? decodeURIComponent(v.slice(k + marca.length).split("?")[0]) : v;
  }
  async function abrirComprovante(valor) {
    const caminho = caminhoComprovante(valor);
    if (!caminho) return;
    const w = window.open("", "_blank"); if (w) w.opener = null; // v1.108 B-5
    try {
      const { ok, data } = await fetchSuperECorpo(`${SUPABASE_URL}/storage/v1/object/sign/comprovantes/${caminho}`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SESSION_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ expiresIn: 300 }),
      }, async (res) => ({ ok: res.ok, data: await res.json().catch(() => null) }));
      if (!ok || !data?.signedURL) throw new Error("Não foi possível abrir o comprovante.");
      const url = `${SUPABASE_URL}/storage/v1${data.signedURL}`;
      if (w) { w.location = url; } else window.open(url, "_blank", "noopener");
    } catch (e) { if (w) w.close(); show("Erro: " + e.message, "error"); }
  }

  async function uploadComprovante(file) {
    if (!file) return;
    const tipos = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
    if (!tipos[file.type]) { show("Erro: comprovante precisa ser imagem (JPG, PNG ou WebP) ou PDF.", "error"); return; }
    if (file.size > 5 * 1024 * 1024) { show("Erro: comprovante maior que 5 MB.", "error"); return; }
    setUploadingComp(true);
    try {
      // Nome aleatório, sem time/mês previsível; guarda só o caminho.
      const nome = `comp_${window.crypto.randomUUID()}.${tipos[file.type]}`;
      const res = await fetchSuperECorpo(`${SUPABASE_URL}/storage/v1/object/comprovantes/${nome}`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SESSION_TOKEN}`,
          "Content-Type": file.type,
        },
        body: file,
      }, async (r) => { await r.text().catch(() => ""); return r; });
      if (!res.ok) throw new Error("Falha no upload do comprovante.");
      setF("comprovante_url", nome);
      show("Comprovante anexado!");
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setUploadingComp(false); }
  }

  async function salvar() {
    setSaving(true);
    try {
      const body = {
        id_time: form.id_time, mes: form.mes, ano: form.ano,
        status: form.status,
        valor_esperado: Number(form.valor_esperado) || 0,
        valor_pago: Number(form.valor_pago) || 0,
        data_pagamento: form.data_pagamento || null,
        comprovante_url: form.comprovante_url || null,
        observacoes: form.observacoes || null,
        atualizado_em: new Date().toISOString(),
      };
      if (form._id_mens) {
        await api.patch(`mensalidade_time?id_mensalidade_time=eq.${form._id_mens}`, body);
      } else {
        await api.post(`mensalidade_time`, body);
      }
      show("Pagamento salvo!"); setModalPag(null); reloadPag();
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setSaving(false); }
  }

  async function marcarPago(t) {
    const body = {
      id_time: t.id_time, mes: mesSel, ano: anoSel, status: "pago",
      valor_esperado: t.esperado, valor_pago: t.esperado,
      data_pagamento: new Date().toISOString().split("T")[0],
      atualizado_em: new Date().toISOString(),
    };
    try {
      if (t.pag?.id_mensalidade_time) {
        await api.patch(`mensalidade_time?id_mensalidade_time=eq.${t.pag.id_mensalidade_time}`, body);
      } else {
        await api.post(`mensalidade_time`, body);
      }
      show(`${t.nome}: Pago ✅`); reloadPag();
    } catch(e) { show("Erro: " + e.message, "error"); }
  }

  // ── Baixa em lote (agrupamento manual) ──
  // alterna seleção de um time
  function toggleSelecao(id_time) {
    setSelecionados(prev => {
      const n = new Set(prev);
      n.has(id_time) ? n.delete(id_time) : n.add(id_time);
      return n;
    });
  }
  // times elegíveis para baixa (na lista atual, não pagos e não isentos)
  const elegiveisLote = filtrados.filter(t => t.status !== "pago" && t.status !== "isento");
  const todosSelecionados = elegiveisLote.length > 0 && elegiveisLote.every(t => selecionados.has(t.id_time));
  function toggleTodos() {
    setSelecionados(prev => {
      if (elegiveisLote.every(t => prev.has(t.id_time))) return new Set(); // desmarca todos
      return new Set(elegiveisLote.map(t => t.id_time)); // marca todos os elegíveis
    });
  }
  // times selecionados (objetos) e total esperado somado
  const timesSelec = filtrados.filter(t => selecionados.has(t.id_time) && t.status !== "pago" && t.status !== "isento");
  const totalSelec = timesSelec.reduce((s,t) => s + (t.pag?.valor_esperado ?? t.esperado), 0);

  async function marcarPagoLote() {
    if (!timesSelec.length) return;
    if (!(await confirmar(`Dar baixa em ${timesSelec.length} time(s), cada um pelo seu valor (total ${fmtBRL(totalSelec)})?\nMês ${mesSel}/${anoSel}.`, { perigoso:true, titulo:"Baixa em lote", textoOk:"Dar baixa" }))) return;
    setSalvandoLote(true);
    const hoje = new Date().toISOString().split("T")[0];
    let ok = 0, erros = 0;
    // processa em sequência para não sobrecarregar; cada time pelo SEU valor
    for (const t of timesSelec) {
      const esperado = t.pag?.valor_esperado ?? t.esperado;
      const body = {
        id_time: t.id_time, mes: mesSel, ano: anoSel, status: "pago",
        valor_esperado: esperado, valor_pago: esperado,
        data_pagamento: hoje, atualizado_em: new Date().toISOString(),
      };
      try {
        if (t.pag?.id_mensalidade_time) {
          await api.patch(`mensalidade_time?id_mensalidade_time=eq.${t.pag.id_mensalidade_time}`, body);
        } else {
          await api.post(`mensalidade_time`, body);
        }
        ok++;
      } catch(e) { erros++; }
    }
    setSalvandoLote(false);
    setSelecionados(new Set());
    reloadPag();
    if (erros === 0) show(`${ok} time(s) baixados com sucesso ✅`);
    else show(`${ok} baixados, ${erros} com erro. Verifique os que faltaram.`, erros < ok ? "info" : "error");
  }

  // Inadimplentes — times com 2+ meses em aberto
  const inadimplentes = (times||[]).map(t => {
    const debitos = (todasMensTimes||[]).filter(m =>
      m.id_time === t.id_time && (m.status === "nao_pago" || m.status === "parcial")
    );
    const totalDev = debitos.reduce((s,m) => s + ((m.valor_esperado||0) - (m.valor_pago||0)), 0);
    return { ...t, debitos, totalDev };
  }).filter(t => t.debitos.length >= 2);

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {/* Abas */}
      <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        {[{ id:"mensal", label:"📋 Controle Mensal" }, { id:"inadimplentes", label:"🚨 Inadimplentes" }, { id:"relatorio", label:"📊 Relatório" }].map(a => (
          <button key={a.id} onClick={() => setAbaRel(a.id)} aria-current={abaRel===a.id ? "page" : undefined}
            style={{ background: abaRel===a.id ? C.gold : C.surface, color: abaRel===a.id ? "#0B3D2E" : C.dim,
              border:`1px solid ${abaRel===a.id ? C.gold : C.border}`, borderRadius:8, padding:"8px 18px",
              fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>
            {a.label}
          </button>
        ))}
      </div>

      {abaRel === "mensal" && (<>
      {/* Seletor mês/ano + resumo */}
      <Card style={{ padding:"16px 20px" }}>
        <div style={{ display:"flex", alignItems:"center", gap:16, flexWrap:"wrap", justifyContent:"space-between" }}>
          <div style={{ display:"flex", alignItems:"center", gap:10 }}>
            <button onClick={() => { let m=mesSel-1,a=anoSel; if(m<1){m=12;a--;} setMesSel(m); setAnoSel(a); }}
              style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:6, color:C.dim, cursor:"pointer", padding:"4px 12px", fontFamily:"inherit", fontSize:16 }}>‹</button>
            <div style={{ textAlign:"center", minWidth:160 }}>
              <div style={{ fontSize:18, fontWeight:800, color:C.cream }}>{MESES_MT[mesSel-1]} {anoSel}</div>
              <div style={{ fontSize:12, color:C.dim }}>Mensalidade dos times ao sistema</div>
            </div>
            <button onClick={() => { let m=mesSel+1,a=anoSel; if(m>12){m=1;a++;} setMesSel(m); setAnoSel(a); }}
              style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:6, color:C.dim, cursor:"pointer", padding:"4px 12px", fontFamily:"inherit", fontSize:16 }}>›</button>
          </div>
          <div style={{ display:"flex", gap:12 }}>
            {[
              { label:"Previsto",  valor:fmtBRL(totalEsperado), cor:C.cream },
              { label:"Recebido",  valor:fmtBRL(totalRecebido), cor:C.win },
              { label:"A Receber", valor:fmtBRL(totalPendente), cor: totalPendente>0 ? C.loss : C.win },
            ].map(s => (
              <div key={s.label} style={{ textAlign:"center", background:C.surf2, borderRadius:8, padding:"10px 16px" }}>
                <div style={{ fontSize:16, fontWeight:800, color:s.cor }}>{s.valor}</div>
                <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase" }}>{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* Filtros */}
      <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
        {[["todos","Todos",C.cream], ...Object.entries(STATUS_MT).map(([k,v])=>[k,v.label,v.cor])].map(([k,l,c]) => (
          <button key={k} type="button" aria-pressed={filtroStatus===k} onClick={() => setFiltroStatus(k)}
            style={{ background: filtroStatus===k ? c+"33" : C.surface, color: filtroStatus===k ? c : C.dim,
              border:`1px solid ${filtroStatus===k ? c : C.border}`, borderRadius:8, padding:"5px 14px",
              fontFamily:"inherit", fontWeight:700, fontSize:12, cursor:"pointer", textTransform:"uppercase" }}>
            {l} {k !== "todos" && `(${timesComStatus.filter(t=>t.status===k).length})`}
          </button>
        ))}
      </div>

      {/* Tabela */}
      <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ padding:"14px 16px", borderBottom:`1px solid ${C.border}` }}>
          <div style={{ display:"flex", gap:10, flexWrap:"wrap", alignItems:"center" }}>
            <input aria-label="Filtrar mensalidades por nome do time"
              value={filtroNomeMens}
              onChange={e => setFiltroNomeMens(e.target.value)}
              placeholder="🔍 Filtrar por nome do time"
              style={{ flex:"1 1 280px", minWidth:200, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 14px" }}
            />
            <select value={filtroAdmin} aria-label="Filtrar por admin" onChange={e => { setFiltroAdmin(e.target.value); setSelecionados(new Set()); }}
              style={{ background:C.surf2, border:`1px solid ${filtroAdmin?C.gold:C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px", cursor:"pointer", maxWidth:280 }}>
              <option value="">👤 Todos os admins</option>
              {adminsDistintos.map(em => <option key={em} value={em}>{em}</option>)}
            </select>
            <div style={{ display:"flex", gap:6, alignItems:"center" }}>
              <input aria-label="Buscar por telefone"
                value={buscaTel}
                onChange={e => setBuscaTel(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") { setTelConfirmado(buscaTel); setSelecionados(new Set()); } }}
                placeholder="📱 Buscar por telefone"
                style={{ width:180, background:C.surf2, border:`1px solid ${telConfirmado?C.gold:C.border}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px" }}
              />
              <Btn variant="secondary" style={{ fontSize:13, padding:"8px 12px" }}
                onClick={() => { setTelConfirmado(buscaTel); setSelecionados(new Set()); }}>Buscar</Btn>
              {telConfirmado && (
                <Btn variant="secondary" style={{ fontSize:13, padding:"8px 10px" }}
                  onClick={() => { setBuscaTel(""); setTelConfirmado(""); }}>✕</Btn>
              )}
            </div>
          </div>
          {telConfirmado && idsPorTelefone && (
            <div style={{ marginTop:10, fontSize:13, color: idsPorTelefone.size > 0 ? C.gold : C.loss }}>
              {idsPorTelefone.size > 0
                ? <>📱 {filtrados.length} time(s) ligado(s) ao telefone <b>{telConfirmado}</b> (pelo cadastro do time ou pela solicitação de origem).</>
                : <>Nenhum time encontrado com o telefone <b>{telConfirmado}</b>. O número pode não estar cadastrado em nenhum time nem solicitação.</>}
            </div>
          )}
          {filtroAdmin && (
            <div style={{ marginTop:10, fontSize:13, color:C.gold }}>
              📋 Mostrando os {filtrados.length} time(s) de <b>{filtroAdmin}</b> — marque e dê baixa em lote.
            </div>
          )}
          {filtroNomeMens && !filtroAdmin && (
            <span style={{ marginLeft:0, fontSize:13, color:C.dim }}>{filtrados.length} resultado(s)</span>
          )}
          {filtroStatus !== "todos" && podeCarregarMaisMens && (
            <span style={{ marginLeft:12, fontSize:12, color:C.gold }}>
              ⚠️ filtrando status nos {(times||[]).length} times carregados — busque por nome ou carregue mais para abranger todos
            </span>
          )}
        </div>
        <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
          {timesSelec.length > 0 && (
            <caption style={{ captionSide:"top", padding:0 }}>
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:10, background:C.gold+"18", border:`1px solid ${C.gold}55`, borderRadius:10, padding:"12px 16px", marginBottom:10 }}>
                <div style={{ fontSize:13, color:C.cream, textAlign:"left" }}>
                  <b style={{ color:C.gold }}>{timesSelec.length} time(s) selecionado(s)</b> · total esperado <b>{fmtBRL(totalSelec)}</b>
                  <div style={{ fontSize:12, color:C.dim, marginTop:2 }}>Cada time será baixado pelo seu próprio valor, no mês {mesSel}/{anoSel}.</div>
                </div>
                <div style={{ display:"flex", gap:8 }}>
                  <Btn variant="secondary" style={{ fontSize:13, padding:"6px 12px" }} onClick={() => setSelecionados(new Set())}>Limpar</Btn>
                  <Btn style={{ fontSize:13, padding:"6px 14px", background:C.winBg, color:"white" }} onClick={marcarPagoLote} disabled={salvandoLote}>
                    {salvandoLote ? "Dando baixa..." : `✅ Dar baixa em ${timesSelec.length}`}
                  </Btn>
                </div>
              </div>
            </caption>
          )}
          <thead><tr style={{ background:C.surf2 }}>
            <th scope="col" style={{ padding:"10px 14px", width:36 }}>
              <input type="checkbox" checked={todosSelecionados} onChange={toggleTodos} aria-label="Selecionar todos os não pagos" title="Selecionar todos os não pagos"
                style={{ cursor:"pointer", width:16, height:16 }}/>
            </th>
            {["Time","Admin","Nível","Status","Esperado","Pago","Comprovante","Ações"].map(h => (
              <th scope="col" key={h} style={{ padding:"10px 14px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {filtrados.map((t,i) => {
              const cfg = STATUS_MT[t.status] || STATUS_MT.nao_pago;
              const esperado = t.pag?.valor_esperado ?? t.esperado;
              const pago = t.pag?.valor_pago || 0;
              return (
                <tr key={t.id_time} style={{ background: selecionados.has(t.id_time) ? C.gold+"18" : (i%2===0?C.surface:C.bg) }}>
                  <td className="td-acoes" style={{ padding:"11px 14px", textAlign:"center" }}>
                    {(t.status !== "pago" && t.status !== "isento")
                      ? <input type="checkbox" checked={selecionados.has(t.id_time)} onChange={() => toggleSelecao(t.id_time)} aria-label={`Selecionar ${t.nome} para dar baixa`}
                          style={{ cursor:"pointer", width:16, height:16 }}/>
                      : null}
                  </td>
                  <td className="td-titulo" style={{ padding:"11px 14px", fontWeight:700, color:C.cream }}>{t.nome}</td>
                  <td data-label="Admin" style={{ padding:"11px 14px", color:C.dim, fontSize:13 }}>{(() => {
                    const admins = mapaAdmins[t.id_time] || [];
                    if (admins.length === 0) return <span style={{ color:C.dim }}>—</span>;
                    return <span title={admins.join(", ")}>{admins[0]}{admins.length > 1 ? <b style={{ color:C.gold }}> +{admins.length-1}</b> : ""}</span>;
                  })()}</td>
                  <td data-label="Nível" style={{ padding:"11px 14px", color:C.dim }}>Nível {t.nivel_mensalidade||1}</td>
                  <td data-label="Status" style={{ padding:"11px 14px" }}>
                    <span style={{ background:cfg.cor+"22", color:cfg.cor, border:`1px solid ${cfg.cor}44`, borderRadius:6, padding:"2px 10px", fontSize:12, fontWeight:700 }}>
                      {cfg.icon} {cfg.label}
                    </span>
                  </td>
                  <td data-label="Esperado" style={{ padding:"11px 14px", color:C.dim }}>{t.status==="isento" ? "—" : fmtBRL(esperado)}</td>
                  <td data-label="Pago" style={{ padding:"11px 14px", color:C.win, fontWeight:700 }}>{pago>0 ? fmtBRL(pago) : "—"}</td>
                  <td data-label="Comprovante" style={{ padding:"11px 14px" }}>
                    {t.pag?.comprovante_url
                      ? <button onClick={() => abrirComprovante(t.pag.comprovante_url)} style={{ background:"none", border:"none", color:C.gold, fontSize:13, cursor:"pointer", fontFamily:"inherit", padding:0 }}>📎 Ver</button>
                      : <span style={{ color:C.dim, fontSize:13 }}>—</span>}
                  </td>
                  <td className="td-acoes" style={{ padding:"11px 14px", display:"flex", gap:6 }}>
                    {t.status !== "pago" && t.status !== "isento" && (
                      <Btn style={{ fontSize:12, padding:"4px 10px", background:C.winBg, color:"white" }}
                        onClick={() => marcarPago(t)}>✅ Pago</Btn>
                    )}
                    <Btn variant="secondary" style={{ fontSize:12, padding:"4px 10px" }}
                      onClick={() => abrirModal(t)}>Detalhes</Btn>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        {podeCarregarMaisMens && filtroStatus === "todos" && (
          <div style={{ padding:"16px 24px", textAlign:"center", borderTop:`1px solid ${C.border}` }}>
            <Btn variant="secondary" onClick={()=>setLimiteMens(l => l + LOTE_MENS)}>
              Carregar mais {LOTE_MENS} times
            </Btn>
          </div>
        )}
      </Card>
      </>)}

      {/* ── ABA INADIMPLENTES ── */}
      {abaRel === "inadimplentes" && (
        <Card style={{ padding:0, overflow:"hidden" }}>
          <div style={{ padding:"16px 20px", borderBottom:`1px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            <div style={{ fontSize:15, fontWeight:700, color:C.cream }}>🚨 Times Inadimplentes — 2 ou mais meses em aberto</div>
            <span style={{ background:C.loss+"22", color:C.loss, border:`1px solid ${C.loss}44`, borderRadius:8, padding:"4px 14px", fontSize:13, fontWeight:800 }}>
              {inadimplentes.length} time(s)
            </span>
          </div>
          {inadimplentes.length === 0 ? (
            <div style={{ padding:32, textAlign:"center", color:C.win, fontSize:15, fontWeight:700 }}>
              🎉 Nenhum time inadimplente! Todos em dia.
            </div>
          ) : (
            <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
              <thead><tr style={{ background:C.surf2 }}>
                {["Time","Meses em Aberto","Débito Total","Qtde"].map(h => (
                  <th scope="col" key={h} style={{ padding:"10px 14px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {inadimplentes.map((t,i) => (
                  <tr key={t.id_time} style={{ background:i%2===0?C.surface:C.bg }}>
                    <td className="td-titulo" style={{ padding:"12px 14px", fontWeight:700, color:C.cream }}>{t.nome}</td>
                    <td data-label="Meses em Aberto" style={{ padding:"12px 14px" }}>
                      <div style={{ display:"flex", gap:4, flexWrap:"wrap" }}>
                        {t.debitos.map(d => (
                          <span key={d.id_mensalidade_time} style={{ background:C.loss+"22", color:C.loss, border:`1px solid ${C.loss}44`, borderRadius:6, padding:"2px 8px", fontSize:12, fontWeight:700 }}>
                            {MESES_MT[d.mes-1].slice(0,3)}/{d.ano}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td data-label="Débito Total" style={{ padding:"12px 14px", color:C.loss, fontWeight:800, fontSize:15 }}>{fmtBRL(t.totalDev)}</td>
                    <td data-label="Qtde" style={{ padding:"12px 14px", color:C.dim, fontSize:13 }}>{t.debitos.length} mês(es)</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </Card>
      )}

      {/* ── ABA RELATÓRIO ── */}
      {abaRel === "relatorio" && (
        <Card style={{ padding:20 }}>
          <div style={{ fontSize:15, fontWeight:700, color:C.cream, marginBottom:16 }}>📊 Relatório por Mês — {anoSel}</div>
          <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:16 }}>
            <button onClick={() => setAnoSel(a=>a-1)}
              style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:6, color:C.dim, cursor:"pointer", padding:"4px 12px", fontFamily:"inherit", fontSize:16 }}>‹</button>
            <div style={{ fontSize:16, fontWeight:800, color:C.cream, minWidth:80, textAlign:"center" }}>{anoSel}</div>
            <button onClick={() => setAnoSel(a=>a+1)}
              style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:6, color:C.dim, cursor:"pointer", padding:"4px 12px", fontFamily:"inherit", fontSize:16 }}>›</button>
          </div>
          <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {["Mês","Pagos","Parciais","Não Pagos","Isentos","Arrecadado","A Receber"].map(h => (
                <th scope="col" key={h} style={{ padding:"10px 14px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {MESES_MT.map((mes, idx) => {
                const m = idx + 1;
                const mens = (todasMensTimes||[]).filter(p => p.mes===m && p.ano===anoSel);
                const pagos    = mens.filter(p=>p.status==="pago").length;
                const parciais = mens.filter(p=>p.status==="parcial").length;
                const nao_pagos= mens.filter(p=>p.status==="nao_pago").length;
                const isentos  = mens.filter(p=>p.status==="isento").length;
                const arrec    = mens.reduce((s,p)=>s+(p.valor_pago||0), 0);
                const pend     = mens.filter(p=>p.status==="nao_pago"||p.status==="parcial")
                                     .reduce((s,p)=>s+((p.valor_esperado||0)-(p.valor_pago||0)), 0);
                const ehAtual  = m===mesSel && anoSel===parede.ano;
                return (
                  <tr key={m} style={{ background: ehAtual ? C.gold+"11" : idx%2===0?C.surface:C.bg, cursor:"pointer" }}
                    onClick={() => { setMesSel(m); setAbaRel("mensal"); }}>
                    <td className="td-titulo" style={{ padding:"11px 14px", fontWeight: ehAtual ? 800 : 400, color: ehAtual ? C.gold : C.cream }}>
                      {mes} {ehAtual && "← atual"}
                    </td>
                    <td data-label="Pagos" style={{ padding:"11px 14px", color:C.win, fontWeight:700 }}>{pagos}</td>
                    <td data-label="Parciais" style={{ padding:"11px 14px", color:C.gold }}>{parciais}</td>
                    <td data-label="Não Pagos" style={{ padding:"11px 14px", color:C.loss }}>{nao_pagos}</td>
                    <td data-label="Isentos" style={{ padding:"11px 14px", color:C.dim }}>{isentos}</td>
                    <td data-label="Arrecadado" style={{ padding:"11px 14px", color:C.win, fontWeight:700 }}>{arrec>0?fmtBRL(arrec):"—"}</td>
                    <td data-label="A Receber" style={{ padding:"11px 14px", color:pend>0?C.loss:C.dim }}>{pend>0?fmtBRL(pend):"—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
          <div style={{ fontSize:12, color:C.dim, marginTop:8, fontStyle:"italic" }}>
            Clique em um mês para abrir o controle detalhado daquele mês.
          </div>
        </Card>
      )}

      {/* Modal de pagamento */}
      {modalPag && (
        <Modal title={`Mensalidade — ${form._nome} — ${MESES_MT[mesSel-1]} ${anoSel}`} onClose={() => setModalPag(null)} bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            {/* Status */}
            <div>
              <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", marginBottom:8 }}>Status</div>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                {Object.entries(STATUS_MT).map(([k,v]) => (
                  <button key={k} onClick={() => {
                    setF("status", k);
                    if (k === "pago") setF("valor_pago", form.valor_esperado);
                    if (k === "isento") { setF("valor_esperado", 0); setF("valor_pago", 0); }
                    if (k === "nao_pago") setF("valor_pago", 0);
                  }}
                    style={{ background: form.status===k ? v.cor+"33" : C.surface,
                      color: form.status===k ? v.cor : C.dim,
                      border:`2px solid ${form.status===k ? v.cor : C.border}`,
                      borderRadius:8, padding:"8px 16px", fontFamily:"inherit", fontWeight:700,
                      fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>
                    {v.icon} {v.label}
                  </button>
                ))}
              </div>
            </div>
            {/* Valores */}
            {form.status !== "isento" && (
              <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
                <Input label="Valor Esperado (R$)" type="number" min="0" step="0.01"
                  value={form.valor_esperado||""} onChange={e => setF("valor_esperado", e.target.value)}/>
                <Input label={form.status==="parcial" ? "Valor Pago (parcial)" : "Valor Pago (R$)"}
                  type="number" min="0" step="0.01"
                  value={form.valor_pago||""} onChange={e => setF("valor_pago", e.target.value)}/>
              </div>
            )}
            {form.status !== "isento" && form.status !== "nao_pago" && (
              <Input label="Data do Pagamento" type="date"
                value={form.data_pagamento||""} onChange={e => setF("data_pagamento", e.target.value)}/>
            )}
            {/* Comprovante */}
            {form.status !== "isento" && form.status !== "nao_pago" && (
              <div>
                <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:6 }}>Comprovante de Pagamento</div>
                {form.comprovante_url ? (
                  <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                    <button onClick={() => abrirComprovante(form.comprovante_url)}
                      style={{ background:"none", border:"none", color:C.gold, fontSize:13, cursor:"pointer", fontFamily:"inherit", padding:0 }}>📎 Ver comprovante anexado</button>
                    <button data-guarda="comprovante" onClick={() => setF("comprovante_url", "")}
                      style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:13 }}>Remover</button>
                  </div>
                ) : (
                  <label style={{ display:"inline-flex", alignItems:"center", gap:8, background:C.surf2,
                    border:`1px dashed ${C.border}`, borderRadius:8, padding:"10px 16px", cursor:"pointer", fontSize:13, color:C.dim }}>
                    {uploadingComp ? "Enviando..." : "📎 Anexar comprovante (imagem ou PDF)"}
                    <input type="file" accept="image/*,application/pdf" style={{ display:"none" }}
                      onChange={e => uploadComprovante(e.target.files[0])} disabled={uploadingComp}/>
                  </label>
                )}
              </div>
            )}
            <Input label="Observações" value={form.observacoes||""}
              onChange={e => setF("observacoes", e.target.value)}/>
            {/* Saldo */}
            {form.status !== "isento" && (
              <div style={{ background:C.surf2, borderRadius:8, padding:"12px 16px", display:"flex", justifyContent:"space-between" }}>
                <span style={{ color:C.dim }}>Saldo devedor:</span>
                <span style={{ fontWeight:800, fontSize:15, color:
                  (form.valor_esperado||0)-(form.valor_pago||0) > 0 ? C.loss : C.win }}>
                  {fmtBRL((form.valor_esperado||0)-(form.valor_pago||0))}
                </span>
              </div>
            )}
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModalPag(null)}>Cancelar</Btn>
              <Btn onClick={salvar} disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {dialogo}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// PÁGINA DE AJUDA DO SUPER
// ══════════════════════════════════════════════════════════════
function AjudaSuper() {
  const [baixando, setBaixando] = useState(false);
  const [erroManual, setErroManual] = useState("");
  async function abrirManual() {
    setBaixando(true); setErroManual("");
    try {
      const blob = await fetchSuperECorpo(`${SUPABASE_URL}/functions/v1/manual-super`, {
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SESSION_TOKEN}` },
      }, async (r) => {
        if (!r.ok) throw new Error("manual indisponível (" + r.status + ")");
        return r.blob();
      });
      window.open(URL.createObjectURL(blob), "_blank", "noopener");
    } catch (e) { setErroManual("Não foi possível abrir o manual: " + e.message); }
    finally { setBaixando(false); }
  }
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20, maxWidth:640 }}>
      <Card style={{ padding:32, textAlign:"center" }}>
        <div style={{ fontSize:48, marginBottom:16 }}>📕</div>
        <div style={{ fontSize:22, fontWeight:800, color:C.cream, marginBottom:8, textTransform:"uppercase", letterSpacing:"0.06em" }}>
          Manual do Super Admin
        </div>
        <div style={{ fontSize:13, color:C.dim, marginBottom:24, lineHeight:1.7 }}>
          Guia completo de gestão do sistema: times, mensalidades, solicitações,
          tipos, configurações, permissões e os fluxos do dia a dia.
        </div>
        <button onClick={abrirManual} disabled={baixando}
          style={{ display:"inline-flex", alignItems:"center", gap:10,
            background:C.gold, color:"#0B3D2E", border:"none", borderRadius:10,
            padding:"14px 28px", fontFamily:"inherit", fontWeight:800,
            fontSize:14, textTransform:"uppercase", cursor:"pointer",
            letterSpacing:"0.06em" }}>
          {baixando ? "Abrindo..." : "📕 Abrir Manual do Super"}
        </button>
        <div style={{ fontSize:13, color:C.dim, marginTop:12 }}>
          Documento interno: só abre logado como superadmin.
        </div>
        {erroManual && <div role="alert" style={{ fontSize:13, color:"#FF9E94", marginTop:8 }}>{erroManual}</div>}
      </Card>

      <Card style={{ padding:24 }}>
        <div style={{ fontSize:13, fontWeight:800, color:C.gold, textTransform:"uppercase",
          letterSpacing:"0.08em", marginBottom:16, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>
          Atalhos rápidos
        </div>
        {[
          ["Aprovar um time novo","Aba Solicitações (fica vermelha quando há pendentes) → Analisar → definir permissões → Aprovar."],
          ["Registrar mensalidade","Aba Mensalidades → navegar até o mês → ✅ Pago ou Detalhes para anexar comprovante."],
          ["Suspender um time","Aba Times → Inativar. O acesso é bloqueado na hora, dados preservados."],
          ["Colocar em manutenção","Aba Configurações → Modo Manutenção. Você continua acessando o Super para desligar."],
          ["Definir valores de mensalidade","Aba Configurações → Níveis de Mensalidade → ajustar cada nível."],
        ].map(([p,r],i) => (
          <div key={i} style={{ borderBottom:`1px solid ${C.border}`, paddingBottom:12, marginBottom:12 }}>
            <div style={{ fontSize:13, fontWeight:700, color:C.cream, marginBottom:4 }}>▸ {p}</div>
            <div style={{ fontSize:13, color:C.dim, lineHeight:1.6 }}>{r}</div>
          </div>
        ))}
      </Card>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// GESTÃO DE CIDADES (global — só super admin)
// ══════════════════════════════════════════════════════════════
function GestaoCidades({ show }) {
  const { confirmar, dialogo } = useConfirm();
  const [uf, setUf] = useState("RS");
  const { data: cidades, loading, reload } = useQuery(() => uf ? api.get(`cidade?estado=eq.${uf}&select=id_cidade,nome,estado,latitude,longitude&order=nome.asc`) : Promise.resolve([]), [uf]);
  const [busca, setBusca] = useState("");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  function abrirNovo() { setForm({ nome:"", estado:uf, latitude:"", longitude:"" }); setModal("novo"); }
  function abrirEditar(c) { setForm({ ...c, latitude: c.latitude ?? "", longitude: c.longitude ?? "" }); setModal(c); }

  async function salvar() {
    if (!form.nome?.trim() || !form.estado?.trim()) { show("Informe nome e estado.", "error"); return; }
    setSaving(true);
    try {
      const body = {
        nome: form.nome.trim(),
        estado: form.estado.trim().toUpperCase().slice(0,2),
        latitude: form.latitude !== "" && form.latitude != null ? Number(form.latitude) : null,
        longitude: form.longitude !== "" && form.longitude != null ? Number(form.longitude) : null,
      };
      if (modal === "novo") await api.post("cidade", body);
      else await api.patch(`cidade?id_cidade=eq.${modal.id_cidade}`, body);
      show("Cidade salva!"); setModal(null); setUf(body.estado); reload();
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  async function excluir(c) {
    if (!(await confirmar(`Excluir a cidade "${c.nome}"?\nTimes, campos ou adversários que apontam para ela ficarão sem cidade.`, { perigoso:true, textoOk:"Excluir" }))) return;
    try { await api.delete(`cidade?id_cidade=eq.${c.id_cidade}`); show("Cidade excluída."); reload(); }
    catch (e) { show("Não foi possível excluir (pode estar em uso): " + e.message, "error"); }
  }

  const lista = (cidades||[]).filter(c => !busca || c.nome.toLowerCase().includes(busca.toLowerCase()));

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <Card style={{ padding:24 }}>
        <div style={{ fontSize:15, fontWeight:700, color:C.cream, marginBottom:8, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>📍 Cidades do Brasil</div>
        <div style={{ fontSize:13, color:C.dim, marginBottom:16, paddingLeft:10 }}>
          Base global de cidades (IBGE), compartilhada por todos os times. Usada na cidade-sede, campos e adversários.
        </div>
        <div style={{ display:"flex", gap:12, flexWrap:"wrap", alignItems:"flex-end" }}>
          <Select label="Estado" value={uf} onChange={e => { setUf(e.target.value); setBusca(""); }} style={{ width:120 }}>
            {UFS_BR.map(u => <option key={u} value={u}>{u}</option>)}
          </Select>
          <Input label="Buscar cidade" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Digite o nome..." style={{ flex:1, minWidth:160 }} />
          <Btn onClick={abrirNovo}>+ Nova Cidade</Btn>
        </div>
        <div style={{ fontSize:13, color:C.dim, marginTop:10 }}>{lista.length} cidade{lista.length===1?"":"s"} em {uf}</div>
      </Card>

      {loading ? <Spinner /> : (
        <Card style={{ padding:0, overflow:"hidden" }}>
          <div style={{ overflowX:"auto" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {["Cidade","UF","Latitude","Longitude",""].map(h => <th scope="col" key={h} style={{ padding:"10px 14px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {lista.length === 0
                ? <tr><td className="td-vazio" colSpan={5} style={{ padding:"18px 14px", textAlign:"center", color:C.dim }}>Nenhuma cidade encontrada.</td></tr>
                : lista.map((c, i) => (
                  <tr key={c.id_cidade} style={{ background:i%2===0?C.surface:C.bg }}>
                    <td className="td-titulo" style={{ padding:"10px 14px", fontWeight:700, color:C.cream }}>{c.nome}</td>
                    <td data-label="UF" style={{ padding:"10px 14px", color:C.dim }}>{c.estado}</td>
                    <td data-label="Latitude" style={{ padding:"10px 14px", color:C.dim, fontSize:13 }}>{c.latitude ?? "—"}</td>
                    <td data-label="Longitude" style={{ padding:"10px 14px", color:C.dim, fontSize:13 }}>{c.longitude ?? "—"}</td>
                    <td className="td-acoes" style={{ padding:"10px 14px", display:"flex", gap:6 }}>
                      <Btn variant="secondary" style={{ fontSize:12, padding:"4px 10px" }} onClick={() => abrirEditar(c)}>Editar</Btn>
                      <Btn variant="danger" style={{ fontSize:12, padding:"4px 10px" }} onClick={() => excluir(c)}>Excluir</Btn>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table></div>
        </Card>
      )}

      {modal && (
        <Modal title={modal === "novo" ? "Nova Cidade" : "Editar Cidade"} onClose={() => setModal(null)} bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label="Nome *" value={form.nome||""} onChange={e => set("nome", e.target.value)} />
            <Select label="Estado *" value={form.estado||"RS"} onChange={e => set("estado", e.target.value)}>
              {UFS_BR.map(u => <option key={u} value={u}>{u}</option>)}
            </Select>
            <div style={{ display:"flex", gap:12 }}>
              <Input label="Latitude" value={form.latitude} onChange={e => set("latitude", e.target.value)} placeholder="-29.6383" style={{ flex:1 }} />
              <Input label="Longitude" value={form.longitude} onChange={e => set("longitude", e.target.value)} placeholder="-51.0069" style={{ flex:1 }} />
            </div>
            <div style={{ fontSize:12, color:C.dim }}>As coordenadas são usadas no cálculo de distância para a busca de adversários.</div>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModal(null)}>Cancelar</Btn>
              <Btn onClick={salvar} disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {dialogo}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// CRUD TIPOS DE TIME
// ══════════════════════════════════════════════════════════════
function GestaoPosicoesTipo({ tipo, show, onClose }) {
  const { confirmar, dialogo } = useConfirm();
  const { data: posicoes, loading, reload } = useQuery(() => api.get(`posicao?id_tipo_time=eq.${tipo.id_tipo_time}&select=id_posicao,nome,descricao,ordem,id_posicao_pai,data_fim,observacoes,id_tipo_time&order=ordem.asc,nome.asc`), [tipo]);
  const [form, setForm] = useState(null); // {nome, ordem, id_posicao_pai, descricao} ou null
  const [saving, setSaving] = useState(false);
  const listaBruta = posicoes || [];
  const lista = listaBruta.filter(posicaoAtivaLimpa);
  const qtdOcultas = listaBruta.length - lista.length;
  const grupos = lista.filter(p => !p.id_posicao_pai);

  function abrirNovo() { setForm({ nome:"", ordem:"", id_posicao_pai:"", descricao:"" }); }
  function abrirEditar(p) { setForm({ ...p, id_posicao_pai: p.id_posicao_pai ? String(p.id_posicao_pai) : "", ordem: p.ordem ?? "" }); }

  async function salvar() {
    if (!form.nome?.trim()) { show("Informe o nome da posição.", "error"); return; }
    // Não duplicar posição no mesmo tipo (nome normalizado) — confere no banco,
    // não só na lista em tela, para não passar em corrida/duplo clique.
    try {
      const atuais = await api.get(`posicao?id_tipo_time=eq.${tipo.id_tipo_time}&select=id_posicao,nome,data_fim`);
      const repetida = (atuais||[]).filter(posicaoAtivaLimpa).find(p => nomeNormalizado(p.nome) === nomeNormalizado(form.nome) && p.id_posicao !== form.id_posicao);
      if (repetida) { show(`Já existe a posição "${repetida.nome}" neste tipo. Nada foi duplicado.`, "error"); return; }
    } catch { /* sem a conferência, segue: o índice único do banco é a última trava */ }
    setSaving(true);
    try {
      const body = {
        nome: form.nome.trim(),
        descricao: form.descricao || null,
        ordem: form.ordem !== "" ? Number(form.ordem) : null,
        id_posicao_pai: form.id_posicao_pai ? Number(form.id_posicao_pai) : null,
        id_tipo_time: tipo.id_tipo_time,
      };
      if (form.id_posicao) await api.patch(`posicao?id_posicao=eq.${form.id_posicao}`, body);
      else await api.post(`posicao`, body);
      show("Posição salva!"); setForm(null); reload();
    } catch(e) { show("Erro: " + e.message, "error"); }
    finally { setSaving(false); }
  }

  async function excluir(p) {
    if (!(await confirmar(`Excluir a posição "${p.nome}"?\nJogadores que a usam ficarão sem posição.`, { perigoso:true, textoOk:"Excluir" }))) return;
    try { await api.delete(`posicao?id_posicao=eq.${p.id_posicao}`); show("Posição excluída."); reload(); }
    catch(e) { show("Erro ao excluir: " + e.message, "error"); }
  }

  return (
    <Modal title={`Posições — ${tipo.descricao}`} onClose={onClose} bloqueado={saving}>
      <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
        <div style={{ fontSize:13, color:C.dim }}>
          Defina as posições disponíveis para times do tipo <b style={{color:C.cream}}>{tipo.descricao}</b>.
          Você pode criar posições simples (planas) ou agrupá-las indicando um grupo (posição-pai).
          {qtdOcultas > 0 && <div style={{ marginTop:6 }}>ℹ️ {qtdOcultas} posição(ões) duplicada(s)/inativa(s) oculta(s) desta lista (histórico preservado no banco).</div>}
        </div>
        {loading ? <Spinner/> : (
          <div style={{ border:`1px solid ${C.border}`, borderRadius:8, overflow:"hidden" }}>
            {lista.length === 0 && <div style={{ padding:16, textAlign:"center", color:C.dim, fontSize:13 }}>Nenhuma posição cadastrada para este tipo.</div>}
            {lista.map(p => (
              <div key={p.id_posicao} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"8px 12px", borderBottom:`1px solid ${C.border}` }}>
                <div style={{ fontSize:13, color:C.cream }}>
                  {p.id_posicao_pai && <span style={{ color:C.dim }}>↳ </span>}
                  {p.nome}
                  {p.ordem != null && <span style={{ color:C.dim, fontSize:12 }}> (ordem {p.ordem})</span>}
                </div>
                <div style={{ display:"flex", gap:6 }}>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"3px 8px" }} onClick={() => abrirEditar(p)}>Editar</Btn>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"3px 8px", color:C.loss }} onClick={() => excluir(p)}>Excluir</Btn>
                </div>
              </div>
            ))}
          </div>
        )}

        {form ? (
          <div style={{ border:`1px solid ${C.gold}`, borderRadius:8, padding:12, display:"flex", flexDirection:"column", gap:10 }}>
            <div style={{ fontSize:13, fontWeight:700, color:C.gold, textTransform:"uppercase" }}>{form.id_posicao ? "Editar posição" : "Nova posição"}</div>
            <Input label="Nome *" value={form.nome} onChange={e => setForm(f => ({...f, nome:e.target.value}))} placeholder="Ex: Goleiro, Fixo, Ala, Pivô"/>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 }}>
              <Input label="Ordem" type="number" value={form.ordem} onChange={e => setForm(f => ({...f, ordem:e.target.value}))} placeholder="Ex: 1"/>
              <Select label="Grupo (opcional)" value={form.id_posicao_pai} onChange={e => setForm(f => ({...f, id_posicao_pai:e.target.value}))}>
                <option value="">Sem grupo (plana)</option>
                {grupos.filter(g => g.id_posicao !== form.id_posicao).map(g => <option key={g.id_posicao} value={g.id_posicao}>{g.nome}</option>)}
              </Select>
            </div>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setForm(null)}>Cancelar</Btn>
              <Btn onClick={salvar} disabled={saving}>{saving ? "Salvando..." : "Salvar posição"}</Btn>
            </div>
          </div>
        ) : (
          <Btn onClick={abrirNovo}>+ Nova posição</Btn>
        )}
      </div>
      {dialogo}
    </Modal>
  );
}

function CrudTipoTime({ show }) {
  const { data: tipos, loading, refreshing, reload } = useQuery(() => api.get(`tipo_time?select=id_tipo_time,descricao,status,numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos,eh_turma_fechada&order=id_tipo_time.asc`));
  const { toast } = useToast();
  const [modal, setModal] = useState(null);
  const [form, setForm]   = useState({});
  const [saving, setSaving] = useState(false);
  const [gerenciarPos, setGerenciarPos] = useState(null); // tipo cujo gerenciador de posições está aberto

  function set(k, v) { setForm(f => ({ ...f, [k]: v })); }

  function abrirNovo() {
    setForm({ descricao:"", status:"Ativo", numero_titulares:11, quantidade_periodos:2, minutos_padrao_periodo:45, permite_acrescimos:"S" });
    setModal("novo");
  }

  function abrirEditar(t) {
    setForm({ ...t });
    setModal(t);
  }

  async function salvar() {
    if (!form.descricao?.trim()) { show("Descrição obrigatória", "error"); return; }
    // Não duplicar tipo de time: se já existe um com o mesmo nome normalizado
    // (e mesma natureza turma/normal), usa-se o existente — nada de um segundo
    // "Futebol de Campo" órfão, sem posições. Confere no banco, não só na tela.
    try {
      const atuais = await api.get(`tipo_time?select=id_tipo_time,descricao,status,eh_turma_fechada`);
      const repetido = (atuais||[]).find(tp =>
        nomeNormalizado(tp.descricao) === nomeNormalizado(form.descricao) &&
        !!tp.eh_turma_fechada === !!form.eh_turma_fechada &&
        (modal === "novo" || tp.id_tipo_time !== modal.id_tipo_time));
      if (repetido) {
        show(`Já existe o tipo "${repetido.descricao}" (#${repetido.id_tipo_time}, ${repetido.status}). Edite ele em vez de criar outro — nada foi duplicado.`, "error");
        return;
      }
    } catch { /* sem a conferência, segue: o índice único do banco é a última trava */ }
    setSaving(true);
    try {
      const body = {
        descricao: form.descricao.trim(),
        status: form.status || "Ativo",
        numero_titulares: Number(form.numero_titulares) || 11,
        quantidade_periodos: Number(form.quantidade_periodos) || 2,
        minutos_padrao_periodo: Number(form.minutos_padrao_periodo) || 45,
        permite_acrescimos: form.permite_acrescimos || "S",
        eh_turma_fechada: !!form.eh_turma_fechada,
      };
      if (modal === "novo") {
        await api.post(`tipo_time`, body);
        show("Tipo criado!");
      } else {
        await api.patch(`tipo_time?id_tipo_time=eq.${modal.id_tipo_time}`, body);
        show("Tipo atualizado!");
      }
      setModal(null); reload();
    } catch(e) { show("Erro ao salvar: " + e.message, "error"); }
    finally { setSaving(false); }
  }

  async function alterarStatus(t) {
    const novoStatus = t.status === "Ativo" ? "Inativo" : "Ativo";
    try {
      await api.patch(`tipo_time?id_tipo_time=eq.${t.id_tipo_time}`, { status: novoStatus });
      show(`${t.descricao}: ${novoStatus}`); reload();
    } catch(e) { show("Erro ao alterar status: " + e.message, "error"); }
  }

  if (loading) return <Spinner/>;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ padding:"18px 24px", borderBottom:`1px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"space-between" }}>
          <h2 style={{ fontSize:16, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", color:C.cream, margin:0 }}>⚽ Tipos de Time</h2>
          {refreshing && <SinalAtualizando ativo rotulo="Atualizando…" fundo="#0B1A2E"/>}
          <Btn onClick={abrirNovo}>+ Novo Tipo</Btn>
        </div>
        <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
          <thead><tr style={{ background:C.surf2 }}>
            {["Descrição","Status","Titulares","Períodos","Min/Período","Acrésc.","Ações"].map(h => (
              <th scope="col" key={h} style={{ padding:"10px 16px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700 }}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {(tipos||[]).map((t,i) => (
              <tr key={t.id_tipo_time} style={{ background:i%2===0?C.surface:C.bg }}>
                <td className="td-titulo" style={{ padding:"13px 16px", fontWeight:700, color:C.cream }}>{t.descricao}</td>
                <td data-label="Status" style={{ padding:"13px 16px" }}>
                  <span style={{ color: t.status==="Ativo" ? C.win : C.dim, fontWeight:700, fontSize:13 }}>
                    {t.status==="Ativo" ? "🟢 Ativo" : "🔴 Inativo"}
                  </span>
                </td>
                <td data-label="Titulares" style={{ padding:"13px 16px", color:C.dim }}>{t.numero_titulares}</td>
                <td data-label="Períodos" style={{ padding:"13px 16px", color:C.dim }}>{t.quantidade_periodos}</td>
                <td data-label="Min/Período" style={{ padding:"13px 16px", color:C.dim }}>{t.minutos_padrao_periodo} min</td>
                <td data-label="Acréscimos" style={{ padding:"13px 16px", color:C.dim }}>{t.permite_acrescimos==="S" ? "Sim" : "Não"}</td>
                <td className="td-acoes" style={{ padding:"13px 16px", display:"flex", gap:8 }}>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"5px 10px" }} onClick={() => abrirEditar(t)}>Editar</Btn>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"5px 10px", color:C.gold }} onClick={() => setGerenciarPos(t)}>⚽ Posições</Btn>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"5px 10px", color: t.status==="Ativo" ? C.loss : C.win }} onClick={() => alterarStatus(t)}>
                    {t.status==="Ativo" ? "Inativar" : "Ativar"}
                  </Btn>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </Card>

      {modal && (
        <Modal title={modal==="novo" ? "Novo Tipo de Time" : "Editar Tipo de Time"} onClose={() => setModal(null)} bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
            <Input label="Descrição *" value={form.descricao||""} onChange={e => set("descricao", e.target.value)}/>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <div>
                <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>Status</div>
                <select value={form.status||"Ativo"} aria-label="Status" onChange={e => set("status", e.target.value)}
                  style={{ width:"100%", background:C.surf2, color:C.cream, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 12px", fontFamily:"inherit", fontSize:13 }}>
                  <option>Ativo</option>
                  <option>Inativo</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", marginBottom:4 }}>Permite Acréscimos</div>
                <select value={form.permite_acrescimos||"S"} aria-label="Permite acréscimos" onChange={e => set("permite_acrescimos", e.target.value)}
                  style={{ width:"100%", background:C.surf2, color:C.cream, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 12px", fontFamily:"inherit", fontSize:13 }}>
                  <option value="S">Sim</option>
                  <option value="N">Não</option>
                </select>
              </div>
            </div>
            <label style={{ display:"flex", alignItems:"center", gap:10, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, padding:"10px 14px", cursor:"pointer", fontSize:13 }}>
              <input type="checkbox" checked={!!form.eh_turma_fechada} onChange={e => set("eh_turma_fechada", e.target.checked)} style={{ width:18, height:18, accentColor:C.gold }} />
              <span><strong style={{ color:C.cream }}>É turma fechada</strong> <span style={{ color:C.dim }}>— grupo que joga entre si (racha/pelada). Times do tipo turma fechada escolhem um subtipo e usam encontros em vez de partidas.</span></span>
            </label>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(130px, 1fr))", gap:12 }}>
              <Input label="Nº Titulares"    type="number" value={form.numero_titulares||""} onChange={e => set("numero_titulares", e.target.value)}/>
              <Input label="Qtd Períodos"    type="number" value={form.quantidade_periodos||""} onChange={e => set("quantidade_periodos", e.target.value)}/>
              <Input label="Min por Período" type="number" value={form.minutos_padrao_periodo||""} onChange={e => set("minutos_padrao_periodo", e.target.value)}/>
            </div>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8, marginTop:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModal(null)}>Cancelar</Btn>
              <Btn onClick={salvar} disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Btn>
            </div>
          </div>
        </Modal>
      )}

      {gerenciarPos && (
        <GestaoPosicoesTipo tipo={gerenciarPos} show={show} onClose={() => setGerenciarPos(null)} />
      )}
    </div>
  );
}

export default function SuperApp() {
  const [session, setSession] = useState(SESSION_TOKEN ? {access_token: SESSION_TOKEN} : null);
  const [sessaoExpirou, setSessaoExpirou] = useState(false);
  const APP_VERSION = process.env.REACT_APP_VERSION || "1.133.0";
  if (typeof window !== "undefined") window.__NDC_VERSAO = APP_VERSION; // usado pelo monitor de erros (index.js)

  const emailSessaoRef = useRef(null);
  useEffect(() => { if (session?.user?.email) emailSessaoRef.current = session.user.email; }, [session]);
  useEffect(() => {
    const handler = () => {
      // v1.120 (M-T7): preserva digitado e aba (?aba= fica na URL);
      // relogin do mesmo e-mail recoloca, outra conta descarta.
      try {
        salvarRascunhoSessao({
          email: emailSessaoRef.current,
          busca: window.location.search,
          campos: capturarCamposFormulario(),
        });
      } catch (e) { /* best-effort */ }
      setSessaoExpirou(true); setSession(null);
    };
    window.addEventListener("ndc-sessao-expirada", handler);
    return () => window.removeEventListener("ndc-sessao-expirada", handler);
  }, []);

  if (!session) return <LoginSuper onLogin={(r) => {
    setSessaoExpirou(false); setSession(r);
    const rascunho = lerRascunhoSessao();
    if (rascunho && rascunho.email && r?.user?.email === rascunho.email) {
      // v1.122 (M-T3): restaura 1x por campo, so em campo vazio.
      agendarRestauracaoRascunho(rascunho.campos, {
        aoTerminar: () => limparRascunhoSessao(),
      });
    } else if (rascunho) {
      limparRascunhoSessao();
    }
  }} aviso={sessaoExpirou ? "Sua sessão expirou. Faça login novamente." : ""}/>;

  return (
    <div style={{ minHeight:"100dvh", background:C.bg, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif", color:C.cream }}>
      <style>{`
        :focus-visible{outline:2px solid ${C.gold} !important;outline-offset:2px;border-radius:8px;}
        @media(max-width:768px){
          .super-header{ padding:0 12px !important; gap:8px !important; }
          .super-header-titulo{ display:none !important; }
          .super-header-versao{ display:none !important; }
          .super-main{ padding:20px 12px !important; }
          input, select, textarea { max-width:100%; box-sizing:border-box; }
        }
        /* ── v1.47.1 mobile opção A: sem rolagem lateral, toque ≥44px, tabelas → cards ── */
        html, body { overflow-x:clip; max-width:100vw; }
        @media(max-width:768px){
          button{min-height:44px;}
          input:not([type=checkbox]):not([type=radio]), select, textarea{min-height:44px; max-width:100%; box-sizing:border-box;}
          input[type=checkbox], input[type=radio]{width:22px; height:22px; flex-shrink:0;}
          img{max-width:100%;}
          .tabela-cards{display:block; width:100%;}
          .tabela-cards caption{display:block;}
          /* v1.131 (telas M6): thead visualmente oculto, NAO display:none --
             display:none tirava o cabecalho do leitor de tela e a
             associacao coluna/celula sumia no mobile. */
          .tabela-cards thead{position:absolute; width:1px; height:1px;
            overflow:hidden; clip:rect(0 0 0 0); clip-path:inset(50%);
            white-space:nowrap;}
          .tabela-cards tbody{display:block; padding:10px;}
          .tabela-cards tr{display:block; background:${C.surface} !important; border:1px solid ${C.border};
            border-radius:12px; padding:10px 14px; margin-bottom:10px;}
          .tabela-cards tr:last-child{margin-bottom:0;}
          .tabela-cards td{display:flex !important; align-items:center; justify-content:space-between;
            gap:12px; padding:6px 0 !important; border:none !important; text-align:right;
            white-space:normal !important; max-width:none !important; overflow-wrap:anywhere;}
          .tabela-cards td::before{content:attr(data-label); font-size:12px; color:${C.dim};
            text-transform:uppercase; letter-spacing:0.06em; font-weight:700; text-align:left; flex-shrink:0;}
          .tabela-cards td:not([data-label])::before, .tabela-cards td[data-label=""]::before{content:none;}
          .tabela-cards td.td-titulo{font-size:16px; justify-content:flex-start;}
          .tabela-cards td.td-titulo::before{content:none;}
          .tabela-cards td.td-acoes{justify-content:flex-start; gap:8px; padding-top:10px !important; flex-wrap:wrap;}
          .tabela-cards td.td-acoes::before{content:none;}
          .tabela-cards td.td-acoes button{flex:1 1 auto; min-height:48px;}
          .tabela-cards td.td-vazio{justify-content:center; text-align:center;}
          .tabela-cards td.col-ocultar-mobile{display:none !important;}
        }
        @media(max-width:560px){
          .form-grid-2, .form-grid-3, .form-grid-auto{grid-template-columns:1fr !important;}
        }

      `}</style>
      <header className="super-header" style={{ background:"#060F1E", borderBottom:`3px solid ${C.gold}`, padding:"0 24px", display:"flex", alignItems:"center", gap:16, height:64, position:"sticky", top:0, zIndex:100, boxShadow:"0 4px 20px #00000066" }}>
        <img src="/logo.webp" alt="Nerd do Campo" style={{ width:36, height:36, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }}/>
        <h1 className="super-header-titulo" style={{ fontSize:18, fontWeight:800, letterSpacing:"0.06em", textTransform:"uppercase", color:C.cream, margin:0 }}>Nerd do Campo</h1>
        <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", background:C.gold+"22", border:`1px solid ${C.gold}44`, borderRadius:6, padding:"2px 8px" }}>Super Admin</div>
        <BadgePendentes/>
        {process.env.REACT_APP_ENV === "development" && (
          <div style={{ fontSize:12, color:"#FF9E94", textTransform:"uppercase", background:"#ff6b6b22", border:"1px solid #ff6b6b44", borderRadius:6, padding:"2px 8px", fontWeight:700 }}>🧪 DEV</div>
        )}
        <div className="super-header-versao" style={{ fontSize:12, color:C.dim }}>v{APP_VERSION}</div>
        <div style={{ marginLeft:"auto" }}>
          <Btn variant="danger" style={{ fontSize:12, padding:"6px 12px" }} onClick={async ()=>{ await revogarSessaoSuper(); SESSION_TOKEN=null; REFRESH_TOKEN=null; sessionStorage.removeItem("ndc_super_token"); sessionStorage.removeItem("ndc_super_refresh"); setSession(null); try { aplicarHistorico("replace", urlComParams(window.location.href, { aba: null })); } catch (e) { /* best-effort */ } }}>Sair</Btn>
        </div>
      </header>
      <AvisoErroLeitura/>
      <IndicadorAtualizando rotulo="Atualizando…" fundo="#0B1A2E"/>
      <main id="conteudo" className="super-main" style={{ maxWidth:1400, margin:"0 auto", padding:"28px 24px" }}>
        <DashboardSuper/>
      </main>
    </div>
  );
}
