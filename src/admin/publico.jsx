import React, { useState, useEffect } from "react";
import { useIdioma } from "../i18n";
import { agregarEstatisticas, montarGolsPublico, ultimaEProximaPartida, procurandoAdversario } from "../regras";
import { C, sb, achatarPrivado, hojeLocalYMD, temporadaPadrao, fmtDataA, fmtHoraA, resultadoA, BadgeA, Card, EstadoVazio, Spinner, useQuery, nomePosicaoLimpo, nomePosicaoExibicao, resultado } from "./compartilhado";

export function VisaoGeral({ temporada }) {
  const { t } = useIdioma();
  const { data: partidas, loading } = useQuery(
    () => sb(`partida?id_temporada=eq.${temporada.id_temporada}&select=id_partida,id_temporada,id_adversario,data,em_casa,cancelada,id_campo,observacoes,gols_marcados,gols_sofridos,link_local,votacao_craque,id_craque,adversario(nome),campo:id_campo(nome)&order=data.asc`),
    [temporada.id_temporada]
  );
  const { data: topGols }   = useQuery(() => sb(`vw_stats_temporada?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_jogador,camisa,jogador,nome_completo,posicao,id_time,foto_url,total_partidas,partidas_titular,partidas_reserva,partidas_capitao,cartoes_amarelos,cartoes_vermelhos,gols_marcados,gols_penalti,gols_contra,gols_1tempo,gols_2tempo,assistencias,minuto_medio_gol&gols_marcados=gt.0&order=gols_marcados.desc&limit=5`), [temporada.id_temporada]);
  const { data: topAssist } = useQuery(() => sb(`vw_stats_temporada?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_jogador,camisa,jogador,nome_completo,posicao,id_time,foto_url,total_partidas,partidas_titular,partidas_reserva,partidas_capitao,cartoes_amarelos,cartoes_vermelhos,gols_marcados,gols_penalti,gols_contra,gols_1tempo,gols_2tempo,assistencias,minuto_medio_gol&assistencias=gt.0&order=assistencias.desc&limit=5`), [temporada.id_temporada]);
  const { data: turmaJogsVG } = useQuery(() => sb(`vw_turma_jogador?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_time,id_jogador,nome,apelido,camisa,presencas,gols,assistencias,gols_contra,amarelos,vermelhos,media_gols`), [temporada.id_temporada]);
  const { data: encontrosVG } = useQuery(() => sb(`encontro?id_temporada=eq.${temporada.id_temporada}&select=id_encontro,data,campo:id_campo(nome)&order=data.asc`), [temporada.id_temporada]);
  const { data: jogosVG } = useQuery(() => sb(`encontro_jogo?select=id_encontro_jogo,placar_a,placar_b,encontro!inner(id_temporada)&encontro.id_temporada=eq.${temporada.id_temporada}`), [temporada.id_temporada]);

  if (loading) return <Spinner />;
  const ehTurmaVG = (encontrosVG||[]).length>0;
  const topGolsEfetivo = ehTurmaVG ? [...(turmaJogsVG||[])].filter(j=>(j.gols||0)>0).sort((a,b)=>b.gols-a.gols).slice(0,5).map(j=>({jogador:j.apelido||j.nome,camisa:j.camisa||"",posicao:t((j.presencas||0)!==1?"publico.presenca_plur":"publico.presenca_sing",{n:j.presencas||0}),gols_marcados:j.gols})) : topGols;
  const topAssistEfetivo = ehTurmaVG ? [...(turmaJogsVG||[])].filter(j=>(j.assistencias||0)>0).sort((a,b)=>b.assistencias-a.assistencias).slice(0,5).map(j=>({jogador:j.apelido||j.nome,camisa:j.camisa||"",posicao:t((j.presencas||0)!==1?"publico.presenca_plur":"publico.presenca_sing",{n:j.presencas||0}),assistencias:j.assistencias})) : topAssist;

  const jogadas = (partidas||[]).filter(p => p.cancelada !== "S" && p.gols_marcados !== null);
  const v  = jogadas.filter(p => p.gols_marcados > p.gols_sofridos).length;
  const e  = jogadas.filter(p => p.gols_marcados === p.gols_sofridos).length;
  const d  = jogadas.filter(p => p.gols_marcados < p.gols_sofridos).length;
  const gm = jogadas.reduce((a,p) => a + (p.gols_marcados||0), 0);
  const gs = jogadas.reduce((a,p) => a + (p.gols_sofridos||0), 0);
  const pts = v*3+e;
  const pct = jogadas.length > 0 ? Math.round((pts/(jogadas.length*3))*100) : 0;
  const { ultima, proxima } = ultimaEProximaPartida(partidas, hojeLocalYMD());
  const _hojeVG = hojeLocalYMD();
  const _encsVG = [...(encontrosVG||[])].sort((a,b)=>String(a.data).localeCompare(String(b.data)));
  const ultimoEncVG  = [..._encsVG].reverse().find(e => String(e.data).slice(0,10) <= _hojeVG);
  const proximoEncVG = _encsVG.find(e => String(e.data).slice(0,10) > _hojeVG);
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
                      style={{ width:72, height:72, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.borderCampo}`, display:"block", marginBottom:4 }}/>
                    <div style={{ fontSize:12, color:C.dim }}>{u.label}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      )}
      <style>{`.stat-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}@media(max-width:480px){.stat-grid{grid-template-columns:repeat(2,1fr)}}`}</style>
      {ehTurmaVG ? (<>
      <div className="stat-grid">
        <StatCard label={t("publico.encontros")} value={(encontrosVG||[]).length}/>
        <StatCard label={t("publico.jogos_rodizio")} value={(jogosVG||[]).length}/>
        <StatCard label={t("publico.gols")} value={(turmaJogsVG||[]).reduce((a,j)=>a+(j.gols||0),0)}/>
        <StatCard label={t("publico.presencas")} value={(turmaJogsVG||[]).reduce((a,j)=>a+(j.presencas||0),0)}/>
      </div>
      </>) : (<>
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
      </>)}

      <style>{`.duo-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:480px){.duo-grid{grid-template-columns:1fr}}`}</style>
      <div className="duo-grid">
        <Card>
          <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{ehTurmaVG ? t("inicio.ultimo_encontro") : t("publico.ultimo_jogo")}</div>
          {ehTurmaVG ? (ultimoEncVG ? (<>
            <div style={{ fontSize:20, fontWeight:700, marginBottom:8 }}>{fmtDataA(ultimoEncVG.data)} · {fmtHoraA(ultimoEncVG.data)}</div>
            {ultimoEncVG.campo?.nome && <div style={{ fontSize:13, color:C.dim }}>🏟️ {ultimoEncVG.campo.nome}</div>}
          </>) : <div style={{color:C.dim}}>{t("publico.turma_sem_encontros")}</div>) : ultima ? (<>
            <div style={{ fontSize:13, color:C.dim, marginBottom:4 }}>{fmtDataA(ultima.data)} · {ultima.em_casa==="S"?t("jogos.em_casa").replace("🏠 ",""):t("jogos.fora").replace("✈️ ","")}</div>
            <div style={{ fontSize:20, fontWeight:700, marginBottom:8 }}>{ultima.adversario?.nome || t("publico.adversario_nao_informado")}</div>
            <div style={{ display:"flex", alignItems:"center", gap:12 }}>
              <span style={{ fontSize:32, fontWeight:800, color:C.gold }}>{ultima.gols_marcados} × {ultima.gols_sofridos}</span>
              <BadgeA {...resultadoA(ultima)}/>
            </div>
            {ultima.campo?.nome && <div style={{ fontSize:13, color:C.dim, marginTop:6 }}>🏟️ {ultima.campo.nome}</div>}
          </>) : <div style={{color:C.dim}}>{t("publico.nenhum_jogo")}</div>}
        </Card>
        <Card>
          <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{ehTurmaVG ? t("inicio.proximo_encontro") : t("publico.proximo_jogo")}</div>
          {ehTurmaVG ? (proximoEncVG ? (<>
            <div style={{ fontSize:20, fontWeight:700, marginBottom:8 }}>{fmtDataA(proximoEncVG.data)} · {fmtHoraA(proximoEncVG.data)}</div>
            {proximoEncVG.campo?.nome && <div style={{ fontSize:13, color:C.dim }}>🏟️ {proximoEncVG.campo.nome}</div>}
          </>) : <div style={{color:C.dim}}>{t("inicio.nenhum_encontro")}</div>) : proxima ? (<>
            <div style={{ fontSize:13, color:C.dim, marginBottom:4 }}>{fmtDataA(proxima.data)} · {fmtHoraA(proxima.data)} · {proxima.em_casa==="S"?t("jogos.em_casa").replace("🏠 ",""):t("jogos.fora").replace("✈️ ","")}</div>
            <div style={{ fontSize:20, fontWeight:700, marginBottom:8 }}>{proxima.adversario?.nome||t("publico.a_definir")}</div>
            {proxima.campo?.nome && <div style={{ fontSize:13, color:C.dim }}>🏟️ {proxima.campo.nome}</div>}
            <div style={{ marginTop:12, padding:"8px 14px", background:C.gold+"22", border:`1px solid ${C.gold}55`, borderRadius:8, display:"inline-block" }}>
              <span style={{ color:C.gold, fontWeight:700, fontSize:13 }}>⏰ {t("jogos.res_aguardando")}</span>
            </div>
          </>) : <div style={{color:C.dim}}>{t("publico.sem_jogos_agendados")}</div>}
        </Card>
      </div>

      <div className="duo-grid">
        <Card><div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("publico.artilheiros")}</div><RankList items={topGolsEfetivo} valKey="gols_marcados" cor={C.gold}/></Card>
        <Card><div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("publico.assistencias")}</div><RankList items={topAssistEfetivo} valKey="assistencias" cor={C.win}/></Card>
      </div>
    </div>
  );
}

export function FichaPartidaPublica({ partida, onVoltar }) {
  const { t: tr, t } = useIdioma();
  const { data: participacoes, loading: loadPart } = useQuery(
    () => sb(`participacao?id_partida=eq.${partida.id_partida}&id_jogador=gt.0&select=id_participacao,id_jogador,id_partida,id_posicao,camisa,titular,capitao,cartao_amarelo,cartao_vermelho,gols_contra,observacoes,gols,assistencias,jogador(nome,apelido,camisa,foto_url),posicao(nome)&order=titular.desc,camisa.asc`),
    [partida.id_partida]
  );
  const { data: gols, loading: loadGols } = useQuery(
    () => sb(`gol?select=id_gol,id_participacao,periodo,minuto,penalti,gol_contra,id_assistente,observacoes,participacao!inner(id_jogador,jogador(nome,apelido,camisa))&participacao.id_partida=eq.${partida.id_partida}&order=periodo.asc,minuto.asc`),
    [partida.id_partida]
  );

  const res = resultadoA(partida);
  const titulares = (participacoes||[]).filter(p => p.titular === "S");
  const reservas  = (participacoes||[]).filter(p => p.titular === "N");

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <button onClick={onVoltar} style={{ background:"none", border:"none", color:C.gold, fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textAlign:"left", padding:0, display:"flex", alignItems:"center", gap:6 }}>
        {tr("jogos.voltar_calendario")}
      </button>

      {/* Cabeçalho da partida */}
      <Card style={{ padding:20 }}>
        <div style={{ fontSize:13, color:C.dim, marginBottom:4 }}>
          {fmtDataA(partida.data)} · {fmtHoraA(partida.data)} · {partida.em_casa==="S"?t("jogos.em_casa"):t("jogos.fora")}
        </div>
        <div style={{ fontSize:24, fontWeight:800, textTransform:"uppercase", marginBottom:12 }}>{partida.adversario?.nome || (procurandoAdversario(partida, hojeLocalYMD()) ? t("jogos.procurando_adversario") : t("publico.adversario_nao_informado"))}</div>
        <div style={{ display:"flex", alignItems:"center", gap:16, marginBottom:8 }}>
          <span style={{ fontSize:42, fontWeight:800, color:C.gold }}>{partida.gols_marcados} × {partida.gols_sofridos}</span>
          <BadgeA {...res}/>
        </div>
        {partida.campo?.nome && <div style={{ fontSize:13, color:C.dim }}>🏟️ {partida.campo.nome}</div>}
        {partida.observacoes && <div style={{ fontSize:13, color:C.dim, marginTop:6 }}>📝 {partida.observacoes}</div>}
      </Card>

      {/* Gols */}
      {(gols||[]).length > 0 && (
        <Card>
          <div style={{fontSize:12,color:C.gold,textTransform:"uppercase",fontWeight:700,marginBottom:14,borderLeft:"3px solid "+C.gold,paddingLeft:10}}>⚽ {t("publico.gols")}</div>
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
          <div style={{fontSize:12,color:C.gold,textTransform:"uppercase",fontWeight:700,marginBottom:14,borderLeft:"3px solid "+C.gold,paddingLeft:10}}>⚽ {t("publico.gols")}</div>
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
          <div style={{fontSize:12,color:C.gold,textTransform:"uppercase",fontWeight:700,marginBottom:14,borderLeft:"3px solid "+C.gold,paddingLeft:10}}>{t("publico.escalacao")}</div>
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
                    <div style={{ fontSize:12, color:C.dim }}>{nomePosicaoExibicao(tr, p.posicao?.nome)}</div>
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
                      <div style={{ fontSize:12, color:C.dim }}>{nomePosicaoExibicao(tr, p.posicao?.nome)}</div>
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


export function Calendario({ temporada }) {
  const { t } = useIdioma();
  const [filtro, setFiltro] = useState("pendentes");
  const [partidaSel, setPartidaSel] = useState(null);
  const { data: partidas, loading } = useQuery(
    () => sb(`partida?id_temporada=eq.${temporada.id_temporada}&select=id_partida,id_temporada,id_adversario,data,em_casa,cancelada,id_campo,observacoes,gols_marcados,gols_sofridos,link_local,votacao_craque,id_craque,adversario(nome),campo:id_campo(nome)&order=data.asc`),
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
                const res = resultadoA(p);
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
                    <td data-label={t("publico.data")} style={{ padding:"12px 14px", fontWeight:600, whiteSpace:"nowrap" }}>{fmtDataA(p.data)}</td>
                    <td data-label={t("publico.hora")} style={{ padding:"12px 14px", color:C.dim }}>{fmtHoraA(p.data)}</td>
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
                    <td data-label={t("publico.resultado")} style={{ padding:"12px 14px" }}><BadgeA {...res}/></td>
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

export function Elenco({ time, temporada }) {
  const { t: tr, t } = useIdioma();
  const { data: jogadores, loading } = useQuery(
    () => sb(`jogador?id_jogador=gt.0&id_time=eq.${time.id_time}&select=id_jogador,nome,apelido,camisa,id_posicao,data_inicio,data_fim,id_time,foto_url,jogador_forca_modulo(forca),posicao(nome,ordem)&order=camisa.asc`).then(r => achatarPrivado(r, "jogador_forca_modulo")),
    [time.id_time]
  );
  if (loading) return <Spinner />;
  const ativos = (jogadores||[]).filter(j => !j.data_fim);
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
          <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", fontWeight:700, marginBottom:12 }}>{t("publico.uniformes")}</div>
          <div style={{ display:"flex", gap:20, flexWrap:"wrap" }}>
            {uniformes.map(u => (
              <div key={u.label} style={{ textAlign:"center" }}>
                <img loading="lazy" decoding="async" src={u.url} alt={u.label}
                  style={{ width:130, height:130, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.borderCampo}`, display:"block", marginBottom:6 }}/>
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
            <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.12em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{nomePosicaoExibicao(tr, grupo)}</div>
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

export function Estatisticas({ time, temporada }) {
  const { t } = useIdioma();
  const [sortKey, setSortKey] = useState("gols_marcados");
  const [asc, setAsc] = useState(false);
  const { data: stats, loading } = useQuery(
    () => temporada?.id_temporada ? sb(`vw_stats_temporada?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_jogador,camisa,jogador,nome_completo,posicao,id_time,foto_url,total_partidas,partidas_titular,partidas_reserva,partidas_capitao,cartoes_amarelos,cartoes_vermelhos,gols_marcados,gols_penalti,gols_contra,gols_1tempo,gols_2tempo,assistencias,minuto_medio_gol`) : sb(`vw_estatisticas_jogadores?id_time=eq.${time.id_time}&select=id_jogador,camisa,jogador,nome_completo,posicao,id_time,total_partidas,partidas_titular,partidas_reserva,partidas_capitao,cartoes_amarelos,cartoes_vermelhos,gols_marcados,gols_penalti,gols_contra,gols_1tempo,gols_2tempo,assistencias,minuto_medio_gol`),
    [temporada?.id_temporada, time.id_time]
  );
  // Craque do Ano: coroações na temporada (junta o nome do jogador)
  // Craque do Ano: vw_craque_ano é VIEW sem FK — embed jogador:id_jogador
  // falhava no PostgREST e acendia o banner de erro da Visão App inteira.
  // Busca títulos e jogadores em duas consultas e junta aqui.
  const { data: craquesAno } = useQuery(
    async () => {
      if (!temporada?.id_temporada) return [];
      const titulos = await sb(`vw_craque_ano?id_temporada=eq.${temporada.id_temporada}&select=id_jogador,titulos&order=titulos.desc`);
      const ids = [...new Set((titulos||[]).map(c => c.id_jogador).filter(Boolean))];
      if (!ids.length) return [];
      const jogs = await sb(`jogador?id_jogador=in.(${ids.join(",")})&select=id_jogador,nome,apelido,camisa,foto_url`);
      const mapa = {}; (jogs||[]).forEach(j => { mapa[j.id_jogador] = j; });
      return (titulos||[]).map(c => ({ ...c, jogador: mapa[c.id_jogador] || null }));
    },
    [temporada?.id_temporada]
  );
  const { data: encontrosStats } = useQuery(
    () => temporada?.id_temporada ? sb(`encontro?id_temporada=eq.${temporada.id_temporada}&select=id_encontro&limit=1`) : Promise.resolve([]),
    [temporada?.id_temporada]
  );
  const { data: turmaJogs } = useQuery(
    () => temporada?.id_temporada ? sb(`vw_turma_jogador?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_time,id_jogador,nome,apelido,camisa,presencas,gols,assistencias,gols_contra,amarelos,vermelhos,media_gols`) : Promise.resolve([]),
    [temporada?.id_temporada]
  );
  if (loading) return <Spinner />;
  // Campo x turma excludentes: somar as duas fontes dobrava PJ/gols/assist.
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
      {(craquesAno||[]).length > 0 && (
        <div style={{ padding:"20px 24px", borderBottom:`1px solid ${C.border}` }}>
          <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("publico.craque_ano")}</div>
          <div style={{ display:"flex", flexWrap:"wrap", gap:12 }}>
            {(craquesAno||[]).slice(0,5).map((c, i) => (
              <div key={c.id_jogador} style={{ display:"flex", alignItems:"center", gap:10, background:C.surf2, borderRadius:10, padding:"10px 14px", border:`1px solid ${i===0?C.gold:C.border}` }}>
                <span style={{ fontSize:16, fontWeight:800, color:i===0?C.gold:C.dim, minWidth:22, textAlign:"center" }}>{i===0?"🥇":i===1?"🥈":i===2?"🥉":(i+1)}</span>
                {c.jogador?.foto_url
                  ? <img loading="lazy" decoding="async" src={c.jogador.foto_url} alt="" style={{ width:36, height:36, borderRadius:"50%", objectFit:"cover" }} />
                  : <span style={{ width:36, height:36, borderRadius:"50%", background:"#245038", display:"flex", alignItems:"center", justifyContent:"center", fontWeight:800, fontSize:13 }}>{((c.jogador?.apelido||c.jogador?.nome||"?").slice(0,2)).toUpperCase()}</span>}
                <div>
                  <div style={{ fontSize:14, fontWeight:700, color:C.cream }}>{c.jogador?.apelido || c.jogador?.nome || "—"}</div>
                  <div style={{ fontSize:13, color:C.gold, fontWeight:700 }}>{c.titulos} {t(c.titulos===1?"publico.titulo_sing":"publico.titulo_plur")}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div style={{ padding:"20px 24px 12px", borderBottom:`1px solid ${C.border}` }}>
        <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("publico.estatisticas_jogadores")}</div>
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
        {t("publico.legenda_stats")}</div>
    </Card>
  );
}

export function Gols({ temporada }) {
  const { t } = useIdioma();
  const [filtroPartida, setFiltroPartida] = useState("todos");
  const { data: gols, loading } = useQuery(() => sb(`vw_gols_partida?id_temporada=eq.${temporada.id_temporada}&select=id_gol,periodo,minuto,gol_contra,penalti,id_partida,data_partida,id_temporada,em_casa,adversario,jogador,camisa,id_time,assistente&order=data_partida.desc,periodo.asc,minuto.asc`), [temporada.id_temporada]);
  const { data: partidas } = useQuery(
    () => sb(`partida?id_temporada=eq.${temporada.id_temporada}&select=id_partida,data,adversario(nome)&or=(cancelada.eq.N,cancelada.is.null)&gols_marcados=not.is.null&order=data.asc`),
    [temporada.id_temporada]
  );
  // Modo simples: gol vive em participacao.gols (tabela gol vazia) — sem
  // isto a aba GOLS ficava vazia com artilheiro na Estatísticas.
  const { data: partsSimples } = useQuery(
    () => sb(`participacao?select=id_partida,id_jogador,gols,assistencias,gols_contra,camisa,jogador(nome,apelido,camisa),partida!inner(id_temporada)&partida.id_temporada=eq.${temporada.id_temporada}&or=(gols.gt.0,gols_contra.gt.0)`),
    [temporada.id_temporada]
  );
  if (loading) return <Spinner />;
  const golsValidos = montarGolsPublico(gols, partsSimples, partidas); // cancelada fora, simples entra
  const lista = filtroPartida==="todos"?golsValidos:golsValidos.filter(g=>g.id_partida===Number(filtroPartida));
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ display:"flex", gap:10, alignItems:"center", flexWrap:"wrap" }}>
        <span style={{ fontSize:13, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em" }}>{t("publico.filtrar")}</span>
        <select value={filtroPartida} aria-label={t("publico.filtrar")} onChange={e=>setFiltroPartida(e.target.value)} style={{ background:C.surf2, color:C.cream, border:`1px solid ${C.border}`, borderRadius:8, padding:"6px 14px", fontFamily:"inherit", fontSize:13 }}>
          <option value="todos">{t("publico.todos_jogos",{n:golsValidos.reduce((a,g)=>a+(g.qtd||1),0)})}</option>
          {(partidas||[]).map(p => {
            const qtd = golsValidos.filter(g=>g.id_partida===p.id_partida).reduce((a,g)=>a+(g.qtd||1),0);
            return <option key={p.id_partida} value={p.id_partida}>{fmtDataA(p.data)} — {p.adversario?.nome || t("publico.adversario_nao_informado")} ({t(qtd!==1?"publico.gol_plur":"publico.gol_sing",{n:qtd})})</option>;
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
                  <td data-label={t("publico.data")} style={{ padding:"12px 14px", color:C.dim, fontSize:13, whiteSpace:"nowrap" }}>{fmtDataA(g.data_partida)}</td>
                  <td data-label={t("publico.adversario")} style={{ padding:"12px 14px", fontWeight:700 }}>{g.adversario}</td>
                  <td className="td-titulo" style={{ padding:"12px 14px" }}>
                    <span style={{ color:C.gold, fontWeight:700 }}>⚽ {g.ehAdversario ? t("jogos.gol_contra_favor") : g.jogador}{g.qtd>1 ? ` ×${g.qtd}` : ""}</span>
                    {g.gol_contra==="S" && <span style={{ marginLeft:6 }}><BadgeA label="GC" cor={C.loss}/></span>}
                    {g.penalti==="S" && <span style={{ marginLeft:6 }}><BadgeA label="P" cor={C.draw}/></span>}
                  </td>
                  <td data-label={t("publico.periodo")} style={{ padding:"12px 14px", textAlign:"center" }}>{g.periodo ? `${g.periodo}°` : "—"}</td>
                  <td data-label={t("publico.minuto")} style={{ padding:"12px 14px", textAlign:"center", fontWeight:700 }}>{g.minuto ? `${g.minuto}'` : "—"}</td>
                  <td data-label={t("publico.penalti")} style={{ padding:"12px 14px", textAlign:"center" }}>{g.penalti==="S"?<BadgeA label={t("comum.sim")} cor={C.draw}/>:<span style={{color:C.dim,fontSize:13}}>{t("comum.nao")}</span>}</td>
                  <td data-label={t("publico.gol_contra")} style={{ padding:"12px 14px", textAlign:"center" }}>{g.gol_contra==="S"?<BadgeA label={t("comum.sim")} cor={C.loss}/>:<span style={{color:C.dim,fontSize:13}}>{t("comum.nao")}</span>}</td>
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


export function VisaoAppPublico({ time, temporadas, onNavegar, readOnly }) {
  const { t: tr } = useIdioma();
  const [aba, setAba] = useState(0);
  const [temporadaSel, setTemporadaSel] = useState(null);
  const [manual, setManual] = useState(null); // {idTime,idTemporada} escolhido à mão
  useEffect(() => {
    const lista = temporadas || [];
    if (!lista.length) { if (temporadaSel) setTemporadaSel(null); return; }
    const escolhida = manual && manual.idTime === time?.id_time
      ? lista.find(tp => tp.id_temporada === manual.idTemporada) : null;
    // Sem escolha manual deste time: sempre a ATUAL (reavalia quando a lista
    // muda — ex.: temporada nova criada — e ao trocar de time).
    setTemporadaSel(escolhida || temporadaPadrao(lista));
    // eslint-disable-next-line
  }, [temporadas, manual, time?.id_time]);

  const TABS_P = [
    { chave:"publico.tab_visao", icon:"📊" },
    { chave:"publico.tab_calendario",  icon:"📅" },
    { chave:"publico.tab_elenco",      icon:"👕" },
    { chave:"publico.tab_estatisticas",icon:"📈" },
    { chave:"publico.tab_gols",        icon:"⚽" },
  ];

  // sem nenhuma temporada cadastrada: a Visão App não tem o que mostrar.
  // (temporadas === undefined = ainda carregando; array vazio = realmente não tem)
  if (Array.isArray(temporadas) && temporadas.length === 0) {
    return (
      <EstadoVazio icone="📅" titulo={tr("publico.nenhuma_temporada")}
        texto={tr("publico.visao_sem_temporada")}
        acaoLabel={onNavegar && !readOnly ? tr("publico.criar_temporada") : null} onAcao={onNavegar && !readOnly ? () => onNavegar("temporadas") : null}/>
    );
  }

  if (!temporadaSel) return <Spinner/>;

  const screens = [
    <VisaoGeral    key="vg"   temporada={temporadaSel}/>,
    <Calendario    key="cal"  temporada={temporadaSel}/>,
    <Elenco        key="el"   time={time} temporada={temporadaSel}/>,
    <Estatisticas  key="st"   time={time} temporada={temporadaSel}/>,
    <Gols          key="gols" temporada={temporadaSel}/>,
  ];

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <Card style={{ padding:"16px 20px", background:C.surf2, border:`1px solid ${C.gold}44` }}>
        {/* Cabeçalho */}
        <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
          <span style={{ fontSize:18 }}>👁️</span>
          <div>
            <div style={{ fontSize:13, fontWeight:800, color:C.gold, textTransform:"uppercase" }}>{tr("publico.visao_app_publico")}</div>
            <div style={{ fontSize:12, color:C.dim }}>{tr("publico.como_publico_ve",{nome:time?.nome||""})}</div>
            {(time?.publico === false || temporadaSel?.publico === false) && (
              <div role="status" style={{ marginTop:6, fontSize:13, fontWeight:800, color:"#ff8a87" }}>
                🔒 {tr(time?.publico === false ? "publico.visao_time_privado" : "publico.visao_temporada_privada")}
              </div>
            )}
          </div>
        </div>

        {/* Seletor de temporada — sempre visível */}
        <div style={{ marginBottom:12 }}>
          <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:6 }}>{tr("comum.temporada")}</div>
          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
            {(temporadas||[]).map(tp => (
              <button key={tp.id_temporada} type="button"
                aria-pressed={temporadaSel?.id_temporada === tp.id_temporada}
                onClick={() => { setManual({ idTime: time?.id_time, idTemporada: tp.id_temporada }); setTemporadaSel(tp); }}
                style={{ background: temporadaSel?.id_temporada === tp.id_temporada ? C.gold : C.surface,
                  color: temporadaSel?.id_temporada === tp.id_temporada ? "#0B3D2E" : C.cream,
                  border:`1px solid ${temporadaSel?.id_temporada === tp.id_temporada ? C.gold : C.border}`,
                  borderRadius:8, padding:"6px 14px", fontFamily:"inherit", fontWeight:700,
                  fontSize:13, cursor:"pointer", textTransform:"uppercase",
                  display:"flex", alignItems:"center", gap:6 }}>
                {tp.publico !== false ? "🌐" : "🔒"} {tp.nome}
              </button>
            ))}
            {!(temporadas||[]).length && <span style={{ color:C.dim, fontSize:13 }}>{tr("publico.nenhuma_temporada")}</span>}
          </div>
        </div>

        {/* Abas */}
        <div style={{ display:"flex", gap:6, flexWrap:"wrap", borderTop:`1px solid ${C.border}`, paddingTop:12 }}>
          {TABS_P.map((tab,i) => (
            <button key={tab.chave} type="button" aria-current={aba===i ? "page" : undefined} onClick={() => setAba(i)}
              style={{ background: aba===i ? C.gold : "transparent", color: aba===i ? "#0B3D2E" : C.dim,
                border:`1px solid ${aba===i ? C.gold : C.border}`, borderRadius:8, padding:"6px 14px",
                fontFamily:"inherit", fontWeight:700, fontSize:13, cursor:"pointer", textTransform:"uppercase",
                display:"flex", alignItems:"center", gap:5 }}>
              {tab.icon} {tr(tab.chave)}
            </button>
          ))}
        </div>
      </Card>
      {screens[aba]}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// MÓDULO IMPORTAÇÃO / EXPORTAÇÃO
// ══════════════════════════════════════════════════════════════

// Carrega TODAS as cidades da base nacional (paginando o limite de 1000 do PostgREST).
// Usado nas planilhas (aba de referência) e na validação de importação por nome+UF.
