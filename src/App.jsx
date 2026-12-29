import { SUPABASE_URL, SUPABASE_KEY } from "./supabaseConfig";
import { useRegistrarAtualizando, IndicadorAtualizando } from "./atualizando";
import { useState, useEffect, useCallback, useRef, useMemo, useId } from "react";
import { IdiomaProvider, useIdioma, SeletorIdioma, traduzirSalvo, localeSalvo} from "./i18n";
import { agregarEstatisticas, montarGolsPublico, planoPaginacao, caminhoPagina, precoZeroPartes, fetchComTimeoutECorpo, criarErroBanco, ultimaEProximaPartida, timeVisivelDiretorio, chaveErroAuth, senhaAceitavel, procurandoAdversario, ehErroRede, linkWhatsApp, chaveErroContato } from "./regras";
import { useModalAcessivel } from "./modalAcessivel";
import { canalContatoTime, FormularioContatoEmail, abrirAbaContato, navegarAbaContato, fecharAbaContato } from "./contato";
import { urlComParams, aplicarHistorico, ABAS_PUBLICAS, abaPublicaValida, parametroInvalido } from "./navegacao";
const localeNerd = localeSalvo; // idioma DESTA aba (não vaza entre abas)

// ── Supabase ──────────────────────────────────────────────────

// Nome comparável: sem acento/caixa/espaço repetido.
const nomeNormalizado = (s) => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
const nomePosicaoLimpo = (nome) => { let n = String(nome || "").trim(); const re = /\s*\(duplicad[ao] mesclad[ao] em #\d+\)\s*$/i; while (re.test(n)) n = n.replace(re, "").trim(); return n; };
// Nome padrão conhecido (banco em PT) -> chave; mesma tradução do Elenco/Admin.
const POSICAO_NOME_KEY = {
  "goleiro":"posicao.goleiro", "defesa":"posicao.defesa", "meio":"posicao.meio",
  "meio-campo":"posicao.meio_campo", "meio campo":"posicao.meio_campo", "ataque":"posicao.ataque",
  "lateral direito":"posicao.lateral_direito", "lateral esquerdo":"posicao.lateral_esquerdo",
  "zagueiro":"posicao.zagueiro", "volante":"posicao.volante", "meia":"posicao.meia",
  "meia central":"posicao.meia_central", "meia direito":"posicao.meia_direito",
  "meia esquerdo":"posicao.meia_esquerdo", "meia atacante":"posicao.meia_atacante",
  "ponta direita":"posicao.ponta_direita", "ponta esquerda":"posicao.ponta_esquerda",
  "centroavante":"posicao.centroavante", "atacante":"posicao.atacante",
  "fixo":"posicao.fixo", "ala":"posicao.ala", "ala direita":"posicao.ala_direita",
  "ala esquerda":"posicao.ala_esquerda", "pivo":"posicao.pivo",
};
const nomePosicaoExibicao = (t, nome) => {
  const limpo = nomePosicaoLimpo(nome);
  const chave = POSICAO_NOME_KEY[nomeNormalizado(limpo)];
  return chave ? t(chave) : limpo;
};
// Tipos sem duplicar por nome normalizado; entre duplicados fica o que TEM
// posições (o órfão sem posições deixava o time novo sem posição nenhuma).
function tiposSemDuplicar(tipos, qtdPosicoes) {
  const porChave = new Map();
  (tipos||[]).forEach(tp => {
    const chave = nomeNormalizado(tp.descricao) + "|" + (tp.eh_turma_fechada ? "turma" : "normal");
    const atual = porChave.get(chave);
    const qtd = (qtdPosicoes||{})[tp.id_tipo_time] || 0;
    const qtdAtual = atual ? ((qtdPosicoes||{})[atual.id_tipo_time] || 0) : -1;
    if (!atual || qtd > qtdAtual || (qtd === qtdAtual && tp.id_tipo_time < atual.id_tipo_time)) porChave.set(chave, tp);
  });
  return [...porChave.values()].sort((a,b) => String(a.descricao).localeCompare(String(b.descricao), "pt-BR"));
}

async function sb(path) {
  // v1.77: lista sem limit (ou limit > 1.000) pagina até acabar; o
  // PostgREST corta em 1.000 sem avisar e time sumia da home pública.
  const plano = planoPaginacao(path);
  if (plano) {
    const todos = [];
    for (let offset = 0; ; offset += plano.pagina) {
      const pagina = plano.total === null ? plano.pagina
        : Math.min(plano.pagina, plano.total - todos.length);
      if (pagina <= 0) return todos;
      const lote = await sb(caminhoPagina(path, offset, pagina));
      if (!Array.isArray(lote)) return lote;
      todos.push(...lote);
      if (lote.length < pagina) return todos;
    }
  }
  // v1.86/v1.108: entrada pública com teto de espera cobrindo
  // tambem o corpo (rede pendurada não trava a home/deep link).
  let pacote;
  try {
    pacote = await fetchComTimeoutECorpo(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
    }, async (res) => ({ ok: res.ok, status: res.status, txt: await res.text() }));
  } catch (e) { throw criarErroBanco(String(e?.message || e), 0, traduzirSalvo); } // v1.92 rede nunca cru (igual sb do admin)
  if (!pacote.ok) throw criarErroBanco(pacote.txt, pacote.status, traduzirSalvo);
  return pacote.txt ? JSON.parse(pacote.txt) : null;
}

// v1.102/v1.103 contato entre admins no perfil publico: canal sem dado
// pessoal (anon); zap revela telefone e e-mail vai pela Edge, os dois so
// com token de admin logado no navegador.
async function sbRpc(nome, params, token) {
  const { res, txt } = await fetchComTimeoutECorpo(`${SUPABASE_URL}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token || SUPABASE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(params || {}),
  }, async (r) => ({ res: r, txt: await r.text() }));
  if (!res.ok) throw new Error(txt || String(res.status));
  return txt ? JSON.parse(txt) : null;
}
// Quem esta no navegador (so p/ UX: o banco continua barrando).
// Le e-mail/sub do token da sessao sem confiar nele p/ seguranca.
function sessaoContato() {
  try {
    const token = sessionStorage.getItem("ndc_token");
    if (!token) return null;
    const parte = token.split(".")[1];
    if (!parte) return { token };
    const json = JSON.parse(atob(parte.replace(/-/g, "+").replace(/_/g, "/")));
    return { token, email: String(json.email || "").toLowerCase(), uid: json.sub || null };
  } catch (e) { return null; }
}
export function BotaoContatoAdmin({ time, mostrarToast }) {
  const { t } = useIdioma();
  const [canal, setCanal] = useState(null);
  const [erroCanal, setErroCanal] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [chamando, setChamando] = useState(false);
  const [formEmail, setFormEmail] = useState(false);
  const [tokenEmail, setTokenEmail] = useState(null);
  const [aviso, setAviso] = useState("");
  const [meuTime, setMeuTime] = useState(false);
  const sessao = sessaoContato();
  const ehDemo = sessao?.email === "vemtestar@nerddocampo.com.br";
  useEffect(() => {
    let vivo = true;
    setErroCanal(false);
    // v1.116 (M1): consulta logada (anon perdeu a RPC); visitante
    // nao ve botao nem erro de consulta.
    canalContatoTime(time.id_time, sessao?.token)
      .then(r => { if (vivo) { setCanal(r.canal); setErroCanal(!!r.erro); } });
    return () => { vivo = false; };
  }, [time.id_time, tentativa, sessao?.token]);
  // Dono/membro do proprio time: sem botao nem recusa falsa (M3).
  useEffect(() => {
    let vivo = true;
    if (!sessao?.uid || ehDemo) return undefined;
    fetchComTimeoutECorpo(`${SUPABASE_URL}/rest/v1/usuario_time?user_id=eq.${sessao.uid}&id_time=eq.${time.id_time}&select=id&limit=1`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${sessao.token}` },
    }, async (r) => (r.ok ? r.json() : []))
      .then(linhas => { if (vivo && Array.isArray(linhas) && linhas.length) setMeuTime(true); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [time.id_time, sessao?.uid, sessao?.token, ehDemo]);
  if (meuTime) return null;
  if (erroCanal && !canal) {
    return (
      <div style={{ textAlign:"center", marginBottom:14 }}>
        <span style={{ fontSize:12.5, color:C.dim }}>{t("contato.erro_consulta")} </span>
        <button onClick={() => setTentativa(n => n + 1)}
          style={{ background:"none", border:"none", color:C.gold, fontFamily:"inherit", fontWeight:800, fontSize:12.5, cursor:"pointer", minHeight:44, textDecoration:"underline" }}>
          {t("contato.tentar_de_novo")}
        </button>
      </div>
    );
  }
  if (!canal) return null;
  async function chamar() {
    if (chamando) return; // v1.131 (telas M7): guarda, nao disabled
    // v1.105 (M3): estados certos antes de gastar qualquer teto --
    // visitante ganha convite p/ entrar, demo e avisada cedo.
    if (!sessao?.token) { setAviso("login"); return; }
    if (ehDemo) { setAviso("demo"); return; }
    setAviso("");
    if (canal === "email") {
      setTokenEmail(sessao.token);
      setFormEmail(true);
      return;
    }
    const aba = abrirAbaContato();
    if (!aba) { mostrarToast(t("contato.erro_popup")); return; }
    setChamando(true);
    try {
      const r = await sbRpc("contato_admin_time", { p_id_time: time.id_time }, sessao.token);
      const link = linkWhatsApp(r?.telefone, t("contato.msg_perfil", { time: time.nome }));
      if (!link || !navegarAbaContato(aba, link)) {
        fecharAbaContato(aba);
        mostrarToast(t("contato.erro_indisponivel"));
      }
    } catch (e) {
      fecharAbaContato(aba);
      mostrarToast(t(chaveErroContato(e?.message || e)));
    }
    finally { setChamando(false); }
  }
  return (
    <div style={{ textAlign:"center", marginBottom:14 }}>
      <button onClick={chamar} aria-disabled={chamando || undefined} aria-busy={chamando || undefined} aria-label={t(canal === "email" ? "contato.chamar_email" : "contato.chamar_zap") + " — " + time.nome}
        style={{ background:C.gold, color:"#0B3D2E", border:"none", borderRadius:10, fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"12px 22px", minHeight:44, cursor:"pointer", textTransform:"uppercase", letterSpacing:"0.04em" }}>
        {t(canal === "email" ? "contato.chamar_email" : "contato.chamar_zap")}
      </button>
      {aviso === "login" && (
        <div role="status" style={{ fontSize:12.5, color:C.dim, marginTop:8 }}>
          {t(canal === "email" ? "contato.precisa_login_email" : "contato.precisa_login")}{" "}
          <a href="/admin" style={{ color:C.gold, fontWeight:800 }}>{t("contato.entrar_admin")}</a>
        </div>
      )}
      {aviso === "demo" && (
        <div role="status" style={{ fontSize:12.5, color:C.dim, marginTop:8 }}>{t("contato.demo_nao_pode")}</div>
      )}
      {formEmail && (
        <FormularioContatoEmail idTimeDestino={time.id_time} nomeTime={time.nome}
          mensagemInicial={t("contato.msg_perfil", { time: time.nome })} token={tokenEmail}
          onFechar={() => setFormEmail(false)}
          onSucesso={() => mostrarToast(t("contato.email_enviado"))} />
      )}
    </div>
  );
}

// ── Paleta ────────────────────────────────────────────────────
// Conta pública de demonstração — divulgada no login, no /conheca e no app público.

// Bloco da conta de demonstração (usado no /conheca e no app público)
function BlocoDemo({ titulo, texto, rodape }) {
  const { t } = useIdioma();
  return (
    <div style={{ border:`1px dashed ${C.gold}`, background:`${C.gold}12`, borderRadius:12, padding:"14px 16px", margin:"18px auto", maxWidth:520, textAlign:"left" }}>
      <div style={{ fontSize:14, fontWeight:800, color:C.gold, marginBottom:5 }}>{titulo}</div>
      <div style={{ fontSize:12.5, color:C.cream, lineHeight:1.5, marginBottom:10 }}>{texto}</div>
      <div style={{ background:C.bg, border:`1px solid ${C.border}`, borderRadius:8, padding:"7px 11px", marginBottom:10 }}>
        <div style={{fontSize:13,color:C.dim,lineHeight:1.5}}>{t("publico.demo_aviso")}</div>
      </div>
      <a href="/admin" style={{ display:"block", background:C.gold, color:"#0B3D2E", borderRadius:7, padding:"10px 8px", fontSize:12.5, fontWeight:700, textAlign:"center", textDecoration:"none" }}>
        {t("publico.demo_abrir")}
      </a>
      {rodape && <div style={{ fontSize:12, color:C.dim, marginTop:8, fontStyle:"italic", lineHeight:1.4 }}>{rodape}</div>}
    </div>
  );
}

const C = {
  bg: "#0B3D2E", surface: "#103D2A", surf2: "#14422E",
  border: "#1F5C3E", gold: "#E8A020", cream: "#F0E8D0",
  borderCampo: "#4A9A6B", // v1.130 M4: borda de campo >=3:1
  dim: "#A8C3B2", win: "#81C784", loss: "#FF9E94", draw: "#E8A020",
};

function Logo({ size = 44 }) {
  return (
    <img src="/logo.webp" alt="Nerd do Campo" width={size} height={size}
      style={{ width:size, height:size, borderRadius:"50%", objectFit:"cover", flexShrink:0 }}/>
  );
}

function Card({ children, style: s = {} }) {
  return <div style={{ background: C.surface, borderRadius: 12, padding: "20px 24px", border: `1px solid ${C.border}`, ...s }}>{children}</div>;
}
function SecTitle({ children, accent }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
      {accent && <div style={{ width: 4, height: 24, background: C.gold, borderRadius: 2 }} />}
      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: C.cream }}>{children}</h2>
    </div>
  );
}
function Badge({ label, cor }) {
  return <span style={{ background: cor+"22", color: cor, border:`1px solid ${cor}55`, borderRadius:6, padding:"2px 8px", fontSize:12, fontWeight:700, textTransform:"uppercase" }}>{label}</span>;
}
function Spinner() {
  const { t } = useIdioma();
  return (
    <div style={{ display:"flex", justifyContent:"center", alignItems:"center", padding:80, flexDirection:"column", gap:16 }}>
      <div style={{ width:44, height:44, border:`3px solid ${C.border}`, borderTop:`3px solid ${C.gold}`, borderRadius:"50%", animation:"spin 0.8s linear infinite" }}/>
      <div style={{ color:C.dim, fontSize:13, textTransform:"uppercase", letterSpacing:"0.1em" }}>{t("comum.carregando")}</div>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}

const _leiturasFalhadas = new Set();
function _avisarLeitura() { try { window.dispatchEvent(new CustomEvent("ndc-erro-leitura")); } catch(e) {} }
function useQuery(fetcher, deps = [], opts = {}) {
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
  // v1.120 (auditoria v1.118 telas M-T1): reload nao desmonta a tela.
  // loading = primeira leitura sem dado (Spinner); com dado presente,
  // refreshing sinaliza sem trocar a arvore (foco/scroll/guarda do
  // modal sobrevivem). manterAnterior (busca/filtro do Super): a
  // lista anterior fica visivel ate a nova chegar, em vez de Spinner
  // que desmontava o campo de busca e derrubava o foco.
  const data = estado.chave === load ? estado.data
    : (opts.manterAnterior ? estado.data : null);
  const carregando = loading || estado.chave !== load;
  const error = erroEstado.chave === load ? erroEstado.msg : null;
  useEffect(() => { load(); }, [load]);
  useEffect(() => () => { _leiturasFalhadas.delete(load); }, [load]);
  const refreshing = carregando && data !== null;
  useRegistrarAtualizando(refreshing); // v1.123 M-T2: barrinha global
  return { data, loading: carregando && data === null, refreshing, error, reload: load };
}
function AvisoErroLeitura() {
  const { t } = useIdioma();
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
      <span style={{ color:"#FFCDD2", fontSize:13, fontWeight:700 }}>⚠️ {t("comum.erro_leitura")}</span>
      <button onClick={() => { [..._leiturasFalhadas].forEach(fn => fn()); }}
        style={{ flexShrink:0, background:C.gold, color:"#0B3D2E", border:"none", borderRadius:8, padding:"9px 16px", fontFamily:"inherit", fontWeight:800, cursor:"pointer", textTransform:"uppercase", fontSize:13 }}>{t("link.tentar_novo")}</button>
    </div>
  );
}

// v1.129 (telas Md8): erro de consulta secundaria com retry local --
// a tela nao afirma vazio/zero so com o banner global generico.
export function AvisoSecundario({ onRetry }) { // export p/ teste v1.129
  const { t } = useIdioma();
  return (
    <div role="alert" style={{ background:"#3D1414", border:"1px solid #E53935", borderRadius:12, padding:"14px 16px", display:"flex", gap:12, alignItems:"center", justifyContent:"space-between", flexWrap:"wrap" }}>
      <span style={{ color:"#FFCDD2", fontSize:13, fontWeight:700 }}>⚠️ {t("comum.erro_leitura")}</span>
      <button type="button" onClick={onRetry} style={{ background:C.gold, color:"#0B3D2E", border:"none", borderRadius:8, padding:"9px 16px", fontFamily:"inherit", fontWeight:800, cursor:"pointer", fontSize:13 }}>{t("shell.tentar_de_novo")}</button>
    </div>
  );
}
function resultado(p) {
  if (p.cancelada === "S") return { label:traduzirSalvo("jogos.res_cancelado"), cor:C.dim };
  if (p.gols_marcados === null) return { label:traduzirSalvo("jogos.res_pendente"), cor:C.dim };
  if (p.gols_marcados > p.gols_sofridos) return { label:traduzirSalvo("jogos.res_vitoria"), cor:C.win };
  if (p.gols_marcados < p.gols_sofridos) return { label:traduzirSalvo("jogos.res_derrota"), cor:C.loss };
  return { label:traduzirSalvo("jogos.res_empate"), cor:C.draw };
}
function hojeLocalYMD(){try{return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());}catch(e){return new Date().toISOString().slice(0,10);}}
export function temporadaPadrao(lista){const l=(lista||[]).filter(Boolean);if(!l.length)return null;const hoje=hojeLocalYMD();const ini=t=>String(t.data_inicio||"").slice(0,10),fim=t=>String(t.data_fim||"").slice(0,10);const atual=l.find(t=>t.atual===true||t.atual==="S"||t.eh_atual===true);if(atual)return atual;const contem=l.filter(t=>ini(t)&&ini(t)<=hoje&&(!fim(t)||fim(t)>=hoje)).sort((a,b)=>ini(b).localeCompare(ini(a)));if(contem.length)return contem[0];const futuras=l.filter(t=>ini(t)>hoje).sort((a,b)=>ini(a).localeCompare(ini(b)));if(futuras.length)return futuras[0];return [...l].sort((a,b)=>ini(b).localeCompare(ini(a)))[0];}
// Hora da parede: componentes literais da string, ignorando sufixo de fuso.
// O banco pode devolver sem fuso ("2026-12-20T14:00:00"); new Date() nisso
// interpreta como hora local e formatar em UTC somava +3h (P0-4).
function partesParede(ts){const m=String(ts||"").match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);return m?{ano:+m[1],mes:+m[2],dia:+m[3],hora:+(m[4]||0),minuto:+(m[5]||0)}:null;}
function dataParede(ts){const p=partesParede(ts);return p?new Date(Date.UTC(p.ano,p.mes-1,p.dia,p.hora,p.minuto)):null;}
function fmtData(ts) { const d=dataParede(ts); return d ? d.toLocaleDateString(localeNerd(), { timeZone:"UTC" }) : "—"; }
// distância em km entre duas coordenadas (haversine)
function distanciaKm(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some(v => v == null || isNaN(Number(v)))) return null;
  const R = 6371;
  const rad = (g) => (Number(g) * Math.PI) / 180;
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon/2)**2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}
function fmtHora(ts) { const d=dataParede(ts); return d ? d.toLocaleTimeString(localeNerd(), { hour:"2-digit", minute:"2-digit", timeZone:"UTC" }) : "—"; }

// ── SELETOR DE TIMES ──────────────────────────────────────────
function CardTime({ t: time, onSelect, destaque = false }) {
  const { t } = useIdioma();
  return (
    // v1.126 (telas M12): card NAO e mais um botao gigante com
    // aria-label so do nome (cidade/campo/contato sumiam do leitor de
    // tela). O nome e o botao real; o resto do conteudo e texto
    // anunciavel e o telefone e link tel: de verdade.
    <div
      onClick={() => onSelect(time)}
      style={{ background:C.surface, borderRadius:16, padding:"28px 24px", border:`1px solid ${destaque ? C.gold : C.border}`, boxShadow: destaque ? `0 0 0 1px ${C.gold}33` : "none", cursor:"pointer", transition:"all 0.2s", textAlign:"center", position:"relative" }}
      onMouseEnter={e => { e.currentTarget.style.background = C.surf2; e.currentTarget.style.borderColor = C.gold; e.currentTarget.style.transform = "translateY(-2px)"; }}
      onMouseLeave={e => { e.currentTarget.style.background = C.surface; e.currentTarget.style.borderColor = destaque ? C.gold : C.border; e.currentTarget.style.transform = "none"; }}>
      {destaque && (
        <div style={{ position:"absolute", top:12, right:12, fontSize:12, fontWeight:800, color:C.gold, background:`${C.gold}1A`, border:`1px solid ${C.gold}55`, borderRadius:6, padding:"2px 8px", textTransform:"uppercase", letterSpacing:"0.06em" }}>{t("cardtime.oficial")}</div>
      )}
      {time.escudo_url
        ? <img loading="lazy" decoding="async" src={time.escudo_url} alt="" style={{ width:96, height:96, borderRadius:"50%", objectFit:"cover", border:`3px solid ${C.gold}`, margin:"0 auto 16px", display:"block" }}/>
        : <div style={{ width:96, height:96, borderRadius:"50%", background:C.surf2, border:`3px solid ${C.gold}`, display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 16px", fontSize:36 }}>⚽</div>
      }
      <button type="button" onClick={e => { e.stopPropagation(); onSelect(time); }}
        onFocus={e => { e.currentTarget.style.outline = `2px solid ${C.gold}`; e.currentTarget.style.outlineOffset = "2px"; }}
        onBlur={e => { e.currentTarget.style.outline = "none"; }}
        style={{ fontSize:22, fontWeight:800, textTransform:"uppercase", marginBottom:10, background:"none", border:"none", color:C.cream, fontFamily:"inherit", cursor:"pointer", padding:"4px 8px", borderRadius:8 }}>{time.nome}</button>
      {time.data_fundacao && (
        <div style={{ fontSize:13, color:C.dim, marginBottom:8 }}>{t("cardtime.fundado")} {String(time.data_fundacao).slice(0, 4)}</div>
      )}
      {time.marca_jogos && (
        <div style={{ fontSize:15, color:C.dim, marginBottom:6 }}>📋 <span style={{ color:C.cream }}>{t("cardtime.marca_jogos")}</span> {time.marca_jogos}</div>
      )}
      {time.telefone && (
        <div style={{ fontSize:15, color:C.dim, marginBottom:4 }}>📞 <a href={`tel:${String(time.telefone).replace(/[^+\d]/g, "")}`} onClick={e => e.stopPropagation()}
          aria-label={t("cardtime.ligar_para", { nome: time.nome, telefone: time.telefone })}
          style={{ color:C.cream, fontWeight:700, textDecoration:"underline", textUnderlineOffset:3 }}>{time.telefone}</a></div>
      )}
      {time.resp_redes_sociais && (
        <div style={{ fontSize:15, color:C.dim, marginTop:4 }}>📱 <span style={{ color:C.cream }}>{time.resp_redes_sociais}</span></div>
      )}
      {time.cidade && (
        <div style={{ fontSize:15, color:C.dim, marginTop:4 }}>📍 <span style={{ color:C.cream }}>{time.cidade.nome}{time.cidade.estado ? ` — ${time.cidade.estado}` : ""}</span></div>
      )}
      {time.campo && (
        <div style={{ fontSize:15, color:C.dim, marginTop:4 }}>🏟️ <span style={{ color:C.cream }}>{time.campo.nome}</span></div>
      )}
    </div>
  );
}

function SeletorTimes({ onSelect }) {
  const { t, idioma } = useIdioma();
  const precoZero = precoZeroPartes(idioma);
  const [dataRef, setDataRef] = useState(""); // vazio = sem filtro de data
  const [ufRef, setUfRef] = useState("");       // estado de referência do filtro de raio
  const [cidadeRef, setCidadeRef] = useState(""); // id da cidade de referência
  const [raioRef, setRaioRef] = useState("");   // raio em km (vazio = sem filtro)
  const [modalCadastro, setModalCadastro] = useState(() => {
    try { return new URLSearchParams(window.location.search).get("cadastro") === "1"; } catch(e) { return false; }
  });
  const [imgAmpliada, setImgAmpliada] = useState(null); // {src, titulo} da imagem de recurso ampliada
  const refLightbox = useRef(null);
  useModalAcessivel(refLightbox, () => setImgAmpliada(null), !!imgAmpliada);
  const [buscaNome, setBuscaNome] = useState("");
  const [mostrarDemo, setMostrarDemo] = useState(false); // diretório nasce sem os [DEMO]
  const ehDemo = (tm) => /\[\s*demo\s*\]/i.test(String(tm?.nome||""));

  const { data: allTimes, loading, error: erroTimes, reload: reloadTimes } = useQuery(() => sb(`time?select=id_time,nome,escudo_url,id_campo,data_fundacao,numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos,data_fim,tecnico,presidente,vice_presidente,marca_jogos,resp_redes_sociais,resp_eventos,publico,id_tipo_time,id_cidade_sede,status,interno,destaque,id_subtipo,raio_busca_km,modo_gol,temporada(id_temporada,nome,data_inicio,data_fim,publico)&publico=eq.true&status=neq.Inativo&interno=eq.false&order=nome.asc`));
  // resolve apenas as cidades que os times realmente usam (poucas — evita o limite de 1000 do Brasil inteiro)
  const idsCidadesTimes = useMemo(() => {
    const ids = [...new Set((allTimes||[]).map(t => t.id_cidade_sede).filter(Boolean))];
    return ids;
  }, [allTimes]);
  const { data: _cidades } = useQuery(() => idsCidadesTimes.length
    ? sb(`cidade?id_cidade=in.(${idsCidadesTimes.join(",")})&select=id_cidade,nome,estado,latitude,longitude`)
    : Promise.resolve([]), [idsCidadesTimes]);
  // cidades do estado selecionado no filtro de raio (busca sob demanda, evita o limite de 1000)
  const { data: _cidadesUf } = useQuery(() => ufRef ? sb(`cidade?estado=eq.${ufRef}&select=id_cidade,nome,estado,latitude,longitude&order=nome.asc&limit=2000`) : Promise.resolve([]), [ufRef]);
  const UFS_BR = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
  const { data: _campos } = useQuery(() => sb(`campo?select=id_campo,nome`));
  const { data: tiposAtivos } = useQuery(() => sb(`tipo_time?select=id_tipo_time,descricao,status,numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos,eh_turma_fechada&status=eq.Ativo&order=descricao.asc`));
  const { data: configSistema, error: erroCfgCadastro, loading: loadCfgCadastro } = useQuery(() => sb(`config_sistema?chave=eq.cadastro_time_ativo&select=valor&limit=1`));
  const { data: cfgFiltroData } = useQuery(() => sb(`config_sistema?chave=eq.filtro_data_publico_ativo&select=valor&limit=1`));
  const filtroDataAtivo = cfgFiltroData == null || cfgFiltroData.length === 0 || String(cfgFiltroData[0]?.valor).toLowerCase() === "true";
  // Erro/loading na config nao desliga o cadastro em silencio: o backend
  // (criar-time-self) e quem recusa com mensagem se estiver desligado.
  const cadastroAtivo = loadCfgCadastro || erroCfgCadastro ? true : ["true","1"].includes(String(configSistema?.[0]?.valor ?? "").trim().toLowerCase());
  const tipoFutebolCampo = (tiposAtivos||[]).find(t => t.descricao.toLowerCase().includes("campo"))?.id_tipo_time || null;
  const [tipoFiltro, setTipoFiltro] = useState(null);
  // Mapa id_tipo_time -> descrição, para filtrar por NOME (robusto a tipos duplicados)
  const descricaoDoTipo = useMemo(() => {
    const m = new Map();
    (tiposAtivos||[]).forEach(t => m.set(t.id_tipo_time, t.descricao));
    return m;
  }, [tiposAtivos]);
  // Tipos únicos POR NOME (evita botões duplicados, ex: dois "Futebol de Campo")
  const tiposUnicos = useMemo(() => {
    const vistos = new Set(); const out = [];
    (tiposAtivos||[]).forEach(t => { const k = nomeNormalizado(t.descricao); if (!vistos.has(k)) { vistos.add(k); out.push(t); } });
    return out;
  }, [tiposAtivos]);
  useEffect(() => { if (tipoFiltro === null) setTipoFiltro("todos"); }, [tipoFiltro]);

  // Filtrar times (e enriquecer com cidade/campo resolvidos das listas separadas)
  const times = useMemo(() => {
    if (!allTimes) return [];
    const mapaCidade = new Map((_cidades||[]).map(c => [c.id_cidade, c]));
    const mapaCampo = new Map((_campos||[]).map(c => [c.id_campo, c]));
    // cidade de referência para o filtro de raio (vem da lista do estado selecionado)
    const cidadeRefObj = cidadeRef ? (_cidadesUf||[]).find(c => String(c.id_cidade) === String(cidadeRef)) : null;
    const raioNum = raioRef ? Number(raioRef) : null;
    const filtroRaioAtivo = cidadeRefObj && raioNum > 0 && cidadeRefObj.latitude != null && cidadeRefObj.longitude != null;
    return allTimes.filter(t => {
      if (!timeVisivelDiretorio(t, mostrarDemo)) return false;
      if (buscaNome.trim() && !nomeNormalizado(t.nome).includes(nomeNormalizado(buscaNome))) return false;
      const tempsPublicas = (t.temporada||[]).filter(temp => temp.publico === true);
      if (!tempsPublicas.length) return false;
      if (tipoFiltro && tipoFiltro !== "todos" && descricaoDoTipo.get(t.id_tipo_time) !== tipoFiltro) return false;
      // filtro de raio: só times dentro da distância a partir da cidade de referência
      if (filtroRaioAtivo) {
        const cidadeTime = t.id_cidade_sede ? mapaCidade.get(t.id_cidade_sede) : null;
        if (!cidadeTime || cidadeTime.latitude == null || cidadeTime.longitude == null) return false;
        const dist = distanciaKm(cidadeRefObj.latitude, cidadeRefObj.longitude, cidadeTime.latitude, cidadeTime.longitude);
        if (dist == null || dist > raioNum) return false;
      }
      if (!dataRef) return true;
      return tempsPublicas.some(temp => {
        const inicio = temp.data_inicio ? new Date(temp.data_inicio) : null;
        const fim    = temp.data_fim    ? new Date(temp.data_fim)    : null;
        const ref    = new Date(dataRef);
        return (!inicio || ref >= inicio) && (!fim || ref <= fim);
      });
    }).map(t => ({
      ...t,
      cidade: t.id_cidade_sede ? mapaCidade.get(t.id_cidade_sede) : null,
      campo: t.id_campo ? mapaCampo.get(t.id_campo) : null,
    }));
  }, [allTimes, dataRef, tipoFiltro, _cidades, _campos, descricaoDoTipo, cidadeRef, raioRef, _cidadesUf, buscaNome, mostrarDemo]);

  const timesDestaque = useMemo(() => (times||[]).filter(t => t.destaque === true), [times]);
  const timesNormais  = useMemo(() => (times||[]).filter(t => !t.destaque), [times]);

  // v1.127 (M10): home nao segura hero/cabecalho atras da consulta
  // do diretorio -- shell pinta ja, spinner so na lista de times.

  return (
    <div style={{ minHeight:"100dvh", background:C.bg, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif", color:C.cream }}>
      <header className="ndc-header-home" style={{ background:"#091F15", borderBottom:`3px solid ${C.gold}`, padding:"0 24px", display:"flex", alignItems:"center", gap:16, minHeight:68, flexWrap:"wrap", boxShadow:"0 4px 20px #00000066" }}>
        <Logo size={42}/>
        <div>
          <div style={{ fontSize:20, fontWeight:800, letterSpacing:"0.06em", textTransform:"uppercase", color:C.cream, lineHeight:1 }}>Nerd do Campo</div>
          <div style={{ fontSize:12, color:C.gold, letterSpacing:"0.1em", textTransform:"uppercase" }}>{t("home.subtitulo")}</div>
        </div>
        <div className="ndc-header-home-acoes" style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
          <SeletorIdioma C={C}/>
          <a href="/admin" style={{ background:"none", border:`1px solid ${C.gold}`, borderRadius:8, color:C.gold, fontFamily:"inherit", fontWeight:700, fontSize:13, padding:"9px 18px", cursor:"pointer", textDecoration:"none", whiteSpace:"nowrap" }}>{t("nav.area_gestor")}</a>
        </div>
      </header>

      <main id="conteudo" style={{ maxWidth:900, margin:"0 auto", padding:"48px 24px 60px" }}>
        <div style={{ textAlign:"center", marginBottom:48 }}>
          {/* Logo em destaque */}
          <div style={{ display:"inline-block", position:"relative", marginBottom:24 }}>
            <div style={{ position:"absolute", inset:-12, borderRadius:"50%",
              background:`radial-gradient(circle, ${C.gold}33 0%, transparent 70%)`,
              filter:"blur(8px)" }}/>
            <img src="/logo.webp" alt="Nerd do Campo" width="120" height="120" fetchpriority="high"
              style={{ width:120, height:120, borderRadius:"50%", objectFit:"cover",
                border:`3px solid ${C.gold}`, position:"relative",
                boxShadow:`0 8px 32px ${C.gold}44` }}/>
          </div>
          <h1 style={{ fontSize:34, fontWeight:800, textTransform:"uppercase", letterSpacing:"0.08em", margin:"0 0 8px", color:C.cream }}>
            Nerd do Campo
          </h1>
          <div style={{ fontSize:13, color:C.gold, letterSpacing:"0.12em", textTransform:"uppercase", fontWeight:700, marginBottom:20 }}>
            {t("home.subtitulo")}
          </div>
          <div style={{ fontSize:15, color:C.dim }}>{t("home.selecione")}</div>
        </div>

        {/* Hero de apresentação / captação — só quando o cadastro está ativo */}
        {cadastroAtivo && (
          <div style={{ marginBottom:48, background:`linear-gradient(135deg, ${C.surface}, ${C.surf2})`, border:`1px solid ${C.border}`, borderRadius:16, padding:"32px 28px", textAlign:"center" }}>
            <div style={{ fontSize:22, fontWeight:800, color:C.cream, marginBottom:10, lineHeight:1.3 }}>
              {t("home.hero.titulo")}
            </div>
            <div style={{ fontSize:14, color:C.dim, marginBottom:28, maxWidth:560, margin:"0 auto 28px", lineHeight:1.6 }}>
              {t("home.hero.desc")}
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(125px, 1fr))", gap:14, marginBottom:30, maxWidth:760, marginLeft:"auto", marginRight:"auto" }}>
              {[
                ["📅", t("home.hero.item1_tit"), t("home.hero.item1_desc"), null],
                ["📋", t("home.hero.item2_tit"), t("home.hero.item2_desc"), "/recurso-presenca.webp"],
                ["💰", t("home.hero.item3_tit"), t("home.hero.item3_desc"), "/recurso-financeiro.webp"],
                ["🎟️", t("home.hero.item4_tit"), t("home.hero.item4_desc"), null],
                ["🔒", t("home.hero.item5_tit"), t("home.hero.item5_desc"), "/recurso-privacidade.webp"],
              ].map(([ic, tit, desc, img]) => (
                <div key={tit} style={{ background:C.bg, border:`1px solid ${C.border}`, borderRadius:12, padding:"18px 16px", textAlign:"left", display:"flex", flexDirection:"column", height:"100%" }}>
                  <div style={{ fontSize:26, marginBottom:8 }}>{ic}</div>
                  <div style={{ fontSize:14, fontWeight:800, color:C.gold, marginBottom:6 }}>{tit}</div>
                  <div style={{ fontSize:13, color:C.dim, lineHeight:1.5, marginBottom:12, flex:1 }}>{desc}</div>
                  {/* Miniatura clicável: mostra o print quando existir; senão, um placeholder */}
                  <div role={img ? "button" : undefined} tabIndex={img ? 0 : undefined} aria-label={img ? `${tit} — ${t("home.hero.ampliar")}` : undefined}
                    onClick={() => { if (img) setImgAmpliada({ src: img, titulo: tit }); }}
                    onKeyDown={e => { if (img && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setImgAmpliada({ src: img, titulo: tit }); } }}
                    onFocus={e => { e.currentTarget.style.outline = `2px solid ${C.gold}`; e.currentTarget.style.outlineOffset = "2px"; }}
                    onBlur={e => { e.currentTarget.style.outline = "none"; }}
                    style={{ position:"relative", borderRadius:8, overflow:"hidden", cursor: img ? "pointer" : "default", border:`1px solid ${C.border}`, aspectRatio:"16/10", background:C.surf2 }}>
                    {img ? <img src={img} alt={tit} loading="lazy" decoding="async"
                      onError={e => { e.currentTarget.style.display="none"; e.currentTarget.nextSibling.style.display="flex"; }}
                      style={{ width:"100%", height:"100%", objectFit:"cover", display:"block" }}/> : null}
                    <div style={{ display: img ? "none" : "flex", width:"100%", height:"100%", alignItems:"center", justifyContent:"center", flexDirection:"column", gap:4, color:C.dim, fontSize:12, textAlign:"center", padding:8 }}>
                      <span style={{ fontSize:22, opacity:0.6 }}>{ic}</span>
                      <span>{t("home.hero.img_em_breve")}</span>
                    </div>
                    {img && <div style={{ position:"absolute", bottom:6, right:6, background:"#000000aa", color:C.cream, fontSize:12, padding:"2px 7px", borderRadius:6 }}>{t("home.hero.ampliar")}</div>}
                  </div>
                </div>
              ))}
            </div>

            {/* Destaque do preço — a bola no lugar do zero */}
            <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:5, marginBottom:8, flexWrap:"wrap" }}>
              <span style={{ fontSize:15, color:C.dim, marginRight:6 }}>{t("home.preco.pergunta")}</span>
              <span style={{ fontSize:30, fontWeight:900, color:C.cream }}>{precoZero.simbolo}</span>
              <span style={{ fontSize:38, lineHeight:1 }} role="img" aria-label={t("login.zero")}>⚽</span>
              <span style={{ fontSize:30, fontWeight:900, color:C.cream }}>{precoZero.separador}</span>
              <span style={{ fontSize:15, color:C.gold, fontWeight:800, marginLeft:6 }}>{t("home.preco.zero")}</span>
            </div>
            <div style={{ fontSize:13, color:C.dim, marginBottom:24 }}>{t("home.preco.legenda")}</div>

            <div style={{ display:"flex", gap:12, justifyContent:"center", flexWrap:"wrap" }}>
              <button onClick={() => setModalCadastro(true)}
                style={{ background:C.gold, border:"none", borderRadius:10, color:"#0B3D2E", fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"13px 28px", cursor:"pointer", textTransform:"uppercase", letterSpacing:"0.06em", boxShadow:`0 6px 20px ${C.gold}44` }}>
                {t("home.cta.principal")}
              </button>
              <a href="/conheca" style={{ background:"none", border:`1px solid ${C.gold}`, borderRadius:10, color:C.gold, fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"13px 28px", cursor:"pointer", textTransform:"uppercase", letterSpacing:"0.06em", textDecoration:"none", display:"inline-block" }}>
                {t("home.cta.ver_tudo")}
              </a>
            </div>
          </div>
        )}

        <BlocoAvaliacoes />

        {/* Busca por nome + demos fora por padrão */}
        <div style={{ display:"flex", gap:10, flexWrap:"wrap", justifyContent:"center", alignItems:"center", marginBottom:16 }}>
          <input value={buscaNome} onChange={e=>setBuscaNome(e.target.value)} placeholder={t("home.busca.nome_ph")} aria-label={t("home.busca.nome_ph")}
            style={{ flex:"1 1 260px", maxWidth:420, background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"11px 14px" }} />
          <label style={{ display:"flex", alignItems:"center", gap:8, fontSize:13, color:C.dim, cursor:"pointer" }}>
            <input type="checkbox" checked={mostrarDemo} onChange={e=>setMostrarDemo(e.target.checked)} />
            {t("home.filtro.mostrar_demo")}
          </label>
        </div>

        {/* Filtro de tipo de time */}
        {(tiposAtivos||[]).length > 0 && (
          <div style={{ display:"flex", gap:8, flexWrap:"wrap", justifyContent:"center", marginBottom:8 }}>
            <button type="button" aria-pressed={tipoFiltro==="todos"} onClick={() => setTipoFiltro("todos")}
              style={{ background: tipoFiltro==="todos" ? C.gold : C.surface, color: tipoFiltro==="todos" ? "#0B3D2E" : C.dim, border:`1px solid ${tipoFiltro==="todos" ? C.gold : C.border}`, borderRadius:8, padding:"7px 16px", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>
              {t("home.filtro.todos")}
            </button>
            {tiposUnicos.map(tp => (
              <button key={tp.id_tipo_time} type="button" aria-pressed={tipoFiltro===tp.descricao} onClick={() => setTipoFiltro(tp.descricao)}
                style={{ background: tipoFiltro===tp.descricao ? C.gold : C.surface, color: tipoFiltro===tp.descricao ? "#0B3D2E" : C.dim, border:`1px solid ${tipoFiltro===tp.descricao ? C.gold : C.border}`, borderRadius:8, padding:"7px 16px", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>
                {tp.descricao}
              </button>
            ))}
          </div>
        )}

        {/* Filtro de data de referência — opcional (controlado por config do Super) */}
        {filtroDataAtivo && (
        <div style={{ marginBottom:24 }}>
          <div style={{ background:C.surface, borderRadius:12, border:`1px solid ${dataRef ? C.gold : C.border}`, overflow:"hidden", transition:"border 0.2s" }}>
            {/* Header do filtro */}
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"12px 16px", borderBottom:`1px solid ${C.border}` }}>
              <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                <span style={{ fontSize:16 }}>📅</span>
                <div>
                  <div style={{ fontSize:13, fontWeight:700, color:C.cream, textTransform:"uppercase", letterSpacing:"0.06em" }}>
                    {t("home.filtro.data.titulo")}
                  </div>
                  <div style={{ fontSize:12, color:C.dim, marginTop:1 }}>
                    {dataRef
                      ? `${t("home.filtro.data.desc_ativo")} ${new Date(dataRef+'T12:00:00').toLocaleDateString(localeNerd())}`
                      : t("home.filtro.data.desc_vazio")}
                  </div>
                </div>
              </div>
              {dataRef && (
                <button onClick={() => setDataRef("")}
                  style={{ background:C.loss+"22", border:`1px solid ${C.loss}44`, borderRadius:6, color:C.loss, cursor:"pointer", fontSize:12, padding:"4px 10px", fontFamily:"inherit", fontWeight:700, flexShrink:0 }}>
                  {t("home.filtro.limpar")}
                </button>
              )}
            </div>
            {/* Input de data */}
            <div style={{ padding:"12px 16px", display:"flex", alignItems:"center", gap:12 }}>
              <input type="date" value={dataRef} aria-label={t("home.filtro.data.titulo")} onChange={e => setDataRef(e.target.value)}
                style={{ flex:1, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.gold, fontFamily:"inherit", fontSize:16, fontWeight:700, padding:"10px 14px", cursor:"pointer", WebkitAppearance:"none" }}/>
              {!dataRef && (
                <span style={{ fontSize:12, color:C.dim, fontStyle:"italic", flexShrink:0 }}>{t("home.filtro.data.deixe_branco")}</span>
              )}
            </div>
          </div>
        </div>
        )}

        {/* Filtro de raio por cidade — opcional, sempre visível */}
        <div style={{ marginBottom:24 }}>
          <div style={{ background:C.surface, borderRadius:12, border:`1px solid ${(cidadeRef && raioRef) ? C.gold : C.border}`, overflow:"hidden", transition:"border 0.2s" }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"12px 16px", borderBottom:`1px solid ${C.border}` }}>
              <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                <span style={{ fontSize:16 }}>📍</span>
                <div>
                  <div style={{ fontSize:13, fontWeight:700, color:C.cream, textTransform:"uppercase", letterSpacing:"0.06em" }}>
                    {t("home.filtro.raio.titulo")}
                  </div>
                  <div style={{ fontSize:12, color:C.dim, marginTop:1 }}>
                    {(cidadeRef && raioRef)
                      ? `${t("home.filtro.raio.desc_ativo")} ${raioRef} ${t("home.filtro.raio.desc_ativo_fim")}`
                      : t("home.filtro.raio.desc_vazio")}
                  </div>
                </div>
              </div>
              {(ufRef || cidadeRef || raioRef) && (
                <button onClick={() => { setUfRef(""); setCidadeRef(""); setRaioRef(""); }}
                  style={{ background:C.loss+"22", border:`1px solid ${C.loss}44`, borderRadius:6, color:C.loss, cursor:"pointer", fontSize:12, padding:"4px 10px", fontFamily:"inherit", fontWeight:700, flexShrink:0 }}>
                  {t("home.filtro.limpar")}
                </button>
              )}
            </div>
            <div className="ndc-raio-grid" style={{ padding:"12px 16px", display:"grid", gridTemplateColumns:"1fr 1.5fr 1fr", gap:10 }}>
              <select value={ufRef} aria-label={t("home.filtro.raio.estado")} onChange={e => { setUfRef(e.target.value); setCidadeRef(""); }}
                style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px", cursor:"pointer" }}>
                <option value="">{t("home.filtro.raio.estado")}</option>
                {UFS_BR.map(uf => <option key={uf} value={uf}>{uf}</option>)}
              </select>
              <select value={cidadeRef} aria-label={t("home.filtro.raio.cidade")} onChange={e => setCidadeRef(e.target.value)} disabled={!ufRef}
                style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px", cursor: ufRef ? "pointer" : "not-allowed", opacity: ufRef ? 1 : 0.5 }}>
                <option value="">{!ufRef ? t("home.filtro.raio.escolha_estado") : (_cidadesUf == null ? t("geral.carregando") : t("home.filtro.raio.cidade"))}</option>
                {(_cidadesUf||[]).map(c => <option key={c.id_cidade} value={c.id_cidade}>{c.nome}</option>)}
              </select>
              <input type="number" min="1" step="1" value={raioRef} aria-label={t("home.filtro.raio.raio_km")} onChange={e => setRaioRef(e.target.value)} placeholder={t("home.filtro.raio.raio_km")}
                style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.gold, fontFamily:"inherit", fontSize:14, fontWeight:700, padding:"10px", WebkitAppearance:"none" }}/>
            </div>
            {cidadeRef && raioRef && (() => {
              const c = (_cidadesUf||[]).find(x => String(x.id_cidade) === String(cidadeRef));
              if (c && (c.latitude == null || c.longitude == null)) {
                return <div style={{ padding:"0 16px 12px", fontSize:12, color:C.loss }}>{t("home.filtro.raio.sem_coordenadas")}</div>;
              }
              return null;
            })()}
          </div>
        </div>

        {timesDestaque.length > 0 && (
          <div style={{ marginBottom:32 }}>
            <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:16 }}>
              <span style={{ fontSize:13, fontWeight:800, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em" }}>{t("home.destaque.titulo")}</span>
              <div style={{ flex:1, height:1, background:`linear-gradient(to right, ${C.gold}55, transparent)` }} />
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(260px,1fr))", gap:16 }}>
              {timesDestaque.map(tm => <CardTime key={tm.id_time} t={tm} onSelect={onSelect} destaque />)}
            </div>
          </div>
        )}

        {timesDestaque.length > 0 && timesNormais.length > 0 && (
          <div style={{ fontSize:13, fontWeight:800, color:C.dim, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:16 }}>{t("home.destaque.todos_times")}</div>
        )}

        {loading ? (
          <div style={{ display:"flex", justifyContent:"center", padding:"32px 16px" }}><Spinner /></div>
        ) : erroTimes && !allTimes ? (
          <div style={{textAlign:"center",padding:"32px 16px",color:C.dim}}>
            <div role="alert" style={{fontSize:15,fontWeight:700,color:C.cream,marginBottom:8}}>{t("publico.erro_carregar_times")}</div>
            <button onClick={()=>reloadTimes && reloadTimes()} style={{background:C.gold,border:"none",borderRadius:8,color:"#0B3D2E",fontFamily:"inherit",fontWeight:800,fontSize:13,padding:"10px 20px",cursor:"pointer"}}>{t("shell.tentar_de_novo")}</button>
          </div>
        ) : times.length===0 ? (
          <div style={{textAlign:"center",padding:"32px 16px",color:C.dim}}>
            {/* v1.125 (telas M8): limpar filtros limpa TAMBEM UF/cidade/raio;
                sem isso, vazio causado pelo raio era beco sem saida. */}
            <div style={{fontSize:15,fontWeight:700,color:C.cream,marginBottom:8}}>{t("publico.nenhum_time_filtros")}</div>
            <button onClick={()=>{setTipoFiltro("todos"); setBuscaNome(""); setMostrarDemo(false); setDataRef(""); setUfRef(""); setCidadeRef(""); setRaioRef("");}} style={{background:C.gold,border:"none",borderRadius:8,color:"#0B3D2E",fontFamily:"inherit",fontWeight:800,fontSize:13,padding:"10px 20px",cursor:"pointer"}}>{t("publico.limpar_filtros")}</button>
          </div>
        ) : (
        <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(260px,1fr))", gap:16 }}>
          {timesNormais.map(tm => <CardTime key={tm.id_time} t={tm} onSelect={onSelect} />)}
        </div>)}
      </main>

      {/* Conta de demonstração */}
      <div style={{ padding:"0 16px" }}>
        <BlocoDemo
          titulo={t("home.demo.titulo")}
          texto={<>{t("home.demo.texto_antes")}<strong>{t("home.demo.texto_negrito")}</strong>{t("home.demo.texto_depois")}</>}
        />
      </div>

      {/* CTA cadastro — controlado por config_sistema */}
      {cadastroAtivo && (
        <div style={{ textAlign:"center", padding:"32px 16px 8px", borderTop:`1px solid ${C.border}`, marginTop:32 }}>
          <div style={{ fontSize:16, fontWeight:800, color:C.cream, marginBottom:6 }}>{t("home.gostou.titulo")}</div>
          <div style={{ fontSize:13, color:C.dim, marginBottom:16 }}>{t("home.gostou.desc")}</div>
          <button onClick={() => setModalCadastro(true)}
            style={{ background:C.gold, border:"none", borderRadius:10,
              color:"#0B3D2E", fontFamily:"inherit", fontWeight:800, fontSize:13,
              padding:"12px 30px", cursor:"pointer", textTransform:"uppercase", letterSpacing:"0.06em",
              boxShadow:`0 6px 20px ${C.gold}44` }}>
            {t("home.gostou.botao")}
          </button>
        </div>
      )}

      <footer style={{ textAlign:"center", padding:"24px 20px", color:C.dim, fontSize:13, borderTop:`1px solid ${C.border}`, marginTop:20 }}>
        <div style={{ marginBottom:8 }}>{t("home.footer.assinatura")}</div>
        <div style={{ marginBottom:10, fontSize:13 }}>
          {t("home.footer.duvidas")}{" "}
          <a href="mailto:nerddocampo10@gmail.com" style={{ color:C.gold, textDecoration:"none", fontWeight:700 }}>nerddocampo10@gmail.com</a>{" "}{t("home.footer.ou_whatsapp")}{" "}<a href="https://wa.me/5551994418950" target="_blank" rel="noopener noreferrer" style={{ color:"#81C784", textDecoration:"none", fontWeight:700 }}>(51) 99441-8950</a>
        </div>
        <div style={{ marginBottom:10 }}>
          <a href="/admin" style={{ color:C.gold, textDecoration:"none", fontWeight:700, fontSize:13, border:`1px solid ${C.gold}`, borderRadius:8, padding:"8px 18px", display:"inline-block" }}>{t("home.footer.area_gestor")}</a>
        </div>
        <div style={{ fontSize:12, color:C.gold, letterSpacing:"0.08em" }}>
          ⚽ Designed by Caxpa Augsten
        </div>
      </footer>

      {modalCadastro && <ModalSolicitacao onClose={() => { setModalCadastro(false); try { const u = new URL(window.location.href); u.searchParams.delete("cadastro"); window.history.replaceState(null,"",u.pathname + (u.search || "")); } catch(e) {} }} />}

      {/* Lightbox: imagem do recurso ampliada */}
      {imgAmpliada && (
        <div ref={refLightbox} tabIndex={-1} role="dialog" aria-modal="true" aria-label={imgAmpliada.titulo} onClick={() => setImgAmpliada(null)}
          style={{ position:"fixed", inset:0, background:"#000000dd", zIndex:200, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:24, cursor:"zoom-out" }}>
          <div style={{ color:C.gold, fontSize:14, fontWeight:800, marginBottom:14, textAlign:"center" }}>{imgAmpliada.titulo}</div>
          <img loading="lazy" decoding="async" src={imgAmpliada.src} alt={imgAmpliada.titulo}
            onError={e => { e.currentTarget.style.display="none"; e.currentTarget.nextSibling.style.display="flex"; }}
            style={{ maxWidth:"92%", maxHeight:"78vh", borderRadius:12, border:`2px solid ${C.gold}`, objectFit:"contain" }}
            onClick={e => e.stopPropagation()}/>
          <div style={{ display:"none", flexDirection:"column", alignItems:"center", gap:10, color:C.dim, background:C.surface, border:`1px solid ${C.border}`, borderRadius:12, padding:"48px 40px" }} onClick={e => e.stopPropagation()}>
            <span style={{ fontSize:40, opacity:0.5 }}>🖼️</span>
            <span style={{ fontSize:14 }}>{t("home.hero.img_em_breve")}</span>
          </div>
          <div style={{ color:C.dim, fontSize:13, marginTop:14 }}>{t("home.lightbox.fechar")}</div>
          <button type="button" aria-label={t("comum.fechar")} onClick={() => setImgAmpliada(null)}
            style={{ marginTop:12, minWidth:44, minHeight:44, borderRadius:8, border:`1px solid ${C.gold}`, background:"none", color:C.gold, fontFamily:"inherit", fontWeight:800, cursor:"pointer" }}>✕</button>
        </div>
      )}
    </div>
  );
}

// ── VISÃO GERAL ───────────────────────────────────────────────
// Visão pública de uma TURMA FECHADA (aproveitamento dos times internos,
// artilharia, assistências, presença, eficiência, goleadas).
export function VisaoGeralTurma({ temporada }) {
  const { t } = useIdioma();
  const tid = temporada.id_temporada;
  const { data: aprov, loading: l1, error: e1, reload: r1 } = useQuery(() => sb(`vw_turma_aproveitamento?id_temporada=eq.${tid}&select=id_temporada,id_time_interno,id_time,nome,cor,jogos,vitorias,empates,derrotas,gols_pro,gols_contra,aproveitamento&order=aproveitamento.desc,gols_pro.desc`), [tid]);
  const { data: jogs, loading: l2, error: e2, reload: r2 } = useQuery(() => sb(`vw_turma_jogador?id_temporada=eq.${tid}&select=id_temporada,id_time,id_jogador,nome,apelido,camisa,presencas,gols,assistencias,gols_contra,amarelos,vermelhos,media_gols`), [tid]);
  const { data: goleadas, loading: l3, error: e3, reload: r3 } = useQuery(() => sb(`vw_turma_goleadas?id_temporada=eq.${tid}&select=id_temporada,id_encontro_jogo,data,id_time_interno_a,nome_a,cor_a,id_time_interno_b,nome_b,cor_b,placar_a,placar_b,diferenca,total_gols&order=diferenca.desc,total_gols.desc&limit=5`), [tid]);
  const { data: encontros, loading: l4, error: e4, reload: r4 } = useQuery(() => sb(`encontro?id_temporada=eq.${tid}&select=id_encontro,data,campo:id_campo(nome)&order=data.asc`), [tid]);

  if (l1 || l2 || l3 || l4) return <Spinner />;
  if (e1 || e2 || e3 || e4) return <AvisoSecundario onRetry={() => { r1(); r2(); r3(); r4(); }} />;

  const lista = (jogs || []);
  const artilheiros = [...lista].filter(j => (j.gols||0) > 0).sort((a,b) => b.gols - a.gols).slice(0, 10);
  const assistentes = [...lista].filter(j => (j.assistencias||0) > 0).sort((a,b) => b.assistencias - a.assistencias).slice(0, 10);
  const presenca    = [...lista].filter(j => (j.presencas||0) > 0).sort((a,b) => b.presencas - a.presencas).slice(0, 10);
  const eficiencia  = [...lista].filter(j => (j.presencas||0) >= 1 && (j.gols||0) > 0).sort((a,b) => (b.media_gols||0) - (a.media_gols||0)).slice(0, 10);
  const nomeJog = j => j.apelido || j.nome || "?";
  // posição empatada: mesmo valor = mesma posição (1,2,2,4)
  const posicao = (arr, j, campo) => 1 + arr.filter(x => (x[campo]||0) > (j[campo]||0)).length;
  const medalha = (arr, j, campo) => { const p = posicao(arr, j, campo); return p === 1 ? "🥇" : p === 2 ? "🥈" : p === 3 ? "🥉" : `${p}`; };

  const SecTitle = ({ children }) => (
    <h3 style={{ fontSize:13, fontWeight:800, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", margin:"22px 0 12px" }}>{children}</h3>
  );
  const RankTable = ({ cols, rows }) => (
    <Card style={{ padding:0, overflow:"hidden" }}>
      <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
        <thead><tr style={{ background:C.surf2 }}>{cols.map((c,i) => <th scope="col" key={i} style={{ padding:"8px 10px", textAlign: i===0?"center":"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{c}</th>)}</tr></thead>
        <tbody>{rows}</tbody>
      </table></div>
    </Card>
  );

  if (lista.length === 0 && (aprov||[]).length === 0 && (encontros||[]).length === 0) {
    return <Card><div style={{ padding:24, textAlign:"center", color:C.dim }}>{t("publico.turma_sem_encontros")}</div></Card>;
  }
  const _hoje = hojeLocalYMD();
  const _encs = [...(encontros||[])].sort((a,b)=>String(a.data).localeCompare(String(b.data)));
  const ultimoEnc  = [..._encs].reverse().find(e => String(e.data).slice(0,10) <= _hoje);
  const proximoEnc = _encs.find(e => String(e.data).slice(0,10) > _hoje);

  return (
    <div>
      <style>{`.duo-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:480px){.duo-grid{grid-template-columns:1fr}}`}</style>
      <div className="duo-grid">
        <Card>
          <SecTitle accent>{t("inicio.ultimo_encontro")}</SecTitle>
          {ultimoEnc ? (<>
            <div style={{ fontSize:20, fontWeight:700 }}>{fmtData(ultimoEnc.data)} · {fmtHora(ultimoEnc.data)}</div>
            {ultimoEnc.campo?.nome && <div style={{ fontSize:13, color:C.dim, marginTop:6 }}>🏟️ {ultimoEnc.campo.nome}</div>}
          </>) : <div style={{color:C.dim}}>{t("publico.turma_sem_encontros")}</div>}
        </Card>
        <Card>
          <SecTitle accent>{t("inicio.proximo_encontro")}</SecTitle>
          {proximoEnc ? (<>
            <div style={{ fontSize:20, fontWeight:700 }}>{fmtData(proximoEnc.data)} · {fmtHora(proximoEnc.data)}</div>
            {proximoEnc.campo?.nome && <div style={{ fontSize:13, color:C.dim, marginTop:6 }}>🏟️ {proximoEnc.campo.nome}</div>}
          </>) : <div style={{color:C.dim}}>{t("inicio.nenhum_encontro")}</div>}
        </Card>
      </div>
      {/* Aproveitamento dos times internos */}
      <SecTitle>{t("publico.aprov_internos")}</SecTitle>
      <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
          <thead><tr style={{ background:C.surf2 }}>
            {[t("publico.time"),"J","V","E","D",t("publico.gols"),t("publico.aprov_curto")].map((h,i) => <th scope="col" key={i} style={{ padding:"8px 10px", textAlign:i===0?"left":"center", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>)}
          </tr></thead>
          <tbody>
            {(aprov||[]).map(tm => (
              <tr key={tm.id_time_interno} style={{ borderBottom:`1px solid ${C.border}` }}>
                <td className="td-titulo" style={{ padding:"9px 10px", fontWeight:700 }}>
                  <span style={{ display:"inline-block", width:12, height:12, borderRadius:"50%", background:tm.cor||C.dim, marginRight:8, verticalAlign:"middle", border:`1px solid ${C.border}` }} />{tm.nome}
                </td>
                <td data-label={t("publico.jogos")} style={{ padding:"9px 10px", textAlign:"center" }}>{tm.jogos}</td>
                <td data-label={t("publico.vitorias")} style={{ padding:"9px 10px", textAlign:"center", color:C.win }}>{tm.vitorias}</td>
                <td data-label={t("publico.empates")} style={{ padding:"9px 10px", textAlign:"center" }}>{tm.empates}</td>
                <td data-label={t("publico.derrotas")} style={{ padding:"9px 10px", textAlign:"center", color:C.loss }}>{tm.derrotas}</td>
                <td data-label={t("publico.gols")} style={{ padding:"9px 10px", textAlign:"center", color:C.dim }}>{tm.gols_pro}:{tm.gols_contra}</td>
                <td data-label={t("publico.aproveitamento")} style={{ padding:"9px 10px", textAlign:"center", fontWeight:800, color:C.gold }}>{tm.aproveitamento}%</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </Card>

      {/* Artilheiros */}
      {artilheiros.length > 0 && (<>
        <SecTitle>{t("publico.artilheiros")}</SecTitle>
        <RankTable cols={["#",t("publico.jogador"),t("publico.gols"),t("publico.presencas")]} rows={artilheiros.map((j,i) => (
          <tr key={j.id_jogador} style={{ borderBottom:`1px solid ${C.border}` }}>
            <td style={{ padding:"8px 10px", textAlign:"center", fontWeight:800, color:C.gold }}>{medalha(artilheiros, j, "gols")}</td>
            <td style={{ padding:"8px 10px", fontWeight:700 }}>{nomeJog(j)}</td>
            <td style={{ padding:"8px 10px" }}>{j.gols}</td>
            <td style={{ padding:"8px 10px", color:C.dim }}>{j.presencas}</td>
          </tr>
        ))} />
      </>)}

      {/* Assistências */}
      {assistentes.length > 0 && (<>
        <SecTitle>{t("publico.assistencias")}</SecTitle>
        <RankTable cols={["#",t("publico.jogador"),t("publico.assist_curto"),t("publico.presencas")]} rows={assistentes.map((j,i) => (
          <tr key={j.id_jogador} style={{ borderBottom:`1px solid ${C.border}` }}>
            <td style={{ padding:"8px 10px", textAlign:"center", fontWeight:800, color:C.gold }}>{medalha(assistentes, j, "assistencias")}</td>
            <td style={{ padding:"8px 10px", fontWeight:700 }}>{nomeJog(j)}</td>
            <td style={{ padding:"8px 10px" }}>{j.assistencias}</td>
            <td style={{ padding:"8px 10px", color:C.dim }}>{j.presencas}</td>
          </tr>
        ))} />
      </>)}

      {/* Presença */}
      {presenca.length > 0 && (<>
        <SecTitle>{t("publico.ranking_presenca")}</SecTitle>
        <RankTable cols={["#",t("publico.jogador"),t("publico.presencas")]} rows={presenca.map((j,i) => (
          <tr key={j.id_jogador} style={{ borderBottom:`1px solid ${C.border}` }}>
            <td style={{ padding:"8px 10px", textAlign:"center", fontWeight:800, color:C.gold }}>{medalha(presenca, j, "presencas")}</td>
            <td style={{ padding:"8px 10px", fontWeight:700 }}>{nomeJog(j)}</td>
            <td style={{ padding:"8px 10px" }}>{j.presencas}</td>
          </tr>
        ))} />
      </>)}

      {/* Eficiência */}
      {eficiencia.length > 0 && (<>
        <SecTitle>{t("publico.media_gols_presenca")}</SecTitle>
        <RankTable cols={["#",t("publico.jogador"),t("publico.gols"),t("publico.pres_curto"),t("publico.media")]} rows={eficiencia.map((j,i) => (
          <tr key={j.id_jogador} style={{ borderBottom:`1px solid ${C.border}` }}>
            <td style={{ padding:"8px 10px", textAlign:"center", fontWeight:800, color:C.gold }}>{medalha(eficiencia, j, "media_gols")}</td>
            <td style={{ padding:"8px 10px", fontWeight:700 }}>{nomeJog(j)}</td>
            <td style={{ padding:"8px 10px" }}>{j.gols}</td>
            <td style={{ padding:"8px 10px", color:C.dim }}>{j.presencas}</td>
            <td style={{ padding:"8px 10px", fontWeight:800, color:C.gold }}>{j.media_gols}</td>
          </tr>
        ))} />
      </>)}

      {/* Goleadas */}
      {(goleadas||[]).length > 0 && (<>
        <SecTitle>{t("publico.placares_marcantes")}</SecTitle>
        <Card>
          {(goleadas||[]).map(g => (
            <div key={g.id_encontro_jogo} style={{ display:"flex", alignItems:"center", gap:8, padding:"8px 0", borderBottom:`1px solid ${C.border}`, fontSize:13 }}>
              <span style={{ display:"inline-block", width:11, height:11, borderRadius:"50%", background:g.cor_a||C.dim }} />
              <span>{g.nome_a}</span>
              <span style={{ fontWeight:800, color:C.gold }}>{g.placar_a} × {g.placar_b}</span>
              <span>{g.nome_b}</span>
              <span style={{ display:"inline-block", width:11, height:11, borderRadius:"50%", background:g.cor_b||C.dim }} />
              <span style={{ marginLeft:"auto", fontSize:12, color:C.dim }}>{g.data ? dataParede(g.data).toLocaleDateString(localeNerd(),{timeZone:"UTC"}) : ""}</span>
            </div>
          ))}
        </Card>
      </>)}
    </div>
  );
}

export function VisaoGeral({ temporada }) { // export p/ teste v1.129
  const { t } = useIdioma();
  // Detecta se o time desta temporada é turma fechada → delega para a visão própria.
  const { data: _tdt } = useQuery(
    () => temporada?.id_time ? sb(`time?id_time=eq.${temporada.id_time}&select=id_tipo_time&limit=1`) : Promise.resolve([]),
    [temporada?.id_time]
  );
  const _idTipo = _tdt?.[0]?.id_tipo_time;
  const { data: _tt } = useQuery(
    () => _idTipo ? sb(`tipo_time?id_tipo_time=eq.${_idTipo}&select=eh_turma_fechada&limit=1`) : Promise.resolve([]),
    [_idTipo]
  );
  const ehTurma = !!_tt?.[0]?.eh_turma_fechada;

  const { data: partidas, loading } = useQuery(
    () => sb(`partida?id_temporada=eq.${temporada.id_temporada}&select=id_partida,id_temporada,id_adversario,data,em_casa,cancelada,id_campo,gols_marcados,gols_sofridos,link_local,votacao_craque,id_craque,adversario(nome),campo:id_campo(nome)&order=data.asc`),
    [temporada.id_temporada]
  );
  const { data: topGols, loading: lTopG, error: eTopG, reload: rTopG } = useQuery(() => sb(`vw_stats_temporada?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_jogador,camisa,jogador,nome_completo,posicao,id_time,foto_url,total_partidas,partidas_titular,partidas_reserva,partidas_capitao,cartoes_amarelos,cartoes_vermelhos,gols_marcados,gols_penalti,gols_contra,gols_1tempo,gols_2tempo,assistencias,minuto_medio_gol&gols_marcados=gt.0&order=gols_marcados.desc&limit=5`), [temporada.id_temporada]);
  const { data: topAssist, loading: lTopA, error: eTopA, reload: rTopA } = useQuery(() => sb(`vw_stats_temporada?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_jogador,camisa,jogador,nome_completo,posicao,id_time,foto_url,total_partidas,partidas_titular,partidas_reserva,partidas_capitao,cartoes_amarelos,cartoes_vermelhos,gols_marcados,gols_penalti,gols_contra,gols_1tempo,gols_2tempo,assistencias,minuto_medio_gol&assistencias=gt.0&order=assistencias.desc&limit=5`), [temporada.id_temporada]);

  if (ehTurma) return <VisaoGeralTurma temporada={temporada} />;
  if (loading || lTopG || lTopA) return <Spinner />;
  if (eTopG || eTopA) return <AvisoSecundario onRetry={() => { rTopG(); rTopA(); }} />;

  const jogadas = (partidas||[]).filter(p => p.cancelada !== "S" && p.gols_marcados !== null);
  const v  = jogadas.filter(p => p.gols_marcados > p.gols_sofridos).length;
  const e  = jogadas.filter(p => p.gols_marcados === p.gols_sofridos).length;
  const d  = jogadas.filter(p => p.gols_marcados < p.gols_sofridos).length;
  const gm = jogadas.reduce((a,p) => a + (p.gols_marcados||0), 0);
  const gs = jogadas.reduce((a,p) => a + (p.gols_sofridos||0), 0);
  const pts = v*3+e;
  const pct = jogadas.length > 0 ? Math.round((pts/(jogadas.length*3))*100) : 0;
  const { ultima, proxima } = ultimaEProximaPartida(partidas, hojeLocalYMD());
  const maxGols   = topGols?.[0]?.gols_marcados || 1;
  const maxAssist = topAssist?.[0]?.assistencias || 1;

  const StatCard = ({ label, value, cor }) => (
    <Card style={{ textAlign:"center", padding:"18px 10px" }}>
      <div style={{ fontSize:36, fontWeight:800, color:cor||C.gold, lineHeight:1 }}>{value}</div>
      <div style={{ fontSize:12, color:C.dim, marginTop:6, textTransform:"uppercase", letterSpacing:"0.1em" }}>{label}</div>
    </Card>
  );

  const RankList = ({ items, valKey, cor }) => {
    const max = items?.[0]?.[valKey] || 1;
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
        {(items||[]).filter(j=>(j[valKey]||0)>0).map((j,i,arr) => (
          <div key={i} style={{ display:"flex", alignItems:"center", gap:10 }}>
            <span style={{ fontSize:13, color:cor, fontWeight:800, width:18, textAlign:"center" }}>{1+arr.filter(x=>(x[valKey]||0)>(j[valKey]||0)).length}</span>
            <div style={{ width:34, height:34, borderRadius:"50%", background:C.surf2, display:"flex", alignItems:"center", justifyContent:"center", fontWeight:800, color:cor, fontSize:13 }}>{j.camisa||"?"}</div>
            <div style={{ flex:1 }}>
              <div style={{ fontWeight:700, fontSize:13 }}>{j.jogador}</div>
              <div style={{ fontSize:12, color:C.dim }}>{nomePosicaoExibicao(t, j.posicao)}</div>
            </div>
            <span style={{ fontSize:22, fontWeight:800, color:cor }}>{j[valKey]}</span>
            <div style={{ width:60, height:5, background:C.surf2, borderRadius:3, overflow:"hidden" }}>
              <div style={{ width:`${(j[valKey]/max)*100}%`, height:"100%", background:cor, borderRadius:3 }}/>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const uniformes = [
    { url: temporada?.uniforme_1_url, label:t("publico.uniforme_n",{n:1}) },
    { url: temporada?.uniforme_2_url, label:t("publico.uniforme_n",{n:2}) },
    { url: temporada?.uniforme_3_url, label:t("publico.uniforme_n",{n:3}) },
  ].filter(u => u.url);

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
      {/* Identidade visual da temporada */}
      {(temporada?.escudo_url || uniformes.length > 0) && (
        <Card style={{ padding:"16px 20px" }}>
          <div style={{ display:"flex", alignItems:"center", gap:20, flexWrap:"wrap" }}>
            {temporada?.escudo_url && (
              <img loading="lazy" decoding="async" src={temporada.escudo_url} alt={t("publico.escudo")}
                style={{ width:88, height:88, borderRadius:"50%", objectFit:"cover", border:`3px solid ${C.gold}` }}/>
            )}
            {uniformes.length > 0 && (
              <div style={{ display:"flex", gap:16, flexWrap:"wrap" }}>
                {uniformes.map(u => (
                  <div key={u.label} style={{ textAlign:"center" }}>
                    <img loading="lazy" decoding="async" src={u.url} alt={u.label}
                      style={{ width:110, height:110, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.borderCampo}`, display:"block", marginBottom:6 }}/>
                    <div style={{ fontSize:12, color:C.dim }}>{u.label}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      )}
      <style>{`.stat-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}@media(max-width:480px){.stat-grid{grid-template-columns:repeat(2,1fr)}}`}</style>
      <div className="stat-grid">
        <StatCard label={t("publico.jogos")} value={jogadas.length}/>
        <StatCard label={t("publico.vitorias")} value={v} cor={C.win}/>
        <StatCard label={t("publico.empates")} value={e} cor={C.draw}/>
        <StatCard label={t("publico.derrotas")} value={d} cor={C.loss}/>
      </div>
      <div className="stat-grid">
        <StatCard label={t("publico.pontos")} value={pts} cor={C.gold}/>
        <StatCard label={t("publico.gols_pro")} value={gm}/>
        <StatCard label={t("publico.gols_contra")} value={gs} cor={C.dim}/>
        <StatCard label={t("publico.aprov_curto")} value={`${pct}%`} cor={pct>=60?C.win:pct>=40?C.draw:C.loss}/>
      </div>

      <style>{`.duo-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:480px){.duo-grid{grid-template-columns:1fr}}`}</style>
      <div className="duo-grid">
        <Card>
          <SecTitle accent>{t("publico.ultimo_jogo")}</SecTitle>
          {ultima ? (<>
            <div style={{ fontSize:13, color:C.dim, marginBottom:4 }}>{fmtData(ultima.data)} · {ultima.em_casa==="S"?t("jogos.em_casa").replace("🏠 ",""):t("jogos.fora").replace("✈️ ","")}</div>
            <div style={{ fontSize:20, fontWeight:700, marginBottom:8 }}>{ultima.adversario?.nome || t("publico.adversario_nao_informado")}</div>
            <div style={{ display:"flex", alignItems:"center", gap:12 }}>
              <span style={{ fontSize:32, fontWeight:800, color:C.gold }}>{ultima.gols_marcados} × {ultima.gols_sofridos}</span>
              <Badge {...resultado(ultima)}/>
            </div>
            {ultima.campo?.nome && <div style={{ fontSize:13, color:C.dim, marginTop:6 }}>🏟️ {ultima.campo.nome}</div>}
          </>) : <div style={{color:C.dim}}>{t("publico.nenhum_jogo")}</div>}
        </Card>
        <Card>
          <SecTitle accent>{t("publico.proximo_jogo")}</SecTitle>
          {proxima ? (<>
            <div style={{ fontSize:13, color:C.dim, marginBottom:4 }}>{fmtData(proxima.data)} · {fmtHora(proxima.data)} · {proxima.em_casa==="S"?t("jogos.em_casa").replace("🏠 ",""):t("jogos.fora").replace("✈️ ","")}</div>
            <div style={{ fontSize:20, fontWeight:700, marginBottom:8 }}>{proxima.adversario?.nome||t("publico.a_definir")}</div>
            {proxima.campo?.nome && <div style={{ fontSize:13, color:C.dim }}>🏟️ {proxima.campo.nome}</div>}
            <div style={{ marginTop:12, padding:"8px 14px", background:C.gold+"22", border:`1px solid ${C.gold}55`, borderRadius:8, display:"inline-block" }}>
              <span style={{ color:C.gold, fontWeight:700, fontSize:13 }}>⏰ {t("jogos.res_aguardando")}</span>
            </div>
          </>) : <div style={{color:C.dim}}>{t("publico.sem_jogos_agendados")}</div>}
        </Card>
      </div>

      <div className="duo-grid">
        <Card><SecTitle accent>{t("publico.artilheiros")}</SecTitle><RankList items={topGols} valKey="gols_marcados" cor={C.gold}/></Card>
        <Card><SecTitle accent>{t("publico.assistencias")}</SecTitle><RankList items={topAssist} valKey="assistencias" cor={C.win}/></Card>
      </div>
    </div>
  );
}


// ── FICHA DA PARTIDA (PÚBLICA) ────────────────────────────────
function FichaPartidaPublica({ partida, onVoltar }) {
  const { t } = useIdioma();
  const { data: participacoes, loading: loadPart } = useQuery(
    () => sb(`participacao?id_partida=eq.${partida.id_partida}&id_jogador=gt.0&select=id_participacao,id_jogador,id_partida,id_posicao,camisa,titular,capitao,cartao_amarelo,cartao_vermelho,gols_contra,gols,assistencias,jogador(nome,apelido,camisa,foto_url),posicao(nome)&order=titular.desc,camisa.asc`),
    [partida.id_partida]
  );
  const { data: gols, loading: loadGols } = useQuery(
    () => sb(`gol?select=id_gol,id_participacao,periodo,minuto,penalti,gol_contra,id_assistente,participacao!inner(id_jogador,jogador(nome,apelido,camisa))&participacao.id_partida=eq.${partida.id_partida}&order=periodo.asc,minuto.asc`),
    [partida.id_partida]
  );

  const res = resultado(partida);
  const titulares = (participacoes||[]).filter(p => p.titular === "S");
  const reservas  = (participacoes||[]).filter(p => p.titular === "N");

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <button onClick={onVoltar} style={{ background:"none", border:"none", color:C.gold, fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textAlign:"left", padding:0, display:"flex", alignItems:"center", gap:6 }}>
        {t("jogos.voltar_calendario")}
      </button>

      {/* Cabeçalho da partida */}
      <Card style={{ padding:20 }}>
        <div style={{ fontSize:13, color:C.dim, marginBottom:4 }}>
          {fmtData(partida.data)} · {fmtHora(partida.data)} · {partida.em_casa==="S"?t("jogos.em_casa"):t("jogos.fora")}
        </div>
        <div style={{ fontSize:24, fontWeight:800, textTransform:"uppercase", marginBottom:12 }}>{partida.adversario?.nome || (procurandoAdversario(partida, hojeLocalYMD()) ? t("jogos.procurando_adversario") : t("publico.adversario_nao_informado"))}</div>
        <div style={{ display:"flex", alignItems:"center", gap:16, marginBottom:8 }}>
          <span style={{ fontSize:42, fontWeight:800, color:C.gold }}>{partida.gols_marcados} × {partida.gols_sofridos}</span>
          <Badge {...res}/>
        </div>
        {partida.campo?.nome && <div style={{ fontSize:13, color:C.dim }}>🏟️ {partida.campo.nome}</div>}
      </Card>

      {/* Gols */}
      {(gols||[]).length > 0 && (
        <Card>
          <SecTitle accent>⚽ {t("publico.gols")}</SecTitle>
          <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
            {(gols||[]).map((g,i) => {
              const j = g.participacao?.jogador;
              const ehAdv = g.participacao?.id_jogador === 0;
              const nome = ehAdv ? t("jogos.gol_contra_favor") : (j?.apelido || j?.nome || "—");
              return (
                <div key={i} style={{ display:"flex", alignItems:"center", gap:12, padding:"8px 0", borderBottom:i<gols.length-1?`1px solid ${C.border}`:"none" }}>
                  <span style={{ fontSize:20 }}>⚽</span>
                  <div style={{ flex:1 }}>
                    <span style={{ fontWeight:700, color:C.gold }}>{nome}</span>
                    {!ehAdv && g.gol_contra==="S" && <span style={{ marginLeft:6, fontSize:12, color:C.loss }}>(GC)</span>}
                    {g.penalti==="S" && <span style={{ marginLeft:6, fontSize:12, color:C.draw }}>(P)</span>}
                  </div>
                  <span style={{ fontSize:13, color:C.dim }}>{g.periodo}° · {g.minuto}'</span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Gols — modo simplificado: totais por jogador (a tabela gol fica vazia nesse modo) */}
      {(gols||[]).length === 0 && (participacoes||[]).some(p => Number(p.gols)>0 || Number(p.assistencias)>0) && (
        <Card>
          <SecTitle accent>⚽ {t("publico.gols")}</SecTitle>
          <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
            {(participacoes||[]).filter(p => Number(p.gols)>0 || Number(p.assistencias)>0).map((p,i,arr) => {
              const nome = p.jogador?.apelido || p.jogador?.nome || "—";
              return (
                <div key={p.id_participacao} style={{ display:"flex", alignItems:"center", gap:12, padding:"8px 0", borderBottom:i<arr.length-1?`1px solid ${C.border}`:"none" }}>
                  <span style={{ fontSize:20 }}>⚽</span>
                  <div style={{ flex:1 }}><span style={{ fontWeight:700, color:C.gold }}>{nome}</span></div>
                  <span style={{ fontSize:13, color:C.dim }}>
                    {Number(p.gols)>0 ? t(Number(p.gols)>1?"publico.gol_plur":"publico.gol_sing",{n:p.gols}) : ""}
                    {Number(p.gols)>0 && Number(p.assistencias)>0 ? " · " : ""}
                    {Number(p.assistencias)>0 ? t("publico.assist_n",{n:p.assistencias}) : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Escalação */}
      {titulares.length > 0 && (
        <Card>
          <SecTitle accent>{t("publico.escalacao")}</SecTitle>
          <div style={{ marginBottom:16 }}>
            <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.gold}`, paddingLeft:8 }}>
              {t("publico.titulares")} ({titulares.length})
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))", gap:8 }}>
              {titulares.map(p => (
                <div key={p.id_participacao} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 10px", background:C.surf2, borderRadius:8 }}>
                  {p.jogador?.foto_url
                    ? <img loading="lazy" decoding="async" src={p.jogador.foto_url} alt={p.jogador.nome} style={{ width:32, height:32, borderRadius:"50%", objectFit:"cover", flexShrink:0 }}/>
                    : <div style={{ width:32, height:32, borderRadius:"50%", background:C.border, display:"flex", alignItems:"center", justifyContent:"center", fontWeight:800, color:C.gold, fontSize:13, flexShrink:0 }}>{p.camisa}</div>
                  }
                  <div style={{ minWidth:0 }}>
                    <div style={{ fontWeight:700, fontSize:13, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{p.jogador?.apelido||p.jogador?.nome}</div>
                    <div style={{ fontSize:12, color:C.dim }}>{nomePosicaoExibicao(t, p.posicao?.nome)}</div>
                  </div>
                  {p.capitao==="S" && <span title={t("publico.capitao")} style={{ fontSize:14, marginLeft:"auto" }}>©</span>}
                </div>
              ))}
            </div>
          </div>
          {reservas.length > 0 && (
            <div>
              <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.dim}`, paddingLeft:8 }}>
                {t("publico.reservas")} ({reservas.length})
              </div>
              <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))", gap:8 }}>
                {reservas.map(p => (
                  <div key={p.id_participacao} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 10px", background:C.surf2, borderRadius:8, opacity:0.7 }}>
                    <div style={{ width:28, height:28, borderRadius:"50%", background:C.border, display:"flex", alignItems:"center", justifyContent:"center", fontWeight:800, color:C.dim, fontSize:12, flexShrink:0 }}>{p.camisa}</div>
                    <div style={{ minWidth:0 }}>
                      <div style={{ fontWeight:700, fontSize:13, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{p.jogador?.apelido||p.jogador?.nome}</div>
                      <div style={{ fontSize:12, color:C.dim }}>{nomePosicaoExibicao(t, p.posicao?.nome)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ── CALENDÁRIO ────────────────────────────────────────────────
function Calendario({ temporada }) {
  const { t } = useIdioma();
  const [filtro, setFiltro] = useState("pendentes");
  const [partidaSel, setPartidaSel] = useState(null);
  const { data: partidas, loading } = useQuery(
    () => sb(`partida?id_temporada=eq.${temporada.id_temporada}&select=id_partida,id_temporada,id_adversario,data,em_casa,cancelada,id_campo,gols_marcados,gols_sofridos,link_local,votacao_craque,id_craque,adversario(nome),campo:id_campo(nome)&order=data.asc`),
    [temporada.id_temporada]
  );
  if (loading) return <Spinner />;

  if (partidaSel) return <FichaPartidaPublica partida={partidaSel} onVoltar={() => setPartidaSel(null)}/>;

  const all = partidas||[];
  const jogados   = all.filter(p => p.cancelada!=="S" && p.gols_marcados!==null);
  const pendentes = all.filter(p => p.cancelada!=="S" && p.gols_marcados===null);
  const lista = filtro==="jogados"?jogados:filtro==="pendentes"?pendentes:filtro==="casa"?all.filter(p=>p.em_casa==="S"):filtro==="fora"?all.filter(p=>p.em_casa==="N"):all;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        {[["todos",t("jogos.filtro_todos",{n:all.length})],["jogados",t("jogos.filtro_jogados",{n:jogados.length})],["pendentes",t("jogos.filtro_pendentes",{n:pendentes.length})],["casa",t("jogos.em_casa").replace("🏠 ","")],["fora",t("jogos.fora").replace("✈️ ","")]].map(([v,l]) => (
          <button key={v} type="button" aria-pressed={filtro===v} onClick={()=>setFiltro(v)} style={{ background:filtro===v?C.gold:C.surf2, color:filtro===v?"#0B3D2E":C.dim, border:"none", padding:"6px 14px", borderRadius:8, fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>{l}</button>
        ))}
      </div>
      <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ overflowX:"auto" }}>
          <table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {[t("publico.data"),t("publico.hora"),t("publico.adversario"),t("publico.local"),t("publico.campo"),t("publico.placar"),t("publico.resultado")].map(h => <th scope="col" key={h} style={{ padding:"12px 14px", textAlign:"left", fontSize:12, textTransform:"uppercase", letterSpacing:"0.08em", color:C.dim, fontWeight:700, whiteSpace:"nowrap" }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {lista.map((p,i) => {
                const res = resultado(p);
                const procurando = procurandoAdversario(p, hojeLocalYMD());
                const jogado = p.gols_marcados !== null && p.cancelada !== "S";
                const nomeAdv = procurando ? t("jogos.procurando_adversario") : (p.adversario?.nome || t("publico.adversario_nao_informado"));
                const bgBase = procurando ? "rgba(232,160,32,0.12)" : (i%2===0?C.surface:C.bg);
                return (
                  <tr key={p.id_partida}
                    onClick={() => { if (jogado) setPartidaSel(p); }}
                    tabIndex={jogado ? 0 : undefined} role={jogado ? "button" : undefined}
                    aria-label={jogado ? t("publico.abrir_ficha", { nome: nomeAdv }) : undefined}
                    onKeyDown={e => { if (jogado && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setPartidaSel(p); } }}
                    style={{ background:bgBase, cursor: jogado ? "pointer" : "default", borderLeft: procurando ? `3px solid ${C.gold}` : "3px solid transparent" }}
                    onMouseEnter={e=>{ e.currentTarget.style.background=C.surf2; }}
                    onMouseLeave={e=>e.currentTarget.style.background=bgBase}>
                    <td data-label={t("publico.data")} style={{ padding:"12px 14px", fontWeight:600, whiteSpace:"nowrap" }}>{fmtData(p.data)}</td>
                    <td data-label={t("publico.hora")} style={{ padding:"12px 14px", color:C.dim }}>{fmtHora(p.data)}</td>
                    <td className="td-titulo" style={{ padding:"12px 14px", fontWeight:700, color: procurando ? C.gold : C.cream }}>{nomeAdv}</td>
                    <td data-label={t("publico.local")} style={{ padding:"12px 14px" }}>
                      <span style={{ padding:"2px 8px", borderRadius:4, fontSize:13, fontWeight:700, background:p.em_casa==="S"?C.gold+"22":C.surf2, color:p.em_casa==="S"?C.gold:C.dim }}>
                        {p.em_casa==="S"?t("jogos.casa_curto"):t("jogos.fora")}
                      </span>
                    </td>
                    <td data-label={t("publico.campo")} style={{ padding:"12px 14px", color:C.dim, fontSize:13, maxWidth:160, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{p.campo?.nome}</td>
                    <td data-label={t("publico.placar")} style={{ padding:"12px 14px", fontWeight:800, fontSize:16, whiteSpace:"nowrap", color:p.gols_marcados!==null?C.cream:C.dim }}>
                      {p.cancelada==="S"?"—":p.gols_marcados!==null?`${p.gols_marcados} × ${p.gols_sofridos}`:"— × —"}
                    </td>
                    <td data-label={t("publico.resultado")} style={{ padding:"12px 14px" }}><Badge {...res}/></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ padding:"10px 16px", borderTop:`1px solid ${C.border}`, fontSize:13, color:C.dim }}>{t(lista.length!==1?"publico.partidas_exibidas_plur":"publico.partidas_exibidas_sing",{n:lista.length})}</div>
      </Card>
    </div>
  );
}

// ── ELENCO ────────────────────────────────────────────────────
function Elenco({ time, temporada }) {
  const { t } = useIdioma();
  const { data: jogadores, loading } = useQuery(
    () => sb(`jogador?id_jogador=gt.0&id_time=eq.${time.id_time}&select=id_jogador,nome,apelido,camisa,id_posicao,data_inicio,data_fim,id_time,foto_url,posicao(nome,ordem)&order=camisa.asc`),
    [time.id_time]
  );
  if (loading) return <Spinner />;
  const ativos = (jogadores||[]).filter(j => !j.data_fim);
  // Agrupa por posição, ordenando os grupos pela coluna 'ordem' da posição
  const grupos = [...new Set(ativos.map(j => nomePosicaoLimpo(j.posicao?.nome)).filter(Boolean))]
    .sort((a, b) => {
      const ordemA = ativos.find(j => nomePosicaoLimpo(j.posicao?.nome) === a)?.posicao?.ordem ?? 999;
      const ordemB = ativos.find(j => nomePosicaoLimpo(j.posicao?.nome) === b)?.posicao?.ordem ?? 999;
      return ordemA - ordemB;
    });
  const uniformes = [
    { url: temporada?.uniforme_1_url, label:t("publico.uniforme_n",{n:1}) },
    { url: temporada?.uniforme_2_url, label:t("publico.uniforme_n",{n:2}) },
    { url: temporada?.uniforme_3_url, label:t("publico.uniforme_n",{n:3}) },
  ].filter(u => u.url);
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
      {/* Comissão da temporada */}
      {(temporada?.tecnico || temporada?.presidente) && (
        <Card>
          <div style={{ display:"flex", gap:24, flexWrap:"wrap" }}>
            {temporada.tecnico && (
              <div>
                <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:2 }}>{t("publico.tecnico")}</div>
                <div style={{ fontWeight:700, color:C.cream }}>{temporada.tecnico}</div>
              </div>
            )}
            {temporada.presidente && (
              <div>
                <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:2 }}>{t("publico.presidente")}</div>
                <div style={{ fontWeight:700, color:C.cream }}>{temporada.presidente}</div>
              </div>
            )}
          </div>
        </Card>
      )}
      {/* Uniformes da temporada */}
      {uniformes.length > 0 && (
        <Card>
          <SecTitle>{t("publico.uniformes")}</SecTitle>
          <div style={{ display:"flex", gap:20, flexWrap:"wrap" }}>
            {uniformes.map(u => (
              <div key={u.label} style={{ textAlign:"center" }}>
                <img loading="lazy" decoding="async" src={u.url} alt={u.label}
                  style={{ width:100, height:100, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.borderCampo}`, display:"block", marginBottom:6 }}/>
                <div style={{ fontSize:12, color:C.dim }}>{u.label}</div>
              </div>
            ))}
          </div>
        </Card>
      )}
      <Card style={{ padding:"14px 20px", display:"inline-flex", gap:20 }}>
        <div style={{ textAlign:"center" }}>
          <div style={{ fontSize:28, fontWeight:800, color:C.gold }}>{ativos.length}</div>
          <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase" }}>{t("publico.jogadores_ativos")}</div>
        </div>
      </Card>
      {grupos.map(grupo => {
        const jogs = ativos.filter(j => nomePosicaoLimpo(j.posicao?.nome) === grupo)
          .sort((a, b) => {
            const na = Number(a.camisa), nb = Number(b.camisa);
            if (!isNaN(na) && !isNaN(nb)) return na - nb;
            return String(a.camisa||"").localeCompare(String(b.camisa||""));
          });
        return (
          <div key={grupo}>
            <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.12em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{nomePosicaoExibicao(t, grupo)}</div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(190px,1fr))", gap:10 }}>
              {jogs.map(j => (
                <div key={j.id_jogador} style={{ background:C.surface, borderRadius:12, padding:"14px 16px", display:"flex", alignItems:"center", gap:14, border:`1px solid ${C.border}` }}>
                  {j.foto_url
                    ? <img loading="lazy" decoding="async" src={j.foto_url} alt={j.nome} style={{ width:44, height:44, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}`, flexShrink:0 }}/>
                    : <div style={{ width:44, height:44, borderRadius:"50%", background:C.surf2, display:"flex", alignItems:"center", justifyContent:"center", fontWeight:800, color:C.gold, fontSize:18, flexShrink:0 }}>{j.camisa}</div>
                  }
                  <div style={{ minWidth:0 }}>
                    <div style={{ fontWeight:700, fontSize:14, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{j.apelido||j.nome}</div>
                    {j.apelido && <div style={{ fontSize:12, color:C.dim, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{j.nome}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── ESTATÍSTICAS ──────────────────────────────────────────────
export function Estatisticas({ time, temporada }) {
  const { t } = useIdioma();
  const [sortKey, setSortKey] = useState("gols_marcados");
  const [asc, setAsc] = useState(false);
  const { data: stats, loading } = useQuery(
    () => temporada?.id_temporada ? sb(`vw_stats_temporada?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_jogador,camisa,jogador,nome_completo,posicao,id_time,foto_url,total_partidas,partidas_titular,partidas_reserva,partidas_capitao,cartoes_amarelos,cartoes_vermelhos,gols_marcados,gols_penalti,gols_contra,gols_1tempo,gols_2tempo,assistencias,minuto_medio_gol`) : sb(`vw_estatisticas_jogadores?id_time=eq.${time.id_time}&select=id_jogador,camisa,jogador,nome_completo,posicao,id_time,total_partidas,partidas_titular,partidas_reserva,partidas_capitao,cartoes_amarelos,cartoes_vermelhos,gols_marcados,gols_penalti,gols_contra,gols_1tempo,gols_2tempo,assistencias,minuto_medio_gol`),
    [temporada?.id_temporada, time.id_time]
  );
  const { data: turmaJogs, loading: lTurma, error: eTurma, reload: rTurma } = useQuery(
    () => temporada?.id_temporada ? sb(`vw_turma_jogador?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_time,id_jogador,nome,apelido,camisa,presencas,gols,assistencias,gols_contra,amarelos,vermelhos,media_gols`) : Promise.resolve([]),
    [temporada?.id_temporada]
  );
  const { data: encontrosStats, loading: lEnc, error: eEnc, reload: rEnc } = useQuery(
    () => temporada?.id_temporada ? sb(`encontro?id_temporada=eq.${temporada.id_temporada}&select=id_encontro&limit=1`) : Promise.resolve([]),
    [temporada?.id_temporada]
  );
  if (loading || lTurma || lEnc) return <Spinner />;
  if (eTurma || eEnc) return <AvisoSecundario onRetry={() => { rTurma(); rEnc(); }} />;
  // Campo x turma excludentes (mesma regra da Visão App).
  const sorted = agregarEstatisticas(stats, turmaJogs, (encontrosStats||[]).length>0).sort((a,b) => {
    const va=a[sortKey]??0; const vb=b[sortKey]??0;
    return asc?va-vb:vb-va;
  });
  const COLS = [
    { key:"camisa",           label:"#",       align:"center" },
    { key:"jogador",          label:t("publico.jogador"), align:"left", style:{fontWeight:700} },
    { key:"posicao",          label:t("publico.posicao"), align:"left", style:{color:C.dim,fontSize:13} },
    { key:"total_partidas",   label:t("publico.stats_pj"),      align:"center" },
    { key:"partidas_titular", label:t("publico.stats_tit"),     align:"center" },
    { key:"partidas_reserva", label:t("publico.stats_res"),     align:"center", style:{color:C.dim} },
    { key:"partidas_capitao", label:t("publico.stats_cap"),     align:"center", style:{color:C.gold} },
    { key:"gols_marcados",    label:t("publico.gols"),    align:"center", style:{color:C.gold,fontWeight:800} },
    { key:"gols_1tempo",      label:t("publico.stats_1t"),     align:"center", style:{color:C.dim} },
    { key:"gols_2tempo",      label:t("publico.stats_2t"),     align:"center", style:{color:C.dim} },
    { key:"gols_penalti",     label:t("publico.stats_pen"),     align:"center" },
    { key:"assistencias",     label:t("publico.assist_curto"), align:"center", style:{color:C.win,fontWeight:700} },
    { key:"gols_contra",      label:t("publico.stats_gc"),      align:"center", style:{color:C.loss} },
    { key:"cartoes_amarelos", label:"🟨",      align:"center" },
    { key:"cartoes_vermelhos",label:"🟥",      align:"center", style:{color:C.loss} },
  ];
  return (
    <Card style={{ padding:0, overflow:"hidden" }}>
      <div style={{ padding:"20px 24px 12px", borderBottom:`1px solid ${C.border}` }}>
        <SecTitle accent>{t("publico.estatisticas_jogadores")}</SecTitle>
      </div>
      <div style={{ overflowX:"auto" }}>
        <table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
          <thead><tr style={{ background:C.surf2 }}>
            {COLS.map(c => (
              <th key={c.key} scope="col" aria-sort={sortKey===c.key?(asc?"ascending":"descending"):undefined}
                style={{ padding:0, textAlign:c.align||"left", background:C.surf2 }}>
                <button type="button" title={c.key==="cartoes_amarelos"?t("jogos.col_amarelo_title"):c.key==="cartoes_vermelhos"?t("jogos.col_vermelho_title"):undefined}
                  aria-label={t("publico.ordenar_por", { coluna: c.key==="cartoes_amarelos"?t("jogos.col_amarelo_title"):c.key==="cartoes_vermelhos"?t("jogos.col_vermelho_title"):c.label })}
                  onClick={()=>{if(sortKey===c.key)setAsc(!asc);else{setSortKey(c.key);setAsc(false);}}}
                  style={{ display:"block", width:"100%", padding:"12px 14px", background:"none", border:"none", textAlign:c.align||"left", fontSize:12, fontFamily:"inherit", textTransform:"uppercase", letterSpacing:"0.08em", color:sortKey===c.key?C.cream:C.dim, fontWeight:700, cursor:"pointer", userSelect:"none", whiteSpace:"nowrap" }}>
                  {c.label} {sortKey===c.key?<span aria-hidden="true" style={{ color:C.gold }}>{asc?"↑":"↓"}</span>:""}
                </button>
              </th>
            ))}
          </tr></thead>
          <tbody>
            {sorted.map((j,i) => (
              <tr key={i} style={{ background:i%2===0?C.surface:C.bg }}
                onMouseEnter={e=>e.currentTarget.style.background=C.surf2}
                onMouseLeave={e=>e.currentTarget.style.background=i%2===0?C.surface:C.bg}>
                {COLS.map(c => <td key={c.key} data-label={c.label} className={c.key==="jogador"?"td-titulo":undefined} style={{ padding:"12px 14px", textAlign:c.align||"left", ...(c.style||{}) }}>{c.key==="posicao" ? (nomePosicaoExibicao(t, j[c.key]) || "—") : (j[c.key]??"—")}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ padding:"12px 24px", borderTop:`1px solid ${C.border}`, fontSize:13, color:C.dim }}>
        {t("publico.legenda_stats")}
      </div>
    </Card>
  );
}

// ── GOLS ──────────────────────────────────────────────────────
export function Gols({ temporada }) {
  const { t } = useIdioma();
  const [filtroPartida, setFiltroPartida] = useState("todos");
  const { data: gols, loading, error: eGols, reload: rGols } = useQuery(() => sb(`vw_gols_partida?id_temporada=eq.${temporada.id_temporada}&select=id_gol,periodo,minuto,gol_contra,penalti,id_partida,data_partida,id_temporada,em_casa,adversario,jogador,camisa,id_time,assistente&order=data_partida.desc,periodo.asc,minuto.asc`), [temporada.id_temporada]);
  const { data: partidas, loading: lPart, error: ePart, reload: rPart } = useQuery(
    () => sb(`partida?id_temporada=eq.${temporada.id_temporada}&select=id_partida,data,adversario(nome)&or=(cancelada.eq.N,cancelada.is.null)&gols_marcados=not.is.null&order=data.asc`),
    [temporada.id_temporada]
  );
  // Modo simples: gol em participacao.gols (tabela gol vazia) também entra.
  const { data: partsSimples, loading: lSimples, error: eSimples, reload: rSimples } = useQuery(
    () => sb(`participacao?select=id_partida,id_jogador,gols,assistencias,gols_contra,camisa,jogador(nome,apelido,camisa),partida!inner(id_temporada)&partida.id_temporada=eq.${temporada.id_temporada}&or=(gols.gt.0,gols_contra.gt.0)`),
    [temporada.id_temporada]
  );
  // Md8: as 3 consultas mandam no total -- esperar todas e erro
  // local com retry (antes: tabela vazia/"0 gols" em silencio).
  if (loading || lPart || lSimples) return <Spinner />;
  if (eGols || ePart || eSimples)
    return <AvisoSecundario onRetry={() => { rGols(); rPart(); rSimples(); }} />;
  // vw_gols_partida inclui gol de partida CANCELADA: só partidas válidas
  // (não canceladas e já jogadas) — lista e contagem, simples incluído.
  const golsValidos = montarGolsPublico(gols, partsSimples, partidas);
  const lista = filtroPartida==="todos"?golsValidos:golsValidos.filter(g=>g.id_partida===Number(filtroPartida));
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ display:"flex", gap:10, alignItems:"center", flexWrap:"wrap" }}>
        <span style={{ fontSize:13, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em" }}>{t("publico.filtrar")}</span>
        <select value={filtroPartida} aria-label={t("publico.filtrar")} onChange={e=>setFiltroPartida(e.target.value)} style={{ background:C.surf2, color:C.cream, border:`1px solid ${C.border}`, borderRadius:8, padding:"6px 14px", fontFamily:"inherit", fontSize:13 }}>
          <option value="todos">{t("publico.todos_jogos",{n:golsValidos.reduce((a,g)=>a+(g.qtd||1),0)})}</option>
          {(partidas||[]).map(p => {
            const qtd = golsValidos.filter(g=>g.id_partida===p.id_partida).reduce((a,g)=>a+(g.qtd||1),0);
            return <option key={p.id_partida} value={p.id_partida}>{fmtData(p.data)} — {p.adversario?.nome || t("publico.adversario_nao_informado")} ({t(qtd!==1?"publico.gol_plur":"publico.gol_sing",{n:qtd})})</option>;
          })}
        </select>
      </div>
      <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ overflowX:"auto" }}>
          <table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {[t("publico.data"),t("publico.adversario"),t("publico.jogador"),t("publico.periodo"),t("publico.minuto"),t("publico.penalti"),t("publico.gol_contra"),t("publico.assistente")].map(h => <th scope="col" key={h} style={{ padding:"12px 14px", textAlign:"left", fontSize:12, textTransform:"uppercase", letterSpacing:"0.08em", color:C.dim, fontWeight:700, whiteSpace:"nowrap" }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {lista.map((g,i) => (
                <tr key={i} style={{ background:i%2===0?C.surface:C.bg }}
                  onMouseEnter={e=>e.currentTarget.style.background=C.surf2}
                  onMouseLeave={e=>e.currentTarget.style.background=i%2===0?C.surface:C.bg}>
                  <td data-label={t("publico.data")} style={{ padding:"12px 14px", color:C.dim, fontSize:13, whiteSpace:"nowrap" }}>{fmtData(g.data_partida)}</td>
                  <td data-label={t("publico.adversario")} style={{ padding:"12px 14px", fontWeight:700 }}>{g.adversario}</td>
                  <td className="td-titulo" style={{ padding:"12px 14px" }}>
                    <span style={{ color:C.gold, fontWeight:700 }}>⚽ {g.ehAdversario ? t("jogos.gol_contra_favor") : g.jogador}{g.qtd>1 ? ` ×${g.qtd}` : ""}</span>
                    {g.gol_contra==="S" && <span style={{ marginLeft:6 }}><Badge label="GC" cor={C.loss}/></span>}
                    {g.penalti==="S" && <span style={{ marginLeft:6 }}><Badge label="P" cor={C.draw}/></span>}
                  </td>
                  <td data-label={t("publico.periodo")} style={{ padding:"12px 14px", textAlign:"center" }}>{g.periodo ? `${g.periodo}°` : "—"}</td>
                  <td data-label={t("publico.minuto")} style={{ padding:"12px 14px", textAlign:"center", fontWeight:700 }}>{g.minuto ? `${g.minuto}'` : "—"}</td>
                  <td data-label={t("publico.penalti")} style={{ padding:"12px 14px", textAlign:"center" }}>{g.penalti==="S"?<Badge label={t("comum.sim")} cor={C.draw}/>:<span style={{color:C.dim,fontSize:13}}>{t("comum.nao")}</span>}</td>
                  <td data-label={t("publico.gol_contra")} style={{ padding:"12px 14px", textAlign:"center" }}>{g.gol_contra==="S"?<Badge label={t("comum.sim")} cor={C.loss}/>:<span style={{color:C.dim,fontSize:13}}>{t("comum.nao")}</span>}</td>
                  <td data-label={t("publico.assistente")} style={{ padding:"12px 14px", color:g.assistente?C.win:C.dim }}>{g.assistente?`🅰️ ${g.assistente}`:g.assistencias>0?t("publico.assist_n",{n:g.assistencias}):"—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ padding:"10px 16px", borderTop:`1px solid ${C.border}`, fontSize:13, color:C.dim }}>{t(lista.length!==1?"publico.gols_exibidos_plur":"publico.gols_exibidos_sing",{n:lista.length})}</div>
      </Card>
    </div>
  );
}

// ── APP PRINCIPAL ─────────────────────────────────────────────
const TABS = [
  { id:"visao", chave:"publico.tab_visao", icon:"📊" },
  { id:"calendario", chave:"publico.tab_calendario",  icon:"📅" },
  { id:"elenco", chave:"publico.tab_elenco",      icon:"👕" },
  { id:"estatisticas", chave:"publico.tab_estatisticas",icon:"📈" },
  { id:"gols", chave:"publico.tab_gols",        icon:"⚽" },
];

function TimeApp({ time, onVoltar }) {
  const { t } = useIdioma();
  // v1.101 (T-2): aba na URL (?aba=calendario) compartilhavel e com
  // (replace: Voltar segue indo ao diretorio).
  const [tab, setTab] = useState(() => {
    try { return abaPublicaValida(new URLSearchParams(window.location.search).get("aba")); } catch (e) { return 0; }
  });
  function irAba(i) {
    if (i === tab) return;
    setTab(i);
    try { aplicarHistorico("replace", urlComParams(window.location.href, { aba: i === 0 ? null : ABAS_PUBLICAS[i] })); } catch (e) { /* best-effort */ }
  }
  useEffect(() => {
    const onPop = () => {
      try { setTab(abaPublicaValida(new URLSearchParams(window.location.search).get("aba"))); } catch (e) { /* mantem */ }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [toast, setToast] = useState("");
  const toastTimer = useRef(null);
  const mostrarToast = (msg) => { setToast(msg); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(""), 3500); };
  // v1.115 (B-T10): ?aba=xyz nao cai na visao geral em silencio.
  useEffect(() => {
    try {
      const aba = new URLSearchParams(window.location.search).get("aba");
      if (parametroInvalido(aba, ABAS_PUBLICAS)) mostrarToast(t("comum.parametro_invalido"));
    } catch (e) { /* sem URL */ }
    // eslint-disable-next-line
  }, []);
  // v1.126 (telas M7): erro nas temporadas nao e mais spinner eterno
  // sem explicacao local — a tela avisa e oferece tentar de novo aqui
  // mesmo (alem do banner global). Temporada publica nenhuma tambem
  // ganha estado proprio em vez de girar para sempre.
  const { data: temporadas, error: erroTemporadas, reload: reloadTemporadas } = useQuery(
    () => sb(`temporada?id_time=eq.${time.id_time}&select=id_temporada,nome,id_time,data_inicio,data_fim,escudo_url,uniforme_1_url,uniforme_2_url,uniforme_3_url,tecnico,presidente,vice_presidente,marca_jogos,resp_redes_sociais,resp_eventos,publico&publico=eq.true&order=data_inicio.desc`),
    [time.id_time]
  );
  const [temporadaSel, setTemporadaSel] = useState(null);
  const [manual, setManual] = useState(null); // {idTime,idTemporada} escolhido à mão
  useEffect(() => {
    const lista = temporadas || [];
    if (!lista.length) { if (temporadaSel) setTemporadaSel(null); return; }
    const escolhida = manual && manual.idTime === time.id_time
      ? lista.find(tp => tp.id_temporada === manual.idTemporada) : null;
    setTemporadaSel(escolhida || temporadaPadrao(lista)); // sem manual: ATUAL
    // eslint-disable-next-line
  }, [temporadas, manual, time.id_time]);

  const avisoTemporadas = (texto, comRetry) => (
    <div style={{ textAlign:"center", padding:"48px 16px", color:C.dim }}>
      <div role="alert" style={{ fontSize:16, fontWeight:700, color:C.cream, marginBottom:8 }}>{texto}</div>
      {comRetry && (
        <button type="button" onClick={() => reloadTemporadas && reloadTemporadas()}
          style={{ background:C.gold, border:"none", borderRadius:8, color:"#0B3D2E", fontFamily:"inherit", fontWeight:800, fontSize:13, padding:"10px 20px", cursor:"pointer" }}>
          {t("shell.tentar_de_novo")}
        </button>
      )}
    </div>
  );
  const screens = temporadaSel ? [
    <VisaoGeral   key="vg"    temporada={temporadaSel}/>,
    <Calendario   key="cal"   temporada={temporadaSel}/>,
    <Elenco       key="el"    time={time} temporada={temporadaSel}/>,
    <Estatisticas key="st"    time={time} temporada={temporadaSel}/>,
    <Gols         key="gols"  temporada={temporadaSel}/>,
  ] : erroTemporadas && !temporadas
    ? [avisoTemporadas(t("publico.erro_carregar_temporadas"), true)]
    : temporadas && temporadas.length === 0
      ? [avisoTemporadas(t("publico.sem_temporada_publica"), false)]
      : [<Spinner key="s"/>];

  return (
    <div style={{ minHeight:"100dvh", background:C.bg, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif", color:C.cream, paddingBottom:70 }}>

      {/* Header compacto */}
      <header className="ndc-header-time" style={{ background:"#091F15", borderBottom:`3px solid ${C.gold}`, padding:"0 12px", display:"flex", alignItems:"center", gap:10, minHeight:56, flexWrap:"wrap", position:"sticky", top:0, zIndex:100, boxShadow:"0 4px 24px #00000066" }}>
        <button onClick={onVoltar} aria-label={t("comum.voltar")} style={{ background:"none", border:"none", cursor:"pointer", padding:"4px 8px 4px 0", color:C.dim, fontSize:24, lineHeight:1, flexShrink:0, minWidth:44, minHeight:44 }}>‹</button>
        <img src="/logo.webp" alt="Nerd do Campo" style={{ width:30, height:30, borderRadius:"50%", objectFit:"cover", flexShrink:0 }}/>
        {(temporadaSel?.escudo_url || time.escudo_url) && <img loading="lazy" decoding="async" src={temporadaSel?.escudo_url || time.escudo_url} alt={time.nome} style={{ width:30, height:30, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}`, flexShrink:0 }}/>}
        <div className="ndc-header-time-nome" style={{ flex:1, minWidth:0 }}>
          <h1 style={{ fontSize:13, fontWeight:800, textTransform:"uppercase", color:C.cream, lineHeight:1.1, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", margin:0 }}>{time.nome}</h1>
        </div>
        <button onClick={async()=>{ const url=`${window.location.origin}/?time=${time.id_time}${tab>0?`&aba=${ABAS_PUBLICAS[tab]}`:""}`; try{ if(navigator.share){ await navigator.share({title:time.nome,text:t("publico.compartilhar_texto",{nome:time.nome}),url}); mostrarToast(t("publico.compartilhado")); } else { await navigator.clipboard.writeText(url); mostrarToast(t("publico.link_copiado")); } }catch(e){ if(e?.name!=="AbortError") mostrarToast(t("publico.compartilhar_erro")); } }}
          style={{flexShrink:0,background:"none",border:`1px solid ${C.gold}`,borderRadius:8,color:C.gold,fontFamily:"inherit",fontWeight:700,fontSize:12,padding:"6px 10px",cursor:"pointer"}}>{t("publico.compartilhar")}</button>
        {(temporadas||[]).length > 0 && (
          <select aria-label={t("comum.selecionar_temporada")}
            value={temporadaSel?.id_temporada || ""}
            onChange={e => { const tp = (temporadas||[]).find(x => String(x.id_temporada) === e.target.value); if (tp) { setManual({ idTime: time.id_time, idTemporada: tp.id_temporada }); setTemporadaSel(tp); } }}
            className="ndc-header-time-temporada" style={{ flexShrink:1, minWidth:0, maxWidth:170, background:C.gold, color:"#0B3D2E", border:`1px solid ${C.gold}`,
              borderRadius:8, padding:"6px 10px", fontFamily:"inherit", fontWeight:800, fontSize:13,
              cursor:"pointer", textTransform:"uppercase" }}>
            {(temporadas||[]).map(tp => (
              <option key={tp.id_temporada} value={tp.id_temporada}>{tp.nome}</option>
            ))}
          </select>
        )}
      </header>

      {/* Conteúdo */}
      <main id="conteudo" style={{ maxWidth:1200, margin:"0 auto", padding:"12px 10px 20px" }}>
        <BotaoContatoAdmin time={time} mostrarToast={mostrarToast}/>
        {screens[tab]}
        {/* Assinatura */}
        <div style={{ textAlign:"center", padding:"24px 12px 8px", marginTop:16, borderTop:`1px solid ${C.border}` }}>
          <div style={{ fontSize:12, color:C.gold, letterSpacing:"0.08em" }}>
            ⚽ Designed by Caxpa Augsten
          </div>
        </div>
      </main>

      {toast && <div role="status" aria-live="polite" style={{ position:"fixed", left:"50%", transform:"translateX(-50%)", bottom:84, zIndex:200, background:C.surface, border:`1px solid ${C.gold}`, color:C.cream, borderRadius:10, padding:"11px 18px", fontSize:13, fontWeight:700, boxShadow:"0 8px 28px #00000088", maxWidth:"92vw", textAlign:"center" }}>{toast}</div>}
      {/* Menu inferior fixo */}
      <nav aria-label={t("header.menu_principal")} style={{ position:"fixed", bottom:0, left:0, right:0, background:"#091F15", borderTop:`2px solid ${C.gold}`, display:"flex", zIndex:100, boxShadow:"0 -4px 20px #00000066", paddingBottom:"env(safe-area-inset-bottom)" }}>
        {TABS.map((aba,i) => (
          <button key={aba.chave} onClick={()=>irAba(i)} aria-current={tab===i ? "page" : undefined} style={{
            flex:1, background:"transparent",
            color: tab===i ? C.gold : C.dim,
            border:"none", padding:"8px 4px 10px",
            fontFamily:"inherit", fontWeight:700, fontSize:12,
            cursor:"pointer", textTransform:"uppercase",
            letterSpacing:"0.04em", display:"flex",
            flexDirection:"column", alignItems:"center", gap:3,
            borderTop: tab===i ? `2px solid ${C.gold}` : "2px solid transparent",
            marginTop:-2,
          }}>
            <span aria-hidden="true" style={{ fontSize:20 }}>{aba.icon}</span>
            <span>{t(aba.chave)}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}


// ══════════════════════════════════════════════════════════════
// MODAL DE SOLICITAÇÃO DE CADASTRO
// ══════════════════════════════════════════════════════════════
const UFS_BR = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

// Bloco de avaliações/depoimentos — exibe as aprovadas (média + 3 recentes + ver todas).
// Só aparece com 3+ aprovadas. Escudo em tempo real via join com time.
export function BlocoAvaliacoes() { // export p/ teste renderizado v1.128
  const { t } = useIdioma();
  const { data: avals, error: erroAvals, reload: reloadAvals } = useQuery(
    () => sb(`avaliacao_publica?select=id,nota,texto,publicar_identidade,nome_exibicao,nome_time,escudo_url,criado_em&order=criado_em.desc,id.desc`),
    []
  );
  const [verTodas, setVerTodas] = useState(false);

  const lista = avals || [];
  // v1.90: erro de leitura nao some em silencio (bloco ausente mentia).
  if (erroAvals && lista.length < 3) return (
    <div role="alert" style={{ maxWidth:760, margin:"0 auto 40px", textAlign:"center", color:C.dim, fontSize:13 }}>
      {t("aval.erro_carregar")}{" "}
      <button onClick={() => reloadAvals && reloadAvals()} style={{ background:"none", border:"none", color:C.gold, fontFamily:"inherit", fontWeight:800, cursor:"pointer", textDecoration:"underline" }}>{t("shell.tentar_de_novo")}</button>
    </div>
  );
  if (lista.length < 3) return null; // esconde até ter 3 aprovadas

  // v1.128 (Md2): media numerica separada da formatada -- Math.round
  // sobre "4,5" (pt/es) virava NaN e as estrelas sumiam.
  const mediaNum = lista.reduce((s, a) => s + a.nota, 0) / lista.length;
  const media = new Intl.NumberFormat(localeNerd(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(mediaNum);
  const mostrar = verTodas ? lista.slice(0, 30) : lista.slice(0, 3);
  const estrelas = (n) => "★".repeat(n) + "☆".repeat(5 - n);

  function tempoRelativo(iso) {
    const d = new Date(iso), agora = new Date();
    const dias = Math.floor((agora - d) / 86400000);
    if (dias === 0) return t("aval.hoje");
    if (dias === 1) return t("aval.ha_1_dia");
    if (dias < 30) return t("aval.ha_dias", { n: dias });
    return d.toLocaleDateString(localeNerd(), { month: "short", year: "numeric" });
  }

  return (
    <div style={{ maxWidth:760, margin:"0 auto 40px", background:`linear-gradient(135deg, ${C.surface}, ${C.surf2})`, border:`1px solid ${C.border}`, borderRadius:16, padding:"32px 24px" }}>
      <h2 style={{ fontSize:22, fontWeight:800, color:C.cream, textAlign:"center", margin:"0 0 20px" }}>{t("aval.titulo")} 💬</h2>
      {/* resumo média */}
      <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:16, marginBottom:24, paddingBottom:20, borderBottom:`1px solid ${C.border}` }}>
        <div style={{ fontSize:56, fontWeight:900, color:C.gold, lineHeight:1 }}>{media}</div>
        <div>
          <div role="img" aria-label={t("avaliar.nota_aria", { n: Math.round(mediaNum) })} style={{ fontSize:26, color:C.gold, letterSpacing:2 }}>{estrelas(Math.min(5, Math.max(0, Math.round(mediaNum))))}</div>
          <div style={{ fontSize:14, color:C.dim, marginTop:3 }}>{lista.length} {t("aval.count")}</div>
        </div>
      </div>
      {/* depoimentos */}
      {mostrar.map(av => {
        const escudo = av.escudo_url;
        return (
          <div key={av.id} style={{ background:C.bg, border:`1px solid ${C.border}`, borderRadius:12, padding:"16px 18px", marginBottom:12 }}>
            <div role="img" aria-label={t("avaliar.nota_aria", { n: av.nota })} style={{ fontSize:16, color:C.gold, letterSpacing:1, marginBottom:9 }}>{estrelas(av.nota)}</div>
            <div style={{ fontSize:14, color:C.cream, lineHeight:1.55, marginBottom:12 }}>"{av.texto}"</div>
            <div style={{ display:"flex", alignItems:"center", gap:11 }}>
              {av.publicar_identidade && escudo
                ? <img loading="lazy" decoding="async" src={escudo} alt="" style={{ width:40, height:40, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}`, flexShrink:0 }} onError={e=>{e.currentTarget.style.display="none";}}/>
                : <div style={{ width:40, height:40, borderRadius:"50%", background:C.surf2, border:`2px solid ${C.dim}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, fontWeight:900, color:C.cream, flexShrink:0 }}>{av.publicar_identidade ? (av.nome_time?.[0]||"?").toUpperCase() : "?"}</div>}
              <div style={{ flex:1 }}>
                <div style={{ fontSize:14, fontWeight:800, color:C.cream }}>{av.publicar_identidade ? (av.nome_exibicao || t("aval.gestor")) : t("aval.gestor_amador")}</div>
                <div style={{ fontSize:13, color:C.dim }}>{av.publicar_identidade ? (av.nome_time || "") : t("aval.identidade_oculta")}</div>
              </div>
              <div style={{ fontSize:13, color:C.dim, whiteSpace:"nowrap" }}>{tempoRelativo(av.criado_em)}</div>
            </div>
          </div>
        );
      })}
      {lista.length > 3 && !verTodas && (
        <div style={{ textAlign:"center", marginTop:8 }}>
          <button onClick={() => setVerTodas(true)}
            style={{ background:"none", border:`1px solid ${C.gold}`, color:C.gold, borderRadius:10, fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"12px 28px", cursor:"pointer" }}>
            {t("aval.ver_todas")} {lista.length} {t("aval.count")}
          </button>
        </div>
      )}
    </div>
  );
}

export function ModalSolicitacao({ onClose }) { // export p/ teste renderizado v1.123
  const { t } = useIdioma();
  const [form, setForm] = useState({
    nome_time:"", id_tipo_time:"", id_subtipo:"", cidade:"", id_cidade:"",
    nome_responsavel:"", email_responsavel:"", telefone:"", senha:"", hp:"",
  });
  const [uf, setUf] = useState(""); // v1.54: sem estado pré-selecionado
  const [buscaCidade, setBuscaCidade] = useState("");
  const [modoJogo, setModoJogo] = useState(null); // null | "enfrenta" | "entre_si" — define como o time joga
  const [step, setStep]     = useState(1); // 1=dados, 2=confirmação
  const [saving, setSaving] = useState(false);
  const [enviado, setEnviado] = useState(false);        // fallback: solicitação pendente (fluxo antigo)
  const [entrando, setEntrando] = useState(false);       // autocadastro ok: criando sessão e redirecionando
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const tsAbertura = useState(() => Date.now())[0];      // anti-bot: tempo mínimo de preenchimento
  const [erro, setErro]     = useState("");
  // v1.123 (auditoria v1.121 telas M-T5): erro aponta o campo
  // (aria-invalid/describedby + foco), passo novo recebe o foco no
  // titulo e Enter avanca/envia pelo <form> de cada passo.
  const [campoErro, setCampoErro] = useState("");
  const refTituloPasso = useRef(null);
  const montouRef = useRef(false);
  useEffect(() => {
    if (!montouRef.current) { montouRef.current = true; return; }
    refTituloPasso.current?.focus();
  }, [step]);
  const refModal = useRef(null);
  const tituloModalId = useId();
  // v1.77: fechar com formulário preenchido pede confirmação; salvando/
  // entrando não fecha. Escape idem.
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);
  const sujo = Object.values(form).some(v => String(v || "").trim() !== "") || !!modoJogo || !!uf;
  const tentarFechar = () => {
    if (saving || entrando) return;
    if (sujo && !enviado) { setConfirmarDescarte(true); return; }
    onClose();
  };
  useModalAcessivel(refModal, entrando ? null : tentarFechar);
  const { data: tipos } = useQuery(() => sb(`tipo_time?select=id_tipo_time,descricao,status,numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos,eh_turma_fechada&status=eq.Ativo&order=descricao.asc`));
  const { data: _posPorTipo } = useQuery(() => sb(`posicao?select=id_tipo_time,nome,data_fim`));
  const _qtdPosPorTipo = {};
  (_posPorTipo||[]).forEach(p => { if (p.id_tipo_time && !p.data_fim && nomePosicaoLimpo(p.nome) === String(p.nome||'').trim()) _qtdPosPorTipo[p.id_tipo_time] = (_qtdPosPorTipo[p.id_tipo_time]||0) + 1; });
  const tiposUnicos = tiposSemDuplicar(tipos, _qtdPosPorTipo);
  // Cidades da UF selecionada (dropdown encadeado)
  const { data: cidadesUf } = useQuery(() => uf ? sb(`cidade?estado=eq.${uf}&select=id_cidade,nome,estado&order=nome.asc`) : Promise.resolve([]), [uf]);

  function set(k, v) { setForm(f => ({ ...f, [k]: v })); if (erro) { setErro(""); setCampoErro(""); } } // corrigiu o campo: erro de validação some na hora
  function falhar(msg, campo) {
    setErro(msg); setCampoErro(campo || "");
    if (campo) requestAnimationFrame(() => document.getElementById(campo)?.focus());
    return msg;
  }
  const semAcentoCad = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  // Cidade digitada sem selecionar nao some mais em silencio: nome
  // exato (sem acento/caixa) seleciona sozinho; texto sem selecao
  // bloqueia com aviso e foco no campo. Apagar o texto = sem cidade.
  function resolverCidadeDigitada() {
    if (form.id_cidade || !buscaCidade.trim()) return true;
    const exata = (cidadesUf || []).filter(c => semAcentoCad(c.nome) === semAcentoCad(buscaCidade));
    if (exata.length === 1) {
      setForm(f => ({ ...f, id_cidade: String(exata[0].id_cidade) }));
      setBuscaCidade(exata[0].nome);
      return true;
    }
    falhar(t("cadastro.erro.cidade_selecione"), "cad-cidade");
    return false;
  }
  function avancar() {
    if (!form.nome_time.trim()) return falhar(t("cadastro.erro.nome_time"), "cad-nome-time");
    if (!modoJogo) return falhar(t("cadastro.erro.modo_jogo"), "");
    if (!form.id_tipo_time) return falhar(t("cadastro.erro.modalidade"), "cad-modalidade");
    const tipoSel = (tipos||[]).find(tp => String(tp.id_tipo_time) === String(form.id_tipo_time));
    if (tipoSel?.eh_turma_fechada && !form.id_subtipo) return falhar(t("cadastro.erro.modalidade_turma"), "cad-subtipo");
    if (!resolverCidadeDigitada()) return "";
    setErro(""); setCampoErro(""); setStep(2);
    return "";
  }

  function validar() {
    if (!form.nome_time.trim())          return [t("cadastro.erro.nome_time"), "cad-nome-time"];
    if (!form.nome_responsavel.trim())   return [t("cadastro.erro.nome_resp"), "cad-nome-resp"];
    if (!form.email_responsavel.trim())  return [t("cadastro.erro.email_obrig"), "cad-email"];
    if (!/\S+@\S+\.\S+/.test(form.email_responsavel)) return [t("cadastro.erro.email_invalido"), "cad-email"];
    if (form.telefone && form.telefone.replace(/\D/g, "").length < 10) return [t("cadastro.erro.telefone"), "cad-telefone"];
    if (!senhaAceitavel(form.senha)) return [t("cadastro.erro.senha"), "cad-senha"];
    if (!modoJogo) return [t("cadastro.erro.modo_jogo"), ""];
    if (!form.id_tipo_time) return [t("cadastro.erro.modalidade"), "cad-modalidade"];
    const tipoSel = (tipos||[]).find(tp => String(tp.id_tipo_time) === String(form.id_tipo_time));
    if (tipoSel?.eh_turma_fechada && !form.id_subtipo) return [t("cadastro.erro.modalidade_turma"), "cad-subtipo"];
    if (buscaCidade.trim() && !form.id_cidade) return [t("cadastro.erro.cidade_selecione"), "cad-cidade"];
    return ["", ""];
  }

  async function enviar() {
    const [err, campo] = validar();
    if (err) { falhar(err, campo); if (campo === "cad-cidade" || campo === "cad-nome-time" || campo === "cad-modalidade" || campo === "cad-subtipo") setStep(1); return; }
    setSaving(true); setErro("");
    try {
      const cidadeSel = (cidadesUf || []).find(c => String(c.id_cidade) === String(form.id_cidade));
      const cidadeTexto = cidadeSel ? `${cidadeSel.nome} - ${cidadeSel.estado}` : null;
      const email = form.email_responsavel.trim().toLowerCase();
      // Autocadastro: a Edge Function valida e cria conta + time + permissões de uma vez.
      const { data, status: statusCadastro } = await fetchComTimeoutECorpo(`${SUPABASE_URL}/functions/v1/criar-time-self`, {
        method:"POST",
        headers:{ apikey:SUPABASE_KEY, Authorization:`Bearer ${SUPABASE_KEY}`, "Content-Type":"application/json" },
        body: JSON.stringify({
          nome_time:        form.nome_time.trim(),
          id_tipo_time:     form.id_tipo_time ? Number(form.id_tipo_time) : null,
          id_subtipo:       form.id_subtipo ? Number(form.id_subtipo) : null,
          data_fundacao:    null, // v1.123 M-T5: campo morto removido do formulario
          cidade:           cidadeTexto,
          id_cidade:        form.id_cidade ? Number(form.id_cidade) : null,
          nome_responsavel: form.nome_responsavel.trim(),
          email,
          telefone:         form.telefone.replace(/\D/g, "") || null,
          senha:            form.senha,
          hp:               form.hp,          // honeypot (humano não preenche)
          t0:               tsAbertura,       // anti-bot: tempo mínimo de preenchimento
        }),
      }, async (res) => ({ data: await res.json().catch(() => ({})), status: res.status })); // v1.108 corpo com teto
      if (data.success && !data.fallback) {
        // Time criado! Faz o login automático e entra no painel.
        setEntrando(true);
        try {
          const tk = await fetchComTimeoutECorpo(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method:"POST", headers:{ apikey:SUPABASE_KEY, "Content-Type":"application/json" },
            body: JSON.stringify({ email, password: form.senha }),
          }, async (r) => r.json());
          if (tk.access_token) {
            sessionStorage.setItem("ndc_token", tk.access_token);
            if (tk.refresh_token) sessionStorage.setItem("ndc_refresh", tk.refresh_token);
          } else {
            // Sem sessão nova, não carregar a antiga (ex.: demo) pro /admin:
            // a pessoa cairia na vitrine achando que criou o time.
            sessionStorage.removeItem("ndc_token");
            sessionStorage.removeItem("ndc_refresh");
          }
        } catch {
          sessionStorage.removeItem("ndc_token");
          sessionStorage.removeItem("ndc_refresh");
        }
        setTimeout(() => { window.location.href = "/admin"; }, 1600);
      } else if (data.success && data.fallback) {
        // Fluxo antigo assumiu (limite/kill-switch): solicitação registrada como pendente.
        setEnviado(true);
      } else {
        throw new Error(t(chaveErroAuth(data.error, statusCadastro))); // v1.89 erro da Edge nunca cru na tela
      }
    } catch(e) { setErro(ehErroRede(e) ? t(chaveErroAuth(e.message, 0)) : e.message); }
    finally { setSaving(false); }
  }

  if (entrando) return (
    <div style={{ position:"fixed", inset:0, background:"#00000099", zIndex:1000, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }}>
      <div ref={refModal} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={tituloModalId} style={{ background:C.surface, borderRadius:16, padding:40, maxWidth:400, width:"100%", textAlign:"center", border:`1px solid ${C.gold}66`, outline:"none" }}>
        <div style={{ fontSize:56, marginBottom:16 }}>🎉</div>
        <h2 id={tituloModalId} style={{ fontSize:20, fontWeight:800, color:C.cream, margin:"0 0 12px" }}>{t("cadastro.entrando.titulo")}</h2>
        <div style={{ fontSize:13, color:C.dim, lineHeight:1.6 }}>
          {t("cadastro.entrando.texto1")} <b style={{color:C.gold}}>{t("cadastro.entrando.texto2")}</b><br/>
          {t("cadastro.entrando.texto3")}
        </div>
      </div>
    </div>
  );

  if (enviado) return (
    <div style={{ position:"fixed", inset:0, background:"#00000099", zIndex:1000, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }}>
      <div ref={refModal} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={tituloModalId} style={{ background:C.surface, borderRadius:16, padding:40, maxWidth:400, width:"100%", textAlign:"center", border:`1px solid ${C.border}`, outline:"none" }}>
        <div style={{ fontSize:56, marginBottom:16 }}>✅</div>
        <h2 id={tituloModalId} style={{ fontSize:20, fontWeight:800, color:C.cream, margin:"0 0 12px" }}>{t("cadastro.enviado.titulo")}</h2>
        <div style={{ fontSize:13, color:C.dim, lineHeight:1.7, marginBottom:20 }}>
          {t("cadastro.enviado.texto1")} <b style={{ color:C.cream }}>{form.nome_time}</b>.
          {" "}{t("cadastro.enviado.texto2")} <b style={{ color:C.gold }}>{form.email_responsavel}</b>.
        </div>
        <div style={{ fontSize:13, color:C.cream, lineHeight:1.6, marginBottom:24, background:C.loss+"18", border:`1px solid ${C.loss}66`, borderRadius:10, padding:"14px 16px", textAlign:"left" }}>
          <b style={{ color:C.loss, fontSize:13 }}>{t("cadastro.enviado.spam_titulo")}</b><br/>
          {t("cadastro.enviado.spam_texto1")}<br/><br/>
          {t("cadastro.enviado.spam_texto2")}
        </div>
        <button onClick={onClose}
          style={{ background:C.gold, color:"#0B3D2E", border:"none", borderRadius:10, padding:"12px 32px", fontFamily:"inherit", fontWeight:800, fontSize:14, cursor:"pointer", textTransform:"uppercase" }}>
          {t("cadastro.fechar")}
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ position:"fixed", inset:0, background:"#00000099", zIndex:1000, display:"flex", alignItems:"center", justifyContent:"center", padding:16, overflowY:"auto" }}>
      <div ref={refModal} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={tituloModalId} style={{ background:C.surface, borderRadius:16, padding:28, maxWidth:520, width:"100%", border:`1px solid ${C.border}`, margin:"auto", outline:"none" }}>
        {/* Header */}
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:20 }}>
          <div>
            <h2 id={tituloModalId} style={{ fontSize:18, fontWeight:800, color:C.cream, textTransform:"uppercase", letterSpacing:"0.06em", margin:0 }}>{t("cadastro.titulo")}</h2>
            <div style={{ fontSize:13, color:C.dim, marginTop:2 }}>{t("cadastro.passo", { n: step })}</div>
          </div>
          <button onClick={tentarFechar} aria-disabled={saving || undefined} aria-busy={saving || undefined} aria-label={t("comum.fechar")}
            style={{ background:"none", border:"none", color:C.dim, cursor:"pointer", fontSize:22, lineHeight:1, minWidth:44, minHeight:44 }}>✕</button>
        </div>

        {/* Progress */}
        <div style={{ display:"flex", gap:6, marginBottom:24 }}>
          {[1,2].map(s => (
            <div key={s} style={{ flex:1, height:4, borderRadius:2,
              background: step >= s ? C.gold : C.surf2, transition:"background 0.3s" }}/>
          ))}
        </div>

        {confirmarDescarte && (
          <div role="alert" style={{ background:"#E5393522", border:"1px solid #E5393555", borderRadius:8, padding:"12px 16px", marginBottom:16 }}>
            <div style={{ color:"#FF9E94", fontWeight:700, marginBottom:10 }}>⚠️ {t("comum.descartar_alteracoes")}</div>
            <div style={{ display:"flex", gap:10, justifyContent:"flex-end", flexWrap:"wrap" }}>
              <button onClick={() => setConfirmarDescarte(false)} style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, padding:"9px 18px", color:C.cream, fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>{t("comum.continuar_editando")}</button>
              <button onClick={() => { setConfirmarDescarte(false); onClose(); }} style={{ background:C.lossBg || "#C62828", border:"none", borderRadius:8, padding:"9px 18px", color:"#fff", fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>{t("comum.descartar")}</button>
            </div>
          </div>
        )}

        {step === 1 && (
          <form onSubmit={e => { e.preventDefault(); avancar(); }} noValidate style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div ref={refTituloPasso} tabIndex={-1} style={{ fontSize:12, color:C.gold, textTransform:"uppercase", fontWeight:700, letterSpacing:"0.08em", borderLeft:`3px solid ${C.gold}`, paddingLeft:8 }}>{t("cadastro.passo1.titulo")}</div>

            <div>
              <label htmlFor="cad-nome-time" style={{ display:"block", fontSize:12, color:C.dim, marginBottom:4 }}>{t("cadastro.nome_time")}</label>
              <input id="cad-nome-time" aria-required="true" aria-invalid={campoErro === "cad-nome-time" || undefined} aria-describedby={campoErro === "cad-nome-time" ? "cad-erro" : undefined} value={form.nome_time} onChange={e => set("nome_time", e.target.value)}
                placeholder={t("cadastro.nome_time_ph")}
                style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px", boxSizing:"border-box" }}/>
            </div>

            {/* Passo 1: como o time joga — traduz tipo vs turma fechada numa pergunta simples */}
            <div>
              <div style={{ fontSize:12, color:C.dim, marginBottom:6 }}>{t("cadastro.como_joga")}</div>
              <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8 }}>
                {(() => {
                  const tipoTurma = (tipos||[]).find(tp => tp.eh_turma_fechada);
                  const opcoes = [
                    { id:"enfrenta", titulo:t("cadastro.enfrenta_tit"), desc:t("cadastro.enfrenta_desc"), emoji:"🆚" },
                    { id:"entre_si", titulo:t("cadastro.entre_si_tit"), desc:t("cadastro.entre_si_desc"), emoji:"🤝" },
                  ];
                  return opcoes.map(op => {
                    const ativo = modoJogo === op.id;
                    const desabilitado = op.id === "entre_si" && !tipoTurma;
                    return (
                      <button key={op.id} type="button" aria-disabled={desabilitado || undefined} aria-pressed={ativo}
                        onClick={() => {
                          if (desabilitado) return; // v1.131 (telas M7)
                          setErro("");
                          setModoJogo(op.id);
                          if (op.id === "entre_si") { set("id_tipo_time", String(tipoTurma.id_tipo_time)); set("id_subtipo", ""); }
                          else { set("id_tipo_time", ""); set("id_subtipo", ""); }
                        }}
                        style={{
                          textAlign:"left", background: ativo ? C.gold : C.surf2,
                          color: ativo ? "#0B3D2E" : (desabilitado ? C.border : C.cream),
                          border:`1px solid ${ativo ? C.gold : C.border}`, borderRadius:10, padding:"12px 14px",
                          fontFamily:"inherit", cursor: desabilitado ? "not-allowed" : "pointer", opacity: desabilitado ? 0.5 : 1,
                        }}>
                        <div style={{ fontSize:20, marginBottom:4 }}>{op.emoji}</div>
                        <div style={{ fontSize:13.5, fontWeight:800, marginBottom:2 }}>{op.titulo}</div>
                        <div style={{ fontSize:12, color: ativo ? "#0B3D2E" : C.dim, lineHeight:1.3 }}>{op.desc}</div>
                      </button>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Passo 2a: enfrenta outros → escolhe o tipo (sem turma fechada na lista) */}
            {modoJogo === "enfrenta" && (
              <div>
                <div style={{ fontSize:12, color:C.dim, marginBottom:4 }}>{t("cadastro.modalidade")}</div>
                <select id="cad-modalidade" aria-invalid={campoErro === "cad-modalidade" || undefined} aria-describedby={campoErro === "cad-modalidade" ? "cad-erro" : undefined} value={form.id_tipo_time} aria-label={t("cadastro.modalidade")} onChange={e => { set("id_tipo_time", e.target.value); set("id_subtipo", ""); }}
                  style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px" }}>
                  <option value="">{t("cadastro.selecione")}</option>
                  {tiposUnicos.filter(tp => !tp.eh_turma_fechada).map(tp => <option key={tp.id_tipo_time} value={tp.id_tipo_time}>{tp.descricao}</option>)}
                </select>
              </div>
            )}

            {/* Passo 2b: joga entre si → escolhe só a modalidade (subtipo) */}
            {modoJogo === "entre_si" && (
              <div>
                <div style={{ fontSize:12, color:C.dim, marginBottom:4 }}>{t("cadastro.modalidade_turma")}</div>
                <select id="cad-subtipo" aria-invalid={campoErro === "cad-subtipo" || undefined} aria-describedby={campoErro === "cad-subtipo" ? "cad-erro" : undefined} value={form.id_subtipo||""} aria-label={t("cadastro.modalidade_turma")} onChange={e => set("id_subtipo", e.target.value)}
                  style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px" }}>
                  <option value="">{t("cadastro.selecione_modalidade")}</option>
                  {tiposUnicos.filter(tp => !tp.eh_turma_fechada).map(tp => <option key={tp.id_tipo_time} value={tp.id_tipo_time}>{tp.descricao}</option>)}
                </select>
                <div style={{ fontSize:12, color:C.dim, marginTop:4 }}>{t("cadastro.modalidade_turma_ex")}</div>
              </div>
            )}

            <div style={{ display:"grid", gridTemplateColumns:"110px 1fr", gap:12 }}>
              <div>
                <div style={{ fontSize:12, color:C.dim, marginBottom:4 }}>{t("cadastro.estado")}</div>
                <select value={uf} onChange={e => { setErro(""); setUf(e.target.value); set("id_cidade", ""); setBuscaCidade(""); }}
                  aria-label={t("cadastro.estado")}
                  style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px", boxSizing:"border-box" }}>
                  <option value="">{t("cadastro.selecione_estado")}</option>
                  {UFS_BR.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div>
                <div style={{ fontSize:12, color:C.dim, marginBottom:4 }}>{t("cadastro.cidade_opcional")}</div>
                <input id="cad-cidade" aria-invalid={campoErro === "cad-cidade" || undefined} aria-describedby={campoErro === "cad-cidade" ? "cad-erro" : undefined} value={buscaCidade} disabled={!uf}
                  onChange={e => { setBuscaCidade(e.target.value); set("id_cidade", ""); }}
                  placeholder={!uf ? t("cadastro.cidade_escolha_estado") : cidadesUf === null ? t("cadastro.carregando") : t("cadastro.cidade_buscar_ph")}
                  aria-label={t("cadastro.cidade")}
                  style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px", boxSizing:"border-box", opacity: uf ? 1 : 0.55 }}/>
                {uf && buscaCidade.trim() && !form.id_cidade && (
                  <div style={{ display:"flex", flexDirection:"column", gap:4, marginTop:6, maxHeight:180, overflowY:"auto" }}>
                    {(cidadesUf || [])
                      .filter(c => c.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
                        .includes(buscaCidade.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()))
                      .slice(0, 8)
                      .map(c => (
                        <button key={c.id_cidade} type="button"
                          onClick={() => { set("id_cidade", String(c.id_cidade)); setBuscaCidade(c.nome); }}
                          style={{ textAlign:"left", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8,
                            color:C.cream, fontFamily:"inherit", fontSize:13, padding:"9px 12px", cursor:"pointer" }}>
                          📍 {c.nome} - {c.estado}
                        </button>
                      ))}
                    {(cidadesUf || []).length > 0 && !(cidadesUf || []).some(c => c.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(buscaCidade.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim())) && (
                      <div style={{ fontSize:13, color:C.dim, padding:"4px 2px" }}>{t("cadastro.cidade_nenhuma")}</div>
                    )}
                  </div>
                )}
              </div>
            </div>


            {erro && <div id="cad-erro" role="alert" style={{ background:C.loss+"22", border:`1px solid ${C.loss}44`, borderRadius:8, padding:"10px 14px", fontSize:13, color:C.loss }}>{erro}</div>}
            <button type="submit"
              style={{ background: C.gold,
                color: "#0B3D2E",
                border:"none", borderRadius:10, padding:"13px", fontFamily:"inherit",
                fontWeight:800, fontSize:14, cursor: "pointer",
                textTransform:"uppercase", marginTop:4 }}>
              {t("cadastro.proximo")}
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={e => { e.preventDefault(); if (!saving) enviar(); }} noValidate style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div ref={refTituloPasso} tabIndex={-1} style={{ fontSize:12, color:C.gold, textTransform:"uppercase", fontWeight:700, letterSpacing:"0.08em", borderLeft:`3px solid ${C.gold}`, paddingLeft:8 }}>{t("cadastro.passo2.titulo")}</div>

            <div>
              <label htmlFor="cad-nome-resp" style={{ display:"block", fontSize:12, color:C.dim, marginBottom:4 }}>{t("cadastro.nome_resp")}</label>
              <input id="cad-nome-resp" aria-required="true" aria-invalid={campoErro === "cad-nome-resp" || undefined} aria-describedby={campoErro === "cad-nome-resp" ? "cad-erro" : undefined} value={form.nome_responsavel} onChange={e => set("nome_responsavel", e.target.value)}
                placeholder={t("cadastro.nome_resp_ph")} autoComplete="name"
                style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px", boxSizing:"border-box" }}/>
            </div>

            <div>
              <label htmlFor="cad-email" style={{ display:"block", fontSize:12, color:C.dim, marginBottom:4 }}>{t("cadastro.email")}</label>
              <input id="cad-email" aria-required="true" aria-invalid={campoErro === "cad-email" || undefined} aria-describedby={campoErro === "cad-email" ? "cad-erro" : undefined} type="email" value={form.email_responsavel} onChange={e => set("email_responsavel", e.target.value)}
                placeholder={t("comum.email_ph")} autoComplete="email" inputMode="email"
                style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px", boxSizing:"border-box" }}/>
              <div style={{ fontSize:12, color:C.dim, marginTop:4 }}>{t("cadastro.email_acesso")}</div>
            </div>

            <div>
              <label htmlFor="cad-telefone" style={{ display:"block", fontSize:12, color:C.dim, marginBottom:4 }}>{t("cadastro.telefone_opcional")}</label>
              <input id="cad-telefone" aria-invalid={campoErro === "cad-telefone" || undefined} aria-describedby={campoErro === "cad-telefone" ? "cad-erro" : undefined} value={form.telefone} onChange={e => set("telefone", e.target.value.replace(/\D/g, ""))}
                inputMode="numeric" maxLength={13}
                placeholder={t("cadastro.telefone_ph")} autoComplete="tel"
                style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 12px", boxSizing:"border-box" }}/>
              <div style={{ fontSize:12, color:C.dim, marginTop:4 }}>{t("cadastro.telefone_justificativa")}</div>
            </div>

            <div>
              <label htmlFor="cad-senha" style={{ display:"block", fontSize:12, color:C.dim, marginBottom:4 }}>{t("cadastro.senha_titulo")} <span style={{ color:C.gold }}>{t("cadastro.senha_aviso")}</span></label>
              <div style={{ position:"relative" }}>
                <input id="cad-senha" aria-required="true" aria-invalid={campoErro === "cad-senha" || undefined} aria-describedby={campoErro === "cad-senha" ? "cad-erro" : undefined} type={mostrarSenha ? "text" : "password"} value={form.senha} onChange={e => set("senha", e.target.value)}
                  placeholder={t("cadastro.senha_ph")} autoComplete="new-password"
                  style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"10px 40px 10px 12px", boxSizing:"border-box" }}/>
                <button type="button" onClick={() => setMostrarSenha(v => !v)}
                  aria-label={mostrarSenha ? t("login.ocultar_senha") : t("login.mostrar_senha")} title={mostrarSenha ? t("login.ocultar_senha") : t("login.mostrar_senha")}
                  style={{ position:"absolute", right:8, top:"50%", transform:"translateY(-50%)", background:"none", border:"none", cursor:"pointer", fontSize:17, padding:4, lineHeight:1 }}>
                  {mostrarSenha ? "🧤" : "⚽"}
                </button>
              </div>
            </div>

            {/* honeypot anti-bot: invisível para humanos; bots preenchem e são barrados */}
            <input value={form.hp} onChange={e => set("hp", e.target.value)} name="website" tabIndex={-1} autoComplete="off"
              aria-hidden="true" style={{ position:"absolute", left:-9999, top:-9999, height:1, width:1, opacity:0 }}/>

            {/* Resumo */}
            <div style={{ background:C.surf2, borderRadius:10, padding:14, border:`1px solid ${C.border}` }}>
              <div style={{ fontSize:12, color:C.gold, fontWeight:700, marginBottom:8 }}>{t("cadastro.resumo")}</div>
              <div style={{ fontSize:13, color:C.dim, lineHeight:1.8 }}>
                <b style={{ color:C.cream }}>{t("cadastro.resumo_time")}</b> {form.nome_time}<br/>
                {form.id_cidade && (() => { const c = (cidadesUf||[]).find(x => String(x.id_cidade) === String(form.id_cidade)); return c ? <><b style={{ color:C.cream }}>{t("cadastro.resumo_cidade")}</b> {c.nome} - {c.estado}<br/></> : null; })()}
                {form.id_tipo_time && (() => {
                  const tipoSel = (tipos||[]).find(tp=>String(tp.id_tipo_time)===String(form.id_tipo_time));
                  if (!tipoSel) return null;
                  // v1.123 M-T5: turma fechada resume a MODALIDADE
                  // escolhida (subtipo), nao o nome generico da turma.
                  const sub = tipoSel.eh_turma_fechada
                    ? (tipos||[]).find(tp=>String(tp.id_tipo_time)===String(form.id_subtipo)) : null;
                  return <><b style={{ color:C.cream }}>{t("cadastro.resumo_tipo")}</b> {sub ? `${sub.descricao} — ${t("cadastro.entre_si_tit")}` : tipoSel.descricao}<br/></>;
                })()}
              </div>
            </div>

            {erro && <div id="cad-erro" role="alert" style={{ background:C.loss+"22", border:`1px solid ${C.loss}44`, borderRadius:8, padding:"10px 14px", fontSize:13, color:C.loss }}>{erro}</div>}

            <div style={{ display:"flex", gap:10 }}>
              <button type="button" onClick={() => { setErro(""); setCampoErro(""); setStep(1); }}
                style={{ flex:1, background:C.surf2, color:C.dim, border:`1px solid ${C.border}`,
                  borderRadius:10, padding:"13px", fontFamily:"inherit", fontWeight:700,
                  fontSize:13, cursor:"pointer", textTransform:"uppercase" }}>
                {t("cadastro.voltar")}
              </button>
              <button type="submit" aria-disabled={saving || undefined} aria-busy={saving || undefined}
                style={{ flex:2, background: saving ? C.surf2 : C.gold,
                  color: saving ? C.dim : "#0B3D2E", border:"none",
                  borderRadius:10, padding:"13px", fontFamily:"inherit",
                  fontWeight:800, fontSize:14, cursor: saving ? "not-allowed" : "pointer",
                  textTransform:"uppercase" }}>
                {saving ? t("cadastro.criando") : t("cadastro.criar_agora")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <IdiomaProvider>
      <AppConteudo/>
    </IdiomaProvider>
  );
}

function AppConteudo() {
  const [timeSel, setTimeSel] = useState(null);
  const [deepLink, setDeepLink] = useState(() => {
    try { return new URLSearchParams(window.location.search).get("time") ? "carregando" : null; } catch(e) { return null; }
  });
  // v1.101 (T-2): selecionar time empilha no historico (Voltar volta
  // ao diretorio, nao sai do site); cache p/ Avancar reabrir sem rede.
  const timesCacheRef = useRef({});
  const empurrouTimeRef = useRef(false);
  function buscarTimePublico(id) {
    sb(`time?id_time=eq.${encodeURIComponent(id)}&publico=eq.true&interno=eq.false&status=neq.Inativo&select=id_time,nome,escudo_url,id_campo,data_fundacao,numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos,data_fim,tecnico,presidente,vice_presidente,marca_jogos,resp_redes_sociais,resp_eventos,publico,id_tipo_time,id_cidade_sede,status,interno,destaque,id_subtipo,raio_busca_km,modo_gol&limit=1`)
      .then(r=>{ if(r?.[0]) { timesCacheRef.current[r[0].id_time] = r[0]; setTimeSel(r[0]); setDeepLink(null); } else { setTimeSel(null); setDeepLink("nao-encontrado"); } })
      .catch(()=>setDeepLink("erro-rede")); // v1.86: rede != não encontrado
  }
  function selecionarTime(tm) {
    if (tm?.id_time) timesCacheRef.current[tm.id_time] = tm;
    setTimeSel(tm); setDeepLink(null);
    try { empurrouTimeRef.current = aplicarHistorico("push", urlComParams(window.location.href, { time: tm?.id_time, aba: null, cadastro: null })); } catch (e) { empurrouTimeRef.current = false; }
  }
  function voltarDiretorio() {
    if (empurrouTimeRef.current) { empurrouTimeRef.current = false; window.history.back(); return; }
    setTimeSel(null);
    try { aplicarHistorico("replace", urlComParams(window.location.href, { time: null, aba: null })); } catch (e) { /* best-effort */ }
  }
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("time");
    if (id && !timeSel) buscarTimePublico(id);
    const onPop = () => {
      empurrouTimeRef.current = false;
      const pid = new URLSearchParams(window.location.search).get("time");
      if (!pid) { setTimeSel(null); setDeepLink(null); return; }
      const emCache = timesCacheRef.current[pid];
      if (emCache) { setTimeSel(emCache); setDeepLink(null); }
      else { setDeepLink("carregando"); buscarTimePublico(pid); }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line
  }, []);
  useEffect(() => {
    document.title = timeSel ? `${timeSel.nome} — Nerd do Campo` : traduzirSalvo("publico.titulo_site");
    // Preserva ?cadastro=1: sem isso o replaceState apagava o parâmetro
    // antes do SeletorTimes montar (loadManut) e o CTA do /conheca caía
    // na home sem abrir o cadastro.
    const querCadastro = !timeSel && new URLSearchParams(window.location.search).get("cadastro") === "1";
    const idDeep = !timeSel && deepLink ? new URLSearchParams(window.location.search).get("time") : null;
    // v1.101: replace so normaliza (preserva ?aba=); quem empilha e
    // selecionarTime/irAba. URL identica nao escreve (dedup).
    if (timeSel) aplicarHistorico("replace", urlComParams(window.location.href, { time: timeSel.id_time, cadastro: null }));
    else if (idDeep) aplicarHistorico("replace", urlComParams(window.location.href, { time: idDeep }));
    else if (querCadastro) aplicarHistorico("replace", urlComParams(window.location.href, { cadastro: 1, time: null, aba: null }));
    else aplicarHistorico("replace", urlComParams(window.location.href, { time: null, aba: null }));
  }, [timeSel, deepLink]);
  const { data: manut, loading: loadManut, error: erroManut } = useQuery(() =>
    sb(`config_sistema?chave=eq.sistema_manutencao&select=valor&limit=1`)
  );

  if (loadManut || deepLink === "carregando") return <div style={{minHeight:"100dvh",background:C.bg,color:C.cream,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"inherit"}}>{traduzirSalvo("shell.carregando")}</div>;
  // v1.115 (auditoria v1.112 telas B-T6): erro na consulta auxiliar de
  // manutencao nao trava mais a vitrine inteira -- home renderiza
  // (manutencao desconhecida = desligada) e o banner global de erro
  // de leitura avisa. Manutencao CONFIRMADA segue bloqueando abaixo.
  void erroManut;
  if (["true","1"].includes(String(manut?.[0]?.valor ?? "").trim().toLowerCase())) return <TelaManutencao/>;

  return (<>
      <AvisoErroLeitura/>
      <IndicadorAtualizando rotulo={traduzirSalvo("comum.atualizando")}/>
      {(deepLink === "nao-encontrado" || deepLink === "erro-rede") && !timeSel && (
        <div role="alert" style={{background:"#3a2a12",color:"#F0E8D0",padding:"12px 16px",textAlign:"center",fontSize:14,fontFamily:"inherit"}}>
          {traduzirSalvo(deepLink === "erro-rede" ? "shell.erro_vinculo" : "publico.time_nao_encontrado")}{" "}
          <button onClick={() => setDeepLink(null)} style={{background:"none",border:"none",color:"#E8A020",fontWeight:800,cursor:"pointer",fontFamily:"inherit",textDecoration:"underline"}}>OK</button>
        </div>
      )}
      <style>{`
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
        /* v1.129 (telas Md3): cabecalhos publicos em 320px/zoom 200%
           quebram em linhas em vez de estourar cortados pelo
           overflow-x:clip; filtro de raio empilha. */
        @media(max-width:720px){
          .ndc-header-home{padding:8px 12px !important; gap:8px 10px !important;}
          .ndc-header-home-acoes{margin-left:0 !important; width:100%; justify-content:space-between;}
          .ndc-header-time{padding:6px 10px !important; gap:6px 8px !important;}
          .ndc-header-time-nome{flex:1 1 180px !important;}
          .ndc-header-time-temporada{flex:1 1 170px; max-width:none !important;}
        }
        @media(max-width:480px){
          .ndc-raio-grid{grid-template-columns:1fr 1fr !important;}
          .ndc-raio-grid > *{min-width:0; width:100%; box-sizing:border-box;}
          .ndc-raio-grid > select:nth-child(2){grid-column:1 / -1; order:3;}
        }
      `}</style>
      {timeSel ? <TimeApp key={timeSel.id_time} time={timeSel} onVoltar={voltarDiretorio} /> : <SeletorTimes onSelect={selecionarTime} />}
    </>);
}

// ── Tela de Manutenção ────────────────────────────────────────
function TelaManutencao() {
  const { t } = useIdioma();
  return (
    <div style={{ minHeight:"100dvh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", padding:24, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif" }}>
      <div style={{ textAlign:"center", maxWidth:420 }}>
        <div style={{ fontSize:64, marginBottom:20 }}>🔧</div>
        <div style={{ fontSize:26, fontWeight:800, color:C.cream, marginBottom:14, textTransform:"uppercase", letterSpacing:"0.06em" }}>
          {t("manut.titulo")}
        </div>
        <div style={{ fontSize:15, color:C.dim, lineHeight:1.7 }}>
          {t("manut.texto")}
        </div>
        <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginTop:24 }}>
          nerddocampo.com.br
        </div>
      </div>
    </div>
  );
}
