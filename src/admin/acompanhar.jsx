import React, { useState, useEffect, useMemo } from "react";
import { useIdioma, manualDoIdioma } from "../i18n";
import { dataParede, proximaPartidaInicio } from "../regras";
import { C, emailUsuarioLogado, sb, api, exigirLinhas, hojeLocalYMD, agoraParede, fmtDataA, Card, EstadoVazio, Btn, Spinner, Modal, useQuery, usePendenteSemSalvar, nomeMes, fmtData, fmtHora, resultado, Badge, _corAvatar, _iniciais, ErroLeitura } from "./compartilhado";

export { MENU_BASE, MENU_LABEL_KEY, MENU_GRUPO_KEY } from "./menu";

// ══════════════════════════════════════════════════════════════
// PÁGINA DE INÍCIO / ONBOARDING
// ══════════════════════════════════════════════════════════════
// ── Tour de boas-vindas: modal exibido na primeira entrada ──
export function TourBoasVindas({ ehTurmaFechada, onFechar, onIr }) {
  const { t } = useIdioma();
  const [passo, setPasso] = useState(0);
  const telas = ehTurmaFechada ? [
    { ic:"👋", tit:t("tour.bemvindo"), txt:t("tour.turma1") },
    { ic:"📋", tit:t("tour.basico_tit"), txt:t("tour.turma2") },
    { ic:"📲", tit:t("tour.compartilhe_tit"), txt:t("tour.turma3") },
  ] : [
    { ic:"👋", tit:t("tour.bemvindo"), txt:t("tour.time1") },
    { ic:"📋", tit:t("tour.basico_tit"), txt:t("tour.time2") },
    { ic:"📲", tit:t("tour.compartilhe_tit"), txt:t("tour.time3") },
  ];
  const ultima = passo === telas.length - 1;
  const tela = telas[passo];
  return (
    <Modal title="" ariaLabel={t("tour.bemvindo")} onClose={onFechar}>
      <div style={{ textAlign:"center", padding:"8px 4px" }}>
        <div style={{ fontSize:56, marginBottom:16 }}>{tela.ic}</div>
        <h2 style={{ fontSize:22, fontWeight:800, color:C.cream, margin:"0 0 12px" }}>{tela.tit}</h2>
        <div style={{ fontSize:15, color:C.dim, lineHeight:1.6, marginBottom:24, maxWidth:420, marginLeft:"auto", marginRight:"auto" }}>{tela.txt}</div>
        {/* indicadores de passo */}
        <div style={{ display:"flex", gap:8, justifyContent:"center", marginBottom:24 }}>
          {telas.map((_,i) => (
            <span key={i} style={{ width: i===passo?24:8, height:8, borderRadius:4, background: i===passo?C.gold:C.border, transition:"all 0.3s" }}/>
          ))}
        </div>
        <div style={{ display:"flex", gap:10, justifyContent:"center" }}>
          {!ultima && <Btn variant="secondary" onClick={onFechar}>{t("tour.pular")}</Btn>}
          {ultima ? (
            <Btn onClick={() => { onFechar(); onIr && onIr("inicio"); }}>{t("tour.comecar")}</Btn>
          ) : (
            <Btn onClick={() => setPasso(p => p+1)}>{t("tour.proximo")}</Btn>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ── Escolha do modo de registro de gols (simples × detalhado) ──
// Aparece quando o time ainda não definiu o modo (modo_gol nulo).
// Neutro entre as opções; avisa que pode ser alterado depois.
// v1.129 (telas Md1/Md5): opcao de modulo, trava logica sem
// disabled nativo (foco nao cai no body ao salvar).
export function OpcaoModoGol({ titulo, desc, arte, salvando, onDefinir }) {
  return (
    <button type="button" aria-disabled={salvando || undefined} aria-busy={salvando || undefined}
      onClick={() => { if (!salvando) onDefinir(); }}
      style={{ flex:1, minWidth:230, textAlign:"left", padding:"16px 18px", borderRadius:12,
        border:`1px solid ${C.border}`, background:C.surf2, color:C.cream, cursor: salvando?"wait":"pointer",
        fontFamily:"inherit", transition:"all 0.15s" }}
      onMouseEnter={e=>{ if(!salvando){ e.currentTarget.style.borderColor=C.gold; e.currentTarget.style.background=C.gold+"15"; }}}
      onMouseLeave={e=>{ e.currentTarget.style.borderColor=C.border; e.currentTarget.style.background=C.surf2; }}>
      <div style={{ fontSize:15, fontWeight:800, color:C.gold, marginBottom:6 }}>{titulo}</div>
      <div style={{ fontSize:13, color:C.dim, lineHeight:1.5, marginBottom:12 }}>{desc}</div>
      {arte}
    </button>
  );
}
export function EscolherModoGol({ idTime, time, show, onDefinido, compacto, readOnly }) {
  const { t: tr } = useIdioma();
  const [salvando, setSalvando] = useState(false);
  const [definido, setDefinido] = useState(null);
  // Some na hora ao escolher: quem renderiza decide por time.modo_gol, que é
  // dado velho até o pai recarregar — sem este estado o card permanecia.
  if (readOnly || definido || time?.modo_gol) return null;
  async function definir(modo) {
    setSalvando(true);
    try {
      await api.patch(`time?id_time=eq.${idTime}`, { modo_gol: modo });
      setDefinido(modo);
      show(tr("jogos.modo_definido", { modo: modo === "simples" ? tr("jogos.modo_simples") : tr("jogos.modo_detalhado") }));
      if (onDefinido) onDefinido(modo);
    } catch (e) {
      show(tr("jogos.modo_erro_salvar"), "error");
    } finally { setSalvando(false); }
  }


  // Ilustração do modo SIMPLES: uma mini tabela de totais por jogador
  const linhasSimples = [["Dudu","2","1"],["Pedrinho","1","—"],["Sidnei","1","2"]];
  const arteSimples = (
    <svg viewBox="0 0 300 172" width="100%" style={{ display:"block", borderRadius:8 }} role="img" aria-label={tr("jogos.modo_simples_aria")}>
      <rect x="0" y="0" width="300" height="172" rx="10" fill={C.bg}/>
      <rect x="10" y="10" width="280" height="30" rx="6" fill={C.surf2}/>
      <text x="22" y="30" fill={C.dim} fontSize="12" fontWeight="700" fontFamily="Arial">{tr("jogos.modo_simples_arte_jogador")}</text>
      <text x="212" y="30" fill={C.gold} fontSize="14" fontFamily="Arial" textAnchor="middle">⚽</text>
      <text x="262" y="30" fill={C.gold} fontSize="12" fontWeight="700" fontFamily="Arial" textAnchor="middle">🅰️</text>
      {linhasSimples.map((r,i) => {
        const y = 58 + i*32;
        return (
          <g key={i}>
            <text x="22" y={y+4} fill={C.cream} fontSize="13" fontWeight="600" fontFamily="Arial">{r[0]}</text>
            <text x="212" y={y+4} fill={C.cream} fontSize="14" fontWeight="800" fontFamily="Arial" textAnchor="middle">{r[1]}</text>
            <text x="262" y={y+4} fill={r[2]==="—"?C.dim:C.cream} fontSize="14" fontWeight="800" fontFamily="Arial" textAnchor="middle">{r[2]}</text>
            {i<linhasSimples.length-1 && <line x1="10" y1={y+16} x2="290" y2={y+16} stroke={C.border} strokeWidth="1"/>}
          </g>
        );
      })}
      <text x="150" y="164" fill={C.gold} fontSize="11" fontWeight="700" fontFamily="Arial" textAnchor="middle">{tr("jogos.modo_simples_arte_nota")}</text>
    </svg>
  );

  // Ilustração do modo DETALHADO: linha do tempo de cada gol
  const golsDet = [
    { t:1, min:"12'", nome:"Dudu", tag:tr("jogos.modo_assist_de", { nome: "Pedrinho" }) },
    { t:1, min:"33'", nome:"Sidnei", tag:"" },
    { t:2, min:"25'", nome:"Dudu", tag:tr("jogos.modo_penalti_tag") },
  ];
  const arteDetalhado = (
    <svg viewBox="0 0 300 172" width="100%" style={{ display:"block", borderRadius:8 }} role="img" aria-label={tr("jogos.modo_detalhado_aria")}>
      <rect x="0" y="0" width="300" height="172" rx="10" fill={C.bg}/>
      {(() => {
        let y = 24; const nodes = []; let tempoAtual = "";
        golsDet.forEach((g,i) => {
          if (g.t !== tempoAtual) {
            tempoAtual = g.t;
            nodes.push(<text key={"h"+i} x="16" y={y} fill={C.gold} fontSize="10" fontWeight="700" fontFamily="Arial" letterSpacing="0.5">{tr("jogos.modo_tempo_n", { n: g.t })}</text>);
            y += 20;
          }
          nodes.push(
            <g key={"g"+i}>
              <rect x="16" y={y-13} width="38" height="20" rx="5" fill={C.surf2} stroke={C.gold} strokeWidth="1"/>
              <text x="35" y={y+1} fill={C.gold} fontSize="12" fontWeight="800" fontFamily="Arial" textAnchor="middle">{g.min}</text>
              <text x="64" y={y+1} fill={C.cream} fontSize="13" fontWeight="700" fontFamily="Arial">⚽ {g.nome}</text>
              {g.tag && <text x="150" y={y+1} fill={C.dim} fontSize="11" fontFamily="Arial">· {g.tag}</text>}
            </g>
          );
          y += 30;
        });
        return nodes;
      })()}
      <text x="150" y="164" fill={C.gold} fontSize="11" fontWeight="700" fontFamily="Arial" textAnchor="middle">{tr("jogos.modo_detalhado_arte_nota")}</text>
    </svg>
  );

  return (
    <Card style={{ padding: compacto?18:24, marginBottom:20, border:`1px solid ${C.gold}55` }}>
      <div style={{ fontSize: compacto?15:17, fontWeight:800, color:C.cream, marginBottom:6 }}>
        {tr("jogos.modo_titulo")}
      </div>
      <div style={{ fontSize:13, color:C.dim, marginBottom:16, lineHeight:1.5 }}>
        {tr("jogos.modo_desc")}
      </div>
      <div style={{ display:"flex", gap:12, flexWrap:"wrap" }}>
        <OpcaoModoGol salvando={salvando} onDefinir={() => definir("simples")} titulo={tr("jogos.modo_simples")} arte={arteSimples}
          desc={tr("jogos.modo_simples_desc")} />
        <OpcaoModoGol salvando={salvando} onDefinir={() => definir("detalhado")} titulo={tr("jogos.modo_detalhado")} arte={arteDetalhado}
          desc={tr("jogos.modo_detalhado_desc")} />
      </div>
    </Card>
  );
}


// ── Aniversariantes do mês (e do próximo, nos últimos 5 dias) ──
export function AniversariantesDoMes({ idTime }) {
  const { t, idioma } = useIdioma();
  // v1.72: nascimento completo é dado privado; RPC devolve só dia/mês
  // para quem pode ver Início ou Jogadores.
  const { data: jogadores } = useQuery(
    () => idTime ? api.post(`rpc/aniversariantes_time`, { p_id_time: idTime }) : Promise.resolve([]),
    [idTime]
  );

  const hoje = new Date();
  const diaHoje = hoje.getDate();
  const mesAtual = hoje.getMonth() + 1; // 1-12
  // último dia do mês atual
  const ultimoDiaMes = new Date(hoje.getFullYear(), mesAtual, 0).getDate();
  const estaNosUltimos5 = (ultimoDiaMes - diaHoje) < 5; // faltam menos de 5 dias p/ acabar o mês
  const proxMes = mesAtual === 12 ? 1 : mesAtual + 1;
  const mesNome = (m) => { const x = nomeMes(idioma, m); return idioma === "pt" ? x.charAt(0).toLowerCase() + x.slice(1) : x; };

  // monta a lista: mês atual sempre; próximo mês só nos últimos 5 dias
  const mesesMostrar = estaNosUltimos5 ? [mesAtual, proxMes] : [mesAtual];

  const lista = (jogadores || [])
    .filter(j => mesesMostrar.includes(j.mes))
    .sort((a, b) => (a.mes - b.mes) || (a.dia - b.dia));

  if (!jogadores) return null;           // ainda carregando
  if (lista.length === 0) return null;   // ninguém faz aniversário no período: não ocupa espaço

  const ehHoje = (j) => j.dia === diaHoje && j.mes === mesAtual;

  return (
    <Card style={{ padding:20, marginBottom:20 }}>
      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:14 }}>
        <span style={{ fontSize:22 }}>🎂</span>
        <div style={{ fontSize:15, fontWeight:800, color:C.cream }}>
          {t("inicio.aniversariantes")} {estaNosUltimos5 ? <span style={{ color:C.dim, fontWeight:600, fontSize:13 }}>{t("inicio.aniv_de_e", { mes: mesNome(mesAtual), mes2: mesNome(proxMes) })}</span> : <span style={{ color:C.dim, fontWeight:600, fontSize:13 }}>{t("inicio.aniv_de", { mes: mesNome(mesAtual) })}</span>}
        </div>
      </div>
      <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
        {lista.map(j => (
          <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:12, padding:"8px 10px", borderRadius:8, background: ehHoje(j) ? C.gold+"22" : "transparent", border: ehHoje(j) ? `1px solid ${C.gold}55` : "1px solid transparent" }}>
            <div style={{ width:36, height:36, borderRadius:"50%", background:C.surf2, flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", overflow:"hidden", fontSize:16 }}>
              {j.foto_url ? <img loading="lazy" decoding="async" src={j.foto_url} alt="" style={{ width:"100%", height:"100%", objectFit:"cover" }}/> : "👤"}
            </div>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:14, fontWeight:700, color:C.cream, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>
                {j.apelido || j.nome}{j.camisa ? <span style={{ color:C.dim, fontWeight:400 }}> · #{j.camisa}</span> : ""}
              </div>
              <div style={{ fontSize:13, color: ehHoje(j) ? C.gold : C.dim }}>
                {String(j.dia).padStart(2,"0")}/{String(j.mes).padStart(2,"0")} {ehHoje(j) ? t("inicio.aniv_hoje") : `· ${mesNome(j.mes)}`}

              </div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function PaginaInicio({ dados, onNavegar, idTime, time, show, onModoGolDefinido, readOnly }) {
  const { t } = useIdioma();
  const { cidades, campos, posicoes, adversarios, jogadores, temporadas, partidas, ehTurmaFechada, timesInternos, encontros } = dados;
  // Ao trocar de time as queries voltam a null (useQuery limpa o dado velho).
  // Sem esta trava o checklist "regredia" para 0% e a Home virava onboarding
  // até as respostas chegarem. Dado null = ainda carregando, não "não tem".
  if (dados.carregando) return <Spinner />;
  // Erro de leitura nao vira checklist zerado mandando cadastrar o que existe.
  if (dados.erroLeitura) return <ErroLeitura onRetry={dados.onRetry} />;

  // v1.54 ativação: ordem pelo caminho até o valor, terminando na primeira
  // partida/encontro. Posições saiu da lista: vem pré-cadastrada pela
  // modalidade, então nascia "concluída" sem o gestor fazer nada.
  // Critério útil: elenco mínimo para jogar, temporada vigente/futura,
  // partida/encontro não cancelado. A ordem é sugestão — nada fica travado.
  const jogadoresAtivos = (jogadores||[]).filter(j => !j.data_fim).length;
  const minJogadores = ehTurmaFechada ? 8 : 5;
  const hojeEtapa = hojeLocalYMD();
  const temporadaUtil = (temporadas||[]).some(tp => !tp.data_fim || String(tp.data_fim).slice(0,10) >= hojeEtapa);
  const etapaJogadores = {
    titulo: t("menu.jogadores"), icone: "👕", menu: "jogadores",
    descricao: t(ehTurmaFechada ? "inicio.turma_jog_desc" : "inicio.jog_desc"),
    exemplo: t("inicio.jog_ex"),
    detalhe: t("inicio.etapa_jogadores_contagem", { n: jogadoresAtivos, min: minJogadores }),
    concluido: jogadoresAtivos >= minJogadores, obrigatorio: true,
    dica: t(ehTurmaFechada ? "inicio.turma_jog_dica" : "inicio.jog_dica"),
  };
  const etapaTemporada = {
    titulo: t("inicio.etapa_temporada"), icone: "📆", menu: "temporadas",
    descricao: t(ehTurmaFechada ? "inicio.turma_temp_desc" : "inicio.temp_desc"),
    exemplo: t(ehTurmaFechada ? "inicio.temp_ex" : "inicio.temp_ex2"),
    concluido: temporadaUtil, obrigatorio: true,
    dica: t(ehTurmaFechada ? "inicio.turma_temp_dica" : "inicio.temp_dica"),
  };
  const etapas = (ehTurmaFechada ? [
    etapaJogadores,
    etapaTemporada,
    {
      titulo: t("menu.times_internos"), icone: "🎽", menu: "times_internos",
      descricao: t("inicio.turma_ti_desc"),
      exemplo: t("inicio.turma_ti_ex"),
      detalhe: t("inicio.etapa_times_contagem", { n: (timesInternos||[]).length, min: 2 }),
      concluido: (timesInternos||[]).length >= 2, obrigatorio: true,
      dica: t("inicio.turma_ti_dica"),
    },
    {
      titulo: t("menu.encontros"), icone: "📅", menu: "partidas",
      descricao: t("inicio.turma_enc_desc"),
      exemplo: t("inicio.turma_enc_ex"),
      concluido: (encontros||[]).some(e => e.status !== "cancelado"), obrigatorio: true,
      dica: t("inicio.turma_enc_dica"),
    },
  ] : [
    etapaJogadores,
    etapaTemporada,
    {
      titulo: t("menu.campos"), icone: "🏟️", menu: "campos",
      descricao: t("inicio.campos_desc"),
      exemplo: t("inicio.campos_ex"),
      concluido: (campos||[]).length > 0, obrigatorio: true,
      dica: t("inicio.campos_dica"),
    },
    {
      titulo: t("menu.adversarios"), icone: "⚔️", menu: "adversarios",
      descricao: t("inicio.adv_desc"),
      exemplo: t("inicio.adv_ex"),
      concluido: (adversarios||[]).length > 0, obrigatorio: true,
      dica: t("inicio.adv_dica"),
    },
    {
      titulo: t("menu.partidas"), icone: "📅", menu: "partidas",
      descricao: t("inicio.part_desc"),
      exemplo: t("inicio.part_ex"),
      concluido: (partidas||[]).some(pp => pp.cancelada !== "S"), obrigatorio: true,
      dica: t("inicio.part_dica"),
    },
  ]).map((etapa, i) => ({ ...etapa, numero: i + 1 }));


  const concluidas = etapas.filter(e => e.concluido).length;
  const pct = Math.round((concluidas / etapas.length) * 100);
  const proxima = etapas.find(e => !e.concluido);
  const configurado = pct === 100 || readOnly; // demo/somente-leitura nao recebe onboarding de cadastro

  // ── Dados operacionais (para a Home pós-configuração) ──
  const agora = agoraParede(); // relógio da parede (SP), comparável com dataParede()
  const hojeYMD = hojeLocalYMD();
  const partidasValidas = (partidas || []).filter(p => p.cancelada !== "S");
  const proximaPartida = !ehTurmaFechada ? proximaPartidaInicio(partidasValidas, agora) : null;
  const pendentesPlacar = !ehTurmaFechada ? partidasValidas.filter(p => p.data && dataParede(p.data) < agora && p.gols_marcados === null) : [];
  const ultimoResultado = !ehTurmaFechada ? [...partidasValidas].reverse().find(p => p.gols_marcados !== null) : null;
  const encontrosLista = (encontros || []);
  const proximoEncontro = ehTurmaFechada ? encontrosLista.find(e => e.data && String(e.data).split("T")[0] >= hojeYMD) : null;
  const ultimoEncontro  = ehTurmaFechada ? [...encontrosLista].reverse().find(e => e.data && String(e.data).split("T")[0] < hojeYMD) : null;
  const resUlt = ultimoResultado ? (
    ultimoResultado.gols_marcados > ultimoResultado.gols_sofridos ? { label:t("inicio.vitoria"), cor:C.win } :
    ultimoResultado.gols_marcados < ultimoResultado.gols_sofridos ? { label:t("inicio.derrota"), cor:C.loss } :
    { label:t("inicio.empate"), cor:C.draw }
  ) : null;

  if (configurado) return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>

      {/* Escolha do modo de registro de gols (só para times normais que ainda não definiram) */}
      {!ehTurmaFechada && time && !time.modo_gol && (
        <EscolherModoGol idTime={idTime} time={time} show={show} onDefinido={onModoGolDefinido} readOnly={readOnly} />
      )}

      {/* ── Card herói: o próximo compromisso do time ── */}
      {(!ehTurmaFechada ? proximaPartida : proximoEncontro) ? (
        <Card style={{ padding:"24px 28px", background:"linear-gradient(135deg,#103D2A,#14422E)", border:`1px solid ${C.gold}55` }}>
          <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.12em", marginBottom:6 }}>
            {ehTurmaFechada ? t("inicio.proximo_encontro") : t("inicio.proxima_partida")}
          </div>
          {!ehTurmaFechada ? (
            <>
              <div style={{ fontSize:24, fontWeight:800, color:C.cream, marginBottom:4 }}>
                {proximaPartida.id_adversario ? (proximaPartida.adversario?.nome || t("inicio.adversario")) : t("inicio.procurando_adv")}
              </div>
              <div style={{ fontSize:14, color:C.dim, marginBottom:16 }}>
                📅 {fmtData(proximaPartida.data)} · {fmtHora(proximaPartida.data)}
              </div>
            </>
          ) : (
            <div style={{ fontSize:24, fontWeight:800, color:C.cream, marginBottom:16 }}>
              📅 {fmtDataA(proximoEncontro.data)}
            </div>
          )}
          <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
            <Btn onClick={() => onNavegar("partidas")}>{ehTurmaFechada ? t("inicio.abrir_encontro") : t("inicio.abrir_partida")}</Btn>
            {!readOnly && <span style={{ alignSelf:"center", fontSize:13, color:C.dim }}>
              {ehTurmaFechada ? t("inicio.organize_presenca") : t("inicio.convoque")}
            </span>}
          </div>
        </Card>
      ) : (
        <Card style={{ padding:"24px 28px", background:"linear-gradient(135deg,#103D2A,#14422E)" }}>
          <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.12em", marginBottom:6 }}>{t("inicio.agenda")}</div>
          <div style={{ fontSize:20, fontWeight:800, color:C.cream, marginBottom:12 }}>{ehTurmaFechada ? t("inicio.nenhum_encontro") : t("inicio.nenhuma_partida")}</div>
          <Btn onClick={() => onNavegar("partidas")}>{readOnly ? t(ehTurmaFechada ? "inicio.abrir_encontro" : "inicio.abrir_partida") : <>+ {ehTurmaFechada ? t("inicio.registrar_encontro") : t("inicio.marcar_partida")}</>}</Btn>
        </Card>
      )}

      {/* ── Pendências: partidas passadas sem placar ── */}
      {pendentesPlacar.length > 0 && (
        <button onClick={() => onNavegar("partidas")}
          style={{ textAlign:"left", background:C.gold+"14", border:`1px solid ${C.gold}`, borderRadius:12,
            padding:"16px 20px", cursor:"pointer", fontFamily:"inherit", color:C.cream,
            display:"flex", alignItems:"center", gap:14 }}>
          <span style={{ fontSize:24 }} aria-hidden="true">⚠️</span>
          <span style={{ flex:1 }}>
            <span style={{ fontWeight:800, color:C.gold }}>{t(pendentesPlacar.length === 1 ? "inicio.sem_placar_sing" : "inicio.sem_placar_plur", { n: pendentesPlacar.length })}</span>
            {!readOnly && <span style={{ display:"block", fontSize:13, color:C.dim, marginTop:2 }}>{t("inicio.lancar_resultados")}</span>}
          </span>
          <span style={{ color:C.gold, fontSize:20 }} aria-hidden="true">›</span>
        </button>
      )}

      {/* ── Último resultado ── */}
      {!ehTurmaFechada && ultimoResultado && (
        <Card style={{ padding:"18px 22px", display:"flex", alignItems:"center", gap:16, flexWrap:"wrap" }}>
          <div style={{ flex:1, minWidth:180 }}>
            <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:4 }}>{t("inicio.ultimo_resultado")}</div>
            <div style={{ fontSize:18, fontWeight:800, color:C.cream }}>
              <span style={{ color:resUlt.cor }}>{ultimoResultado.gols_marcados} × {ultimoResultado.gols_sofridos}</span>
              {" "}vs {ultimoResultado.adversario?.nome || t("inicio.adversario")}
            </div>
            <div style={{ fontSize:13, color:C.dim, marginTop:2 }}>{fmtData(ultimoResultado.data)}</div>
          </div>
          <Badge label={resUlt.label} cor={resUlt.cor} />
        </Card>
      )}
      {ehTurmaFechada && ultimoEncontro && (
        <Card style={{ padding:"18px 22px" }}>
          <div style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:4 }}>{t("inicio.ultimo_encontro")}</div>
          <div style={{ fontSize:18, fontWeight:800, color:C.cream }}>📅 {fmtDataA(ultimoEncontro.data)}</div>
        </Card>
      )}

      {/* Dicas do dia (rodízio diário) */}
      <DicasDoDia ehTurmaFechada={ehTurmaFechada} onNavegar={onNavegar} />

      {/* Aniversariantes do mês */}
      <AniversariantesDoMes idTime={idTime} />

      {/* Checklist de configuração: recolhido, para consulta */}
      <details>
        <summary style={{ cursor:"pointer", fontSize:13, color:C.dim, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.08em", listStyle:"none", padding:"4px 0" }}>
          {t("inicio.rever_etapas")} <span style={{ color:C.win }}>({concluidas}/{etapas.length} ✓)</span>
        </summary>
        <div style={{ display:"flex", flexDirection:"column", gap:6, marginTop:10 }}>
          {etapas.map(etapa => (
            <button key={etapa.numero} onClick={() => onNavegar(etapa.menu)}
              style={{ textAlign:"left", background:C.surface, border:`1px solid ${C.border}`, borderRadius:10,
                padding:"10px 16px", cursor:"pointer", fontFamily:"inherit", color:C.cream, fontSize:13,
                display:"flex", alignItems:"center", gap:10 }}>
              <span aria-hidden="true">{etapa.concluido ? "✅" : etapa.icone}</span>
              <span style={{ fontWeight:700 }}>{etapa.titulo}</span>
              <span style={{ marginLeft:"auto", color:C.gold }} aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      </details>

      {/* Convite para avaliar o app */}
      <Card style={{ padding:"20px 24px", background:`linear-gradient(135deg, ${C.surface}, ${C.surf2})`, border:`1px solid ${C.gold}55` }}>
        <div style={{ display:"flex", alignItems:"center", gap:16, flexWrap:"wrap" }}>
          <div style={{ fontSize:34 }} aria-hidden="true">⭐</div>
          <div style={{ flex:1, minWidth:200 }}>
            <div style={{ fontWeight:800, fontSize:16, color:C.cream, marginBottom:4 }}>{t("inicio.gostando")}</div>
            <div style={{ fontSize:13, color:C.dim, lineHeight:1.5 }}>{t("inicio.deixe_avaliacao")}</div>
          </div>
          <Btn onClick={() => onNavegar("avaliar")} disabled={readOnly} style={{ fontSize:13, whiteSpace:"nowrap" }}>{readOnly ? t("comum.somente_leitura") : t("inicio.avaliar_app")}</Btn>
        </div>
      </Card>
    </div>
  );

  // ── Modo onboarding: a configuração ainda não terminou ──
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>

      {/* Escolha do modo de registro de gols (só para times normais que ainda não definiram) */}
      {!ehTurmaFechada && time && !time.modo_gol && (
        <EscolherModoGol idTime={idTime} time={time} show={show} onDefinido={onModoGolDefinido} readOnly={readOnly} />
      )}

      {/* Header de boas-vindas */}
      <Card style={{ padding:"24px 28px", background:"linear-gradient(135deg,#103D2A,#14422E)" }}>
        <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.12em", marginBottom:6 }}>
          {t("inicio.bemvindo")}
        </div>
        <h2 style={{ fontSize:22, fontWeight:800, color:C.cream, margin:"0 0 12px" }}>
          {pct === 100 ? t("inicio.config_completa") : t("inicio.configure_passos", { n: etapas.length })}
        </h2>

        {/* Barra de progresso */}
        <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:12 }}>
          <div role="progressbar" aria-label={t("inicio.progresso_config")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${pct}%`} style={{ flex:1, height:10, background:C.bg, borderRadius:5, overflow:"hidden" }}>
            <div style={{ width:`${pct}%`, height:"100%", background:C.gold, borderRadius:5, transition:"width 0.4s" }}/>
          </div>
          <span style={{ fontSize:14, fontWeight:800, color:C.gold, minWidth:40 }}>{pct}%</span>
        </div>

        <div style={{ fontSize:13, color:C.dim }}>
          {t("inicio.etapas_concluidas", { n: concluidas, total: etapas.length })}
          {proxima && <> · <span style={{ color:C.cream }}>{t("inicio.proxima_etapa", { titulo: proxima.titulo })}</span></>}
        </div>
        {pct === 100 && (
          <div style={{ marginTop:14, padding:"12px 16px", background:`${C.win}22`, border:`1px solid ${C.win}66`, borderRadius:10, fontSize:14, color:C.cream, fontWeight:600 }}>
            {t("inicio.tudo_pronto")}
          </div>
        )}
      </Card>

      {/* Aniversariantes do mês */}
      <AniversariantesDoMes idTime={idTime} />

      {/* Dicas do dia (rodízio diário) */}
      <DicasDoDia ehTurmaFechada={ehTurmaFechada} onNavegar={onNavegar} />

      {/* Lista de etapas */}
      <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
        {etapas.map((etapa) => {
          const bloqueado = false; // v1.54: ordem livre, a lista é sugestão

          return (
            <button key={etapa.numero}
              onClick={() => !bloqueado && onNavegar(etapa.menu)}
              disabled={bloqueado}
              style={{
                background: etapa.concluido ? C.surf2 : C.surface,
                border: `1px solid ${etapa.concluido ? C.win+"55" : bloqueado ? C.border : C.gold+"44"}`,
                borderRadius: 12,
                padding: "16px 20px",
                cursor: bloqueado ? "not-allowed" : "pointer",
                opacity: bloqueado ? 0.5 : 1,
                display: "flex",
                alignItems: "center",
                gap: 16,
                transition: "all 0.15s",
                width: "100%",
                textAlign: "left",
                fontFamily: "inherit",
                color: "inherit",
                fontSize: "inherit",
              }}
              onMouseEnter={e => { if (!bloqueado) e.currentTarget.style.background = C.surf2; }}
              onMouseLeave={e => { e.currentTarget.style.background = etapa.concluido ? C.surf2 : C.surface; }}
            >
              {/* Número/check */}
              <div style={{
                width: 44, height: 44, borderRadius: "50%", flexShrink: 0,
                background: etapa.concluido ? C.win+"33" : bloqueado ? C.surf2 : C.gold+"22",
                border: `2px solid ${etapa.concluido ? C.win : bloqueado ? C.border : C.gold}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: etapa.concluido ? 20 : 18,
              }}>
                {etapa.concluido ? "✅" : bloqueado ? "🔒" : etapa.icone}
              </div>

              {/* Conteúdo */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 3 }}>
                  <span style={{ fontWeight: 800, fontSize: 15, color: etapa.concluido ? C.win : C.cream }}>
                    {etapa.numero}. {etapa.titulo}
                  </span>
                  {etapa.concluido && (
                    <span style={{ fontSize: 12, color: C.win, background: C.win+"22", border:`1px solid ${C.win}44`, borderRadius:4, padding:"1px 6px", fontWeight:700 }}>
                      {t("inicio.concluido")}
                    </span>
                  )}
                  {!etapa.concluido && !bloqueado && proxima?.numero === etapa.numero && (
                    <span style={{ fontSize: 12, color: C.gold, background: C.gold+"22", border:`1px solid ${C.gold}44`, borderRadius:4, padding:"1px 6px", fontWeight:700 }}>
                      {t("inicio.proximo_badge")}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 13, color: C.dim, marginBottom: 3 }}>{etapa.descricao}{etapa.detalhe ? <> · <span style={{ color: etapa.concluido ? C.win : C.gold, fontWeight:700 }}>{etapa.detalhe}</span></> : null}</div>
                <div style={{ fontSize: 12, color: C.dim, fontStyle: "italic" }}>{etapa.exemplo}</div>
                {!etapa.concluido && !bloqueado && (
                  <div style={{ fontSize: 12, color: C.gold, marginTop: 4 }}>ℹ️ {etapa.dica}</div>
                )}
              </div>

              {/* Seta */}
              {!bloqueado && (
                <span style={{ color: etapa.concluido ? C.win : C.gold, fontSize: 20, flexShrink: 0 }} aria-hidden="true">›</span>
              )}
            </button>
          );
        })}
      </div>

      {pct === 100 && (
        <Card style={{ padding:"20px 24px", textAlign:"center", background:C.win+"11", border:`1px solid ${C.win}44` }}>
          <div style={{ fontSize:32, marginBottom:8 }}>🎉</div>
          <div style={{ fontWeight:800, fontSize:18, color:C.win, marginBottom:6 }}>{t("inicio.sistema_configurado")}</div>
          <div style={{ fontSize:13, color:C.dim }}>
            {t("inicio.agora_partidas_antes")}<strong style={{color:C.cream}}>{t("menu.partidas")}</strong>{t("inicio.agora_partidas_depois")}
          </div>
        </Card>
      )}

      {/* Convite para avaliar o app */}
      <Card style={{ padding:"20px 24px", background:`linear-gradient(135deg, ${C.surface}, ${C.surf2})`, border:`1px solid ${C.gold}55` }}>
        <div style={{ display:"flex", alignItems:"center", gap:16, flexWrap:"wrap" }}>
          <div style={{ fontSize:34 }}>⭐</div>
          <div style={{ flex:1, minWidth:200 }}>
            <div style={{ fontWeight:800, fontSize:16, color:C.cream, marginBottom:4 }}>{t("inicio.gostando")}</div>
            <div style={{ fontSize:13, color:C.dim, lineHeight:1.5 }}>{t("inicio.deixe_avaliacao")}</div>
          </div>
          <Btn onClick={() => onNavegar("avaliar")} disabled={readOnly} style={{ fontSize:13, whiteSpace:"nowrap" }}>{readOnly ? t("comum.somente_leitura") : t("inicio.avaliar_app")}</Btn>
        </div>
      </Card>
    </div>
  );
}


// ══════════════════════════════════════════════════════════════
// CONTROLE DE MENSALIDADES
// ══════════════════════════════════════════════════════════════

export function PaginaAvaliar({ idTime, meusTimes, session, show, onEnviado, readOnly, onPendenteSemSalvar }) {
  const { t } = useIdioma();
  const [nota, setNota] = useState(0);
  const [hover, setHover] = useState(0);
  const [texto, setTexto] = useState("");
  const [publicar, setPublicar] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  // v1.117 (M-T1): nota/texto digitados sem enviar entram na guarda
  // unica do Admin (trocar modulo/time, Voltar, Sair, fechar aba).
  const avaliarPendente = !readOnly && !enviado && (nota > 0 || !!texto.trim() || !publicar);
  usePendenteSemSalvar(avaliarPendente, onPendenteSemSalvar);

  // Time atual do admin (para snapshot de nome do time e preview do escudo)
  const vinculo = (meusTimes || []).find(vt => vt.id_time === idTime) || (meusTimes || [])[0];
  const nomeTime = vinculo?.time?.nome || t("avaliar.meu_time");
  const escudoUrl = vinculo?.time?.escudo_url || null;
  const meuNome = (typeof emailUsuarioLogado === "function" ? emailUsuarioLogado() : null) || t("aval.gestor");
  // nome de exibição: usa a parte antes do @ do email como fallback amigável
  const nomeExib = meuNome.includes("@") ? meuNome.split("@")[0] : meuNome;

  async function enviar() {
    if (!nota) { show(t("avaliar.erro_nota"), "error"); return; }
    if (!texto.trim()) { show(t("avaliar.erro_texto"), "error"); return; }
    if (texto.trim().length > 500) { show(t("avaliar.erro_tamanho"), "error"); return; }
    setEnviando(true);
    try {
      await api.post("avaliacao", {
        user_id: session?.user?.id,
        id_time: idTime || vinculo?.id_time || null,
        nota,
        texto: texto.trim(),
        publicar_identidade: publicar,
        nome_exibicao: publicar ? nomeExib : null,
        nome_time: publicar ? nomeTime : null,
        status: "pendente",
      });
      setEnviado(true);
      onEnviado && onEnviado();
    } catch (e) {
      show(/avaliacao_limite|avaliacao_demo/.test(String(e.detalheCru || e.message || e)) ? t("avaliar.erro_limite") : t("avaliar.erro_enviar") + (e.message || e), "error");
    } finally { setEnviando(false); }
  }

  if (enviado) {
    return (
      <Card>
        <div style={{ textAlign:"center", padding:"30px 20px" }}>
          <div style={{ fontSize:52, marginBottom:16 }}>🎉</div>
          <div style={{ fontSize:20, fontWeight:800, color:C.cream, marginBottom:10 }}>{t("avaliar.enviada")}</div>
          <div style={{ fontSize:14, color:C.dim, maxWidth:440, margin:"0 auto", lineHeight:1.6 }}>
            {t("avaliar.obrigado")}
          </div>
        </div>
      </Card>
    );
  }

  const estrelaAtiva = hover || nota;
  return (
    <Card>
      <h2 style={{ fontSize:22, fontWeight:800, color:C.cream, margin:"0 0 6px" }}>{t("avaliar.titulo")}</h2>
      <div style={{ fontSize:14, color:C.dim, marginBottom:26, lineHeight:1.5 }}>
        {t("avaliar.intro")}
      </div>

      <div id="avaliar-que-nota" style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:10 }}>{t("avaliar.que_nota")}</div>
      <div role="radiogroup" aria-labelledby="avaliar-que-nota" style={{ marginBottom:6, display:"flex" }}
        onKeyDown={(e) => {
          if (!["ArrowRight","ArrowUp","ArrowLeft","ArrowDown"].includes(e.key)) return;
          e.preventDefault();
          const delta = (e.key === "ArrowRight" || e.key === "ArrowUp") ? 1 : -1;
          const nova = Math.min(5, Math.max(1, (nota || 0) + delta));
          setNota(nova);
          const alvo = e.currentTarget.querySelector(`[data-estrela="${nova}"]`);
          if (alvo) alvo.focus();
        }}>
        {[1,2,3,4,5].map(n => (
          <button key={n} type="button" role="radio" aria-checked={nota === n} data-estrela={n}
            tabIndex={nota === n || (!nota && n === 1) ? 0 : -1}
            aria-label={t("avaliar.estrela_aria", { n })}
            disabled={readOnly} onClick={() => setNota(n)} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)}
            onFocus={() => setHover(n)} onBlur={() => setHover(0)}
            style={{ background:"none", border:"none", padding:"0 3px", minWidth:44, minHeight:44, fontSize:44, lineHeight:1, cursor:"pointer", color: n <= estrelaAtiva ? C.gold : C.borderCampo, transition:"color .1s" }}>
            <span aria-hidden="true">★</span>
          </button>
        ))}
      </div>
      <div style={{ fontSize:13, color:C.dim, marginBottom:24 }}>{nota ? t("avaliar.deu_nota", { n: nota }) : t("avaliar.toque_estrelas")}</div>

      <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:10 }}>{t("avaliar.experiencia")}</div>
      <textarea aria-label={t("avaliar.experiencia")} disabled={readOnly} value={texto} onChange={e => setTexto(e.target.value.slice(0,500))} rows={4}
        placeholder={t("avaliar.placeholder")}
        style={{ width:"100%", background:C.bg, border:`1px solid ${C.borderCampo}`, borderRadius:10, color:C.cream, fontFamily:"inherit", fontSize:14, padding:"14px 16px", resize:"vertical", boxSizing:"border-box", lineHeight:1.5 }}/>
      <div style={{ fontSize:12, color:C.dim, textAlign:"right", marginTop:4, marginBottom:22 }}>{texto.length} / 500</div>

      <label style={{ display:"flex", alignItems:"flex-start", gap:12, background:C.bg, border:`1px solid ${C.border}`, borderRadius:10, padding:16, marginBottom:14, cursor:"pointer" }}>
        <input type="checkbox" disabled={readOnly} checked={publicar} onChange={e => setPublicar(e.target.checked)} style={{ width:20, height:20, marginTop:2, flexShrink:0, accentColor:C.gold }}/>
        <div style={{ fontSize:13, color:C.cream, lineHeight:1.5 }}>
          <b style={{ color:C.gold }}>{t("avaliar.publicar")}</b><br/>
          {t("avaliar.publicar_desc")}
          <div style={{ display:"flex", alignItems:"center", gap:10, marginTop:10, paddingTop:10, borderTop:`1px solid ${C.border}` }}>
            {publicar && escudoUrl
              ? <img loading="lazy" decoding="async" src={escudoUrl} alt="" style={{ width:32, height:32, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }} onError={e => { e.currentTarget.style.display="none"; }}/>
              : <div style={{ width:32, height:32, borderRadius:"50%", background:C.surf2, border:`2px solid ${C.dim}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:15, fontWeight:900, color:C.cream }}>{publicar ? (nomeTime[0]||"?").toUpperCase() : "?"}</div>}
            <div style={{ fontSize:13, color:C.dim }}>
              {t("avaliar.aparecer_como")} <b style={{ color:C.cream }}>{publicar ? `${nomeExib} · ${nomeTime}` : t("aval.gestor_amador")}</b>
            </div>
          </div>
        </div>
      </label>

      <div style={{ background:`${C.gold}1F`, border:`1px solid ${C.gold}`, borderRadius:10, padding:"14px 16px", fontSize:13, color:C.cream, lineHeight:1.5, marginBottom:22 }}>
        {t("avaliar.analise")}
      </div>

      <div style={{ display:"flex", gap:10, justifyContent:"flex-end", alignItems:"center" }}>
        {avaliarPendente && <span role="status" style={{ marginRight:"auto", fontSize:13, color:C.gold, fontWeight:700 }}>{t("config.alteracoes_nao_salvas")}</span>}
        <Btn onClick={enviar} disabled={readOnly || enviando || !texto.trim() || !nota}>{readOnly ? t("comum.somente_leitura") : enviando ? t("login.enviando") : t("avaliar.enviar")}</Btn>
      </div>
    </Card>
  );
}

export function PaginaIndique({ show }) {
  const { t } = useIdioma();
  const recursos = [
    ["📅", t("home.hero.item1_tit"), t("home.hero.item1_desc")],
    ["📋", t("home.hero.item2_tit"), t("home.hero.item2_desc")],
    ["📊", t("indique.estatisticas_tit"), t("indique.estatisticas_desc")],
    ["💰", t("home.hero.item3_tit"), t("home.hero.item3_desc")],
    ["🧾", t("menu.mensalidades"), t("indique.mensalidades_desc")],
    ["🎟️", t("home.hero.item4_tit"), t("home.hero.item4_desc")],
    ["✅", t("indique.presenca_tit"), t("indique.presenca_desc")],
    ["🎲", t("indique.sorteio_tit"), t("indique.sorteio_desc")],
    ["🔒", t("home.hero.item5_tit"), t("home.hero.item5_desc")],
  ];
  async function copiarLink() {
    try { await navigator.clipboard.writeText("https://nerddocampo.com.br"); show && show(t("indique.link_copiado"), "success"); }
    catch { show && show("nerddocampo.com.br", "success"); }
  }
  async function compartilhar() {
    const texto = t("indique.texto_share");
    try { if (navigator.share) { await navigator.share({ text: texto }); return; } } catch { /* cancelou */ }
    copiarLink();
  }
  return (
    <Card>
      <div style={{ textAlign:"center", marginBottom:24 }}>
        <h2 style={{ fontSize:20, fontWeight:800, color:C.cream, margin:"0 0 8px" }}>{t("indique.titulo")}</h2>
        <div style={{ fontSize:14, color:C.dim, maxWidth:560, margin:"0 auto", lineHeight:1.6 }}>
          {t("indique.intro")}
        </div>
      </div>

      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(150px, 1fr))", gap:12, marginBottom:28 }}>
        {recursos.map(([ic, tit, desc]) => (
          <div key={tit} style={{ background:C.bg, border:`1px solid ${C.border}`, borderRadius:12, padding:"16px 14px", textAlign:"left" }}>
            <div style={{ fontSize:24, marginBottom:6 }}>{ic}</div>
            <div style={{ fontSize:13, fontWeight:800, color:C.gold, marginBottom:4 }}>{tit}</div>
            <div style={{ fontSize:13, color:C.dim, lineHeight:1.5 }}>{desc}</div>
          </div>
        ))}
      </div>

      <div style={{ textAlign:"center", marginBottom:24 }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:5, marginBottom:6, flexWrap:"wrap" }}>
          <span style={{ fontSize:14, color:C.dim, marginRight:6 }}>{t("home.preco.pergunta")}</span>
          <span style={{ fontSize:26, fontWeight:900, color:C.cream }}>R$</span>
          <span style={{ fontSize:32, lineHeight:1 }} role="img" aria-label={t("login.zero")}>⚽</span>
          <span style={{ fontSize:26, fontWeight:900, color:C.cream }}>,00</span>
          <span style={{ fontSize:14, color:C.gold, fontWeight:800, marginLeft:6 }}>{t("home.preco.zero")}</span>
        </div>
        <div style={{ fontSize:13, color:C.dim }}>{t("home.preco.legenda")}</div>
      </div>

      <div style={{ display:"flex", gap:12, justifyContent:"center", flexWrap:"wrap" }}>
        <Btn onClick={compartilhar} style={{ fontSize:14 }}>{t("indique.compartilhar")}</Btn>
        <a href="/conheca" target="_blank" rel="noopener noreferrer" style={{ background:"none", border:`1px solid ${C.gold}`, borderRadius:10, color:C.gold, fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"12px 24px", cursor:"pointer", textDecoration:"none", display:"inline-block" }}>
          {t("indique.ver_apresentacao")}
        </a>
        <a href="/?cadastro=1" target="_blank" rel="noopener noreferrer" style={{ background:C.gold, border:"none", borderRadius:10, color:"#0B3D2E", fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"12px 24px", cursor:"pointer", textDecoration:"none", display:"inline-block" }}>
          {t("indique.solicitar_time")}
        </a>
      </div>
      <div style={{ textAlign:"center", marginTop:18, fontSize:13, color:C.dim, fontStyle:"italic" }}>
        {t("indique.rodape")}
      </div>
    </Card>
  );
}

export const DICAS = [
  { ic:"📥", id:"planilha" },
  { ic:"📅", id:"use_o_que_precisar" },
  { ic:"📲", id:"imagens_grupo" },
  { ic:"🏆", id:"elege_craque" },
  { ic:"👑", id:"craque_ano" },
  { ic:"✅", id:"presenca_link" },
  { ic:"⚽", id:"escalacao" },
  { ic:"🎯", id:"gols_assistencia" },
  { ic:"💰", id:"mensalidade" },
  { ic:"💵", id:"caixa" },
  { ic:"🎉", id:"eventos" },
  { ic:"📊", id:"vitrine" },
  { ic:"👥", id:"um_login" },
  { ic:"🎂", id:"idade" },
  { ic:"📈", id:"relatorio" },
  { ic:"📍", id:"link_local" },
  { ic:"📅", id:"remarcou" },
  { ic:"🕐", id:"horario" },
];
export const DICAS_TURMA = [
  { ic:"🎽", id:"times_internos" },
  { ic:"🧺", id:"lavagem" },
  { ic:"🤝", id:"financeiro_encontro" },
];

// Duas dicas por dia, girando pela data: no dia seguinte entram as próximas da lista.
// Estável dentro do mesmo dia (abrir várias vezes mostra as mesmas) e sem guardar nada.
export function DicasDoDia({ ehTurmaFechada, onNavegar, quantas = 2 }) {
  const { t } = useIdioma();
  const lista = ehTurmaFechada ? [...DICAS, ...DICAS_TURMA] : DICAS;
  const hoje = new Date();
  const diaAno = Math.floor((hoje - new Date(hoje.getFullYear(), 0, 0)) / 86400000);
  const inicio = (diaAno * quantas) % lista.length;
  const doDia = Array.from({ length: Math.min(quantas, lista.length) }, (_, k) => lista[(inicio + k) % lista.length]);

  return (
    <Card style={{ padding:"14px 18px", border:`1px solid ${C.gold}55` }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:8 }}>
        <span style={{ fontSize:12, color:C.gold, fontWeight:800, textTransform:"uppercase", letterSpacing:"0.08em" }}>{t("dicas.voce_sabia")}</span>
        {onNavegar && (
          <button onClick={() => onNavegar("dicas")}
            style={{ background:"none", border:"none", color:C.dim, fontSize:12, textDecoration:"underline", cursor:"pointer", fontFamily:"inherit", padding:0 }}>
            {t("dicas.ver_todas")}
          </button>
        )}
      </div>
      {doDia.map((dica, i) => (
        <div key={dica.id} style={{ display:"flex", gap:11, alignItems:"flex-start", padding:"9px 0", borderTop: i === 0 ? "none" : `1px solid ${C.border}` }}>
          <span style={{ fontSize:20, flexShrink:0, lineHeight:1.2 }} aria-hidden="true">{dica.ic}</span>
          <div>
            <div style={{ fontSize:13, fontWeight:700, color:C.gold, marginBottom:2 }}>{t(`dicas.${dica.id}_tit`)}</div>
            <div style={{ fontSize:13, color:C.cream, lineHeight:1.45 }}>{t(`dicas.${dica.id}_curta`)}</div>
          </div>
        </div>
      ))}
      <div style={{ borderTop:`1px solid ${C.border}`, marginTop:4, paddingTop:9, fontSize:12, color:C.dim, textAlign:"center", fontStyle:"italic" }}>
        {t("dicas.volte_amanha")}
      </div>
    </Card>
  );
}

// ── Premiação / Lenda do Ano ──────────────────────────────────
// Categorias que somam pontos na Lenda. As "por colocação" (Fair Play e
// Assiduidade) pontuam pela posição; as demais, proporcional ao valor
// (valor/líder × 100). Cavalo do Ano fica FORA da Lenda (troféu de zoeira).
export const PREMIO_CATS = [
  { id:"craque",        peso:"peso_craque",        ic:"⭐", nome:"Craque do Ano",  sub:"votos da galera",    campo:"craque_titulos",  modo:"prop", unidade:"voto" },
  { id:"artilheiro",    peso:"peso_artilheiro",    ic:"🥅", nome:"Artilheiro",      sub:"gols na temporada",  campo:"gols",            modo:"prop", unidade:"gol" },
  { id:"garcom",        peso:"peso_garcom",        ic:"🅰️", nome:"Garçom",          sub:"assistências",       campo:"assistencias",    modo:"prop", unidade:"assist." },
  { id:"assiduidade",   peso:"peso_assiduidade",   ic:"🎯", nome:"Assiduidade",     sub:"presença nos jogos", campo:"jogos",           modo:"pos",  unidade:"jogo" },
  { id:"fairplay",      peso:"peso_fairplay",      ic:"🕊️", nome:"Fair Play",       sub:"menos cartões",      campo:"cartoes",         modo:"posinv", unidade:"cartão" },
  { id:"aproveitamento",peso:"peso_aproveitamento",ic:"📈", nome:"Aproveitamento",  sub:"% de vitórias",      campo:"aproveitamento_pct", modo:"prop", unidade:"%" },
  { id:"rodizio",       peso:"peso_rodizio",       ic:"🍊", nome:"Rei do rodízio",  sub:"turma fechada",      campo:"vitorias_internas", modo:"prop", unidade:"vitória", tf:true },
  { id:"lavagem",       peso:"peso_lavagem",       ic:"🧺", nome:"Colega da lavagem", sub:"turma fechada",    campo:"lavagens",        modo:"prop", unidade:"lavagem", tf:true },
];

// Pontos de posição: 1º=100 e cai proporcional até o último colocado.
export function _pontosPorColocacao(n, i) { return n <= 1 ? 100 : Math.round((100 * (n - i)) / n); }

// Calcula os pontos (0–100) de uma categoria para uma lista de jogadores já filtrada.
export function _rankearCategoria(lista, cat) {
  const comValor = lista
    .map(j => ({ ...j, _valor: Number(j[cat.campo] || 0) }))
    .filter(j => cat.modo === "posinv" ? true : j._valor > 0); // no fair play, zero cartão é o melhor
  if (cat.modo === "prop") {
    const lider = Math.max(...comValor.map(j => j._valor), 0);
    const rank = comValor
      .map(j => ({ ...j, _pts: lider > 0 ? Math.round((100 * j._valor) / lider) : 0 }))
      .sort((a, b) => b._valor - a._valor);
    return rank;
  }
  // "pos": mais é melhor (assiduidade). "posinv": menos é melhor (fair play).
  const ordenada = [...comValor].sort((a, b) =>
    cat.modo === "posinv" ? a._valor - b._valor : b._valor - a._valor);
  const n = ordenada.length;
  return ordenada.map((j, i) => ({ ...j, _pts: _pontosPorColocacao(n, i) }));
}

// v1.116 (M-T3): fora da pagina p/ nao remontar a cada render
// (remontar derrubava o foco do teclado a cada +/-).
export function StepperPremiacao({ valor, readOnly, onPasso, rotuloDiminuir, rotuloAumentar, rotuloValor }) {
  return (
    <span style={{ display:"flex", alignItems:"center", flexShrink:0 }}>
      <button type="button" className="ndc-stepper-btn" aria-label={rotuloDiminuir} onClick={() => onPasso(-1)} disabled={readOnly} style={{ width:30, height:30, border:`1px solid ${C.border}`, background:C.surf2, color:C.cream, fontSize:17, fontWeight:700, cursor:readOnly?"default":"pointer", borderRadius:"7px 0 0 7px" }}>−</button>
      <span role="status" aria-live="polite" aria-label={rotuloValor} style={{ width:38, height:30, borderTop:`1px solid ${C.border}`, borderBottom:`1px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:15, fontWeight:800, color:Number(valor)>0?C.gold:C.dim, background:C.bg }}>{valor}</span>
      <button type="button" className="ndc-stepper-btn" aria-label={rotuloAumentar} onClick={() => onPasso(+1)} disabled={readOnly} style={{ width:30, height:30, border:`1px solid ${C.border}`, background:C.surf2, color:C.cream, fontSize:17, fontWeight:700, cursor:readOnly?"default":"pointer", borderRadius:"0 7px 7px 0" }}>+</button>
    </span>
  );
}

export function PaginaPremiacao({ idTime, temporada, ehTurmaFechada, show, readOnly, onPendenteSemSalvar }) {
  const { t } = useIdioma();
  const { data: cfgRaw, loading: loadCfg, reload: reloadCfg, error: erroCfg } = useQuery(
    () => idTime ? api.get(`premiacao_config?id_time=eq.${idTime}&select=id_time,peso_craque,peso_artilheiro,peso_garcom,peso_assiduidade,peso_fairplay,peso_aproveitamento,peso_rodizio,peso_lavagem,minimo_jogos,atualizado_em`) : Promise.resolve([]), [idTime]);
  const { data: base, loading: loadBase, error: erroBase, reload: reloadBase } = useQuery(
    () => temporada?.id_temporada ? api.get(`vw_premiacao_base?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_jogador,jogos,gols,cartoes,amarelos,vermelhos,vitorias,assistencias,nome,apelido,camisa,foto_url,aproveitamento_pct,craque_titulos`) : Promise.resolve([]),
    [temporada?.id_temporada]);
  const { data: rodizio, error: erroRodizio } = useQuery(
    () => (ehTurmaFechada && temporada?.id_temporada) ? api.get(`vw_premiacao_rodizio?id_temporada=eq.${temporada.id_temporada}&select=id_jogador,id_temporada,vitorias_internas,jogos_internos`) : Promise.resolve([]),
    [temporada?.id_temporada, ehTurmaFechada]);
  const { data: turmaJogsPremio, error: erroTurma } = useQuery(
    () => (ehTurmaFechada && temporada?.id_temporada) ? api.get(`vw_turma_jogador?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_time,id_jogador,nome,apelido,camisa,presencas,gols,assistencias,gols_contra,amarelos,vermelhos,media_gols`) : Promise.resolve([]),
    [temporada?.id_temporada, ehTurmaFechada]);
  const { data: lavagem, error: erroLavagem } = useQuery(
    () => (ehTurmaFechada && temporada?.id_temporada) ? api.get(`vw_premiacao_lavagem?id_temporada=eq.${temporada.id_temporada}&select=id_jogador,id_temporada,lavagens`) : Promise.resolve([]),
    [temporada?.id_temporada, ehTurmaFechada]);

  const PADRAO = { peso_craque:5, peso_artilheiro:4, peso_garcom:3, peso_assiduidade:2, peso_fairplay:1, peso_aproveitamento:2, peso_rodizio:0, peso_lavagem:0, minimo_jogos:5 };
  const [cfg, setCfg] = useState(PADRAO);
  const [salvando, setSalvando] = useState(false);
  const [abertos, setAbertos] = useState({});
  // v1.117 (M-T1): peso editado sem salvar = pendencia na guarda
  // unica do Admin + selo de previa no ranking (que recalcula ao
  // vivo). Base = ultimo salvo conhecido (banco ou salvamento
  // recem-confirmado, antes do reload voltar).
  const [cfgSalva, setCfgSalva] = useState(null);
  const [tocouCfg, setTocouCfg] = useState(false);
  useEffect(() => { if (cfgRaw) { setCfg(cfgRaw[0] ? { ...PADRAO, ...cfgRaw[0] } : PADRAO); setCfgSalva(null); setTocouCfg(false); } }, [cfgRaw]);
  const cfgBase = cfgSalva || (cfgRaw?.[0] ? { ...PADRAO, ...cfgRaw[0] } : PADRAO);
  const CAMPOS_CFG = ["peso_craque","peso_artilheiro","peso_garcom","peso_assiduidade","peso_fairplay","peso_aproveitamento","peso_rodizio","peso_lavagem","minimo_jogos"];
  const premioPendente = !readOnly && tocouCfg && CAMPOS_CFG.some(campo => Number(cfg[campo] || 0) !== Number(cfgBase[campo] || 0));
  usePendenteSemSalvar(premioPendente, onPendenteSemSalvar);
  const erroPremiacao = erroCfg || erroBase || erroRodizio || erroTurma || erroLavagem;

  // junta rodízio e lavagem (turma fechada) na base por jogador
  const jogadores = useMemo(() => {
    const mapaR = {}; (rodizio||[]).forEach(r => { mapaR[r.id_jogador] = r.vitorias_internas; });
    const mapaL = {}; (lavagem||[]).forEach(l => { mapaL[l.id_jogador] = l.lavagens; });
    const mapa={}; (base||[]).forEach(j=>{mapa[j.id_jogador]={...j};});
    (turmaJogsPremio||[]).forEach(j=>{ const a=mapa[j.id_jogador]||{id_jogador:j.id_jogador,nome:j.nome,apelido:j.apelido,foto_url:j.foto_url,jogos:0,gols:0,assistencias:0,cartoes:0,craque_titulos:0,aproveitamento_pct:0};
      a.jogos=(a.jogos||0)+(j.presencas||0); a.gols=(a.gols||0)+(j.gols||0); a.assistencias=(a.assistencias||0)+(j.assistencias||0);
      a.cartoes=(a.cartoes||0)+(j.cartoes_amarelos||j.cartao_amarelo||0)+(j.cartoes_vermelhos||j.cartao_vermelho||0);
      if(!a.nome)a.nome=j.nome; if(!a.apelido)a.apelido=j.apelido; mapa[j.id_jogador]=a; });
    return Object.values(mapa).map(j => ({ ...j, vitorias_internas: mapaR[j.id_jogador]||j.vitorias_internas||0, lavagens: mapaL[j.id_jogador]||0 }));
  }, [base, rodizio, lavagem, turmaJogsPremio]);

  const catsAtivas = PREMIO_CATS.filter(c => (!c.tf || ehTurmaFechada) && Number(cfg[c.peso]||0) > 0);

  // filtra pelo mínimo de jogos e monta rankings + lenda
  const { lenda, porCategoria } = useMemo(() => {
    const elegiveis = jogadores.filter(j => Number(j.jogos||0) >= Number(cfg.minimo_jogos||0));
    const porCategoria = {};
    const pontosLenda = {}; // id_jogador -> soma ponderada
    catsAtivas.forEach(cat => {
      const rank = _rankearCategoria(elegiveis, cat);
      porCategoria[cat.id] = rank;
      const peso = Number(cfg[cat.peso]||0);
      rank.forEach(j => { pontosLenda[j.id_jogador] = (pontosLenda[j.id_jogador]||0) + j._pts * peso; });
    });
    const lenda = elegiveis
      .map(j => ({ ...j, _total: Math.round(pontosLenda[j.id_jogador]||0) }))
      .filter(j => j._total > 0)
      .sort((a, b) => b._total - a._total);
    return { lenda, porCategoria };
  }, [jogadores, cfg, catsAtivas]);

  // Cavalo do Ano — mais cartões, fora da lenda, COM o mesmo mínimo
  const cavalo = useMemo(() =>
    [...jogadores].filter(j => Number(j.cartoes||0) > 0 && Number(j.jogos||0) >= Number(cfg.minimo_jogos||0)).sort((a, b) => b.cartoes - a.cartoes).slice(0, 5),
  [jogadores, cfg.minimo_jogos]);
  const temPontuacaoSemMinimo = (cat) => jogadores.some(j => Number(j[cat.campo]||0) > 0 && Number(j.jogos||0) < Number(cfg.minimo_jogos||0));

  async function salvar() {
    if (salvando) return; // v1.131 (telas M7): guarda, nao disabled
    setSalvando(true);
    const body = {
      id_time: idTime,
      peso_craque:cfg.peso_craque, peso_artilheiro:cfg.peso_artilheiro, peso_garcom:cfg.peso_garcom,
      peso_assiduidade:cfg.peso_assiduidade, peso_fairplay:cfg.peso_fairplay, peso_aproveitamento:cfg.peso_aproveitamento,
      peso_rodizio:cfg.peso_rodizio, peso_lavagem:cfg.peso_lavagem, minimo_jogos:cfg.minimo_jogos,
      atualizado_em: new Date().toISOString(),
    };
    try {
      exigirLinhas(await sb(`premiacao_config?on_conflict=id_time`, { method:"POST", body: JSON.stringify(body), prefer: "resolution=merge-duplicates,return=representation" }), t("premio.erro_salvar"));
      setCfgSalva({ ...cfg });
      show && show(t("premio.config_salva")); reloadCfg && reloadCfg();
    } catch { show && show(t("premio.erro_salvar"), "error"); }
    setSalvando(false);
  }

  function passo(campo, delta, max = 10) {
    setTocouCfg(true);
    setCfg(c => ({ ...c, [campo]: Math.max(0, Math.min(max, Number(c[campo]||0) + delta)) }));
  }

  if (loadCfg || loadBase) return <Spinner/>;
  if (!temporada?.id_temporada) return <EstadoVazio icone="📆" titulo={t("premio.sem_temporada_titulo")} texto={t("premio.sem_temporada_texto")} />;

  const avatar = (j, tam = 40) => j.foto_url
    ? <img loading="lazy" decoding="async" src={j.foto_url} alt="" style={{ width:tam, height:tam, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }}/>
    : <div style={{ width:tam, height:tam, borderRadius:"50%", background:_corAvatar(j.nome), display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontWeight:800, fontSize:tam*0.34 }}>{_iniciais(j.nome)}</div>;
  const nomeJ = j => j.apelido || j.nome || "—";


  if (erroPremiacao) return <ErroLeitura onRetry={() => { reloadCfg && reloadCfg(); reloadBase && reloadBase(); }} />;
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
      <h2 style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, borderLeft:`3px solid ${C.gold}`, paddingLeft:10, margin:0 }}>🏆 {t("premio.titulo")}</h2>

      {/* CONFIG */}
      <Card style={{ padding:"14px 16px" }}>
        <div style={{ fontSize:12, color:C.gold, fontWeight:800, textTransform:"uppercase", letterSpacing:"0.08em", marginBottom:4 }}>{t("premio.peso_titulo")}</div>
        <div style={{ fontSize:13, color:C.dim, marginBottom:10, lineHeight:1.4 }}>{t("premio.peso_explica")}</div>
        {PREMIO_CATS.filter(c => !c.tf || ehTurmaFechada).map(cat => (
          <div key={cat.id} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 0", borderBottom:`1px solid ${C.border}` }}>
            <span style={{ fontSize:19, width:26, textAlign:"center", flexShrink:0 }} aria-hidden="true">{cat.ic}</span>
            <span style={{ flex:1, fontSize:13.5, color:C.cream, fontWeight:600 }}>{t(`premio.${cat.id}.nome`)}<small style={{ display:"block", color:C.dim, fontSize:12, fontWeight:400 }}>{t(`premio.${cat.id}.sub`)}</small></span>
            <StepperPremiacao valor={cfg[cat.peso]} readOnly={readOnly} onPasso={(d) => passo(cat.peso, d)} rotuloDiminuir={t("premio.diminuir_peso", { nome:t(`premio.${cat.id}.nome`), n:cfg[cat.peso] })} rotuloAumentar={t("premio.aumentar_peso", { nome:t(`premio.${cat.id}.nome`), n:cfg[cat.peso] })} rotuloValor={t("premio.valor_peso", { nome:t(`premio.${cat.id}.nome`), n:cfg[cat.peso] })}/>
          </div>
        ))}
        <div style={{ display:"flex", alignItems:"center", gap:10, marginTop:12, paddingTop:12, borderTop:`1px dashed ${C.border}` }}>
          <span style={{ flex:1, fontSize:13, color:C.cream, fontWeight:600 }}>🎮 {t("premio.minimo_jogos")}</span>
          <StepperPremiacao valor={cfg.minimo_jogos} readOnly={readOnly} onPasso={(d) => passo("minimo_jogos", d, 100)} rotuloDiminuir={t("premio.diminuir_minimo", { n:cfg.minimo_jogos })} rotuloAumentar={t("premio.aumentar_minimo", { n:cfg.minimo_jogos })} rotuloValor={t("premio.valor_minimo", { n:cfg.minimo_jogos })}/>
        </div>
        {!readOnly && (
          <button onClick={salvar} aria-disabled={salvando || undefined} aria-busy={salvando || undefined} style={{ marginTop:12, width:"100%", background:C.gold, color:"#0B3D2E", border:"none", borderRadius:8, padding:11, fontSize:13, fontWeight:800, cursor:salvando?"default":"pointer" }}>
            {salvando ? t("comum.salvando") : t("premio.salvar_config")}
          </button>
        )}
        {premioPendente && (
          <div role="status" style={{ marginTop:10, fontSize:13, color:C.gold, fontWeight:700 }}>{t("config.alteracoes_nao_salvas")}</div>
        )}
      </Card>

      {/* LENDA DO ANO */}
      <Card style={{ padding:"14px 16px" }}>
        <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:12 }}>
          <span style={{ fontSize:20 }}>👑</span>
          <span style={{ fontSize:15, fontWeight:800, color:C.gold }}>{t("premio.lenda_titulo")} {temporada?.nome ? `· ${temporada.nome}` : ""}</span>
          {premioPendente && <span role="status" style={{ fontSize:12, fontWeight:800, color:"#0B3D2E", background:C.gold, borderRadius:20, padding:"2px 10px" }}>{t("premio.previa_nao_salva")}</span>}
        </div>
        {lenda.length === 0 ? (
          <div style={{ fontSize:13, color:C.dim, padding:"8px 0" }}>{jogadores.length && !jogadores.some(j=>Number(j.jogos||0)>=Number(cfg.minimo_jogos||0)) ? t("premio.lenda_minimo",{n:cfg.minimo_jogos}) : t("premio.lenda_vazio")}</div>
        ) : (
          <>
            <div style={{ display:"flex", alignItems:"flex-end", gap:8, justifyContent:"center", marginBottom:8 }}>
              {[lenda[1], lenda[0], lenda[2]].map((j, k) => j ? (
                <div key={j.id_jogador} style={{ flex:1, textAlign:"center", background:C.surf2, borderRadius:"10px 10px 0 0", padding: k===1?"16px 4px 8px":"10px 4px 8px" }}>
                  <div style={{ fontSize:24 }}>{k===1?"🥇":k===0?"🥈":"🥉"}</div>
                  <div style={{ margin:"4px auto" }}>{avatar(j, k===1?48:40)}</div>
                  <div style={{ fontSize:13, fontWeight:700, color:C.cream, lineHeight:1.15 }}>{nomeJ(j)}</div>
                  <div style={{ fontSize:13, fontWeight:800, color:C.gold, marginTop:3 }}>{j._total}</div>
                </div>
              ) : <div key={k} style={{ flex:1 }}/>) }
            </div>
            {lenda.slice(3).map((j, i) => (
              <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:9, padding:"7px 0", borderBottom: i===lenda.slice(3).length-1?"none":`1px solid ${C.border}`, fontSize:13 }}>
                <span style={{ width:20, color:C.dim, fontWeight:800, textAlign:"center" }}>{1+lenda.filter(x=>x._total>j._total).length}</span>
                <span style={{ flex:1, color:C.cream, fontWeight:600 }}>{nomeJ(j)}</span>
                <span style={{ color:C.gold, fontWeight:800 }}>{j._total}</span>
              </div>
            ))}
          </>
        )}
      </Card>

      {/* CATEGORIAS */}
      {catsAtivas.length > 0 && (
        <div style={{ display:"flex", alignItems:"center", gap:8, fontSize:12, color:C.gold, fontWeight:800, textTransform:"uppercase", letterSpacing:"0.08em", margin:"2px 4px" }}>
          <span>{t("premio.melhor_categoria")}</span>
          {premioPendente && <span role="status" style={{ fontSize:12, fontWeight:800, color:"#0B3D2E", background:C.gold, borderRadius:20, padding:"2px 10px", textTransform:"none", letterSpacing:0 }}>{t("premio.previa_nao_salva")}</span>}
        </div>
      )}
      {catsAtivas.map(cat => {
        const rank = porCategoria[cat.id] || [];
        const aberto = abertos[cat.id];
        return (
          <Card key={cat.id} style={{ padding:0, overflow:"hidden" }}>
            <button type="button" aria-expanded={!!aberto} aria-controls={`premio-cat-${cat.id}`}
              onClick={() => setAbertos(a => ({ ...a, [cat.id]: !a[cat.id] }))}
              style={{ width:"100%", display:"flex", alignItems:"center", gap:8, padding:"11px 14px", background:C.surf2, border:"none", cursor:"pointer", fontFamily:"inherit" }}>
              <span style={{ fontSize:17 }}>{cat.ic}</span>
              <span style={{ flex:1, textAlign:"left", fontSize:13.5, fontWeight:700, color:C.cream }}>{t(`premio.${cat.id}.nome`)}</span>
              <span style={{ fontSize:12, color:C.gold, fontWeight:800, background:"rgba(232,160,32,.14)", borderRadius:20, padding:"2px 9px" }}>{t("premio.peso_n", { n: cfg[cat.peso] })}</span>
              <span style={{ color:C.dim, fontSize:13 }}>{aberto?"▲":"▼"}</span>
            </button>
            {aberto && (
              <div id={`premio-cat-${cat.id}`} style={{ padding:"4px 14px 8px" }}>
                {rank.length === 0 ? <div style={{ fontSize:13, color:C.dim, padding:"8px 0" }}>{temPontuacaoSemMinimo(cat) ? t("premio.ninguem_minimo",{n:cfg.minimo_jogos}) : t("premio.ninguem")}</div> :
                  rank.map((j, i) => (
                    <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:9, padding:"7px 0", borderBottom: i===rank.length-1?"none":`1px solid ${C.border}`, fontSize:13 }}>
                      <span style={{ width:22, textAlign:"center", fontWeight:800, color: i===0?C.gold:C.dim }}>{(1+rank.filter(x=>x._valor>j._valor).length)===1?"🥇":1+rank.filter(x=>x._valor>j._valor).length}</span>
                      <span style={{ flex:1, color:C.cream, fontWeight:600 }}>{nomeJ(j)} <span style={{ color:C.dim, fontSize:13 }}>· {j._valor}{cat.unidade==="%"?"%":` ${t(j._valor!==1 ? `premio.${cat.id}.un_p` : `premio.${cat.id}.un_s`)}`}</span></span>
                      <span style={{ color:C.gold, fontWeight:800 }}>{j._pts}</span>
                    </div>
                  ))}
              </div>
            )}
          </Card>
        );
      })}

      {/* CAVALO DO ANO */}
      {cavalo.length > 0 && (
        <div style={{ border:`1px dashed ${C.loss}`, background:"rgba(229,57,53,.08)", borderRadius:12, padding:"13px 15px" }}>
          <div style={{ fontSize:14, fontWeight:800, color:C.loss, marginBottom:3 }}>🐴 {t("premio.cavalo_titulo")}</div>
          <div style={{ fontSize:12, color:C.dim, marginBottom:10 }}>{t("premio.cavalo_sub")} {t("premio.cavalo_minimo",{n:cfg.minimo_jogos})}</div>
          {cavalo.map((j, i) => (
            <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:9, padding:"7px 0", borderBottom: i===cavalo.length-1?"none":"1px solid rgba(229,57,53,.2)", fontSize:13 }}>
              <span style={{ width:22, textAlign:"center", fontWeight:800, color:C.loss }}>{i===0?"🐴":i+1}</span>
              <span style={{ flex:1, color:C.cream, fontWeight:600 }}>{nomeJ(j)}</span>
              <span style={{ color:C.loss, fontWeight:800 }}>{j.amarelos}🟨{Number(j.vermelhos)>0?` · ${j.vermelhos}🟥`:""}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PaginaDicas({ ehTurmaFechada }) {
  const { t } = useIdioma();
  const lista = ehTurmaFechada ? [...DICAS, ...DICAS_TURMA] : DICAS;
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16, maxWidth:720 }}>
      <div style={{ marginBottom:4 }}>
        <h2 style={{ fontSize:22, fontWeight:800, color:C.cream, textTransform:"uppercase", letterSpacing:"0.06em", margin:0 }}>
          {t("dicas.voce_sabia")}
        </h2>
        <div style={{ fontSize:13, color:C.dim, marginTop:6, lineHeight:1.6 }}>
          {t("dicas.intro")}
        </div>
      </div>
      {lista.map((dica, i) => (
        <Card key={i} style={{ padding:20, display:"flex", gap:16, alignItems:"flex-start" }}>
          <div style={{ fontSize:30, lineHeight:1, flexShrink:0 }}>{dica.ic}</div>
          <div>
            <div style={{ fontSize:15, fontWeight:800, color:C.gold, marginBottom:5 }}>{t(`dicas.${dica.id}_tit`)}</div>
            <div style={{ fontSize:13, color:C.cream, lineHeight:1.6 }}>{t(`dicas.${dica.id}_desc`)}</div>
          </div>
        </Card>
      ))}
    </div>
  );
}

export function PaginaAjuda() {
  const { t, idioma } = useIdioma();
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:24, maxWidth:640 }}>
      <Card style={{ padding:32, textAlign:"center" }}>
        <div style={{ fontSize:48, marginBottom:16 }}>📖</div>
        <h2 style={{ fontSize:22, fontWeight:800, color:C.cream, margin:"0 0 8px", textTransform:"uppercase", letterSpacing:"0.06em" }}>
          {t("ajuda.manual_titulo")}
        </h2>
        <div style={{ fontSize:13, color:C.dim, marginBottom:24, lineHeight:1.7 }}>
          {t("ajuda.manual_desc")}
        </div>
        <a href={manualDoIdioma(idioma)} target="_blank" rel="noopener noreferrer"
          style={{ display:"inline-flex", alignItems:"center", gap:10,
            background:C.gold, color:"#0B3D2E", borderRadius:10,
            padding:"14px 28px", fontFamily:"inherit", fontWeight:800,
            fontSize:14, textDecoration:"none", textTransform:"uppercase",
            letterSpacing:"0.06em", cursor:"pointer" }}>
          {t("ajuda.baixar_manual")} · {t("ajuda.manual_idioma")}
        </a>
      </Card>

      <Card style={{ padding:24 }}>
        <div style={{ fontSize:13, fontWeight:800, color:C.gold, textTransform:"uppercase",
          letterSpacing:"0.08em", marginBottom:16, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>
          {t("ajuda.faq_titulo")}
        </div>
        {[
          [t("ajuda.faq1_p"), t("ajuda.faq1_r")],
          [t("ajuda.faq2_p"), t("ajuda.faq2_r")],
          [t("ajuda.faq3_p"), t("ajuda.faq3_r")],
          [t("ajuda.faq4_p"), t("ajuda.faq4_r")],
          [t("ajuda.faq5_p"), t("ajuda.faq5_r")],
        ].map(([p, resp], i) => (
          <div key={i} style={{ borderBottom:`1px solid ${C.border}`, paddingBottom:12, marginBottom:12 }}>
            <div style={{ fontSize:13, fontWeight:700, color:C.cream, marginBottom:4 }}>❓ {p}</div>
            <div style={{ fontSize:13, color:C.dim, lineHeight:1.6 }}>{resp}</div>
          </div>
        ))}
      </Card>

      <Card style={{ padding:20, textAlign:"center" }}>
        <div style={{ fontSize:13, color:C.dim }}>
          {t("ajuda.ainda_duvidas")}
        </div>
        <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginTop:6 }}>
          nerddocampo10@gmail.com
        </div>
        <div style={{ fontSize:13, color:C.win, fontWeight:700, marginTop:6 }}>
          {t("footer.whatsapp")} <a href="https://wa.me/5551994418950" target="_blank" rel="noopener noreferrer" style={{ color:C.win, textDecoration:"none" }}>(51) 99441-8950</a>
        </div>
      </Card>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════
// MÓDULO FINANCEIRO — Tipos de Movimento
// ══════════════════════════════════════════════════════════════
