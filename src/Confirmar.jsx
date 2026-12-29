import { SUPABASE_URL, SUPABASE_KEY } from "./supabaseConfig";
import React, { useState, useEffect, useRef } from "react";
import { fetchComTimeoutECorpo, criarErroBanco } from "./regras";
import { IdiomaProvider, useIdioma, SeletorIdioma, localeAtual, traduzirSalvo } from "./i18n";
import { confirmacaoVencida } from "./regras";



const C = {
  bg: "#0B3D2E", surface: "#103D2A", surf2: "#14422E",
  border: "#1F5C3E", borderCampo: "#4A9A6B", gold: "#E8A020", cream: "#F0E8D0",
  dim: "#A8C3B2", win: "#81C784", loss: "#FF9E94",
};

async function rpc(fn, body) {
  // v1.108: teto cobre a leitura do corpo (cabecalho entregue e
  // corpo pendurado nao prende a tela em carregando/enviando).
  let pacote;
  try {
    pacote = await fetchComTimeoutECorpo(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, async (res) => ({ ok: res.ok, status: res.status, txt: await res.text() }));
  } catch (e) { throw criarErroBanco(String(e?.message || e), 0, traduzirSalvo); } // v1.92 rede nunca cru
  if (!pacote.ok) throw criarErroBanco(pacote.txt, pacote.status, traduzirSalvo);
  return pacote.txt ? JSON.parse(pacote.txt) : null;
}

const STATUS_CFG = {
  vou:     { chave: "confirmar.vou",     cor: C.win,  emoji: "✅" },
  talvez:  { chave: "confirmar.talvez",  cor: C.gold, emoji: "🤔" },
  nao_vou: { chave: "confirmar.nao_vou", cor: C.loss, emoji: "❌" },
};

export function ehLinkConfirmacao() {
  return window.location.pathname === "/confirmar" || window.location.pathname === "/confirmar/"; // v1.114 rota exata (M-T5)
}

export default function Confirmar() {
  return <IdiomaProvider><ConfirmarInner /></IdiomaProvider>;
}
function ConfirmarInner() {
  const { t, idioma } = useIdioma();
  const [dados, setDados] = useState(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const [erroRede, setErroRede] = useState(false); // v1.90 rede != link morto
  const [escolhido, setEscolhido] = useState(null); // {id_jogador} ou {convidado:true}
  const [nomeConvidado, setNomeConvidado] = useState("");
  const [status, setStatus] = useState("");
  const [obs, setObs] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [okMsg, setOkMsg] = useState("");
  const tituloPasso1Ref = useRef(null);
  const okRef = useRef(null); // v1.129 Md8: foco na confirmacao
  const tituloPasso2Ref = useRef(null);
  const focoPendenteRef = useRef(false);
  // v1.116 (B-T4): troca de passo move o foco ao titulo do passo novo
  // (escolher nome, voltar, sucesso que volta ao passo 1 apos recarregar).
  useEffect(() => {
    if (!focoPendenteRef.current || loading) return;
    const alvo = okMsg && !escolhido ? okRef.current
      : escolhido ? tituloPasso2Ref.current : tituloPasso1Ref.current;
    if (alvo) { alvo.focus(); focoPendenteRef.current = false; }
  }, [escolhido, okMsg, loading]);

  const token = new URLSearchParams(window.location.search).get("t") || "";

  async function carregar(silencioso = false) {
    // Md8: reload pos-sucesso nao troca a tela por "carregando"
    // (escondia a mensagem de sucesso) nem apaga o okMsg.
    if (!silencioso) setLoading(true);
    setErro(""); setErroRede(false);
    try {
      if (!token) { setErro(t("confirmar.link_invalido")); setLoading(false); return; }
      const r = await rpc("confirmacao_dados", { p_token: token });
      if (r?.erro) { setErro(r.erro === "link_expirado" ? t("confirmar.link_expirou") : t("confirmar.link_invalido_expirado")); }
      else setDados(r);
    } catch (e) { setErroRede(true); setErro(t("confirmar.erro_carregar")); }
    finally { setLoading(false); }
  }
  useEffect(() => { carregar(); /* eslint-disable-next-line */ }, []);

  const confirmacoesPorJogador = {};
  (dados?.confirmacoes || []).forEach(c => { if (c.id_jogador) confirmacoesPorJogador[c.id_jogador] = c; });

  const enviandoRef = useRef(false); // v1.129 Md5: reentrada
  async function enviar() {
    if (enviandoRef.current) return;
    if (!status) { setErro(t("confirmar.escolha_status")); return; }
    enviandoRef.current = true;
    setEnviando(true); setErro(""); setOkMsg("");
    try {
      const body = {
        p_token: token,
        p_id_jogador: escolhido?.convidado ? null : escolhido?.id_jogador,
        p_nome_convidado: escolhido?.convidado ? nomeConvidado : null,
        p_status: status,
        p_observacao: obs || null,
      };
      const r = await rpc("confirmacao_responder", body);
      if (r?.erro) {
        const msgs = { link_expirado: t("confirmar.link_expirou"), link_invalido: t("confirmar.link_invalido"), nome_convidado_obrigatorio: t("confirmar.nome_convidado_obrig"), jogador_invalido: t("confirmar.jogador_invalido"), status_invalido: t("confirmar.resposta_invalida"), limite_convidados: t("confirmar.limite_convidados"), muitas_respostas: t("confirmar.muitas_respostas") };
        setErro(msgs[r.erro] || t("confirmar.erro_registrar"));
      } else {
        focoPendenteRef.current = true;
        setOkMsg(t("confirmar.registrada"));
        setEscolhido(null); setNomeConvidado(""); setStatus(""); setObs("");
        carregar(true);
      }
    } catch (e) { setErro(t("confirmar.falha_enviar")); }
    finally { enviandoRef.current = false; setEnviando(false); }
  }

  const wrap = { minHeight:"100dvh", background:C.bg, color:C.cream, fontFamily:"-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif", padding:"24px 16px" };
  const card = { maxWidth:560, margin:"0 auto", background:C.surface, border:`1px solid ${C.border}`, borderRadius:14, padding:"22px 20px" };

  if (loading) return <main id="conteudo" style={wrap}><div style={{ display:"flex", justifyContent:"center", marginBottom:10 }}><SeletorIdioma C={C} /></div><div style={card} role="status" aria-live="polite">{t("comum.carregando")}</div></main>;
  if (erro && !dados) return <main id="conteudo" style={wrap}><div style={{ display:"flex", justifyContent:"center", marginBottom:10 }}><SeletorIdioma C={C} /></div><div style={{ ...card, textAlign:"center" }}><div style={{ fontSize:34, marginBottom:10 }}>{erroRede ? "📡" : "🔗"}</div><div role="alert" style={{ color:C.loss, fontWeight:700 }}>{erro}</div><p style={{ color:C.dim, fontSize:14, lineHeight:1.6 }}>{erroRede ? t("link.erro_rede_orientacao") : t("link.orientacao")}</p><div style={{ display:"flex", gap:10, justifyContent:"center", flexWrap:"wrap" }}>{erroRede && <button onClick={carregar} style={{ background:C.gold, color:"#0B3D2E", border:"none", borderRadius:8, padding:"11px 20px", fontWeight:800, fontFamily:"inherit", cursor:"pointer" }}>{t("shell.tentar_de_novo")}</button>}<a href="/conheca" style={{ background:erroRede ? "none" : C.gold, color:erroRede ? C.gold : "#0B3D2E", border:erroRede ? `1px solid ${C.gold}` : "none", borderRadius:8, padding:"11px 20px", fontWeight:800, textDecoration:"none" }}>{t("link.conhecer")}</a><a href="/" style={{ border:`1px solid ${C.gold}`, color:C.gold, borderRadius:8, padding:"11px 20px", fontWeight:800, textDecoration:"none" }}>{t("link.ir_inicio")}</a></div></div></main>;

  const expirado = dados?.expirado || confirmacaoVencida(dados?.info?.quando);
  const jogadores = (dados?.jogadores || []).filter(j => !j.data_fim); // inativo fora da confirmação
  const info = dados?.info || {};
  const TIPO_LABEL = { encontro: t("confirmar.tipo_encontro"), partida: t("confirmar.tipo_partida"), evento: t("confirmar.tipo_evento") };
  const tipoLabel = TIPO_LABEL[dados?.tipo] || t("confirmar.tipo_padrao");
  function fmtQuando(q) {
    if (!q) return null;
    try {
      // Hora da parede: componentes literais, ignorando sufixo de fuso.
      // "quando" pode vir sem fuso ("2026-12-20T14:00:00") ou com Z/offset;
      // new Date() no formato sem fuso interpreta como hora local e
      // formatar em UTC somaria +3h. Literal = 14:00 digitado, sempre.
      const m = String(q).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
      if (!m) return null;
      const d = new Date(Date.UTC(+m[1], +m[2]-1, +m[3], +(m[4]||0), +(m[5]||0)));
      const data = d.toLocaleDateString(localeAtual(idioma), { weekday: "long", day: "2-digit", month: "long", timeZone:"UTC" });
      const temHora = m[4] !== undefined; // v1.119: 00:00 e hora valida
      const hora = temHora ? d.toLocaleTimeString(localeAtual(idioma), { hour:"2-digit", minute:"2-digit", timeZone:"UTC" }) : null;
      return hora ? t("confirmar.as_hora", { data, hora }) : data;
    } catch { return null; }
  }
  const quandoFmt = fmtQuando(info.quando);
  const tituloFmt = (() => {
    const titulo = String(info.titulo || "").trim();
    const partida = titulo.match(/^Partida\s+vs\.?\s+(.+)$/i);
    return partida ? t("confirmar.partida_vs", { nome: partida[1] }) : titulo;
  })();
  const localFmt = (() => {
    const local = String(info.local || "").trim();
    const casa = local.match(/^Em casa(?:\s*([·\-—:])\s*(.+))?$/i);
    if (casa) return casa[2] ? `${t("confirmar.em_casa")} ${casa[1]} ${casa[2]}` : t("confirmar.em_casa");
    const fora = local.match(/^Fora de casa(?:\s*([·\-—:])\s*(.+))?$/i);
    if (fora) return fora[2] ? `${t("confirmar.fora_de_casa")} ${fora[1]} ${fora[2]}` : t("confirmar.fora_de_casa");
    return local;
  })();

  return (
    <main id="conteudo" style={wrap}>
      <div style={card}>
        <div style={{ textAlign:"center", marginBottom:18 }}>
          <img src="/logo.webp" alt="" aria-hidden="true" style={{ width:88, height:88, borderRadius:"50%", objectFit:"cover", border:`3px solid ${C.gold}`, boxShadow:"0 6px 24px rgba(0,0,0,0.45)", background:C.surface }} onError={e => { e.target.style.display="none"; }} />
          <div style={{ display:"flex", justifyContent:"center", marginTop:10 }}><SeletorIdioma C={C} /></div>
          <h1 style={{ fontSize:20, margin:"10px 0 4px" }}>{t("confirmar.titulo")}</h1>
          <div style={{ fontSize:13, color:C.dim }}>{t("confirmar.subtitulo")}</div>
        </div>

        {/* Informações do que se está confirmando */}
        <div style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:10, padding:"14px 16px", marginBottom:18 }}>
          <div style={{ display:"inline-block", fontSize:12, fontWeight:800, color:"#0B3D2E", background:C.gold, borderRadius:6, padding:"2px 10px", textTransform:"uppercase", letterSpacing:"0.04em", marginBottom:8 }}>{tipoLabel}</div>
          {tituloFmt && <div style={{ fontSize:17, fontWeight:800, color:C.cream, marginBottom:2 }}>{tituloFmt}</div>}
          {info.nome_time && <div style={{ fontSize:13, color:C.dim, marginBottom:8 }}>{info.nome_time}</div>}
          <div style={{ display:"flex", flexDirection:"column", gap:4, fontSize:13.5 }}>
            {quandoFmt && <div style={{ color:C.cream, textTransform:"capitalize" }}>🗓️ {quandoFmt}</div>}
            {localFmt && <div style={{ color:C.cream }}>📍 {localFmt}</div>}
            {info.descricao && <div style={{ color:C.dim, fontStyle:"italic", marginTop:2 }}>{/^em casa$/i.test(String(info.descricao).trim()) ? t("confirmar.em_casa") : /^fora( de casa)?$/i.test(String(info.descricao).trim()) ? t("confirmar.fora_de_casa") : info.descricao}</div>}
          </div>
        </div>

        {expirado && <div role="status" style={{ background:C.gold+"22", border:`1px solid ${C.gold}`, color:C.gold, borderRadius:8, padding:"10px 12px", fontSize:13, marginBottom:14, textAlign:"center" }}>{t("confirmar.expirado")}</div>}
        {okMsg && <div ref={okRef} tabIndex={-1} role="status" aria-live="polite" style={{ background:C.win+"22", border:`1px solid ${C.win}`, color:C.win, borderRadius:8, padding:"10px 12px", fontSize:13, marginBottom:14, textAlign:"center" }}>{okMsg}</div>}
        {erro && dados && <div role="alert" style={{ background:C.loss+"18", border:`1px solid ${C.loss}`, color:"#ff8a87", borderRadius:8, padding:"10px 12px", fontSize:13, marginBottom:14 }}>{erro}</div>}

        {/* Passo 1: escolher quem é */}
        {!escolhido && !expirado && (
          <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
            <div ref={tituloPasso1Ref} tabIndex={-1} style={{ fontSize:15, fontWeight:700 }}>{t("confirmar.quem_e_voce")}</div>
            {jogadores.length === 0 && (
              <div role="status" style={{ color:C.dim, fontSize:14, lineHeight:1.6 }}>{t("confirmar.sem_jogadores")}</div>
            )}
            {jogadores.map(j => {
              const conf = confirmacoesPorJogador[j.id_jogador];
              return (
                <button key={j.id_jogador} onClick={() => { focoPendenteRef.current = true; setEscolhido({ id_jogador:j.id_jogador }); setStatus(conf?.status||""); setObs(conf?.observacao||""); }}
                  style={{ display:"flex", alignItems:"center", gap:10, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:10, padding:"12px 14px", color:C.cream, fontSize:15, fontFamily:"inherit", cursor:"pointer", textAlign:"left" }}>
                  <span style={{ fontWeight:700, flex:1 }}>{j.apelido || j.nome}</span>
                  {conf && <span style={{ fontSize:13, color:STATUS_CFG[conf.status]?.cor }}>{STATUS_CFG[conf.status]?.emoji} {STATUS_CFG[conf.status] ? t(STATUS_CFG[conf.status].chave) : ""}</span>}
                </button>
              );
            })}
            <button onClick={() => { focoPendenteRef.current = true; setEscolhido({ convidado:true }); setStatus(""); setObs(""); }}
              style={{ background:"transparent", border:`1px dashed ${C.gold}`, borderRadius:10, padding:"12px 14px", color:C.gold, fontSize:14, fontFamily:"inherit", cursor:"pointer", fontWeight:700 }}>
              {t("confirmar.sou_convidado")}
            </button>
          </div>
        )}

        {/* Passo 2: responder */}
        {escolhido && !expirado && (
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div ref={tituloPasso2Ref} tabIndex={-1} style={{ fontSize:15, fontWeight:700 }}>
              {escolhido.convidado ? t("confirmar.convidado") : (jogadores.find(j => j.id_jogador===escolhido.id_jogador)?.apelido || jogadores.find(j => j.id_jogador===escolhido.id_jogador)?.nome)}
            </div>
            {escolhido.convidado && (
              <input value={nomeConvidado} onChange={e => setNomeConvidado(e.target.value)} placeholder={t("confirmar.seu_nome")} aria-label={t("confirmar.seu_nome")} autoComplete="name"
                style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontSize:15, padding:"11px 13px", fontFamily:"inherit" }} />
            )}
            <div style={{ display:"flex", gap:8 }}>
              {Object.entries(STATUS_CFG).map(([k,cfg]) => (
                <button key={k} type="button" aria-pressed={status===k} onClick={() => setStatus(k)}
                  style={{ flex:1, background: status===k ? cfg.cor : C.surf2, color: status===k ? "#0B1A0F" : C.cream, border:`1px solid ${status===k?cfg.cor:C.border}`, borderRadius:10, padding:"12px 8px", fontFamily:"inherit", fontWeight:800, fontSize:14, cursor:"pointer" }}>
                  {cfg.emoji}<br/>{t(cfg.chave)}
                </button>
              ))}
            </div>
            <input value={obs} onChange={e => setObs(e.target.value)} placeholder={t("confirmar.obs_ph")} aria-label={t("confirmar.obs_ph")}
              style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream, fontSize:14, padding:"11px 13px", fontFamily:"inherit" }} />
            <div style={{ display:"flex", gap:8 }}>
              <button onClick={() => { focoPendenteRef.current = true; setEscolhido(null); setErro(""); }} style={{ flex:1, background:C.surf2, color:C.cream, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px", fontFamily:"inherit", fontWeight:700, cursor:"pointer" }}>{t("confirmar.voltar")}</button>
              <button type="button" onClick={enviar} aria-disabled={enviando || undefined} aria-busy={enviando || undefined} style={{ flex:2, background:C.gold, color:"#0B3D2E", border:"none", borderRadius:10, padding:"12px", fontFamily:"inherit", fontWeight:800, cursor:"pointer" }}>{enviando ? t("confirmar.enviando") : t("confirmar.confirmar")}</button>
            </div>
          </div>
        )}

        {/* Lista pública de quem vai */}
        {(dados?.confirmacoes||[]).length > 0 && (
          <div style={{ marginTop:22, borderTop:`1px solid ${C.border}`, paddingTop:16 }}>
            <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, marginBottom:10 }}>{t("confirmar.quem_respondeu")}</div>
            {["vou","talvez","nao_vou"].map(st => {
              const grupo = (dados.confirmacoes||[]).filter(c => c.status===st);
              if (grupo.length===0) return null;
              return (
                <div key={st} style={{ marginBottom:10 }}>
                  <div style={{ fontSize:13, color:STATUS_CFG[st].cor, fontWeight:700, marginBottom:4 }}>{STATUS_CFG[st].emoji} {t(STATUS_CFG[st].chave)} ({grupo.length})</div>
                  <div style={{ fontSize:13, color:C.cream, lineHeight:1.6 }}>
                    {grupo.map((c,i) => {
                      const nome = c.id_jogador ? (jogadores.find(j=>j.id_jogador===c.id_jogador)?.apelido || jogadores.find(j=>j.id_jogador===c.id_jogador)?.nome || t("confirmar.jogador")) : (c.nome_convidado + t("confirmar.convidado_sufixo"));
                      return <span key={i}>{nome}{c.observacao ? ` — ${c.observacao}` : ""}{i<grupo.length-1 ? " · " : ""}</span>;
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
