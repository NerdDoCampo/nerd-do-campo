import React, { useState, useMemo } from "react";
import { useIdioma } from "../i18n";
import { montarDataHoraUTC, horaDeTS, dataDeTS, inteiroPlanilha } from "../regras";
import { C, NIVEIS_FORCA, carregarLogo, logoCacheAtual, desenharLogoCard, api, achatarPrivado, hojeLocalYMD, gerarBlobCard, baixarBlob, podeCompartilharArquivo, linkLocalValido, normalizarLink, exportarExcel, lerExcel, BotoesImportExport, rpcTransacional, resultadoFalhaImportacao, ModalImportacao, f, Card, Btn, Input, CampoInline, Select, Spinner, Modal, useConfirm, useQuery, SinalAtualizando, propsAtualizando, usePendenteSemSalvar, nomePosicaoExibicao, nomeTipoMovExibicao, posicoesSelecionaveis, fmtData, fmtHora, resultado, fmtMoeda } from "./compartilhado";
import { CompartilharPresenca, LinkConfirmacao, BlocoCraque } from "./jogos";

export function ListaEncontros({ idTime, temporada, show, readOnly, onPendenteSemSalvar }) {
  const { t: tr } = useIdioma();
  const [encontroSel, setEncontroSel] = useState(null);
  const [novo, setNovo] = useState(false);
  const { data: encontros, loading, refreshing, reload } = useQuery(
    () => temporada?.id_temporada
      ? api.get(`encontro?id_temporada=eq.${temporada.id_temporada}&select=id_encontro,id_temporada,data,id_campo,status,observacao,criado_em,id_responsavel_lavagem,link_local,times_ajustados_manual,votacao_craque,id_craque,campo:id_campo(nome),encontro_jogo(count)&order=data.desc`)
      : Promise.resolve([]),
    [temporada]
  );
  const { data: lavagens } = useQuery(    () => temporada?.id_temporada
      ? api.get(`vw_turma_lavagens?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_time,id_jogador,nome,apelido,camisa,lavagens&order=lavagens.desc`)
      : Promise.resolve([]),
    [temporada]
  );
  const { data: jogadoresLista } = useQuery(
    () => idTime ? api.get(`jogador?id_time=eq.${idTime}&id_jogador=gt.0&select=id_jogador,nome,apelido`) : Promise.resolve([]),
    [idTime]
  );
  const nomeResponsavel = (id) => {
    if (!id) return null;
    const j = (jogadoresLista||[]).find(x => x.id_jogador === id);
    return j ? (j.apelido || j.nome) : null;
  };

  if (!temporada) return <Card><div style={{ padding:20, color:C.dim }}>{tr("encontro.sem_temporada")}</div></Card>;
  if (encontroSel || novo) {
    return <FichaEncontro idTime={idTime} temporada={temporada} encontro={encontroSel} show={show} readOnly={readOnly}
             onPendenteSemSalvar={onPendenteSemSalvar}
             onVoltar={() => { setEncontroSel(null); setNovo(false); reload(); }} />;
  }
  if (loading) return <Spinner />;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        <div style={{ fontSize:13, color:C.dim }}>{tr("encontro.lista_desc", { temporada: temporada.nome || "" })}</div>
        {!readOnly && <Btn onClick={() => setNovo(true)}>{tr("encontro.novo_btn")}</Btn>}
      </div>
      {refreshing && <div><SinalAtualizando ativo rotulo={tr("comum.atualizando")}/></div>}
      <Card {...propsAtualizando(refreshing, { padding:0, overflow:"hidden" })}>
        <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
          <thead><tr style={{ background:C.surf2 }}>
            {[tr("comum.data"),tr("comum.local"),tr("encontro.col_jogos"),tr("encontro.col_lavagem"),tr("encontro.col_situacao"),""].map((h,hi) => <th scope="col" key={hi} style={{ padding:"10px 14px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700 }}>{h}</th>)}
          </tr></thead>
          <tbody>
            {(encontros||[]).map((e,i) => (
              <tr key={e.id_encontro} style={{ background: i%2===0?C.surface:C.bg, cursor:"pointer" }} onClick={() => setEncontroSel(e)} tabIndex={0} aria-label={tr("encontro.abrir_aria", { data: fmtData(e.data) })} onKeyDown={ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setEncontroSel(e); } }}>
                <td className="td-titulo" style={{ padding:"11px 14px", fontWeight:700, whiteSpace:"nowrap" }}>{fmtData(e.data)} {fmtHora(e.data)}</td>
                <td data-label={tr("comum.local")} style={{ padding:"11px 14px", color:C.dim, fontSize:13 }}>{e.campo?.nome || "—"}</td>
                <td data-label={tr("encontro.col_jogos")} style={{ padding:"11px 14px", color:C.dim, fontSize:13 }}>{e.encontro_jogo?.[0]?.count ?? 0}</td>
                <td data-label={tr("encontro.col_lavagem")} style={{ padding:"11px 14px", color:C.dim, fontSize:13 }}>{nomeResponsavel(e.id_responsavel_lavagem) || "—"}</td>
                <td data-label={tr("encontro.col_situacao")} style={{ padding:"11px 14px", fontSize:13 }}>
                  {e.status === "pendente_conferencia"
                    ? <span style={{ background:C.gold+"22", color:C.gold, fontWeight:700, padding:"2px 8px", borderRadius:5, fontSize:12 }}>{tr("encontro.pendente_conferencia")}</span>
                    : <span style={{ color:C.win }}>OK</span>}
                </td>
                <td className="td-acoes" style={{ padding:"11px 14px" }}><Btn variant="secondary" style={{ fontSize:12, padding:"5px 10px" }} onClick={(ev) => { ev.stopPropagation(); setEncontroSel(e); }}>{tr("encontro.abrir")}</Btn></td>
              </tr>
            ))}
            {(encontros||[]).length === 0 && (
              <tr><td className="td-vazio" colSpan={6} style={{ padding:"20px 14px", textAlign:"center", color:C.dim, fontSize:13 }}>{tr("encontro.nenhum")}</td></tr>
            )}
          </tbody>
        </table></div>
      </Card>

      {(lavagens||[]).length > 0 && (
        <Card {...propsAtualizando(refreshing, { padding:0, overflow:"hidden" })}>
          <div style={{ padding:"12px 16px", borderBottom:`1px solid ${C.border}`, fontSize:13, fontWeight:800, color:C.gold, textTransform:"uppercase", letterSpacing:"0.06em" }}>{tr("encontro.ranking_lavagens")}</div>
          <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
            <thead><tr style={{ background:C.surf2 }}>
              {["#",tr("comum.jogador"),tr("encontro.col_lavagens")].map((h,i) => <th scope="col" key={i} style={{ padding:"8px 12px", textAlign:i===0?"center":"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>)}
            </tr></thead>
            <tbody>
              {(lavagens||[]).map((j,i) => (
                <tr key={j.id_jogador} style={{ borderBottom:`1px solid ${C.border}` }}>
                  <td style={{ padding:"8px 12px", textAlign:"center", fontWeight:800, color:C.gold }}>{i===0?"🥇":i===1?"🥈":i===2?"🥉":(i+1)}</td>
                  <td style={{ padding:"8px 12px", fontWeight:700 }}>{j.apelido || j.nome}</td>
                  <td style={{ padding:"8px 12px" }}>{j.lavagens}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Card>
      )}
    </div>
  );
}

// Gera/exibe o link público de confirmação de presença (encontro/evento/partida).
// Reutilizável: recebe tipo, idRef, idTime e a data (para definir expiração).
export function grupoDaPosicao(idPosicao, mapaPos) {
  const p = mapaPos[idPosicao];
  if (!p) return { grupo: 0, ordem: 999 };
  const temPai = !!p.id_posicao_pai;
  const grupo = temPai ? p.id_posicao_pai : idPosicao;
  let ordem;
  if (temPai) ordem = (mapaPos[p.id_posicao_pai]?.ordem != null) ? mapaPos[p.id_posicao_pai].ordem : 999;
  else ordem = (p.ordem != null) ? p.ordem : 999;
  return { grupo, ordem };
}

// jogadores: [{id_jogador, nome, grupo, forca}] já resolvidos
// nTimes: quantidade de times. Retorna array de arrays de id_jogador.
export function sortearTimes(jogadores, nTimes, rng = Math.random) {
  const times = Array.from({ length: nTimes }, () => []);
  // ordena por grupo (ordem) e dentro do grupo por força desc, com embaralhamento
  // v1.78: Fisher-Yates (sort com comparador aleatorio e enviesado)
  const baralhado = [...jogadores];
  for (let i = baralhado.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [baralhado[i], baralhado[j]] = [baralhado[j], baralhado[i]];
  }
  baralhado.sort((a, b) => (a.ordemGrupo - b.ordemGrupo) || (b.forca - a.forca));
  for (const jog of baralhado) {
    // custo ponderado: posição (peso 3) + força (peso 1) + total (peso 0.5)
    let alvo = 0, menor = Infinity;
    for (let i = 0; i < nTimes; i++) {
      const qtdGrupo = times[i].filter(x => x.grupo === jog.grupo).length;
      const somaForca = times[i].reduce((s, x) => s + x.forca, 0);
      const custo = qtdGrupo * 3 + somaForca * 1.0 + times[i].length * 0.5;
      if (custo < menor) { menor = custo; alvo = i; }
    }
    times[alvo].push(jog);
  }
  // ajuste fino: trocas que reduzem a diferença de força mantendo a posição
  for (let iter = 0; iter < 50; iter++) {
    const forcas = times.map(eq => eq.reduce((s, x) => s + x.forca, 0));
    let maxi = 0, mini = 0;
    forcas.forEach((f, i) => { if (f > forcas[maxi]) maxi = i; if (f < forcas[mini]) mini = i; });
    if (forcas[maxi] - forcas[mini] <= 1) break;
    let troca = null, melhorDif = forcas[maxi] - forcas[mini];
    for (const a of times[maxi]) for (const b of times[mini]) {
      if (a.grupo === b.grupo && a.forca > b.forca) {
        const nd = Math.abs((forcas[maxi] - a.forca + b.forca) - (forcas[mini] - b.forca + a.forca));
        if (nd < melhorDif) { melhorDif = nd; troca = [a, b]; }
      }
    }
    if (!troca) break;
    const [a, b] = troca;
    times[maxi] = times[maxi].filter(x => x !== a); times[maxi].push(b);
    times[mini] = times[mini].filter(x => x !== b); times[mini].push(a);
  }
  return times;
}

export function SorteioTimes({ idEncontro, idTime, timesInternos, jogadores, posicoes, parts, reloadParts, encontro, reloadEncontro, show, readOnly }) {
  const { t: tr } = useIdioma();
  const [aberto, setAberto] = useState(false);
  const [passo, setPasso] = useState("config"); // config | ajuste | resultado
  const [fonte, setFonte] = useState("presenca"); // presenca | todos
  const [timesEscolhidos, setTimesEscolhidos] = useState([]); // ids de time_interno
  const [selecionados, setSelecionados] = useState({}); // id_jogador -> bool
  const [ajustes, setAjustes] = useState({}); // id_jogador -> {forca, id_posicao}
  const [resultado, setResultado] = useState(null); // [{id_time_interno, jogadores:[...]}]
  const [salvando, setSalvando] = useState(false);
  const [ajustadoManual, setAjustadoManual] = useState(false);
  const [prontoShare, setProntoShare] = useState(null); // {arquivo, texto} para compartilhar o card

  const mapaPos = useMemo(() => { const m = {}; (posicoes||[]).forEach(p => { m[p.id_posicao] = p; }); return m; }, [posicoes]);
  const mapaJog = useMemo(() => { const m = {}; (jogadores||[]).forEach(j => { m[j.id_jogador] = j; }); return m; }, [jogadores]);
  const mapaTI = useMemo(() => { const m = {}; (timesInternos||[]).forEach(ti => { m[ti.id_time_interno] = ti; }); return m; }, [timesInternos]);

  // jogadores candidatos conforme a fonte
  const candidatos = useMemo(() => {
    if (fonte === "presenca") {
      return (parts || []).map(p => mapaJog[p.id_jogador]).filter(Boolean);
    }
    return (jogadores || []).filter(j => j.id_jogador > 0 && !j.data_fim);
  }, [fonte, parts, jogadores, mapaJog]);

  function trocarFonte(nova) {
    setFonte(nova);
    const lista = nova === "presenca"
      ? (parts || []).map(p => mapaJog[p.id_jogador]).filter(Boolean)
      : (jogadores || []).filter(j => j.id_jogador > 0 && !j.data_fim);
    const sel = {}; lista.forEach(j => { sel[j.id_jogador] = true; });
    setSelecionados(sel);
  }

  // inicia seleção: todos marcados por padrão
  function abrir() {
    const sel = {};
    candidatos.forEach(j => { sel[j.id_jogador] = true; });
    setSelecionados(sel);
    setTimesEscolhidos((timesInternos || []).slice(0, 2).map(ti => ti.id_time_interno));
    setAjustes({});
    setResultado(null);
    setPasso("config");
    setAberto(true);
  }

  function forcaDe(idJog) {
    if (ajustes[idJog]?.forca != null) return ajustes[idJog].forca;
    return mapaJog[idJog]?.forca || 2;
  }
  function posicaoDe(idJog) {
    if (ajustes[idJog]?.id_posicao != null) return ajustes[idJog].id_posicao;
    return mapaJog[idJog]?.id_posicao || null;
  }

  function executarSorteio() {
    const ativos = candidatos.filter(j => selecionados[j.id_jogador]);
    if (ativos.length < timesEscolhidos.length) { show(tr("encontro.sorteio_poucos_jogadores"), "error"); return; }
    if (timesEscolhidos.length < 2) { show(tr("encontro.sorteio_min_times"), "error"); return; }
    const prep = ativos.map(j => {
      const idPos = posicaoDe(j.id_jogador);
      const g = grupoDaPosicao(idPos, mapaPos);
      return { id_jogador: j.id_jogador, nome: j.apelido || j.nome, grupo: g.grupo, ordemGrupo: g.ordem, forca: forcaDe(j.id_jogador) };
    });
    const sorteado = sortearTimes(prep, timesEscolhidos.length);
    setResultado(timesEscolhidos.map((idTI, i) => ({ id_time_interno: idTI, jogadores: sorteado[i] })));
    setAjustadoManual(false);
    setPasso("resultado");
  }

  // troca manual: move um jogador de um time para outro (marca como ajustado)
  function moverJogador(idJog, deTI, paraTI) {
    setAjustadoManual(true);
    setResultado(prev => prev.map(eq => {
      if (eq.id_time_interno === deTI) return { ...eq, jogadores: eq.jogadores.filter(j => j.id_jogador !== idJog) };
      if (eq.id_time_interno === paraTI) { const j = prev.find(x => x.id_time_interno === deTI).jogadores.find(x => x.id_jogador === idJog); return { ...eq, jogadores: [...eq.jogadores, j] }; }
      return eq;
    }));
  }

  // grava: preenche id_time_interno em cada encontro_participacao; cria participações que faltam
  async function salvar() {
    setSalvando(true);
    try {
      // v1.76: sorteio inteiro numa transação (upsert + limpa quem ficou
      // fora + marca ajuste manual); força/posição do dia agora persistem.
      const atribuicoes = resultado.flatMap(time => time.jogadores.map(jog => ({
        id_jogador: jog.id_jogador, id_time_interno: time.id_time_interno,
        forca_dia: forcaDe(jog.id_jogador), id_posicao_dia: posicaoDe(jog.id_jogador),
      })));
      await rpcTransacional("salvar_encontro_transacional", { p_acao: "sorteio",
        p_dados: { id_encontro: idEncontro, atribuicoes, ajustado_manual: !!ajustadoManual } });
      show(ajustadoManual ? tr("encontro.sorteio_salvo_manual") : tr("encontro.sorteio_salvo"), "success");
      reloadParts && reloadParts();
      reloadEncontro && reloadEncontro();
      setAberto(false);
    } catch (e) { show(tr("encontro.sorteio_erro_salvar", { msg: e.message||e }), "error"); }
    finally { setSalvando(false); }
  }

  // Desenha o card "Times do dia" e prepara para compartilhar
  // Reconstrói os times já salvos (a partir dos parts com id_time_interno)
  const timesSalvos = useMemo(() => {
    const comTime = (parts || []).filter(p => p.id_time_interno);
    if (!comTime.length) return null;
    const porTime = {};
    comTime.forEach(p => {
      const fdia = p.forca_dia != null ? p.forca_dia : (mapaJog[p.id_jogador]?.forca || 2);
      (porTime[p.id_time_interno] = porTime[p.id_time_interno] || []).push({
        id_jogador: p.id_jogador,
        nome: p.jogador?.apelido || p.jogador?.nome || tr("comum.jogador"),
        forca: fdia,
      });
    });
    const ids = Object.keys(porTime).map(Number);
    if (ids.length < 1) return null;
    return ids.map(id => ({ id_time_interno: id, jogadores: porTime[id] }));
  }, [parts, mapaJog]);

  async function prepararCard(timesParaCard) {
    try {
      const W = 1080, H = 1350;
      await carregarLogo(); // garante a logo carregada para o card
    const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      const BG="#0B3D2E", SURF="#14422E", GOLD="#E8A020", CREAM="#F0E8D0", DIM="#A8C3B2", BORDER="#1F5C3E";
      const grad = ctx.createLinearGradient(0,0,0,H);
      grad.addColorStop(0,"#0B3D2E"); grad.addColorStop(1,"#15402C");
      ctx.fillStyle = grad; ctx.fillRect(0,0,W,H);
      // logo no topo (com borda dourada e sombra) + título
      desenharLogoCard(ctx, logoCacheAtual(), W/2, 110, 64, "⚽");
      ctx.textAlign = "center";
      ctx.fillStyle = GOLD; ctx.font = "900 60px Arial";
      ctx.fillText(tr("encontro.card_times_dia"), W/2, 245);
      ctx.fillStyle = DIM; ctx.font = "28px Arial";
      ctx.fillText(tr("encontro.card_sorteio_sub"), W/2, 288);
      // colunas dos times (até 2 lado a lado; se 3+, empilha)
      const times = timesParaCard || resultado || [];
      const nCols = Math.min(times.length, 2);
      const colW = (W - 120) / nCols;
      const startY = 350;
      times.forEach((time, idx) => {
        const ti = mapaTI[time.id_time_interno];
        const col = idx % nCols;
        const row = Math.floor(idx / nCols);
        const x = 60 + col * colW;
        const y = startY + row * 520;
        // caixa
        ctx.fillStyle = SURF; ctx.strokeStyle = ti?.cor || GOLD; ctx.lineWidth = 4;
        const bw = colW - 20;
        ctx.fillRect(x, y, bw, 480);
        ctx.strokeRect(x, y, bw, 480);
        // ajusta um texto para caber numa largura (encolhe fonte, depois trunca com …)
        const caber = (txt, base, maxW, weight="") => {
          let s = base; ctx.font = `${weight}${s}px Arial`;
          while (ctx.measureText(txt).width > maxW && s > 15) { s--; ctx.font = `${weight}${s}px Arial`; }
          if (ctx.measureText(txt).width > maxW) { while (txt.length > 2 && ctx.measureText(txt + "…").width > maxW) txt = txt.slice(0,-1); txt += "…"; }
          return txt;
        };
        // nome do time (cabe na caixa)
        ctx.fillStyle = ti?.cor || GOLD; ctx.textAlign = "center";
        ctx.fillText(caber(ti?.nome || tr("encontro.card_time"), 40, bw - 30, "800 "), x + bw/2, y + 56);
        // jogadores (apelido de preferência; nome truncado pra não vazar)
        ctx.fillStyle = CREAM; ctx.textAlign = "left";
        const cabemNaCaixa = Math.floor((470 - 110) / 42); // quantos cabem antes de estourar a caixa
        time.jogadores.forEach((j, i) => {
          const jy = y + 110 + i * 42;
          if (i < cabemNaCaixa - (time.jogadores.length > cabemNaCaixa ? 1 : 0)) {
            const nomeJ = (j.apelido || j.nome || "").trim();
            ctx.fillText("• " + caber(nomeJ, 30, bw - 60), x + 30, jy);
          }
        });
        // se sobraram jogadores além do que cabe, indica "+N"
        const cabemReal = cabemNaCaixa - (time.jogadores.length > cabemNaCaixa ? 1 : 0);
        if (time.jogadores.length > cabemReal) {
          ctx.fillStyle = DIM; ctx.font = "italic 26px Arial"; ctx.textAlign = "left";
          ctx.fillText(tr(time.jogadores.length - cabemReal === 1 ? "encontro.card_mais_jogadores_sing" : "encontro.card_mais_jogadores_plur", { n: time.jogadores.length - cabemReal }), x + 30, y + 110 + cabemReal * 42);
        }
      });
      // selo de ajuste manual (causa intriga)
      const mostrarSelo = ajustadoManual || (timesParaCard && encontro?.times_ajustados_manual);
      if (mostrarSelo) {
        ctx.fillStyle = GOLD; ctx.font = "italic 26px Arial"; ctx.textAlign = "center";
        ctx.fillText(tr("encontro.card_ajustados_manual"), W/2, H - 120);
      }
      // rodapé
      ctx.fillStyle = DIM; ctx.font = "26px Arial"; ctx.textAlign = "center";
      ctx.fillText(tr("encontro.card_gostou"), W/2, H - 70);
      ctx.fillText(tr("encontro.card_nao_gostou"), W/2, H - 38);

      const blob = await gerarBlobCard(canvas);
      if (!blob) throw new Error(tr("link.erro_imagem"));
      let arquivo = null;
      try { arquivo = new File([blob], `${tr("encontro.arquivo_times_dia")}.png`, { type: "image/png" }); } catch (e) { arquivo = null; }
      const texto = tr("encontro.card_texto_compartilhar");
      if (podeCompartilharArquivo(arquivo)) {
        setProntoShare({ arquivo, blob, texto });
      } else {
        baixarBlob(blob, `${tr("encontro.arquivo_times_dia")}.png`);
        show(tr("encontro.card_imagem_baixada"), "success");
      }
    } catch (e) { show(tr("link.erro_imagem"), "error"); }
  }

  async function compartilharCardAgora() {
    if (!prontoShare) return;
    try { await navigator.share({ files: [prontoShare.arquivo], text: prontoShare.texto }); }
    catch (e) {
      if (e && e.name === "AbortError") return; // cancelou: mantém o modal
      try { if (prontoShare.blob) baixarBlob(prontoShare.blob, `${tr("encontro.arquivo_times_dia")}.png`); show(tr("encontro.card_sem_compartilhar"), "success"); }
      catch (e2) { show(tr("link.erro_imagem"), "error"); }
    }
    setProntoShare(null);
  }

  if (readOnly) return null;

  return (
    <>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap", justifyContent:"flex-end" }}>
        {timesSalvos && <Btn variant="secondary" onClick={() => prepararCard(timesSalvos)} style={{ fontSize:13, padding:"8px 16px", borderColor:"#25D366", color:"#25D366" }}>{tr("encontro.reenviar_whatsapp")}</Btn>}
        <Btn onClick={abrir} disabled={!(timesInternos||[]).length} style={{ fontSize:13, padding:"8px 16px" }}>{tr("encontro.sortear_times_btn")}</Btn>
      </div>
      {aberto && (
        <Modal title={tr("encontro.sortear_times_btn")} onClose={() => setAberto(false)}>
          {passo === "config" && (
            <div>
              <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:8 }}>{tr("encontro.sorteio_de_onde")}</div>
              <div style={{ display:"flex", gap:8, marginBottom:18 }}>
                <Btn variant={fonte==="presenca"?"primary":"secondary"} onClick={() => trocarFonte("presenca")} style={{ flex:1, fontSize:13 }}>{tr("encontro.fonte_presenca")}</Btn>
                <Btn variant={fonte==="todos"?"primary":"secondary"} onClick={() => trocarFonte("todos")} style={{ flex:1, fontSize:13 }}>{tr("encontro.fonte_todos")}</Btn>
              </div>

              <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:8 }}>{tr("encontro.quais_times")}</div>
              <div style={{ display:"flex", flexWrap:"wrap", gap:8, marginBottom:18 }}>
                {(timesInternos||[]).map(ti => {
                  const on = timesEscolhidos.includes(ti.id_time_interno);
                  return <button key={ti.id_time_interno} aria-pressed={on} onClick={() => setTimesEscolhidos(prev => on ? prev.filter(x=>x!==ti.id_time_interno) : [...prev, ti.id_time_interno])}
                    style={{ padding:"8px 14px", borderRadius:8, border:`2px solid ${on?(ti.cor||C.gold):C.border}`, background: on?(ti.cor||C.gold):"transparent", color: on?"#0B3D2E":C.dim, fontWeight:700, fontSize:13, cursor:"pointer", fontFamily:"inherit" }}>{ti.nome}</button>;
                })}
              </div>

              <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:8 }}>{tr("encontro.quem_entra", { sel: candidatos.filter(j=>selecionados[j.id_jogador]).length, total: candidatos.length })}</div>
              <div style={{ maxHeight:220, overflowY:"auto", border:`1px solid ${C.border}`, borderRadius:8, padding:8, marginBottom:16 }}>
                {candidatos.length === 0 && <div style={{ color:C.dim, fontSize:13, padding:8 }}>{fonte==="presenca"?tr("encontro.nenhum_na_presenca"):tr("encontro.nenhum_cadastrado")}</div>}
                {candidatos.map(j => (
                  <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:8, padding:"6px 4px", borderBottom:`1px solid ${C.border}33` }}>
                    <input type="checkbox" aria-label={tr("encontro.incluir_jogador_aria", { nome: j.apelido || j.nome })} checked={!!selecionados[j.id_jogador]} onChange={e => setSelecionados(s => ({ ...s, [j.id_jogador]: e.target.checked }))} />
                    <span style={{ flex:1, fontSize:13, color:C.cream }}>{j.apelido || j.nome}</span>
                    <span style={{ fontSize:13, color:C.dim }}>{NIVEIS_FORCA[forcaDe(j.id_jogador)]?.estrelas}</span>
                  </div>
                ))}
              </div>
              <div style={{ display:"flex", gap:10 }}>
                <Btn variant="secondary" onClick={() => setPasso("ajuste")} style={{ flex:1, fontSize:13 }}>{tr("encontro.ajustar_forca_posicao")}</Btn>
                <Btn onClick={executarSorteio} style={{ flex:1 }}>{tr("encontro.sortear_btn")}</Btn>
              </div>
            </div>
          )}

          {passo === "ajuste" && (
            <div>
              <div style={{ fontSize:13, color:C.dim, marginBottom:12, lineHeight:1.5 }}>{tr("encontro.ajuste_desc_antes")}<b>{tr("encontro.ajuste_desc_negrito")}</b>{tr("encontro.ajuste_desc_depois")}</div>
              <div style={{ maxHeight:340, overflowY:"auto" }}>
                {candidatos.filter(j=>selecionados[j.id_jogador]).map(j => (
                  <div key={j.id_jogador} style={{ display:"flex", alignItems:"center", gap:8, padding:"8px 4px", borderBottom:`1px solid ${C.border}33` }}>
                    <span style={{ flex:1, fontSize:13, color:C.cream }}>{j.apelido || j.nome}</span>
                    <select value={forcaDe(j.id_jogador)} aria-label={tr("encontro.forca_aria", { nome: j.apelido || j.nome })} onChange={e => setAjustes(a => ({ ...a, [j.id_jogador]: { ...a[j.id_jogador], forca: Number(e.target.value) } }))}
                      style={{ background:C.bg, color:C.cream, border:`1px solid ${C.border}`, borderRadius:6, padding:"4px 6px", fontSize:13, fontFamily:"inherit" }}>
                      {[1,2,3,4].map(n => <option key={n} value={n}>{tr("cadjogadores.forca_nome_" + n)}</option>)}
                    </select>
                    <select value={posicaoDe(j.id_jogador)||""} aria-label={tr("encontro.posicao_aria", { nome: j.apelido || j.nome })} onChange={e => setAjustes(a => ({ ...a, [j.id_jogador]: { ...a[j.id_jogador], id_posicao: e.target.value?Number(e.target.value):null } }))}
                      style={{ background:C.bg, color:C.cream, border:`1px solid ${C.border}`, borderRadius:6, padding:"4px 6px", fontSize:13, fontFamily:"inherit", maxWidth:120 }}>
                      <option value="">{tr("encontro.posicao_placeholder")}</option>
                      {posicoesSelecionaveis(posicoes).map(p => <option key={p.id_posicao} value={p.id_posicao}>{nomePosicaoExibicao(tr, p.nome)}</option>)}
                    </select>
                  </div>
                ))}
              </div>
              <div style={{ display:"flex", gap:10, marginTop:14 }}>
                <Btn variant="secondary" onClick={() => setPasso("config")} style={{ flex:1, fontSize:13 }}>{tr("comum.voltar")}</Btn>
                <Btn onClick={executarSorteio} style={{ flex:1 }}>{tr("encontro.sortear_btn")}</Btn>
              </div>
            </div>
          )}

          {passo === "resultado" && resultado && (
            <div>
              {ajustadoManual && (
                <div style={{ background:`${C.gold}22`, border:`1px solid ${C.gold}`, borderRadius:8, padding:"8px 12px", marginBottom:12, fontSize:13, color:C.gold, fontWeight:700, textAlign:"center" }}>
                  {tr("encontro.card_ajustados_manual")}
                </div>
              )}
              <div style={{ display:"grid", gridTemplateColumns:`repeat(${Math.min(resultado.length,2)}, 1fr)`, gap:12, marginBottom:14 }}>
                {resultado.map((time, idxTime) => {
                  const ti = mapaTI[time.id_time_interno];
                  const somaForca = time.jogadores.reduce((s,j)=>s+(j.forca||2),0);
                  return (
                    <div key={time.id_time_interno} style={{ background:C.surf2, border:`2px solid ${ti?.cor||C.border}`, borderRadius:10, padding:12 }}>
                      <div style={{ fontWeight:800, color:ti?.cor||C.gold, fontSize:15, marginBottom:8, textAlign:"center" }}>{ti?.nome || tr("encontro.card_time")}</div>
                      {time.jogadores.map(j => (
                        <div key={j.id_jogador} style={{ fontSize:13, color:C.cream, padding:"3px 0", display:"flex", justifyContent:"space-between", alignItems:"center", gap:6 }}>
                          <span style={{ flex:1 }}>{j.nome}</span>
                          <span style={{ color:C.dim, fontSize:12 }}>{NIVEIS_FORCA[j.forca]?.estrelas}</span>
                          {/* mover para outro time */}
                          {resultado.length > 1 && (
                            <select value="" onChange={e => { if (e.target.value) moverJogador(j.id_jogador, time.id_time_interno, Number(e.target.value)); }}
                              title={tr("encontro.mover_time_title")} aria-label={tr("encontro.mover_time_aria", { nome: j.nome })}
                              style={{ background:C.bg, color:C.dim, border:`1px solid ${C.border}`, borderRadius:5, fontSize:12, padding:"2px 4px", cursor:"pointer", fontFamily:"inherit" }}>
                              <option value="">↔</option>
                              {resultado.filter(eq => eq.id_time_interno !== time.id_time_interno).map(eq => (
                                <option key={eq.id_time_interno} value={eq.id_time_interno}>→ {mapaTI[eq.id_time_interno]?.nome}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      ))}
                      <div style={{ fontSize:12, color:C.dim, marginTop:8, textAlign:"center", borderTop:`1px solid ${C.border}`, paddingTop:6 }}>{tr(time.jogadores.length === 1 ? "encontro.jogadores_forca_sing" : "encontro.jogadores_forca_plur", { n: time.jogadores.length, forca: somaForca })}</div>
                    </div>
                  );
                })}
              </div>
              <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginBottom:8 }}>
                <Btn variant="secondary" onClick={executarSorteio} style={{ flex:1, fontSize:13 }}>{tr("encontro.sortear_de_novo")}</Btn>
              </div>
              <Btn onClick={() => prepararCard()} style={{ width:"100%", marginBottom:8, background:"#25D366", color:"#0B3D2E" }}>{tr("encontro.enviar_whatsapp")}</Btn>
              <Btn variant="secondary" onClick={() => salvar()} disabled={salvando} style={{ width:"100%" }}>{salvando?tr("comum.salvando"):tr("encontro.confirmar_salvar_times")}</Btn>
              <div style={{ fontSize:12, color:C.dim, marginTop:10, textAlign:"center", lineHeight:1.5 }}>{tr("encontro.sorteio_nota")}<br/>{tr("encontro.sorteio_nota2")}</div>
            </div>
          )}
        </Modal>
      )}
      {prontoShare && (
        <Modal title={tr("encontro.card_pronto_titulo")} onClose={() => setProntoShare(null)}>
          <div style={{ fontSize:14, color:C.cream, lineHeight:1.6, marginBottom:18 }}>
            {tr("encontro.card_pronto_desc")}
          </div>
          <div style={{ display:"flex", gap:10 }}>
            <Btn variant="secondary" onClick={() => setProntoShare(null)} style={{ flex:1 }}>{tr("comum.cancelar")}</Btn>
            <Btn onClick={compartilharCardAgora} style={{ flex:2 }}>{tr("link.compartilhar_agora")}</Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

export function FichaEncontro({ idTime, temporada, encontro, show, readOnly, onVoltar, onPendenteSemSalvar }) {
  const { t: tr, idioma } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const ehNovo = !encontro;
  const [idEncontro, setIdEncontro] = useState(encontro?.id_encontro || null);
  const [craqueEnc, setCraqueEnc] = useState({ votacao_craque: encontro?.votacao_craque ?? null, id_craque: encontro?.id_craque ?? null });
  const cabInicial = {
    data: dataDeTS(encontro?.data),
    hora: horaDeTS(encontro?.data),
    id_campo: encontro?.id_campo ? String(encontro.id_campo) : "",
    observacao: encontro?.observacao || "",
    id_responsavel_lavagem: encontro?.id_responsavel_lavagem ? String(encontro.id_responsavel_lavagem) : "",
    link_local: encontro?.link_local || "",
  };
  const [cabecalho, setCabecalho] = useState(cabInicial);
  const [savingCab, setSavingCab] = useState(false);
  // v1.117 (M-T1): cabecalho editado sem salvar (inclusive encontro
  // novo ainda nao criado) entra na guarda unica do Admin; o Voltar
  // da ficha confirma aqui dentro, como o Cancelar da nova partida.
  const [cabSalvo, setCabSalvo] = useState(cabInicial);
  const cabPendente = !readOnly && (["data","hora","id_campo","observacao","id_responsavel_lavagem"].some(
    campo => String(cabecalho[campo] || "") !== String(cabSalvo[campo] || ""))
    || normalizarLink(cabecalho.link_local) !== normalizarLink(cabSalvo.link_local));
  usePendenteSemSalvar(cabPendente, onPendenteSemSalvar);
  async function voltarComGuarda() {
    if (cabPendente && !(await confirmar(tr("encontro.sair_sem_salvar"), { perigoso: true, textoOk: tr("comum.descartar") }))) return;
    onVoltar();
  }

  // Times internos ativos (sem data_fim) + campos + jogadores ativos
  const { data: timesInternos } = useQuery(() => idTime ? api.get(`time_interno?id_time=eq.${idTime}&data_fim=is.null&select=id_time_interno,nome,cor&order=nome.asc`) : Promise.resolve([]), [idTime]);
  const { data: _timeEnc } = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=id_time,nome,id_tipo_time,id_subtipo,cidade:id_cidade_sede(nome,estado)&limit=1`) : Promise.resolve([]), [idTime]);
  const { data: campos } = useQuery(() => idTime ? api.get(`campo?id_time=eq.${idTime}&select=id_campo,nome,link_local&order=nome.asc`) : Promise.resolve([]), [idTime]);
  const { data: jogadores } = useQuery(() => idTime ? api.get(`jogador?id_jogador=gt.0&id_time=eq.${idTime}&select=id_jogador,nome,apelido,camisa,id_posicao,jogador_forca_modulo(forca)&order=camisa.asc`).then(r => achatarPrivado(r, "jogador_forca_modulo")) : Promise.resolve([]), [idTime]);
  // Posições do tipo do time (com hierarquia pai) para agrupar GOL/DEF/MEI/ATA no sorteio
  const _tipoEnc = _timeEnc?.[0]?.id_subtipo || _timeEnc?.[0]?.id_tipo_time;
  const { data: _posicoesEnc } = useQuery(() => _tipoEnc ? api.get(`posicao?id_tipo_time=eq.${_tipoEnc}&select=id_posicao,nome,id_posicao_pai,ordem,data_fim&order=ordem.asc`) : Promise.resolve([]), [_tipoEnc]);
  const posicoesEnc = posicoesSelecionaveis(_posicoesEnc);

  // Jogos e participações do encontro (quando já existe)
  const { data: jogos, reload: reloadJogos } = useQuery(() => idEncontro ? api.get(`encontro_jogo?id_encontro=eq.${idEncontro}&select=id_encontro_jogo,id_encontro,id_time_interno_a,id_time_interno_b,placar_a,placar_b,ordem,observacao,criado_em&order=ordem.asc.nullslast,id_encontro_jogo.asc`) : Promise.resolve([]), [idEncontro]);
  const { data: parts, reload: reloadParts } = useQuery(() => idEncontro ? api.get(`encontro_participacao?id_encontro=eq.${idEncontro}&select=id_encontro_part,id_encontro,id_jogador,id_time_interno,gols,assistencias,gols_contra,cartao_amarelo,cartao_vermelho,observacao,criado_em,forca_dia,id_posicao_dia,jogador(nome,apelido,camisa,foto_url)&order=id_encontro_part.asc`) : Promise.resolve([]), [idEncontro]);

  // ── Financeiro do encontro (aluguel da quadra, juiz, rateio da galera...) ──
  const { data: tiposMovEnc } = useQuery(() => idTime ? api.get(`tipo_movimento?id_time=eq.${idTime}&status=eq.Ativo&select=id_tipo_movimento,id_time,descricao,natureza,status,criado_em,codigo&order=descricao.asc`) : Promise.resolve([]), [idTime]);
  const { data: movsEnc, reload: reloadMovsEnc } = useQuery(() => idEncontro ? api.get(`movimento_caixa?origem=eq.encontro&id_encontro=eq.${idEncontro}&select=id_movimento,id_time,id_tipo_movimento,natureza,valor,data_movimento,observacao,origem,id_partida,id_evento,id_mensalidade,criado_em,registrado_por,id_evento_vendedor,id_encontro,tipo_movimento(descricao)&order=id_movimento.asc`) : Promise.resolve([]), [idEncontro]);
  const [modalMovEnc, setModalMovEnc] = useState(false);
  const [formMovEnc, setFormMovEnc] = useState({});
  const [savingMovEnc, setSavingMovEnc] = useState(false);
  function abrirMovEnc() {
    setFormMovEnc({ id_tipo_movimento:"", valor:"", data_movimento: (cabecalho.data || hojeLocalYMD()), observacao:"" });
    setModalMovEnc(true);
  }
  async function salvarMovEnc() {
    const tipo = (tiposMovEnc||[]).find(tp => String(tp.id_tipo_movimento)===String(formMovEnc.id_tipo_movimento));
    if (!tipo) { show(tr("eventos.selecione_tipo"), "error"); return; }
    if (!formMovEnc.valor || Number(formMovEnc.valor)<=0) { show(tr("eventos.valor_valido"), "error"); return; }
    setSavingMovEnc(true);
    try {
      await rpcTransacional("salvar_encontro_transacional", { p_acao: "movimento_lancar", p_dados: {
        id_encontro: idEncontro, id_tipo_movimento: tipo.id_tipo_movimento,
        valor: Number(formMovEnc.valor), data_movimento: formMovEnc.data_movimento,
        observacao: formMovEnc.observacao||null } });
      show(tr("eventos.lancamento_adicionado")); setModalMovEnc(false); reloadMovsEnc();
    } catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
    finally { setSavingMovEnc(false); }
  }
  async function removerMovEnc(m) {
    if (!(await confirmar(tr("eventos.remover_lancamento_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try { await api.delete(`movimento_caixa?id_movimento=eq.${m.id_movimento}`); show(tr("comum.removido")); reloadMovsEnc(); }
    catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  const mapaTI = {}; (timesInternos||[]).forEach(ti => { mapaTI[ti.id_time_interno] = ti; });

  // ── Salvar cabeçalho (cria o encontro) ──
  async function salvarCabecalho() {
    if (!cabecalho.data) { show(tr("encontro.informe_data"), "error"); return; }
    if (!linkLocalValido(cabecalho.link_local)) { show(tr("comum.link_invalido_recebido", { link: String(cabecalho.link_local).slice(0,60) }), "error"); return; }
    setSavingCab(true);
    try {
      const _dataHora = montarDataHoraUTC(cabecalho.data, cabecalho.hora || "12:00");
      const body = { id_temporada: temporada.id_temporada, data: _dataHora, id_campo: cabecalho.id_campo ? Number(cabecalho.id_campo) : null, observacao: cabecalho.observacao || null, id_responsavel_lavagem: cabecalho.id_responsavel_lavagem ? Number(cabecalho.id_responsavel_lavagem) : null, link_local: normalizarLink(cabecalho.link_local) };
      const r = await rpcTransacional("salvar_encontro_transacional", { p_acao: "cabecalho",
        p_dados: { id_encontro: idEncontro || null, ...body } });
      setCabSalvo({ ...cabecalho });
      if (idEncontro) show(tr("encontro.atualizado"));
      else { setIdEncontro(r.id_encontro); show(tr("encontro.criado_msg")); }
    } catch (e) { show(e.message, "error"); } finally { setSavingCab(false); }
  }

  // ── Totais e validações ──
  const totalPlacares = (jogos||[]).reduce((s,j) => s + (j.placar_a||0) + (j.placar_b||0), 0);
  const totalGolsJog  = (parts||[]).reduce((s,p) => s + (p.gols||0), 0);
  const totalAssist   = (parts||[]).reduce((s,p) => s + (p.assistencias||0), 0);
  const totalGolsContra = (parts||[]).reduce((s,p) => s + (p.gols_contra||0), 0);
  const somaConfere = totalPlacares === (totalGolsJog + totalGolsContra);
  const assistExcede = totalAssist > totalGolsJog;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      <Btn variant="secondary" onClick={voltarComGuarda} style={{ alignSelf:"flex-start" }}>{tr("comum.voltar")}</Btn>

      {/* Cabeçalho do encontro */}
      <Card>
        <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:14 }}>{tr("encontro.dados_titulo")}</div>
        <div className="campos-encontro">
          <Input label={tr("jogos.data_obrigatoria_label")} type="date" disabled={readOnly} value={cabecalho.data} onChange={e => setCabecalho(c => ({ ...c, data: e.target.value }))} />
          <Input label={tr("encontro.hora_label")} type="time" disabled={readOnly} value={cabecalho.hora} onChange={e => setCabecalho(c => ({ ...c, hora: e.target.value }))} />
          <Select label={tr("comum.local")} disabled={readOnly} value={cabecalho.id_campo} onChange={e => { const cp=(campos||[]).find(x=>String(x.id_campo)===String(e.target.value)); setCabecalho(c => ({ ...c, id_campo: e.target.value, link_local: cp?.link_local || "" })); }}>
            <option value="">—</option>
            {(campos||[]).map(c => <option key={c.id_campo} value={c.id_campo}>{c.nome}</option>)}
          </Select>
          <Input label={tr("comum.observacao")} disabled={readOnly} value={cabecalho.observacao} onChange={e => setCabecalho(c => ({ ...c, observacao: e.target.value }))} />
          <Input label={tr("comum.link_local_opcional")} disabled={readOnly} placeholder="https://maps.google.com/..." value={cabecalho.link_local} onChange={e => setCabecalho(c => ({ ...c, link_local: e.target.value }))} />
          <Select label={tr("encontro.responsavel_lavagem_label")} disabled={readOnly} value={cabecalho.id_responsavel_lavagem} onChange={e => setCabecalho(c => ({ ...c, id_responsavel_lavagem: e.target.value }))}>
            <option value="">—</option>
            {(jogadores||[]).map(j => <option key={j.id_jogador} value={j.id_jogador}>{j.apelido || j.nome}</option>)}
          </Select>
        </div>
        {!readOnly && <div style={{ marginTop:12, display:"flex", alignItems:"center", gap:12, flexWrap:"wrap" }}><Btn onClick={salvarCabecalho} disabled={savingCab}>{savingCab ? tr("comum.salvando") : idEncontro ? tr("encontro.atualizar_dados") : tr("encontro.criar_encontro")}</Btn>{cabPendente && <span role="status" style={{ fontSize:13, color:C.gold, fontWeight:700 }}>{tr("config.alteracoes_nao_salvas")}</span>}</div>}
      </Card>

      {!readOnly && !idEncontro && <Card><div style={{ padding:16, color:C.dim, fontSize:13 }}>{tr("encontro.salve_para_liberar")}</div></Card>}

      {idEncontro && (
        <>
          <LinkConfirmacao tipo="encontro" idRef={idEncontro} idTime={idTime} dataRef={cabecalho.data ? montarDataHoraUTC(cabecalho.data, cabecalho.hora || "12:00") : null} show={show} readOnly={readOnly} />
          {!readOnly && idEncontro && (
            <div style={{ marginTop:14, display:"flex", justifyContent:"flex-end" }}>
              <CompartilharPresenca tipo="encontro" idRef={idEncontro} idTime={idTime} titulo="" data={cabecalho.data ? montarDataHoraUTC(cabecalho.data, cabecalho.hora || "12:00") : null} linkLocal={cabecalho.link_local} time={_timeEnc?.[0]} show={show} />
            </div>
          )}
          {/* Ordem do ritual da pelada: 1) quem veio (presença) → 2) sortear os times → 3) lançar os jogos */}
          <PresencaEncontro idEncontro={idEncontro} parts={parts||[]} jogadores={jogadores||[]} timesInternos={timesInternos||[]} mapaTI={mapaTI} reload={reloadParts} show={show} readOnly={readOnly}
            totais={{ totalPlacares, totalGolsJog, totalAssist, totalGolsContra, somaConfere, assistExcede }} statusAtual={encontro?.status} />
          {!readOnly && idEncontro && (timesInternos||[]).length < 2 && (
            <Card style={{ padding:16, fontSize:13, color:C.dim, lineHeight:1.6 }}>
              {tr("encontro.sorteio_sem_times_antes")}<b style={{ color:C.cream }}>{tr("encontro.sorteio_sem_times_negrito")}</b>{tr("encontro.sorteio_sem_times_meio")}
              <b style={{ color:C.cream }}>{tr("encontro.sorteio_sem_times_menu")}</b>{tr("encontro.sorteio_sem_times_fim")}
              {(timesInternos||[]).length === 1 ? tr("encontro.sorteio_um_ativo") : tr("encontro.sorteio_nenhum_ativo")}
            </Card>
          )}
          {!readOnly && idEncontro && (timesInternos||[]).length >= 2 && (
            <div style={{ display:"flex", justifyContent:"flex-end", marginBottom:10 }}>
              <SorteioTimes idEncontro={idEncontro} idTime={idTime} timesInternos={timesInternos||[]} jogadores={jogadores||[]} posicoes={posicoesEnc} parts={parts||[]} reloadParts={reloadParts} encontro={encontro} reloadEncontro={reloadParts} show={show} readOnly={readOnly} />
            </div>
          )}
          <JogosEncontro idEncontro={idEncontro} jogos={jogos||[]} timesInternos={timesInternos||[]} mapaTI={mapaTI} reload={reloadJogos} show={show} readOnly={readOnly} totalPlacares={totalPlacares} />

          {/* Financeiro do encontro (aluguel, juiz, rateio da galera...) */}
          {(() => {
            const receitas = (movsEnc||[]).filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0);
            const despesas = (movsEnc||[]).filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0);
            const saldo = receitas - despesas;
            return (
              <Card style={{ padding:"20px 24px" }}>
                <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:16, flexWrap:"wrap", gap:8 }}>
                  <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700 }}>
                    {tr("jogos.fin_encontro_titulo")}
                  </div>
                  {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px" }} onClick={abrirMovEnc}>{tr("jogos.lancar_receita_despesa")}</Btn>}
                </div>
                {(movsEnc||[]).length === 0 ? (
                  <div style={{ color:C.dim, fontSize:13 }}>{tr("jogos.nenhum_lancamento_encontro")}</div>
                ) : (
                  <>
                    <div style={{ display:"flex", flexDirection:"column", gap:6, marginBottom:14 }}>
                      {(movsEnc||[]).map(m => (
                        <div key={m.id_movimento} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"6px 0", borderBottom:`1px solid ${C.border}`, fontSize:13 }}>
                          <span style={{ color:C.cream }}>{nomeTipoMovExibicao(tr, m.tipo_movimento?.descricao)}{m.observacao?<span style={{ color:C.dim }}> — {m.observacao}</span>:""}</span>
                          <span style={{ display:"flex", gap:12, alignItems:"center" }}>
                            <span style={{ color: m.natureza==="receita"?C.win:C.loss, fontWeight:700 }}>{m.natureza==="receita"?"+":"−"} {fmtMoeda(m.valor, idioma)}</span>
                            {!readOnly && <button onClick={()=>removerMovEnc(m)} aria-label={tr("jogos.remover_lancamento_aria")} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:14 }}>✕</button>}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div style={{ display:"flex", gap:16, justifyContent:"flex-end", fontSize:13 }}>
                      <span style={{ color:C.win }}>{tr("jogos.receitas_valor", { valor: fmtMoeda(receitas, idioma) })}</span>
                      <span style={{ color:C.loss }}>{tr("jogos.despesas_valor", { valor: fmtMoeda(despesas, idioma) })}</span>
                      <span style={{ fontWeight:800, color: saldo>=0?C.gold:C.loss }}>{tr("jogos.saldo_valor", { valor: fmtMoeda(saldo, idioma) })}</span>
                    </div>
                  </>
                )}
              </Card>
            );
          })()}

          {!readOnly && modalMovEnc && (
            <Modal title={tr("encontro.lancar_fin_titulo")} onClose={() => setModalMovEnc(false)} bloqueado={savingMovEnc}>
              <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
                <Select label={tr("encontro.tipo_obrigatorio_label")} value={formMovEnc.id_tipo_movimento} onChange={e => setFormMovEnc(f => ({ ...f, id_tipo_movimento: e.target.value }))}>
                  <option value="">{tr("comum.selecione")}</option>
                  {(tiposMovEnc||[]).map(tp => <option key={tp.id_tipo_movimento} value={tp.id_tipo_movimento}>{nomeTipoMovExibicao(tr, tp.descricao)} ({tp.natureza === "receita" ? tr("comum.receita") : tr("comum.despesa")})</option>)}
                </Select>
                <Input label={tr("encontro.valor_obrigatorio_label")} type="number" inputMode="decimal" value={formMovEnc.valor} onChange={e => setFormMovEnc(f => ({ ...f, valor: e.target.value }))} placeholder={tr("encontro.valor_placeholder")} />
                <Input label={tr("comum.data")} type="date" value={formMovEnc.data_movimento} onChange={e => setFormMovEnc(f => ({ ...f, data_movimento: e.target.value }))} />
                <Input label={tr("comum.observacao")} value={formMovEnc.observacao} onChange={e => setFormMovEnc(f => ({ ...f, observacao: e.target.value }))} placeholder={tr("encontro.obs_fin_placeholder")} />
                <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
                  <Btn variant="secondary" disabled={savingMovEnc} onClick={() => setModalMovEnc(false)}>{tr("comum.cancelar")}</Btn>
                  <Btn onClick={salvarMovEnc} disabled={savingMovEnc}>{savingMovEnc ? tr("comum.salvando") : tr("encontro.lancar_btn")}</Btn>
                </div>
              </div>
            </Modal>
          )}

          {/* Craque do Encontro — votação da galera (só depois de ter jogos com placar) */}
          <BlocoCraque tipo="encontro" idRef={idEncontro} idTime={idTime}
            placarPronto={totalPlacares > 0}
            estado={craqueEnc.votacao_craque} idCraque={craqueEnc.id_craque}
            time={{ nome: _timeEnc?.[0]?.nome || tr("comum.meu_time") }} subtitulo={cabecalho.local || tr("encontro.subtitulo_padrao")}
            elegiveis={(parts||[]).map(pt => ({ id_jogador: pt.id_jogador, nome: pt.jogador?.nome, apelido: pt.jogador?.apelido, camisa: pt.camisa ?? pt.jogador?.camisa, foto_url: pt.jogador?.foto_url }))}
            dataRef={cabecalho.data} show={show} readOnly={readOnly}
            onMudou={async () => { try { const r = await api.get(`encontro?id_encontro=eq.${idEncontro}&select=votacao_craque,id_craque&limit=1`); if (r?.[0]) setCraqueEnc(r[0]); } catch {} }} />
        </>
      )}
    </div>
  );
}

// Jogos do rodízio (placar entre times internos)
export function JogosEncontro({ idEncontro, jogos, timesInternos, mapaTI, reload, show, readOnly, totalPlacares }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [form, setForm] = useState({ a:"", b:"", pa:"0", pb:"0" });
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);

  function exportarJogosFn() {
    const dados = (jogos||[]).map(j => ({
      id_encontro_jogo: j.id_encontro_jogo,
      time_a: mapaTI[j.id_time_interno_a]?.nome || "", placar_a: j.placar_a||0,
      placar_b: j.placar_b||0, time_b: mapaTI[j.id_time_interno_b]?.nome || "",
      ordem: j.ordem||"", observacao: j.observacao||"",
    }));
    exportarExcel(dados, [
      { key:"id_encontro_jogo", label:"id",       width:8,  descricao:tr("encontro.planilha_jogo_id_desc") },
      { key:"time_a",   label:"time_a",   width:16, descricao:tr("encontro.planilha_time_a_desc") },
      { key:"placar_a", label:"placar_a", width:10, descricao:tr("encontro.planilha_placar_a_desc") },
      { key:"placar_b", label:"placar_b", width:10, descricao:tr("encontro.planilha_placar_b_desc") },
      { key:"time_b",   label:"time_b",   width:16, descricao:tr("encontro.planilha_time_b_desc") },
      { key:"ordem",    label:"ordem",    width:8,  descricao:tr("encontro.planilha_ordem_desc") },
      { key:"observacao", label:"observacao", width:30, descricao:tr("encontro.planilha_obs_desc") },
    ], tr("encontro.arquivo_jogos"),
    [tr("encontro.planilha_jogos_inst1"), tr("encontro.planilha_jogos_inst2"), tr("encontro.planilha_jogos_inst3")]);
  }

  async function confirmarImport() {
    const dados = resultadoImport?._dados || [];
    setSaving(true);
    try {
      const _linhas = dados.map((row, _i) => {
        const ta = (timesInternos||[]).find(ti => ti.nome.toUpperCase() === String(row["time_a"]||"").trim().toUpperCase());
        const tb = (timesInternos||[]).find(ti => ti.nome.toUpperCase() === String(row["time_b"]||"").trim().toUpperCase());
        if (!ta || !tb) throw new Error(tr("encontro.import_times_obrigatorios"));
        return { _linha: row._linha || _i + 2, id_encontro_jogo: row["id"] || null,
          id_time_interno_a: ta.id_time_interno, id_time_interno_b: tb.id_time_interno,
          placar_a: Number(row["placar_a"])||0, placar_b: Number(row["placar_b"])||0,
          ordem: row["ordem"] ? Number(row["ordem"]) : null,
          observacao: String(row["observacao"]||"").trim()||null };
      });
      await rpcTransacional("importar_encontro_jogos", { p_id_encontro: idEncontro, p_linhas: _linhas });
      show(tr("encontro.jogos_importados")); setResultadoImport(null); reload();
    } catch (e) {
      setResultadoImport(resultadoFalhaImportacao(resultadoImport, e));
      show(e.message, "error");
    } finally { setSaving(false); }
  }

  async function addJogo() {
    if (!form.a || !form.b) { show(tr("encontro.selecione_dois_times"), "error"); return; }
    if (form.a === form.b) { show(tr("encontro.times_diferentes"), "error"); return; }
    setSaving(true);
    try {
      await rpcTransacional("salvar_encontro_transacional", { p_acao: "jogo_adicionar", p_dados: { id_encontro: idEncontro, id_time_interno_a: Number(form.a), id_time_interno_b: Number(form.b), placar_a: Number(form.pa)||0, placar_b: Number(form.pb)||0 } });
      setForm({ a:"", b:"", pa:"0", pb:"0" }); show(tr("encontro.jogo_adicionado")); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }
  async function removerJogo(id) {
    if (!(await confirmar(tr("encontro.remover_jogo_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try { await api.delete(`encontro_jogo?id_encontro_jogo=eq.${id}`); show(tr("encontro.jogo_removido")); reload(); }
    catch (e) { show(e.message, "error"); }
  }

  return (
    <Card>
      {dialogo}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8, marginBottom:14 }}>
        <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700 }}>{tr("encontro.jogos_dia_titulo")}</div>
        {(
          <BotoesImportExport
            readOnly={readOnly}
            onExportar={exportarJogosFn}
            onImportar={async (file) => {
              setLoadingImport("jogos");
              try {
                const rows = await lerExcel(file);
                const erros = []; let validos = 0;
                const tiNomes = new Set((timesInternos||[]).map(ti => ti.nome.toUpperCase()));
                rows.forEach((row, i) => {
                  const linha = i + 2;
                  const na = String(row["time_a"]||"").trim().toUpperCase();
                  const nb = String(row["time_b"]||"").trim().toUpperCase();
                  if (!na || !nb) { erros.push({ linha, mensagem: tr("encontro.import_times_obrigatorios") }); return; }
                  if (!tiNomes.has(na)) { erros.push({ linha, mensagem: tr("encontro.import_time_nao_encontrado", { nome: row["time_a"] }) }); return; }
                  if (!tiNomes.has(nb)) { erros.push({ linha, mensagem: tr("encontro.import_time_nao_encontrado", { nome: row["time_b"] }) }); return; }
                  if (na === nb) { erros.push({ linha, mensagem: tr("encontro.times_diferentes") }); return; }
                  if (inteiroPlanilha(row["placar_a"]) === null || inteiroPlanilha(row["placar_b"]) === null || inteiroPlanilha(row["ordem"]) === null) { erros.push({ linha, mensagem: tr("encontro.import_placar_invalido") }); return; }
                  if (row["id"] && !(jogos||[]).some(j => String(j.id_encontro_jogo) === String(row["id"]))) { erros.push({ linha, mensagem: tr("encontro.import_id_outro_encontro") }); return; }
                  validos++;
                });
                setResultadoImport({ erros, validos, mensagem: tr(validos === 1 ? "encontro.import_jogos_msg_sing" : "encontro.import_jogos_msg_plur", { n: validos }), _dados: rows });
              } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
            }}
            loadingImport={loadingImport==="jogos"}
          />
        )}
      </div>
      <ModalImportacao resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving} readOnly={readOnly}/>
      {jogos.map(j => (
        <div key={j.id_encontro_jogo} style={{ display:"flex", alignItems:"center", gap:8, background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, padding:"8px 12px", marginBottom:6 }}>
          <span style={{ display:"inline-block", width:12, height:12, borderRadius:"50%", background:mapaTI[j.id_time_interno_a]?.cor||C.dim }} />
          <span style={{ fontSize:13 }}>{mapaTI[j.id_time_interno_a]?.nome || "?"}</span>
          <span style={{ fontWeight:800, color:C.gold, fontSize:15 }}>{j.placar_a}</span>
          <span style={{ color:C.dim, fontSize:12 }}>x</span>
          <span style={{ fontWeight:800, color:C.gold, fontSize:15 }}>{j.placar_b}</span>
          <span style={{ fontSize:13 }}>{mapaTI[j.id_time_interno_b]?.nome || "?"}</span>
          <span style={{ display:"inline-block", width:12, height:12, borderRadius:"50%", background:mapaTI[j.id_time_interno_b]?.cor||C.dim }} />
          {!readOnly && <button aria-label={tr("encontro.remover_jogo_aria")} style={{ marginLeft:"auto", background:C.surf2, border:"none", borderRadius:8, color:C.cream, fontFamily:"inherit", fontWeight:700, fontSize:12, padding:"4px 8px", cursor:"pointer" }} onClick={() => removerJogo(j.id_encontro_jogo)}>✕</button>}
        </div>
      ))}
      {jogos.length === 0 && <div style={{ color:C.dim, fontSize:13, marginBottom:8 }}>{tr("encontro.nenhum_jogo")}</div>}
      {!readOnly && (
        <div style={{ display:"flex", gap:8, alignItems:"flex-end", marginTop:8, flexWrap:"wrap" }}>
          <Select label={tr("encontro.time_a_label")} value={form.a} onChange={e => setForm(f => ({ ...f, a:e.target.value }))} style={{ minWidth:120 }}>
            <option value="">—</option>{timesInternos.map(ti => <option key={ti.id_time_interno} value={ti.id_time_interno}>{ti.nome}</option>)}
          </Select>
          <Input label={`${tr("comum.placar")} ${tr("encontro.time_a_label")}`} type="number" min="0" value={form.pa} onChange={e => setForm(f => ({ ...f, pa:e.target.value }))} style={{ width:70 }} />
          <Input label={`${tr("comum.placar")} ${tr("encontro.time_b_label")}`} type="number" min="0" value={form.pb} onChange={e => setForm(f => ({ ...f, pb:e.target.value }))} style={{ width:70 }} />
          <Select label={tr("encontro.time_b_label")} value={form.b} onChange={e => setForm(f => ({ ...f, b:e.target.value }))} style={{ minWidth:120 }}>
            <option value="">—</option>{timesInternos.map(ti => <option key={ti.id_time_interno} value={ti.id_time_interno}>{ti.nome}</option>)}
          </Select>
          <Btn onClick={addJogo} disabled={saving}>{tr("encontro.add_jogo_btn")}</Btn>
        </div>
      )}
      <div style={{ fontSize:13, color:C.dim, marginTop:10 }}>{tr("encontro.total_gols_placares")} <b style={{ color:C.gold }}>{totalPlacares}</b></div>
    </Card>
  );
}

// Presença + estatísticas agregadas do jogador no dia
export function PresencaEncontro({ idEncontro, parts, jogadores, timesInternos, mapaTI, reload, show, readOnly, totais, statusAtual }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [addJog, setAddJog] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);
  const jaPresentes = new Set((parts||[]).map(p => p.id_jogador));
  const disponiveis = (jogadores||[]).filter(j => !jaPresentes.has(j.id_jogador));

  // Exporta as estatísticas do dia (com nome do jogador e do time interno resolvidos)
  function exportarStats() {
    const dados = (parts||[]).map(p => ({
      id_jogador: p.id_jogador,
      jogador: p.jogador?.apelido || p.jogador?.nome || "",
      camisa: p.jogador?.camisa || "",
      time_interno: mapaTI[p.id_time_interno]?.nome || "",
      gols: p.gols||0, assistencias: p.assistencias||0, gols_contra: p.gols_contra||0,
      amarelos: p.cartao_amarelo||0, vermelhos: p.cartao_vermelho||0, observacao: p.observacao||"",
    }));
    exportarExcel(dados, [
      { key:"id_jogador",   label:"id_jogador",   width:10, descricao:tr("encontro.planilha_stats_id_desc") },
      { key:"jogador",      label:"jogador",      width:22, descricao:tr("encontro.planilha_jogador_desc") },
      { key:"camisa",       label:"camisa",       width:8,  descricao:tr("encontro.planilha_camisa_desc") },
      { key:"time_interno", label:"time_interno", width:16, descricao:tr("encontro.planilha_ti_desc") },
      { key:"gols",         label:"gols",         width:8,  descricao:tr("encontro.planilha_gols_dia_desc") },
      { key:"assistencias", label:"assistencias", width:12, descricao:tr("encontro.planilha_assist_dia_desc") },
      { key:"gols_contra",  label:"gols_contra",  width:12, descricao:tr("encontro.planilha_gc_dia_desc") },
      { key:"amarelos",     label:"amarelos",     width:10, descricao:tr("encontro.planilha_amarelos_desc") },
      { key:"vermelhos",    label:"vermelhos",    width:10, descricao:tr("encontro.planilha_vermelhos_desc") },
      { key:"observacao",   label:"observacao",   width:30, descricao:tr("encontro.planilha_obs_desc") },
    ], tr("encontro.arquivo_stats"),
    [tr("encontro.planilha_stats_inst1"), tr("encontro.planilha_stats_inst2"), tr("encontro.planilha_stats_inst3")]);
  }

  async function confirmarImport() {
    const dados = resultadoImport?._dados || [];
    setSaving(true);
    try {
      const _linhas = dados.map((row, _i) => {
        const idJog = Number(row["id_jogador"]); if (!idJog) throw new Error(tr("encontro.import_sem_jogador"));
        const ti = (timesInternos||[]).find(ti2 => ti2.nome.toUpperCase() === String(row["time_interno"]||"").trim().toUpperCase());
        return { _linha: row._linha || _i + 2, id_jogador: idJog,
          id_time_interno: ti ? ti.id_time_interno : null,
          gols: Number(row["gols"])||0, assistencias: Number(row["assistencias"])||0,
          gols_contra: Number(row["gols_contra"])||0, cartao_amarelo: Number(row["amarelos"])||0,
          cartao_vermelho: Number(row["vermelhos"])||0,
          observacao: String(row["observacao"]||"").trim()||null };
      });
      await rpcTransacional("importar_encontro_stats", { p_id_encontro: idEncontro, p_linhas: _linhas });
      show(tr("encontro.stats_importadas")); setResultadoImport(null); reload();
    } catch (e) {
      setResultadoImport(resultadoFalhaImportacao(resultadoImport, e));
      show(e.message, "error");
    } finally { setSaving(false); }
  }


  async function adicionarPresenca() {
    if (!addJog) return;
    setSaving(true);
    try {
      await api.post("encontro_participacao", { id_encontro: idEncontro, id_jogador: Number(addJog), id_time_interno: null, gols:0, assistencias:0, gols_contra:0, cartao_amarelo:0, cartao_vermelho:0 });
      setAddJog(""); show(tr("encontro.presenca_registrada")); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }
  // Traz os confirmados "Vou" (jogadores cadastrados) como presença. Convidados são ignorados.
  async function trazerConfirmados() {
    setSaving(true);
    try {
      // v1.76: confirmados entram numa transação só (servidor lê o link)
      const r = await rpcTransacional("salvar_encontro_transacional", { p_acao: "trazer_confirmados", p_dados: { id_encontro: idEncontro } });
      if (!r.adicionados) {
        show(r.convidados_ignorados > 0 ? tr("encontro.confirmados_ja_lista_convidados", { n: r.convidados_ignorados }) : tr("jogos.nenhum_confirmado_novo"));
        return;
      }
      const aviso = r.convidados_ignorados > 0 ? tr("encontro.convidados_ignorados_cadastro_sufixo", { n: r.convidados_ignorados }) : "";
      show(tr(r.adicionados === 1 ? "encontro.confirmados_add_sing" : "encontro.confirmados_add_plur", { n: r.adicionados }) + aviso); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }
  async function atualizarCampo(p, campo, valor) {
    try { await api.patch(`encontro_participacao?id_encontro_part=eq.${p.id_encontro_part}`, { [campo]: campo==="id_time_interno" ? (valor?Number(valor):null) : (Number(valor)||0) }); reload(); }
    catch (e) { show(e.message, "error"); throw e; } // M4: campo reverte
  }
  async function removerPresenca(id) {
    if (!(await confirmar(tr("encontro.remover_jogador_encontro_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try { await api.delete(`encontro_participacao?id_encontro_part=eq.${id}`); show(tr("comum.removido")); reload(); }
    catch (e) { show(e.message, "error"); }
  }

  // Salvar status (conferência): aplica regra de bloqueio e marca pendência
  const [salvandoStatus, setSalvandoStatus] = useState(false);
  async function salvarConferencia() {
    if (totais.assistExcede) { show(tr("encontro.assist_excede_erro"), "error"); return; }
    setSalvandoStatus(true);
    try {
      // v1.76: totais recalculados no banco (nada de dado velho da tela)
      const r = await rpcTransacional("salvar_encontro_transacional", { p_acao: "conferencia", p_dados: { id_encontro: idEncontro } });
      show(r.status === "ok" ? tr("encontro.conferido_ok") : tr("encontro.pendente_salvo"));
      reload();
    } catch (e) { show(e.message, "error"); } finally { setSalvandoStatus(false); }
  }

  return (
    <Card>
      {dialogo}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8, marginBottom:14 }}>
        <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700 }}>{tr("encontro.presenca_stats_titulo")}</div>
        {(
          <BotoesImportExport
            readOnly={readOnly}
            onExportar={exportarStats}
            onImportar={async (file) => {
              setLoadingImport("stats");
              try {
                const rows = await lerExcel(file);
                const erros = []; let validos = 0;
                const tiNomes = new Set((timesInternos||[]).map(ti => ti.nome.toUpperCase()));
                rows.forEach((row, i) => {
                  const linha = i + 2;
                  if (!Number(row["id_jogador"])) { erros.push({ linha, mensagem: tr("encontro.import_sem_jogador") }); return; }
                  if (!(jogadores||[]).some(j => String(j.id_jogador) === String(row["id_jogador"]))) { erros.push({ linha, mensagem: tr("encontro.import_jogador_outro_time") }); return; }
                  const ti = String(row["time_interno"]||"").trim().toUpperCase();
                  if (ti && !tiNomes.has(ti)) { erros.push({ linha, mensagem: tr("encontro.import_ti_nao_encontrado", { nome: row["time_interno"] }) }); return; }
                  if (["gols","assistencias","gols_contra","amarelos","vermelhos"].some(k => inteiroPlanilha(row[k]) === null)) { erros.push({ linha, mensagem: tr("encontro.import_numero_invalido") }); return; }
                  validos++;
                });
                setResultadoImport({ erros, validos, mensagem: tr(validos === 1 ? "encontro.import_stats_msg_sing" : "encontro.import_stats_msg_plur", { n: validos }), _dados: rows.filter(row2 => Number(row2["id_jogador"])) });
              } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
            }}
            loadingImport={loadingImport==="stats"}
          />
        )}
      </div>
      <ModalImportacao resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving} readOnly={readOnly}/>
      <div style={{ overflowX:"auto", WebkitOverflowScrolling:"touch" }}><table className="tabela-cards" style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
        <thead><tr style={{ background:C.surf2 }}>
          {[[tr("comum.jogador"),null],[tr("encontro.col_time_interno"),null],[tr("comum.gols"),null],[tr("comum.assist_curta"),null],[tr("encontro.col_g_contra"),tr("jogos.col_gc_title")],["🟨",tr("jogos.col_amarelo_title")],["🟥",tr("jogos.col_vermelho_title")],["",null]].map(([h,tit],hi) => <th scope="col" key={hi} title={tit || undefined} style={{ padding:"7px 8px", textAlign:"left", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>{h}</th>)}
        </tr></thead>
        <tbody>
          {(parts||[]).map(p => (
            <tr key={p.id_encontro_part} style={{ borderBottom:`1px solid ${C.border}` }}>
              <td className="td-titulo" style={{ padding:"6px 8px", fontWeight:700, whiteSpace:"nowrap" }}>{p.jogador?.apelido || p.jogador?.nome || "?"}</td>
              <td data-label={tr("encontro.col_time_interno")} style={{ padding:"6px 8px" }}>
                <select disabled={readOnly} value={p.id_time_interno||""} aria-label={tr("encontro.time_interno_de_aria", { nome: p.jogador?.apelido || p.jogador?.nome || "" })} onChange={e => { atualizarCampo(p, "id_time_interno", e.target.value).catch(()=>{}); }} style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:5, color:C.cream, padding:"4px", fontSize:13 }}>
                  <option value="">—</option>{timesInternos.map(ti => <option key={ti.id_time_interno} value={ti.id_time_interno}>{ti.nome}</option>)}
                </select>
              </td>
              {["gols","assistencias","gols_contra","cartao_amarelo","cartao_vermelho"].map(campo => (
                <td key={campo} data-label={{ gols: tr("comum.gols"), assistencias: tr("comum.assist_curta"), gols_contra: tr("encontro.col_g_contra"), cartao_amarelo: "🟨", cartao_vermelho: "🟥" }[campo] || campo} style={{ padding:"6px 8px" }}>
                  <CampoInline valor={p[campo]||0} disabled={readOnly}
                    rotulo={tr("encontro.campo_de_aria", { campo: { gols: tr("comum.gols"), assistencias: tr("comum.assistencias"), gols_contra: tr("jogos.col_gc_title"), cartao_amarelo: tr("jogos.col_amarelo_title"), cartao_vermelho: tr("jogos.col_vermelho_title") }[campo] || campo, nome: p.jogador?.apelido || p.jogador?.nome || "" })}
                    onSalvar={n => atualizarCampo(p, campo, n)}
                    style={{ width:46, padding:"4px", fontSize:13 }} />
                </td>
              ))}
              <td className="td-acoes" style={{ padding:"6px 8px" }}>{!readOnly && <button aria-label={tr("encontro.remover_presenca_aria", { nome: p.jogador?.apelido || p.jogador?.nome || "" })} style={{ background:C.surf2, border:"none", borderRadius:8, color:C.cream, fontFamily:"inherit", fontWeight:700, fontSize:12, padding:"3px 7px", cursor:"pointer" }} onClick={() => removerPresenca(p.id_encontro_part)}>✕</button>}</td>
            </tr>
          ))}
          {(parts||[]).length === 0 && <tr><td className="td-vazio" colSpan={8} style={{ padding:"14px 8px", textAlign:"center", color:C.dim, fontSize:13 }}>{tr("encontro.ninguem_registrado")}</td></tr>}
        </tbody>
      </table></div>

      {!readOnly && (
        <div className="presenca-acoes" style={{ display:"flex", gap:8, alignItems:"flex-end", marginTop:10, flexWrap:"wrap" }}>
          <Select label={tr("encontro.add_presente_label")} value={addJog} onChange={e => setAddJog(e.target.value)} style={{ minWidth:200, flex:1 }}>
            <option value="">{tr("encontro.selecione_jogador_ph")}</option>
            {disponiveis.map(j => <option key={j.id_jogador} value={j.id_jogador}>#{j.camisa} — {j.apelido || j.nome}</option>)}
          </Select>
          <Btn onClick={adicionarPresenca} disabled={saving || !addJog}>{tr("encontro.presenca_btn")}</Btn>
          <Btn variant="secondary" onClick={trazerConfirmados} disabled={saving}>{tr("comum.trazer_confirmados")}</Btn>
        </div>
      )}
      <div style={{ fontSize:13, color:C.dim, marginTop:6 }}>{tr("encontro.presenca_nota")}</div>

      {/* Validações */}
      <div style={{ marginTop:16, display:"flex", flexDirection:"column", gap:8 }}>
        <div style={{ fontSize:13, color:C.dim }}>
          {tr("encontro.totais_linha")} <b style={{ color:C.gold }}>{totais.totalPlacares}</b> · {tr("encontro.totais_jogadores")} <b style={{ color:C.gold }}>{totais.totalGolsJog}</b> {tr("encontro.totais_gols")} <b style={{ color:C.gold }}>{totais.totalGolsContra}</b> {tr(totais.totalGolsContra === 1 ? "encontro.totais_gol_contra_sing" : "encontro.totais_gol_contra_plur")} <b style={{ color:C.gold }}>{totais.totalGolsJog + totais.totalGolsContra}</b> · {tr("encontro.totais_assist")} <b style={{ color:C.gold }}>{totais.totalAssist}</b>
        </div>
        {totais.assistExcede && (
          <div style={{ background:C.loss+"18", border:`1px solid ${C.loss}`, borderRadius:7, padding:"10px 12px", fontSize:13, color:"#ff8a87" }}>
            {tr("encontro.assist_excede_aviso", { assist: totais.totalAssist, gols: totais.totalGolsJog })}
          </div>
        )}
        {!totais.somaConfere && !totais.assistExcede && (
          <div style={{ background:C.gold+"18", border:`1px solid ${C.gold}`, borderRadius:7, padding:"10px 12px", fontSize:13, color:C.gold }}>
            {tr("encontro.soma_nao_fecha_aviso", { placares: totais.totalPlacares, soma: totais.totalGolsJog + totais.totalGolsContra })}
          </div>
        )}
        {totais.somaConfere && !totais.assistExcede && (
          <div style={{ background:C.win+"18", border:`1px solid ${C.win}`, borderRadius:7, padding:"10px 12px", fontSize:13, color:C.win }}>{tr("encontro.conta_fecha")}</div>
        )}
        {!readOnly && (
          <div><Btn onClick={salvarConferencia} disabled={salvandoStatus || totais.assistExcede}>{salvandoStatus ? tr("comum.salvando") : tr("encontro.salvar_conferencia")}</Btn></div>
        )}
      </div>
    </Card>
  );
}

// ── CRUD POSIÇÕES ─────────────────────────────────────────────
