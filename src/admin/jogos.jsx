import React, { useState, useEffect, useRef } from "react";
import { useIdioma, localeAtual } from "../i18n";
import { limiteTitularesValido, camisaNormalizada, partesParede, dataParede, montarDataHoraUTC, horaDeTS, dataDeTS, contarGolsPorNome, contarAssistPorNome, somaPlacarConferencia, conferenciaGolsPartida, relatorioDivergenciasGols, expiracaoLinkConfirmacao, expiracaoEfetivaLink, procurandoAdversario, chaveErroContato } from "../regras";
import { C, gerarTokenSeguro, hashTokenLink, carregarLogo, logoCacheAtual, cardSemFotoAtual, desenharLogoCard, calcularEsquema, distanciaKm, emailUsuarioLogado, api, achatarPrivado, timeAdmin, exigirLinhas, hojeLocalYMD, gerarBlobCard, baixarBlob, podeCompartilharArquivo, compartilharCanvas, resolverLimiteTitulares, contarTitularesBanco, camisaEmUsoBanco, mensagemCamisaDuplicada, partidaMesmaDataDoTime, mensagemPartidaMesmaData, agoraParede, fmtDataParede, linkLocalValido, normalizarLink, exportarExcel, lerExcel, BotoesImportExport, rpcTransacional, chamarAdminNoZap, obterSessionToken, resultadoFalhaImportacao, ModalImportacao, f, Card, Btn, Input, CampoInline, Select, Spinner, Toast, Modal, useToast, useConfirm, useQuery, nomePosicaoLimpo, nomePosicaoExibicao, nomeTipoMovExibicao, posicoesSelecionaveis, fmtData, fmtHora, resultado, Badge, fmtMoeda } from "./compartilhado";
import { Gols } from "./publico";
import { canalContatoTime, FormularioContatoEmail } from "../contato";

// v1.102/v1.103 botao de contato no card do buscar adversario: o canal
// e o que o admin do time destino aceitou (zap abre wa.me; e-mail abre
// o formulario que envia pelo sistema, sem expor o endereco).
export function BotaoContatoAdversario({ disp, mensagem, show }) {
  const { t: tr } = useIdioma();
  const [canal, setCanal] = useState(null);
  const [erroCanal, setErroCanal] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [chamando, setChamando] = useState(false);
  const [formEmail, setFormEmail] = useState(false);
  useEffect(() => {
    let vivo = true;
    setErroCanal(false);
    canalContatoTime(disp.id_time, obterSessionToken())
      .then(r => { if (vivo) { setCanal(r.canal); setErroCanal(!!r.erro); } });
    return () => { vivo = false; };
  }, [disp.id_time, tentativa]);
  if (erroCanal && !canal) {
    return (
      <div style={{ marginTop:10, fontSize:13 }}>
        <span>{tr("contato.erro_consulta")} </span>
        <button type="button" onClick={() => setTentativa(n => n + 1)}
          style={{ background:"none", border:"none", color:"inherit", fontFamily:"inherit", fontWeight:800, cursor:"pointer", minHeight:44, textDecoration:"underline" }}>
          {tr("contato.tentar_de_novo")}
        </button>
      </div>
    );
  }
  if (!canal) return null;
  return (
    <>
      <Btn disabled={chamando} style={{ marginTop:10, fontSize:13, padding:"8px 14px", minHeight:44 }}
        onClick={async () => {
          if (canal === "email") { setFormEmail(true); return; }
          setChamando(true);
          try { await chamarAdminNoZap(disp.id_time, mensagem, tr); }
          catch (e) { show(e.message, "error"); }
          finally { setChamando(false); }
        }}>{tr(canal === "email" ? "contato.chamar_email" : "contato.chamar_zap")}</Btn>
      {formEmail && (
        <FormularioContatoEmail idTimeDestino={disp.id_time} nomeTime={disp.nome}
          mensagemInicial={mensagem} token={obterSessionToken()}
          onFechar={() => setFormEmail(false)}
          onSucesso={() => show(tr("contato.email_enviado"))} />
      )}
    </>
  );
}

export function ListaPartidas({ temporada, onSelect, onNova, adversarios, campos, show: onShow, readOnly = false }) {
  const { t: tr } = useIdioma();
  const { data: partidas, loading, error: _erroPartidasLista, reload } = useQuery(
    () => api.get(`partida?id_temporada=eq.${temporada.id_temporada}&select=id_partida,id_temporada,id_adversario,data,em_casa,cancelada,id_campo,observacoes,gols_marcados,gols_sofridos,link_local,votacao_craque,id_craque,adversario(nome),campo:id_campo(nome),participacao(id_partida,titular,id_jogador,gols,gols_contra,posicao(id_posicao,id_posicao_pai,ordem))&order=data.asc`),
    [temporada.id_temporada]
  );
  // Tipo do time e posições do tipo — para resolver a ordem do pai no esquema tático
  const { data: _timeLista } = useQuery(() => temporada?.id_time ? api.get(`time?id_time=eq.${temporada.id_time}&select=id_tipo_time,id_subtipo,id_campo&limit=1`) : Promise.resolve([]), [temporada]);
  const _tipoLista = _timeLista?.[0]?.id_subtipo || _timeLista?.[0]?.id_tipo_time;
  const { data: _posLista } = useQuery(() => _tipoLista ? api.get(`posicao?id_tipo_time=eq.${_tipoLista}&data_fim=is.null&select=id_posicao,id_posicao_pai,ordem`) : Promise.resolve([]), [_tipoLista]);
  // v1.80: relatório de divergências de gols da temporada (só aviso)
  const _idsPartidasLista = (partidas || []).map(p => p.id_partida).join(",");
  const { data: _golsDetLista, loading: _loadGolsLista, error: _erroGolsLista } = useQuery(
    () => _idsPartidasLista
      ? api.get(`gol?select=id_gol,gol_contra,participacao!inner(id_partida,id_jogador)&participacao.id_partida=in.(${_idsPartidasLista})`)
      : Promise.resolve([]),
    [_idsPartidasLista]
  );
  // v1.82: loading/erro de qualquer fonte = sem relatório. Antes o
  // || [] inventava divergência (detalhado ainda carregando parecia
  // faltar gol) ou escondia a real.
  const _leituraGolsListaOk = !!partidas && !_loadGolsLista && !_erroGolsLista && !_erroPartidasLista;
  const divergenciasGols = _leituraGolsListaOk ? relatorioDivergenciasGols(
    partidas || [],
    (partidas || []).flatMap(p => p.participacao || []),
    _golsDetLista || []
  ) : [];
  const mapaPosLista = {};
  (_posLista || []).forEach(p => { mapaPosLista[p.id_posicao] = p; });

  const [filtro, setFiltro] = useState("pendentes");
  // Se não há pendentes mas há jogados, abre direto em "Jogados" (só na primeira carga)
  const _ajustouFiltro = React.useRef(false);
  useEffect(() => {
    if (_ajustouFiltro.current || !partidas) return;
    _ajustouFiltro.current = true;
    const pend = partidas.filter(p => p.cancelada !== "S" && p.gols_marcados === null).length;
    const jog  = partidas.filter(p => p.cancelada !== "S" && p.gols_marcados !== null).length;
    if (pend === 0 && jog > 0) setFiltro("jogados");
  }, [partidas]);
  const [loadingImportPartida, setLoadingImportPartida] = useState(false);
  const [resultadoImportPartida, setResultadoImportPartida] = useState(null);

  const all      = partidas || [];
  const pendentes = all.filter(p => p.cancelada !== "S" && p.gols_marcados === null);
  const jogados   = all.filter(p => p.cancelada !== "S" && p.gols_marcados !== null);
  const lista = filtro === "pendentes" ? pendentes : filtro === "jogados" ? jogados : all;

  async function confirmarImportPartidas() {
    try {
      // REGRA 10 (confirmação): reconfere contra o banco antes de gravar
      // qualquer linha (outra aba/temporada pode ter ocupado o dia depois
      // da validação da planilha). Linhas da própria planilha são excluídas
      // para permitir trocar datas entre elas; cancelada não conta.
      const idsLote = resultadoImportPartida._dados.map(r => r.id_partida).filter(Boolean);
      for (const row of resultadoImportPartida._dados) {
        if (String(row.cancelada||"NAO").toUpperCase() === "SIM") continue;
        const pt = String(row.data||"").split("/");
        if (pt.length !== 3) continue;
        const diaChave = `${pt[2]}-${pt[1].padStart(2,"0")}-${pt[0].padStart(2,"0")}`;
        const ocupante = await partidaMesmaDataDoTime({ idTime: temporada?.id_time, idTemporada: temporada?.id_temporada, dataDia: diaChave, excluirIds: idsLote });
        if (ocupante) throw new Error(tr("jogos.import_cancelada_mesma_data", { msg: mensagemPartidaMesmaData(ocupante, temporada?.id_temporada, tr), data: String(row.data).trim() }));
      }
      // REGRA 1 (importação): partida em casa sem campo na planilha usa o
      // campo principal do time (antes pegava o do adversário ou nenhum).
      let idCampoPrincipal = _timeLista?.[0]?.id_campo || null;
      if (!idCampoPrincipal && temporada?.id_time) {
        try { idCampoPrincipal = (await api.get(`time?id_time=eq.${temporada.id_time}&select=id_campo&limit=1`))?.[0]?.id_campo || null; } catch (e) { /* segue sem; campo da planilha/adversário ainda vale */ }
      }
      const _totalPartidas = resultadoImportPartida._dados.length;
      // v1.76: lote inteiro numa RPC transacional (tudo-ou-nada, jogador 0 junto)
      const _linhas = resultadoImportPartida._dados.map((row, _i) => {
        const adv = row._adv;
        const campo = (campos||[]).find(c => c.nome.toUpperCase() === String(row.campo||"").trim().toUpperCase());
        const partes = String(row.data||"").split("/");
        const dia = partes[0]?.padStart(2,"0") || "01";
        const mes = partes[1]?.padStart(2,"0") || "01";
        const ano = partes[2] || new Date().getFullYear();
        const emCasaImport = String(row.em_casa||"NAO").toUpperCase()==="SIM";
        return { _linha: row._linha || _i + 2, id_partida: row.id_partida || null,
          id_adversario: adv?.id_adversario || null,
          data: montarDataHoraUTC(`${ano}-${mes}-${dia}`, String(row.hora||"00:00")),
          em_casa: emCasaImport?"S":"N",
          cancelada: String(row.cancelada||"NAO").toUpperCase()==="SIM"?"S":"N",
          id_campo: campo?.id_campo || (emCasaImport ? idCampoPrincipal : adv?.id_campo) || null,
          gols_marcados: row["gols_marcados"] !== "" ? Number(row["gols_marcados"]) : null,
          gols_sofridos: row["gols_sofridos"] !== "" ? Number(row["gols_sofridos"]) : null,
          observacoes: row.observacoes||null };
      });
      try {
        await rpcTransacional("importar_partidas", { p_id_temporada: temporada.id_temporada, p_linhas: _linhas });
      } catch (e) {
        setResultadoImportPartida(resultadoFalhaImportacao(resultadoImportPartida, e));
        onShow && onShow(e.message, "error");
        reload(); return;
      }
      onShow && onShow(tr(_totalPartidas === 1 ? "jogos.importadas_sing" : "jogos.importadas_plur", { n: _totalPartidas }));
      setResultadoImportPartida(null); reload();
    } catch(e) { onShow && onShow(e.message, "error"); }
  }

  if (loading) return <Spinner />;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", gap: 8 }}>
          {[["pendentes", tr("jogos.filtro_pendentes", { n: pendentes.length })], ["jogados", tr("jogos.filtro_jogados", { n: jogados.length })], ["todos", tr("jogos.filtro_todos", { n: all.length })]].map(([v, l]) => (
            <button key={v} type="button" aria-pressed={filtro===v} onClick={() => setFiltro(v)} style={{ background: filtro === v ? C.gold : C.surf2, color: filtro === v ? "#0B3D2E" : C.dim, border: "none", padding: "6px 14px", borderRadius: 8, fontFamily: "inherit", fontWeight: 700, fontSize: 13, cursor: "pointer", textTransform: "uppercase" }}>{l}</button>
          ))}
        </div>
        <div style={{ display:"flex", gap:8 }}>
          <BotoesImportExport
            onExportar={() => exportarExcel(
              (partidas||[]).map(p => ({
                id_partida: p.id_partida,
                adversario: p.adversario?.nome||"",
                data: p.data ? (() => { const pp = partesParede(p.data); return pp ? `${String(pp.dia).padStart(2,"0")}/${String(pp.mes).padStart(2,"0")}/${pp.ano}` : ""; })() : "", // planilha sempre DD/MM/AAAA literal (o import espera esse formato)
                hora: horaDeTS(p.data),
                em_casa: p.em_casa==="S"?"SIM":"NAO",
                cancelada: p.cancelada==="S"?"SIM":"NAO",
                campo: p.campo?.nome||"",
                gols_marcados: p.gols_marcados??(""),
                gols_sofridos: p.gols_sofridos??(""),
                observacoes: p.observacoes||"",
              })),
              [
                { key:"id_partida",    label:"id",            width:8,  descricao:tr("jogos.planilha_id_desc") },
                { key:"adversario",    label:"adversario",    width:25, descricao:tr("jogos.planilha_adversario_desc") },
                { key:"data",          label:"data",          width:14, descricao:tr("jogos.planilha_data_desc") },
                { key:"hora",          label:"hora",          width:8,  descricao:tr("jogos.planilha_hora_desc") },
                { key:"em_casa",       label:"em_casa",       width:8,  descricao:tr("jogos.planilha_sim_nao_desc") },
                { key:"cancelada",     label:"cancelada",     width:8,  descricao:tr("jogos.planilha_sim_nao_desc") },
                { key:"campo",         label:"campo",         width:25, descricao:tr("jogos.planilha_campo_desc") },
                { key:"gols_marcados", label:"gols_marcados", width:12, descricao:tr("jogos.planilha_gols_marcados_desc") },
                { key:"gols_sofridos", label:"gols_sofridos", width:12, descricao:tr("jogos.planilha_gols_sofridos_desc") },
                { key:"observacoes",   label:"observacoes",   width:40, descricao:tr("jogos.planilha_obs_desc") },
              ],
              tr("jogos.arquivo_partidas"),
              [tr("jogos.planilha_inst1"), tr("jogos.planilha_inst2"), tr("jogos.planilha_inst3"), tr("jogos.planilha_inst4")]
            )}
            onImportar={async (file) => {
              setLoadingImportPartida(true);
              try {
                const rows = await lerExcel(file);
                const erros = []; const validos = [];
                // REGRA 10 (import): 1 partida por data no TIME (todas as
                // temporadas; cancelada não conta). Partidas já cadastradas que
                // aparecem na planilha valem pela data da planilha (permite trocar datas entre linhas).
                const diaDe = (txt) => {
                  const pt = String(txt||"").trim().split("/");
                  if (pt.length !== 3 || pt[2].length !== 4) return null;
                  const [d, m, a] = pt.map(Number);
                  if (!d || !m || !a || m > 12 || d > 31) return null;
                  return `${pt[2]}-${pt[1].padStart(2,"0")}-${pt[0].padStart(2,"0")}`;
                };
                const idsNaPlanilha = new Set(rows.map(r => String(r["id_partida"]||"").trim()).filter(Boolean));
                // REGRA 10 (import): ocupadas = partidas não canceladas de
                // TODAS as temporadas do time, não só da temporada aberta.
                let partidasDoTime = partidas || [];
                if (temporada?.id_time) {
                  const tempsDoTime = await api.get(`temporada?id_time=eq.${temporada.id_time}&select=id_temporada`);
                  const idsTemps = (tempsDoTime||[]).map(temp => temp.id_temporada).filter(Boolean);
                  if (idsTemps.length) {
                    partidasDoTime = await api.get(`partida?id_temporada=in.(${idsTemps.join(",")})&or=(cancelada.eq.N,cancelada.is.null)&select=id_partida,data,cancelada,id_temporada`) || [];
                  }
                }
                const ocupadas = new Set((partidasDoTime||[])
                  .filter(pp => pp.cancelada !== "S" && pp.data && !idsNaPlanilha.has(String(pp.id_partida)))
                  .map(pp => String(pp.data).slice(0,10)));
                const diasNaPlanilha = {};
                rows.forEach((row, i) => {
                  const linha = i + 2;
                  const advNome = String(row["adversario"]||"").trim();
                  let advOk = null;
                  if (advNome) {
                    advOk = (adversarios||[]).find(a => a.nome.toUpperCase() === advNome.toUpperCase());
                    if (!advOk) { erros.push({ linha, mensagem: tr("jogos.import_adv_nao_encontrado", { nome: advNome }) }); return; }
                  }
                  if (!String(row["data"]||"").trim()) { erros.push({ linha, mensagem: tr("comum.campo_obrigatorio_nome", { campo: "data" }) }); return; }
                  if (!String(row["hora"]||"").trim()) { erros.push({ linha, mensagem: tr("comum.campo_obrigatorio_nome", { campo: "hora" }) }); return; }
                  const diaChave = diaDe(row["data"]);
                  if (!diaChave) { erros.push({ linha, mensagem: tr("jogos.import_data_invalida") }); return; }
                  if (String(row["cancelada"]||"NAO").toUpperCase() !== "SIM") {
                    if (ocupadas.has(diaChave)) { erros.push({ linha, mensagem: tr("jogos.import_ja_existe_data", { data: String(row["data"]).trim() }) }); return; }
                    if (diasNaPlanilha[diaChave]) { erros.push({ linha, mensagem: tr("jogos.import_data_repetida", { linha: diasNaPlanilha[diaChave] }) }); return; }
                    diasNaPlanilha[diaChave] = linha;
                  }
                  const gm = row["gols_marcados"] !== "" ? Number(row["gols_marcados"]) : null;
                  const gs = row["gols_sofridos"] !== "" ? Number(row["gols_sofridos"]) : null;
                  if (gm !== null && isNaN(gm)) erros.push({ linha, mensagem: tr("jogos.import_gols_marcados_numero") });
                  if (gs !== null && isNaN(gs)) erros.push({ linha, mensagem: tr("jogos.import_gols_sofridos_numero") });
                  if (!erros.find(e => e.linha === linha)) validos.push({...row, _adv: advOk});
                });
                setResultadoImportPartida({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r.id_partida).length, new: validos.filter(r=>!r.id_partida).length }, _dados: validos });
              } catch(e) { onShow(e.message, "error"); } finally { setLoadingImportPartida(false); }
            }}
            loadingImport={loadingImportPartida}
            readOnly={readOnly}
          />
          {!readOnly && <Btn onClick={onNova}>{tr("jogos.nova_partida_btn")}</Btn>}
        </div>
      </div>

      {divergenciasGols.length > 0 && (
        <Card style={{ padding:"16px 20px", border:`1px solid ${C.gold}66`, background:C.gold+"11" }}>
          <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:800, marginBottom:6 }}>
            {tr("jogos.divergencias_titulo", { n: divergenciasGols.length })}
          </div>
          <div style={{ fontSize:13, color:C.dim, marginBottom:10 }}>{tr("jogos.divergencias_desc")}</div>
          <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
            {divergenciasGols.map(d => (
              <button key={d.partida.id_partida} onClick={() => onSelect(d.partida)}
                style={{ textAlign:"left", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8,
                  padding:"9px 12px", color:C.cream, fontFamily:"inherit", fontSize:13, cursor:"pointer" }}>
                {tr("jogos.divergencia_linha", { data: fmtData(d.partida.data),
                  adversario: d.partida.adversario?.nome || tr("comum.a_definir"),
                  placar: d.placar, sofridos: d.partida.gols_sofridos ?? 0, marcados: d.marcados })}
                {" ›"}
              </button>
            ))}
          </div>
        </Card>
      )}
      <ModalImportacao resultado={resultadoImportPartida} onClose={() => setResultadoImportPartida(null)} onConfirmar={confirmarImportPartidas} salvando={false} readOnly={readOnly}/>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {lista.map(p => {
          const res = resultado(p);
          const esq = calcularEsquema(p.participacao, mapaPosLista);
          const pendente = p.gols_marcados === null && p.cancelada !== "S";
          // v1.91: procurando so futuro sem placar (mesma regra do publico);
          // jogado/passado sem adversario = "adversario nao informado".
          const procurando = procurandoAdversario(p, hojeLocalYMD());
          const nomeAdvLista = p.adversario?.nome || (procurando ? tr("jogos.procurando_adversario") : tr("publico.adversario_nao_informado"));
          return (
            // v1.130 (telas M2): card sem role=button (aria-label
            // escondia placar/badge/esquema); botao real no nome.
            <div key={p.id_partida}
              onClick={() => { onSelect(p); }}
              style={{ padding: "16px 20px", display: "flex", alignItems: "center", gap: 16, cursor: "pointer", transition: "background 0.15s", background: procurando ? "rgba(232,160,32,0.10)" : C.surface, borderRadius: 12, border: procurando ? `1px solid ${C.gold}` : `1px solid ${C.border}` }}
              onMouseEnter={e => e.currentTarget.style.background = procurando ? "rgba(232,160,32,0.16)" : C.surf2}
              onMouseLeave={e => e.currentTarget.style.background = procurando ? "rgba(232,160,32,0.10)" : C.surface}>
              <div style={{ minWidth: 80 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: pendente ? C.gold : C.cream }}>{fmtData(p.data)}</div>
                <div style={{ fontSize: 13, color: C.dim }}>{fmtHora(p.data)}</div>
              </div>
              <div style={{ flex: 1 }}>
                <button type="button" aria-label={tr("jogos.abrir_partida_aria", { nome: nomeAdvLista, data: fmtData(p.data) })}
                  onClick={e => { e.stopPropagation(); onSelect(p); }}
                  style={{ background:"none", border:"none", padding:0, font:"inherit", fontWeight: 700, fontSize: 15, color: procurando ? C.gold : C.cream, cursor:"pointer", textAlign:"left" }}>{nomeAdvLista}</button>
                <div style={{ fontSize: 13, color: C.dim }}>{p.em_casa === "S" ? tr("jogos.casa_curto") : tr("jogos.fora")}{p.campo?.nome ? ` · ${p.campo.nome}` : ""}</div>
              </div>
              <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                {p.gols_marcados !== null
                  ? <span style={{ fontSize: 20, fontWeight: 800, color: C.gold }}>{p.gols_marcados} × {p.gols_sofridos}</span>
                  : <span style={{ fontSize: 13, color: C.gold }}>⏰ {tr("jogos.res_aguardando")}</span>}
                <Badge label={res.label} cor={res.cor} />
                {esq && <span title={tr("jogos.esquema_tatico")} style={{ fontSize: 12, fontWeight: 800, color: C.gold, letterSpacing: "1px", border: `1px solid ${C.border}`, borderRadius: 5, padding: "1px 7px" }}>{esq}</span>}
              </div>
              <div style={{ color: C.dim, fontSize: 18 }}>›</div>
            </div>
          );
        })}
        {lista.length === 0 && <div style={{ textAlign: "center", color: C.dim, padding: 40 }}>{tr("jogos.nenhuma_partida")}</div>}
      </div>
    </div>
  );
}

// Wrapper que busca adversarios e campos para passar à ListaPartidas
export function ListaPartidasWrapper({ temporada, onSelect, onNova, show, readOnly }) {
  const { data: adversarios } = useQuery(() => temporada?.id_time ? api.get(`adversario?id_time=eq.${temporada.id_time}&select=id_adversario,nome,id_campo,id_cidade,data_fim,contato,observacoes,id_time&order=nome.asc`) : Promise.resolve([]), [temporada]);
  const { data: campos }      = useQuery(() => temporada?.id_time ? api.get(`campo?id_time=eq.${temporada.id_time}&select=id_campo,nome,endereco,id_cidade,data_fim,observacoes,id_time,link_local&order=nome.asc`) : Promise.resolve([]), [temporada]);
  return <ListaPartidas temporada={temporada} onSelect={onSelect} onNova={onNova} adversarios={adversarios} campos={campos} show={show} readOnly={readOnly}/>;
}

// ── FORM NOVA PARTIDA ─────────────────────────────────────────
export function FormNovaPartida({ temporada, onSalvo, onCancelar, readOnly = false, onPendenteSemSalvar }) {
  const { t: tr } = useIdioma();
  const { data: adversarios } = useQuery(() => temporada?.id_time ? api.get(`adversario?id_time=eq.${temporada.id_time}&select=id_adversario,nome,id_campo,id_cidade,data_fim,contato,observacoes,id_time&order=nome.asc`) : Promise.resolve([]), [temporada]);
  const { data: campos }      = useQuery(() => temporada?.id_time ? api.get(`campo?id_time=eq.${temporada.id_time}&select=id_campo,nome,endereco,id_cidade,data_fim,observacoes,id_time,link_local&order=nome.asc`) : Promise.resolve([]), [temporada]);
  const { data: time }        = useQuery(() => temporada?.id_time ? timeAdmin(temporada.id_time) : Promise.resolve([]), [temporada]);

  const [form, setForm] = useState({ data: "", horario: "14:00", id_adversario: "", em_casa: "S", id_campo: "", observacoes: "", link_local: "" });
  const [saving, setSaving] = useState(false);
  const { toast, show, close } = useToast();
  const { confirmar: confirmarDescarte, dialogo: dialogoDescarte } = useConfirm();
  // v1.111: digitou algo = pendencia p/ guarda do Admin (modulo,
  // time, Voltar, Sair) + beforeunload (fechar/recarregar aba).
  // Preenchimento automatico de campo nao marca: so acao do usuario.
  const [mexeu, setMexeu] = useState(false);
  const pendenteCbRef = useRef(onPendenteSemSalvar);
  pendenteCbRef.current = onPendenteSemSalvar;
  useEffect(() => {
    pendenteCbRef.current && pendenteCbRef.current(mexeu);
    if (!mexeu) return undefined;
    const aviso = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", aviso);
    return () => { window.removeEventListener("beforeunload", aviso); pendenteCbRef.current && pendenteCbRef.current(false); };
  }, [mexeu]);
  async function cancelar() {
    if (mexeu && !(await confirmarDescarte(tr("jogos.sair_sem_salvar"), { perigoso: true, textoOk: tr("comum.descartar") }))) return;
    setMexeu(false);
    pendenteCbRef.current && pendenteCbRef.current(false);
    onCancelar();
  }

  // REGRA 1: auto-preenche campo conforme casa/fora (em casa = campo
  // principal do time, fora = campo do adversário; select permite neutro)
  useEffect(() => {
    if (form.em_casa === "S" && time?.[0]?.id_campo) {
      setForm(f => ({ ...f, id_campo: String(time[0].id_campo) }));
    } else if (form.em_casa === "N" && form.id_adversario) {
      const adv = (adversarios || []).find(a => String(a.id_adversario) === form.id_adversario);
      if (adv?.id_campo) setForm(f => ({ ...f, id_campo: String(adv.id_campo) }));
    }
  }, [form.em_casa, form.id_adversario, time, adversarios]);

  async function salvar() {
    if (!form.data || !form.id_campo) { show(tr("jogos.preencha_data_campo"), "error"); return; }
    if (!linkLocalValido(form.link_local)) { show(tr("comum.link_invalido_recebido", { link: String(form.link_local).slice(0,60) }), "error"); return; }
    // Validar que a data está dentro do intervalo da temporada
    if (temporada?.data_inicio && form.data < temporada.data_inicio.split("T")[0]) {
      show(tr("jogos.data_antes_temporada", { data: fmtDataParede(temporada.data_inicio) }), "error"); return;
    }
    if (temporada?.data_fim && form.data > temporada.data_fim.split("T")[0]) {
      show(tr("jogos.data_depois_temporada", { data: fmtDataParede(temporada.data_fim) }), "error"); return;
    }
    setSaving(true);
    try {
      // REGRA 10: não permitir 2 partidas na mesma data para o mesmo TIME,
      // em qualquer temporada dele (cancelada não conta).
      const ocupante = await partidaMesmaDataDoTime({ idTime: temporada?.id_time, idTemporada: temporada?.id_temporada, dataDia: form.data });
      if (ocupante) {
        show(mensagemPartidaMesmaData(ocupante, temporada?.id_temporada, tr), "error");
        setSaving(false); return;
      }

      const dataTs = montarDataHoraUTC(form.data, form.horario);
      // v1.76: partida + jogador 0 na mesma transação
      await rpcTransacional("salvar_partida_gols", { p_acao: "criar_partida", p_dados: {
        id_temporada: temporada.id_temporada,
        id_adversario: form.id_adversario ? Number(form.id_adversario) : null,
        data: dataTs, em_casa: form.em_casa, id_campo: Number(form.id_campo),
        observacoes: form.observacoes, link_local: normalizarLink(form.link_local),
      }});
      setMexeu(false);
      show(form.id_adversario ? tr("jogos.partida_criada") : tr("jogos.partida_criada_procurando"));
      setTimeout(onSalvo, 800);
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  const set = (k, v) => { setMexeu(true); setForm(f => ({ ...f, [k]: v })); };

  // Ao escolher/trocar o campo, traz o link de localização do campo (trocar campo sobrescreve o link).
  function selecionarCampo(idc) {
    setMexeu(true);
    const c = (campos || []).find(x => String(x.id_campo) === String(idc));
    setForm(f => ({ ...f, id_campo: idc, link_local: c?.link_local || "" }));
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Toast {...(toast || { msg: null })} onClose={close} />
      {dialogoDescarte}
      <div className="form-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Input label={tr("jogos.data_obrigatoria_label")} type="date" disabled={readOnly} value={form.data} onChange={e => set("data", e.target.value)} />
        <Input label={tr("jogos.horario_obrigatorio_label")} type="time" disabled={readOnly} value={form.horario} onChange={e => set("horario", e.target.value)} />
      </div>
      <Select label={tr("jogos.adversario_opcional_label")} disabled={readOnly} value={form.id_adversario} onChange={e => set("id_adversario", e.target.value)}>
        <option value="">{tr("jogos.procurando_adversario")}</option>
        {(adversarios || []).map(a => <option key={a.id_adversario} value={a.id_adversario}>{a.nome}</option>)}
      </Select>
      <Select label={tr("jogos.local_label")} disabled={readOnly} value={form.em_casa} onChange={e => set("em_casa", e.target.value)}>
        <option value="S">{tr("jogos.em_casa")}</option>
        <option value="N">{tr("jogos.fora")}</option>
      </Select>
      <Select label={tr("jogos.campo_obrigatorio_label")} disabled={readOnly} value={form.id_campo} onChange={e => selecionarCampo(e.target.value)}>
        <option value="">{tr("comum.selecione")}</option>
        {(campos || []).map(c => <option key={c.id_campo} value={c.id_campo}>{c.nome}</option>)}
      </Select>
      <Input label={tr("comum.observacoes")} disabled={readOnly} value={form.observacoes} onChange={e => set("observacoes", e.target.value)} placeholder={tr("jogos.obs_placeholder")} />
      <Input label={tr("comum.link_local_opcional")} disabled={readOnly} value={form.link_local} onChange={e => set("link_local", e.target.value)} placeholder="https://maps.google.com/..." />
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
        <Btn variant="secondary" onClick={cancelar}>{tr("comum.cancelar")}</Btn>
        <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? tr("comum.salvando") : readOnly ? tr("comum.somente_leitura") : tr("jogos.criar_partida")}</Btn>
      </div>
    </div>
  );
}

// ── FICHA DA PARTIDA ──────────────────────────────────────────
// ── Compartilhar resultado: desenha um card no canvas e compartilha a imagem ──
export function CompartilharResultado({ partida, gols, jogadores, time, temporada, idTime, show }) {
  const { t: tr } = useIdioma();
  const [gerando, setGerando] = useState(false);

  // dados extras para o resumo da temporada
  const { data: partidasTemp } = useQuery(
    () => temporada?.id_temporada ? api.get(`partida?id_temporada=eq.${temporada.id_temporada}&select=gols_marcados,gols_sofridos,cancelada`) : Promise.resolve([]),
    [temporada?.id_temporada]
  );
  const { data: artilheiros } = useQuery(
    () => temporada?.id_temporada ? api.get(`vw_stats_temporada?id_temporada=eq.${temporada.id_temporada}&select=id_temporada,id_jogador,camisa,jogador,nome_completo,posicao,id_time,foto_url,total_partidas,partidas_titular,partidas_reserva,partidas_capitao,cartoes_amarelos,cartoes_vermelhos,gols_marcados,gols_penalti,gols_contra,gols_1tempo,gols_2tempo,assistencias,minuto_medio_gol&order=gols_marcados.desc&limit=3`) : Promise.resolve([]),
    [temporada?.id_temporada]
  );
  // Modo simplificado grava gols/assistências em participacao (não cria registros na tabela gol).
  const { data: participacoesPartida } = useQuery(
    () => partida?.id_partida ? api.get(`participacao?id_partida=eq.${partida.id_partida}&select=id_jogador,gols,gols_contra,assistencias,jogador(nome,apelido)`) : Promise.resolve([]),
    [partida?.id_partida]
  );

  function nomeCurto(j) { return (j?.apelido || j?.nome || "").trim(); }

  // agrupa gols e assistências do jogo por jogador → "Fulano (2), Beltrano"
  function listaGols() {
    const cont = contarGolsPorNome(gols, participacoesPartida, nomeCurto, tr("jogos.gol_contra_favor"));
    return Object.entries(cont).map(([n,q]) => q>1 ? `${n} (${q})` : n).join(", ");
  }
  function listaAssist() {
    const cont = contarAssistPorNome(gols, participacoesPartida, jogadores, nomeCurto);
    return Object.entries(cont).map(([n,q]) => q>1 ? `${n} (${q})` : n).join(", ");
  }

  async function desenharCard() {
    const W = 1080, H = 1350;
    await carregarLogo(); // garante a logo carregada para o card
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");

    // fundo gradiente
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#0B3D2E"); grad.addColorStop(0.6, "#08321F"); grad.addColorStop(1, "#05130D");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

    const GOLD = "#E8A020", CREAM = "#F0E8D0", DIM = "#A8C3B2", SURF = "#103D2A", WIN = "#81C784", LOSS = "#FF9E94";
    function rr(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }

    // estatísticas da temporada
    const jogadas = (partidasTemp||[]).filter(p => p.cancelada !== "S" && p.gols_marcados !== null);
    const V = jogadas.filter(p => p.gols_marcados > p.gols_sofridos).length;
    const E = jogadas.filter(p => p.gols_marcados === p.gols_sofridos).length;
    const D = jogadas.filter(p => p.gols_marcados < p.gols_sofridos).length;
    const J = jogadas.length;
    const aprov = J > 0 ? Math.round(((V*3 + E) / (J*3)) * 100) : 0;

    const PAD = 56;
    let y = 56;

    // header: escudo + nome
    desenharLogoCard(ctx, logoCacheAtual(), PAD+58, y+58, 58, "⚽");
    ctx.textAlign = "left";
    ctx.fillStyle = CREAM; ctx.font = "800 44px Arial";
    ctx.fillText((time?.nome || tr("comum.meu_time_caps")).toUpperCase().slice(0,22), PAD+140, y+50);
    ctx.fillStyle = DIM; ctx.font = "22px Arial";
    const cidade = time?.cidade?.nome ? `${time.cidade.nome} — ${time.cidade.estado||""}` : "";
    ctx.fillText(`${cidade}${cidade?" · ":""}${temporada?.nome||""}`.slice(0,46), PAD+140, y+92);
    y += 150;

    // bloco resultado
    const emCasa = partida.em_casa === "S";
    const nomeTime = time?.nome || tr("comum.meu_time");
    const nomeAdv = partida.adversario?.nome || tr("comum.adversario");
    const mandante = emCasa ? nomeTime : nomeAdv;
    const visitante = emCasa ? nomeAdv : nomeTime;
    const golsCasa = emCasa ? partida.gols_marcados : partida.gols_sofridos;
    const golsVis  = emCasa ? partida.gols_sofridos : partida.gols_marcados;

    const blocoH = 320;
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, blocoH, 24); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; rr(PAD, y, W-PAD*2, blocoH, 24); ctx.stroke();

    // tag
    ctx.fillStyle = GOLD; rr(PAD+34, y+30, 330, 50, 25); ctx.fill();
    ctx.fillStyle = "#0B3D2E"; ctx.font = "800 22px Arial"; ctx.textAlign = "center";
    ctx.fillText(tr("jogos.card_resultado_titulo"), PAD+34+165, y+63);

    // placar
    const cy = y + 150;
    ctx.fillStyle = GOLD; ctx.font = "800 92px Arial"; ctx.textAlign = "center";
    ctx.fillText(`${golsCasa} × ${golsVis}`, W/2, cy+20);
    // nomes ajustados por pixel para não encostar no placar
    const caberNome = (txt, base, maxW) => {
      let s = base; ctx.font = `800 ${s}px Arial`;
      while (ctx.measureText(txt).width > maxW && s > 16) { s--; ctx.font = `800 ${s}px Arial`; }
      if (ctx.measureText(txt).width > maxW) { while (txt.length > 2 && ctx.measureText(txt + "…").width > maxW) txt = txt.slice(0,-1); txt += "…"; }
      return txt;
    };
    ctx.fillStyle = CREAM; ctx.textAlign = "center";
    ctx.fillText(caberNome(mandante, 32, 300), W*0.23, cy-10);
    ctx.fillText(caberNome(visitante, 32, 300), W*0.77, cy-10);
    ctx.fillStyle = DIM; ctx.font = "18px Arial";
    ctx.fillText(tr("jogos.card_mandante"), W*0.23, cy+22);
    ctx.fillText(tr("jogos.card_visitante"), W*0.77, cy+22);
    const dataFmt = partida.data ? fmtDataParede(partida.data,{day:"2-digit",month:"2-digit"}) : "";
    ctx.fillText(`${dataFmt}${partida.campo?.nome ? " · "+partida.campo.nome : ""}`.slice(0,40), W/2, cy+62);

    // gols e assistências — encolhe a fonte pra caber na largura do card (nunca vaza a borda)
    const maxLinha = W - PAD*2 - 100;
    // Desenha "Rótulo valor" centralizado (rótulo dourado, valor creme), encolhendo pra caber.
    // Sem emoji nas duas linhas: o measureText não é confiável com emoji (🅰️ vaza no iPhone).
    function linhaRotulada(rotulo, valor, base, cyy) {
      let s = base;
      const larg = (txt) => { ctx.font = `${s}px Arial`; return ctx.measureText(txt).width; };
      while (s > 13 && larg(`${rotulo} ${valor}`) > maxLinha) s--;
      let v = valor;
      if (larg(`${rotulo} ${v}`) > maxLinha) {
        while (v.length > 2 && larg(`${rotulo} ${v}…`) > maxLinha) v = v.slice(0, -1);
        v = v + "…";
      }
      ctx.font = `${s}px Arial`;
      const rotL = `${rotulo} `;
      const totalW = ctx.measureText(rotL + v).width;
      const rotW = ctx.measureText(rotL).width;
      const x0 = W/2 - totalW/2;
      ctx.textAlign = "left";
      ctx.fillStyle = GOLD; ctx.font = `700 ${s}px Arial`; ctx.fillText(rotL, x0, cyy);
      ctx.fillStyle = CREAM; ctx.font = `${s}px Arial`; ctx.fillText(v, x0 + rotW, cyy);
    }
    const g = listaGols(); const a = listaAssist();
    if (g) linhaRotulada(tr("jogos.card_gols"), g, 22, y+blocoH-46);
    if (a) linhaRotulada(tr("jogos.card_assist"), a, 22, y+blocoH-16);
    ctx.textAlign = "center";
    y += blocoH + 28;

    // título temporada
    ctx.fillStyle = GOLD; ctx.font = "800 22px Arial"; ctx.textAlign = "center";
    ctx.fillText(tr("jogos.card_temporada_titulo"), W/2, y+8); y += 38;

    // 4 contadores
    const sw = (W-PAD*2-48)/4;
    const stats = [[tr("jogos.card_jogos"),J,GOLD],[tr("jogos.card_vitorias"),V,WIN],[tr("jogos.card_empates"),E,GOLD],[tr("jogos.card_derrotas"),D,LOSS]];
    stats.forEach((s,i) => {
      const sx = PAD + i*(sw+16);
      ctx.fillStyle = SURF; rr(sx, y, sw, 130, 18); ctx.fill();
      ctx.fillStyle = s[2]; ctx.font = "800 50px Arial"; ctx.textAlign = "center";
      ctx.fillText(String(s[1]), sx+sw/2, y+62);
      ctx.fillStyle = DIM; ctx.font = "18px Arial";
      ctx.fillText(s[0], sx+sw/2, y+100);
    });
    y += 154;

    // aproveitamento
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, 130, 18); ctx.fill();
    ctx.fillStyle = DIM; ctx.font = "18px Arial"; ctx.textAlign = "left";
    ctx.fillText(tr("jogos.card_aproveitamento"), PAD+28, y+34);
    // barra
    const barX = PAD+28, barY = y+52, barW = W-PAD*2-56, barH = 22;
    ctx.fillStyle = "#0B3D2E"; rr(barX, barY, barW, barH, 11); ctx.fill();
    const fillW = Math.max(barH, barW * aprov/100);
    const bg = ctx.createLinearGradient(barX, 0, barX+fillW, 0);
    bg.addColorStop(0, GOLD); bg.addColorStop(1, WIN);
    ctx.fillStyle = bg; rr(barX, barY, fillW, barH, 11); ctx.fill();
    ctx.fillStyle = GOLD; ctx.font = "800 40px Arial"; ctx.textAlign = "right";
    ctx.fillText(`${aprov}%`, W-PAD-28, y+118);
    y += 158;

    // artilheiros
    const artH = 60 + (artilheiros?.length||0)*54;
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, artH, 18); ctx.fill();
    ctx.fillStyle = DIM; ctx.font = "20px Arial"; ctx.textAlign = "left";
    ctx.fillText(tr("jogos.card_artilheiros"), PAD+32, y+38);
    let ay = y + 78;
    (artilheiros||[]).slice(0,3).forEach((art,i) => {
      ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(PAD+50, ay-8, 19, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = "#0B3D2E"; ctx.font = "800 20px Arial"; ctx.textAlign = "center";
      ctx.fillText(String(i+1), PAD+50, ay-1);
      ctx.fillStyle = CREAM; ctx.font = "700 28px Arial"; ctx.textAlign = "left";
      // A view vw_stats_temporada expõe o nome em `jogador` (não apelido/nome)
      const nomeArt = (art.jogador || art.apelido || art.nome || "—").trim();
      const rotuloArt = art.camisa ? `${nomeArt} (#${art.camisa})` : nomeArt;
      ctx.fillText(rotuloArt.slice(0,24), PAD+85, ay);
      ctx.fillStyle = GOLD; ctx.font = "800 24px Arial"; ctx.textAlign = "right";
      ctx.fillText(tr((art.gols_marcados||0) === 1 ? "jogos.card_gols_n_sing" : "jogos.card_gols_n_plur", { n: art.gols_marcados||0 }), W-PAD-130, ay);
      ctx.fillStyle = DIM; ctx.font = "18px Arial";
      ctx.fillText(tr("jogos.card_assist_n", { n: art.assistencias||0 }), W-PAD-32, ay);
      ay += 54;
    });

    // rodapé marca
    ctx.fillStyle = CREAM; ctx.font = "800 30px Arial"; ctx.textAlign = "center";
    ctx.fillText("⚽ NERD DO CAMPO", W/2, H-72);
    ctx.fillStyle = GOLD; ctx.font = "22px Arial";
    ctx.fillText("nerddocampo.com.br", W/2, H-38);

    return canvas;
  }

  async function compartilhar() {
    setGerando(true);
    try {
      await compartilharCanvas(desenharCard,`${tr("jogos.arquivo_resultado")}.png`,null,show);
    } catch (e) {
      if (e.name !== "AbortError") show && show(tr("link.erro_imagem"), "error");
    } finally { setGerando(false); }
  }

  // só aparece se a partida tem placar
  if (partida.gols_marcados === null || partida.gols_marcados === undefined) return null;

  return (
    <Btn onClick={compartilhar} disabled={gerando} style={{ fontSize:13, padding:"8px 16px" }}>
      {gerando ? tr("comum.gerando") : tr("jogos.compartilhar_resultado")}
    </Btn>
  );
}

// ── Convocar para a próxima partida: card de convocação + link de presença ──
export function ConvocarPartida({ partida, time, idTime, show }) {
  const { t: tr, idioma } = useIdioma();
  const [gerando, setGerando] = useState(false);
  const [pronto, setPronto] = useState(null); // { arquivo, texto, url, copiou } quando pronto p/ compartilhar

  // busca o link de confirmação desta partida (se já existir)
  const { data: links, reload } = useQuery(
    () => partida?.id_partida ? api.get(`link_confirmacao?tipo=eq.partida&id_ref=eq.${partida.id_partida}&select=id_link,tipo,id_ref,id_time,expira_em,criado_em&limit=1`) : Promise.resolve([]),
    [partida?.id_partida]
  );
  const urlBase = (typeof window !== "undefined") ? `${window.location.origin}/confirmar?t=` : "/confirmar?t=";

  // v1.118: banco guarda só o hash; link existente não é reexibível.
  // Compartilhar de novo rotaciona: gera token novo, grava o hash e o
  // link anterior para de valer (respostas já dadas são mantidas).
  async function garantirLink() {
    const expira = expiracaoLinkConfirmacao(partida.data); // fim do dia do jogo (regra da confirmação)
    const rotacionar = async (idLink) => {
      const token = gerarTokenSeguro();
      exigirLinhas(await api.patch(`link_confirmacao?id_link=eq.${idLink}&select=id_link`,
        { token_hash: await hashTokenLink(token), expira_em: expira }), tr("link.erro_criar"));
      reload();
      return token;
    };
    if (links?.[0]?.id_link) return rotacionar(links[0].id_link);
    // Pode haver um link criado por outro componente (ex: seção do link) que esta
    // query ainda não recarregou. Buscamos direto antes de tentar criar.
    try {
      const existentes = await api.get(`link_confirmacao?tipo=eq.partida&id_ref=eq.${partida.id_partida}&select=id_link&limit=1`);
      if (existentes?.[0]?.id_link) return rotacionar(existentes[0].id_link);
    } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
    const token = gerarTokenSeguro();
    try {
      await api.post("link_confirmacao?select=id_link", { token_hash: await hashTokenLink(token), tipo:"partida", id_ref: partida.id_partida, id_time: idTime, expira_em: expira });
    } catch(e) {
      // corrida: alguém criou nesse meio tempo. Rotaciona o que existe.
      const existentes = await api.get(`link_confirmacao?tipo=eq.partida&id_ref=eq.${partida.id_partida}&select=id_link&limit=1`);
      if (existentes?.[0]?.id_link) return rotacionar(existentes[0].id_link);
      throw e;
    }
    reload();
    return token;
  }

  async function desenharCard() {
    const W = 1080, H = 1350;
    await carregarLogo(); // garante a logo carregada para o card
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#0B3D2E"); grad.addColorStop(0.6, "#08321F"); grad.addColorStop(1, "#05130D");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

    const GOLD = "#E8A020", CREAM = "#F0E8D0", DIM = "#A8C3B2", SURF = "#103D2A";
    function rr(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }

    const PAD = 56; let y = 56;
    // header
    desenharLogoCard(ctx, logoCacheAtual(), PAD+58, y+58, 58, "⚽");
    ctx.textAlign = "left"; ctx.fillStyle = CREAM; ctx.font = "800 44px Arial";
    ctx.fillText((time?.nome||tr("link.card_meu_time")).toUpperCase().slice(0,22), PAD+140, y+50);
    ctx.fillStyle = DIM; ctx.font = "22px Arial";
    const cidade = time?.cidade?.nome ? `${time.cidade.nome} — ${time.cidade.estado||""}` : "";
    ctx.fillText(cidade.slice(0,46), PAD+140, y+92);
    y += 165;

    // chamada
    ctx.textAlign = "center";
    ctx.fillStyle = GOLD; rr(W/2-180, y, 360, 56, 28); ctx.fill();
    ctx.fillStyle = "#0B3D2E"; ctx.font = "800 24px Arial"; ctx.fillText(tr("jogos.card_proximo_jogo"), W/2, y+37);
    y += 100;
    ctx.fillStyle = CREAM; ctx.font = "800 60px Arial"; ctx.fillText(tr("jogos.card_dia_de_bola"), W/2, y+20);
    y += 90;

    // confronto
    const emCasa = partida.em_casa === "S";
    const nomeTime = time?.nome || tr("comum.meu_time");
    const nomeAdv = partida.adversario?.nome || tr("comum.adversario");
    const mandante = emCasa ? nomeTime : nomeAdv;
    const visitante = emCasa ? nomeAdv : nomeTime;
    const blocoH = 230;
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, blocoH, 28); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; rr(PAD, y, W-PAD*2, blocoH, 28); ctx.stroke();
    // ajusta texto para caber numa largura (encolhe fonte, depois trunca)
    const caber = (txt, base, maxW, weight="") => {
      let s = base; ctx.font = `${weight}${s}px Arial`;
      while (ctx.measureText(txt).width > maxW && s > 14) { s--; ctx.font = `${weight}${s}px Arial`; }
      if (ctx.measureText(txt).width > maxW) { while (txt.length > 2 && ctx.measureText(txt + "…").width > maxW) txt = txt.slice(0,-1); txt += "…"; }
      return txt;
    };
    ctx.fillStyle = CREAM; ctx.textAlign = "center";
    ctx.fillText(caber(mandante, 38, 340, "800 "), W*0.27, y+105);
    ctx.fillText(caber(visitante, 38, 340, "800 "), W*0.73, y+105);
    ctx.fillStyle = GOLD; ctx.font = "800 54px Arial"; ctx.fillText("×", W/2, y+118);
    ctx.fillStyle = DIM; ctx.font = "20px Arial";
    ctx.fillText(emCasa?tr("jogos.card_mandante_casa"):tr("jogos.card_visitante"), W*0.27, y+150);
    ctx.fillText(emCasa?tr("jogos.card_visitante"):tr("jogos.card_mandante_casa"), W*0.73, y+150);
    y += blocoH + 34;

    // infos: data, horário, local
    const dt = dataParede(partida.data); // hora da parede (ver convenção no topo)
    const diaSemana = dt ? new Intl.DateTimeFormat(localeAtual(idioma), { weekday:"long", timeZone:"UTC" }).format(dt) : "";
    const dias = [diaSemana];
    const dataTxt = dt ? `${dias[0].charAt(0).toUpperCase()+dias[0].slice(1)}, ${dt.toLocaleDateString(localeAtual(idioma),{day:"2-digit",month:"2-digit",timeZone:"UTC"})}` : tr("link.card_a_definir");
    const horaBase = dt ? dt.toLocaleTimeString(localeAtual(idioma),{hour:"2-digit",minute:"2-digit",timeZone:"UTC"}) : "";
    const horaTxt = dt ? (idioma === "pt" ? horaBase.replace(":","h") : horaBase) : tr("link.card_a_definir");
    const localTxt = partida.campo?.nome || (emCasa ? (cidade||tr("link.card_a_definir")) : tr("jogos.card_fora"));
    const infos = [["📅",tr("link.card_data"),dataTxt],["⏰",tr("link.card_horario"),horaTxt],["📍",tr("link.card_local"),localTxt]];
    infos.forEach(([ic,lbl,val]) => {
      ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, 96, 18); ctx.fill();
      ctx.fillStyle = "#0B3D2E"; ctx.beginPath(); ctx.arc(PAD+58, y+48, 32, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(PAD+58, y+48, 32, 0, Math.PI*2); ctx.stroke();
      ctx.fillStyle = CREAM; ctx.font = "30px Arial"; ctx.textAlign = "center"; ctx.fillText(ic, PAD+58, y+59);
      ctx.textAlign = "left";
      ctx.fillStyle = DIM; ctx.font = "19px Arial"; ctx.fillText(lbl, PAD+115, y+38);
      ctx.fillStyle = CREAM; ctx.textAlign = "left"; ctx.fillText(caber(String(val), 32, W-PAD*2-160, "800 "), PAD+115, y+72);
      y += 112;
    });
    y += 8;

    // chamada de presença
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, 130, 18); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; rr(PAD, y, W-PAD*2, 130, 18); ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = GOLD; ctx.font = "800 38px Arial"; ctx.fillText(tr("link.card_voce_vai"), W/2, y+58);
    ctx.fillStyle = CREAM; ctx.font = "22px Arial"; ctx.fillText(tr("link.card_confirme"), W/2, y+96);

    // rodapé
    ctx.fillStyle = CREAM; ctx.font = "800 30px Arial"; ctx.fillText("⚽ NERD DO CAMPO", W/2, H-72);
    ctx.fillStyle = GOLD; ctx.font = "22px Arial"; ctx.fillText("nerddocampo.com.br", W/2, H-38);
    return canvas;
  }

  async function convocar() {
    setGerando(true);
    try {
      const token = await garantirLink();
      const url = urlBase + token;
      const blob = await gerarBlobCard(desenharCard);
      if (!blob) throw new Error(tr("link.erro_imagem"));
      let arquivo = null;
      try { arquivo = new File([blob], `${tr("jogos.arquivo_convocacao")}.png`, { type: "image/png" }); } catch (e) { arquivo = null; }
      const texto = tr("jogos.convocar_texto", { url }) + (partida.link_local && partida.link_local.trim() ? tr("jogos.convocar_texto_local", { local: partida.link_local.trim() }) : "");

      const podeShare = podeCompartilharArquivo(arquivo);
      if (podeShare) {
        // Copia o link agora (o WhatsApp descarta o texto quando há imagem junto).
        let copiou = false;
        if (navigator?.clipboard) { try { await navigator.clipboard.writeText(url); copiou = true; } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ } }
        // Abre o modal de confirmação: o usuário lê com calma e dispara o share quando quiser.
        setPronto({ arquivo, blob, texto, url, copiou });
      } else {
        // fallback: baixa a imagem e copia o link
        baixarBlob(blob, `${tr("jogos.arquivo_convocacao")}.png`);
        if (navigator?.clipboard) { try { await navigator.clipboard.writeText(url); } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ } }
        show && show(tr("link.imagem_baixada"), "success");
      }
    } catch (e) {
      if (e.name !== "AbortError") show && show(tr("link.erro_imagem"), "error");
    } finally { setGerando(false); }
  }

  // Compartilhamento real, disparado pelo botão do modal (no gesto do usuário).
  async function compartilharAgora() {
    if (!pronto) return;
    // Copia o link AGORA, dentro do toque (no iOS, copiar fora do gesto falha silenciosamente).
    let linkCopiado = false;
    if (navigator?.clipboard && pronto.url) {
      try { await navigator.clipboard.writeText(pronto.url); linkCopiado = true; } catch { /* best-effort */ }
    }
    let compartilhou = false;
    try {
      await navigator.share({ files: [pronto.arquivo], text: pronto.texto });
      compartilhou = true;
    } catch (e) {
      if (e && e.name === "AbortError") return; // cancelou: mantém o modal p/ tentar de novo
      // share falhou de verdade: baixa a imagem em vez de sumir em silêncio
      try { if (pronto.blob) baixarBlob(pronto.blob, `${tr("jogos.arquivo_convite")}.png`); } catch (e2) { /* segue p/ aviso */ }
      setPronto(null);
      show && show(tr("link.sem_compartilhar"), "success");
      return;
    }
    setPronto(null);
    if (compartilhou && pronto.url) {
      show && show(linkCopiado ? tr("link.imagem_enviada_copiado") : tr("link.imagem_enviada"), "success");
    }
  }

  // só faz sentido para partida futura (sem placar) e com adversário definido
  if (partida.gols_marcados !== null && partida.gols_marcados !== undefined) return null;
  if (!partida.id_adversario) return null;

  return (
    <>
      <Btn onClick={convocar} disabled={gerando} style={{ fontSize:13, padding:"8px 16px" }}>
        {gerando ? tr("comum.gerando") : tr("jogos.convocar_btn")}
      </Btn>
      {pronto && (
        <Modal title={tr("link.convite_pronto")} onClose={() => setPronto(null)}>
          <div style={{ fontSize:14, color:C.cream, lineHeight:1.6, marginBottom:8 }}>
            {tr("link.convite_pronto_desc")}
          </div>
          <div style={{ background:C.surf2, border:`1px solid ${C.gold}55`, borderRadius:10, padding:"14px 16px", marginBottom:18 }}>
            <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:6 }}>{tr("link.importante")}</div>
            <div style={{ fontSize:13, color:C.cream, lineHeight:1.6 }}>
              {tr("link.importante_desc_antes")}<b>{tr("link.importante_desc_negrito")}</b>{tr("link.importante_desc_depois")}
            </div>
            {pronto.url && (
              <div style={{ display:"flex", alignItems:"center", gap:8, marginTop:10 }}>
                <div style={{ flex:1, fontSize:12, color:C.dim, background:C.bg, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{pronto.url}</div>
                <Btn variant="secondary" style={{ fontSize:12, padding:"7px 12px", whiteSpace:"nowrap" }}
                  onClick={async () => { try { await navigator.clipboard.writeText(pronto.url); show && show(tr("link.copiado"), "success"); } catch { show && show(tr("link.erro_copiar_manual"), "error"); } }}>
                  {tr("link.copiar_link")}
                </Btn>
              </div>
            )}
          </div>
          <div style={{ display:"flex", gap:10 }}>
            <Btn variant="secondary" onClick={() => setPronto(null)} style={{ flex:1 }}>{tr("comum.cancelar")}</Btn>
            <Btn onClick={compartilharAgora} style={{ flex:2 }}>{tr("link.compartilhar_agora")}</Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

// ── Card de presença genérico (evento ou encontro): imagem + link ──
export function CompartilharPresenca({ tipo, idRef, idTime, titulo, data, local, linkLocal, time, show }) {
  const { t: tr, idioma } = useIdioma();
  const [gerando, setGerando] = useState(false);
  const [pronto, setPronto] = useState(null);
  const { data: links, reload } = useQuery(
    () => (tipo && idRef) ? api.get(`link_confirmacao?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=id_link,tipo,id_ref,id_time,expira_em,criado_em&limit=1`) : Promise.resolve([]),
    [tipo, idRef]
  );
  const urlBase = (typeof window !== "undefined") ? `${window.location.origin}/confirmar?t=` : "/confirmar?t=";

  // v1.118: idem ConvocarPartida -- compartilhar rotaciona o link.
  async function garantirLink() {
    const expira = expiracaoLinkConfirmacao(data); // fim do dia do item (regra da confirmação)
    const rotacionar = async (idLink) => {
      const token = gerarTokenSeguro();
      exigirLinhas(await api.patch(`link_confirmacao?id_link=eq.${idLink}&select=id_link`,
        { token_hash: await hashTokenLink(token), expira_em: expira }), tr("link.erro_criar"));
      reload();
      return token;
    };
    if (links?.[0]?.id_link) return rotacionar(links[0].id_link);
    try {
      const existentes = await api.get(`link_confirmacao?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=id_link&limit=1`);
      if (existentes?.[0]?.id_link) return rotacionar(existentes[0].id_link);
    } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
    const token = gerarTokenSeguro();
    try {
      await api.post("link_confirmacao?select=id_link", { token_hash: await hashTokenLink(token), tipo, id_ref: idRef, id_time: idTime, expira_em: expira });
    } catch(e) {
      const existentes = await api.get(`link_confirmacao?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=id_link&limit=1`);
      if (existentes?.[0]?.id_link) return rotacionar(existentes[0].id_link);
      throw e;
    }
    reload();
    return token;
  }

  async function desenharCard() {
    const W = 1080, H = 1350;
    await carregarLogo(); // garante a logo carregada para o card
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#0B3D2E"); grad.addColorStop(0.6, "#08321F"); grad.addColorStop(1, "#05130D");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    const GOLD = "#E8A020", CREAM = "#F0E8D0", DIM = "#A8C3B2", SURF = "#103D2A";
    function rr(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }

    const ehEvento = tipo === "evento";
    const PAD = 56; let y = 56;
    // header
    desenharLogoCard(ctx, logoCacheAtual(), PAD+58, y+58, 58, ehEvento?"🎉":"⚽");
    ctx.textAlign = "left"; ctx.fillStyle = CREAM; ctx.font = "800 44px Arial";
    ctx.fillText((time?.nome||tr("link.card_meu_time")).toUpperCase().slice(0,22), PAD+140, y+50);
    ctx.fillStyle = DIM; ctx.font = "22px Arial";
    const cidade = time?.cidade?.nome ? `${time.cidade.nome} — ${time.cidade.estado||""}` : "";
    ctx.fillText(cidade.slice(0,46), PAD+140, y+92);
    y += 175;

    // tag + título
    ctx.textAlign = "center";
    ctx.fillStyle = GOLD; rr(W/2-200, y, 400, 56, 28); ctx.fill();
    ctx.fillStyle = "#0B3D2E"; ctx.font = "800 24px Arial";
    ctx.fillText(ehEvento ? tr("link.card_evento") : tr("link.card_encontro"), W/2, y+37);
    y += 110;
    // título (nome do evento, ou "Bora jogar!" para encontro)
    ctx.fillStyle = CREAM; ctx.font = "800 58px Arial";
    const tituloShow = (titulo && titulo.trim()) ? titulo.trim() : (ehEvento ? tr("link.card_titulo_evento") : tr("link.card_titulo_encontro"));
    // quebra título em até 2 linhas se longo
    const palavras = tituloShow.split(" "); let linha = "", linhas = [];
    palavras.forEach(p => { const teste = linha ? linha+" "+p : p; if (teste.length > 18 && linha) { linhas.push(linha); linha = p; } else linha = teste; });
    if (linha) linhas.push(linha);
    linhas.slice(0,2).forEach((l,i) => { ctx.fillText(l, W/2, y + i*64); });
    y += linhas.slice(0,2).length*64 + 30;

    // infos: data, (hora), (local)
    const dt = dataParede(data); // hora da parede (ver convenção no topo)
    const temHora = data && String(data).length > 10; // TIMESTAMPTZ tem hora; DATE não
    const diaSemana = dt ? new Intl.DateTimeFormat(localeAtual(idioma), { weekday:"long", timeZone:"UTC" }).format(dt) : "";
    const dataTxt = dt ? `${diaSemana.charAt(0).toUpperCase()+diaSemana.slice(1)}, ${dt.toLocaleDateString(localeAtual(idioma),{day:"2-digit",month:"2-digit",timeZone:"UTC"})}` : tr("link.card_a_definir");
    const infos = [["📅",tr("link.card_data"),dataTxt]];
    if (temHora && dt) { const hb = dt.toLocaleTimeString(localeAtual(idioma),{hour:"2-digit",minute:"2-digit",timeZone:"UTC"}); infos.push(["⏰",tr("link.card_horario"), idioma === "pt" ? hb.replace(":","h") : hb]); }
    if (local && local.trim()) infos.push(["📍",tr("link.card_local"), local.trim()]);

    const caber = (txt, base, maxW, weight="") => {
      let s = base; ctx.font = `${weight}${s}px Arial`;
      while (ctx.measureText(txt).width > maxW && s > 14) { s--; ctx.font = `${weight}${s}px Arial`; }
      if (ctx.measureText(txt).width > maxW) { while (txt.length > 2 && ctx.measureText(txt + "…").width > maxW) txt = txt.slice(0,-1); txt += "…"; }
      return txt;
    };
    infos.forEach(([ic,lbl,val]) => {
      ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, 100, 18); ctx.fill();
      ctx.fillStyle = "#0B3D2E"; ctx.beginPath(); ctx.arc(PAD+60, y+50, 34, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(PAD+60, y+50, 34, 0, Math.PI*2); ctx.stroke();
      ctx.fillStyle = CREAM; ctx.font = "32px Arial"; ctx.textAlign = "center"; ctx.fillText(ic, PAD+60, y+62);
      ctx.textAlign = "left";
      ctx.fillStyle = DIM; ctx.font = "20px Arial"; ctx.fillText(lbl, PAD+120, y+40);
      ctx.fillStyle = CREAM; ctx.textAlign = "left"; ctx.fillText(caber(String(val), 34, W-PAD*2-170, "800 "), PAD+120, y+76);
      y += 120;
    });
    y += 20;

    // chamada de presença
    ctx.fillStyle = SURF; rr(PAD, y, W-PAD*2, 140, 18); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; rr(PAD, y, W-PAD*2, 140, 18); ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = GOLD; ctx.font = "800 40px Arial"; ctx.fillText(tr("link.card_voce_vai"), W/2, y+62);
    ctx.fillStyle = CREAM; ctx.font = "24px Arial"; ctx.fillText(tr("link.card_confirme"), W/2, y+104);

    // rodapé
    ctx.fillStyle = CREAM; ctx.font = "800 30px Arial"; ctx.fillText("⚽ NERD DO CAMPO", W/2, H-72);
    ctx.fillStyle = GOLD; ctx.font = "22px Arial"; ctx.fillText("nerddocampo.com.br", W/2, H-38);
    return canvas;
  }

  async function compartilhar() {
    setGerando(true);
    try {
      const token = await garantirLink();
      const url = urlBase + token;
      const blob = await gerarBlobCard(desenharCard);
      if (!blob) throw new Error(tr("link.erro_imagem"));
      let arquivo = null;
      try { arquivo = new File([blob], "convite-nerd-do-campo.png", { type: "image/png" }); } catch (e) { arquivo = null; }
      const texto = `${tr("link.texto_compartilhar")}\n${url}` + (linkLocal && linkLocal.trim() ? `\n\n${tr("link.texto_local", { local: linkLocal.trim() })}` : "");
      const podeShare = podeCompartilharArquivo(arquivo);
      if (podeShare) {
        let copiou = false;
        if (navigator?.clipboard) { try { await navigator.clipboard.writeText(url); copiou = true; } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ } }
        setPronto({ arquivo, blob, texto, url, copiou });
      } else {
        baixarBlob(blob, "convite-nerd-do-campo.png");
        if (navigator?.clipboard) { try { await navigator.clipboard.writeText(url); } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ } }
        show && show(tr("link.imagem_baixada"), "success");
      }
    } catch (e) {
      if (e.name !== "AbortError") show && show(tr("link.erro_imagem"), "error");
    } finally { setGerando(false); }
  }

  async function compartilharAgora() {
    if (!pronto) return;
    // Copia o link AGORA, dentro do toque (no iOS, copiar fora do gesto falha silenciosamente).
    let linkCopiado = false;
    if (navigator?.clipboard && pronto.url) {
      try { await navigator.clipboard.writeText(pronto.url); linkCopiado = true; } catch { /* best-effort */ }
    }
    let compartilhou = false;
    try {
      await navigator.share({ files: [pronto.arquivo], text: pronto.texto });
      compartilhou = true;
    } catch (e) {
      if (e && e.name === "AbortError") return; // cancelou: mantém o modal p/ tentar de novo
      // share falhou de verdade: baixa a imagem em vez de sumir em silêncio
      try { if (pronto.blob) baixarBlob(pronto.blob, `${tr("jogos.arquivo_convite")}.png`); } catch (e2) { /* segue p/ aviso */ }
      setPronto(null);
      show && show(tr("link.sem_compartilhar"), "success");
      return;
    }
    setPronto(null);
    if (compartilhou && pronto.url) {
      show && show(linkCopiado ? tr("link.imagem_enviada_copiado") : tr("link.imagem_enviada"), "success");
    }
  }

  return (
    <>
      <Btn onClick={compartilhar} disabled={gerando} style={{ fontSize:13, padding:"8px 16px" }}>
        {gerando ? tr("link.gerando") : tr("link.compartilhar_convite")}
      </Btn>
      {pronto && (
        <Modal title={tr("link.convite_pronto")} onClose={() => setPronto(null)}>
          <div style={{ fontSize:14, color:C.cream, lineHeight:1.6, marginBottom:8 }}>
            {tr("link.convite_pronto_desc")}
          </div>
          <div style={{ background:C.surf2, border:`1px solid ${C.gold}55`, borderRadius:10, padding:"14px 16px", marginBottom:18 }}>
            <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:6 }}>{tr("link.importante")}</div>
            <div style={{ fontSize:13, color:C.cream, lineHeight:1.6 }}>
              {tr("link.importante_desc_antes")}<b>{tr("link.importante_desc_negrito")}</b>{tr("link.importante_desc_depois")}
            </div>
            {pronto.url && (
              <div style={{ display:"flex", alignItems:"center", gap:8, marginTop:10 }}>
                <div style={{ flex:1, fontSize:12, color:C.dim, background:C.bg, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 10px", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{pronto.url}</div>
                <Btn variant="secondary" style={{ fontSize:12, padding:"7px 12px", whiteSpace:"nowrap" }}
                  onClick={async () => { try { await navigator.clipboard.writeText(pronto.url); show && show(tr("link.copiado"), "success"); } catch { show && show(tr("link.erro_copiar_manual"), "error"); } }}>
                  {tr("link.copiar_link")}
                </Btn>
              </div>
            )}
          </div>
          <div style={{ display:"flex", gap:10 }}>
            <Btn variant="secondary" onClick={() => setPronto(null)} style={{ flex:1 }}>{tr("comum.cancelar")}</Btn>
            <Btn onClick={compartilharAgora} style={{ flex:2 }}>{tr("link.compartilhar_agora")}</Btn>
          </div>
        </Modal>
      )}
    </>
  );
}

// ── Lançamento simples de gols/assistências (modo simples) ──
// REGRA 8: jogador 0 só registra gol contra do adversário (a nosso favor).
// REGRA 11: se a participação 0 não existir (partida importada/antiga), ela
// é criada sob demanda ao adicionar a linha — nunca fica indisponível.
// Edita participacao.gols / .assistencias por jogador; jogador 0 só edita
// gols_contra (sem período/minuto neste modo — REGRA 7 vale no detalhado).
// v1.129 (telas Md1): componente de modulo (tipo estavel). Definido
// dentro do render, remontava a cada rerender do pai e perdia foco,
// texto em edicao e estado salvo/erro do CampoInline.
export function NumInputGols({ valor, rotulo, readOnly, onSalvar }) {
  return (
    <CampoInline valor={valor || 0} disabled={readOnly} rotulo={rotulo}
      onSalvar={onSalvar} style={{ width:54, textAlign:"center" }} />
  );
}
export function GolsSimples({ partida, participacoes, jogadores, readOnly, show, onMudou }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [salvandoId, setSalvandoId] = useState(null);
  // a participação do jogador 0 não vem na query de escalação (que filtra
  // id_jogador>0), então buscamos à parte. Normalmente já existe (criação
  // manual/importação/trigger); se não existir, criamos sob demanda abaixo.
  const { data: zeroData, reload: reloadZero } = useQuery(
    () => api.get(`participacao?id_partida=eq.${partida.id_partida}&id_jogador=eq.0&select=id_participacao,id_jogador,id_partida,id_posicao,camisa,titular,capitao,cartao_amarelo,cartao_vermelho,gols_contra,observacoes,gols,assistencias&limit=1`),
    [partida.id_partida]
  );
  const partZero = zeroData?.[0];
  const [mostrarZero, setMostrarZero] = useState(false);
  // revela a linha automaticamente se já houver gol contra registrado
  useEffect(() => { if (Number(partZero?.gols_contra || 0) > 0) setMostrarZero(true); }, [partZero]);

  // mapa de jogador para exibir nome/camisa
  const mapaJog = {};
  (jogadores || []).forEach(j => { mapaJog[j.id_jogador] = j; });

  // participações reais (jogadores)
  const reais = (participacoes || []).filter(p => p.id_jogador > 0);

  function nomeDe(p) {
    const j = mapaJog[p.id_jogador];
    return j ? (j.apelido || j.nome) : tr("comum.jogador_n", { n: p.id_jogador });
  }

  async function salvarCampo(p, campo, valor) {
    setSalvandoId(p.id_participacao + campo);
    try {
      await rpcTransacional("salvar_partida_gols", { p_acao: "salvar_gol_simples", p_dados: { id_partida: partida.id_partida, id_participacao: p.id_participacao, campo, valor: Number(valor)||0 } });
      if (onMudou) onMudou();
      reloadZero();
    } catch (e) { show(tr("comum.erro_salvar_detalhe", { msg: e.message }), "error"); throw e; }
    finally { setSalvandoId(null); }
  }

  const [criandoZero, setCriandoZero] = useState(false);
  // "Adicionar gol contra a nosso favor": revela a linha; se a participação
  // do jogador 0 ainda não existe, cria agora (REGRA 11 sob demanda).
  async function adicionarGolContra() {
    if (partZero) { setMostrarZero(true); return; }
    setCriandoZero(true);
    try {
      await rpcTransacional("salvar_partida_gols", { p_acao: "garantir_zero", p_dados: { id_partida: partida.id_partida } });
      await reloadZero();
      setMostrarZero(true);
    } catch (e) { show(tr("jogos.erro_criar_linha_gol_contra", { msg: e.message }), "error"); }
    finally { setCriandoZero(false); }
  }
  async function removerGolContra() {
    if (!partZero) return;
    if (!(await confirmar(tr("jogos.zerar_gol_contra_confirma"), { perigoso:true, textoOk:tr("jogos.zerar") }))) return;
    try {
      await rpcTransacional("salvar_partida_gols", { p_acao: "salvar_gol_simples", p_dados: { id_partida: partida.id_partida, id_participacao: partZero.id_participacao, campo: "gols_contra", valor: 0 } });
      setMostrarZero(false);
      reloadZero();
      if (onMudou) onMudou();
    } catch (e) { show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  // v1.127 (M4): estado por campo + reversao em erro (CampoInline);
  // v1.129 (Md1): NumInputGols de modulo, sem remontar.

  return (
    <Card style={{ padding:"20px 24px" }}>
      {dialogo}
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:16, flexWrap:"wrap", gap:8 }}>
        <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700 }}>
          {tr("jogos.gols_assist_titulo")}
        </div>
        {!readOnly && !mostrarZero && (
          <Btn variant="secondary" onClick={adicionarGolContra} disabled={criandoZero} style={{ fontSize:13 }}>
            {criandoZero ? tr("jogos.criando_linha") : tr("jogos.add_gol_contra_favor")}
          </Btn>
        )}
      </div>

      {reais.length === 0 && !(partZero && mostrarZero) ? (
        <div style={{ color:C.dim, fontSize:13 }}>{tr("jogos.gols_simples_vazio")}</div>
      ) : (
        <div style={{ overflowX:"auto" }}>
          <table style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
            <thead><tr style={{ background:C.surf2 }}>
              <th scope="col" style={{ padding:"8px 12px", textAlign:"left", fontSize:12, textTransform:"uppercase", color:C.dim, fontWeight:700 }}>{tr("comum.jogador")}</th>
              <th scope="col" style={{ padding:"8px 12px", textAlign:"center", fontSize:12, textTransform:"uppercase", color:C.dim, fontWeight:700 }}>{tr("comum.gols")}</th>
              <th scope="col" style={{ padding:"8px 12px", textAlign:"center", fontSize:12, textTransform:"uppercase", color:C.dim, fontWeight:700 }}>{tr("comum.assist_curta")}</th>
            </tr></thead>
            <tbody>
              {reais.map((p, i) => (
                <tr key={p.id_participacao} style={{ background: i%2===0?C.surface:C.bg }}>
                  <td style={{ padding:"8px 12px", color:C.cream, fontWeight:600 }}>
                    {nomeDe(p)}{mapaJog[p.id_jogador]?.camisa ? <span style={{ color:C.dim, fontWeight:400 }}> · #{mapaJog[p.id_jogador].camisa}</span> : ""}
                  </td>
                  <td style={{ padding:"8px 12px", textAlign:"center" }}><NumInputGols valor={p.gols} readOnly={readOnly} onSalvar={n => salvarCampo(p, "gols", n)} rotulo={tr("jogos.gols_de_aria", { nome: nomeDe(p) })} /></td>
                  <td style={{ padding:"8px 12px", textAlign:"center" }}><NumInputGols valor={p.assistencias} readOnly={readOnly} onSalvar={n => salvarCampo(p, "assistencias", n)} rotulo={tr("jogos.assist_de_aria", { nome: nomeDe(p) })} /></td>
                </tr>
              ))}
              {/* Linha do gol contra a nosso favor (jogador 0), só a coluna de gol contra */}
              {partZero && mostrarZero && (
                <tr style={{ background: C.gold+"11" }}>
                  <td style={{ padding:"8px 12px", color:C.win, fontWeight:700 }}>
                    {tr("jogos.gol_contra_favor")}
                    {!readOnly && <button onClick={removerGolContra} aria-label={tr("jogos.remover_linha_gol_contra_aria")} style={{ marginLeft:8, background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:13 }}>✕</button>}
                  </td>
                  <td style={{ padding:"8px 12px", textAlign:"center" }}><NumInputGols valor={partZero.gols_contra} readOnly={readOnly} onSalvar={n => salvarCampo(partZero, "gols_contra", n)} rotulo={tr("jogos.gol_contra_favor_aria")} /></td>
                  <td style={{ padding:"8px 12px", textAlign:"center", color:C.dim }}>—</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ fontSize:12, color:C.dim, marginTop:10 }}>
        {tr("jogos.gols_simples_nota")}
      </div>
    </Card>
  );
}


export function FichaPartida({ partida: p0, onVoltar, readOnly, idTime, temporada }) {
  const { t: tr, idioma } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [partida, setPartida] = useState(p0);
  const [editDados, setEditDados] = useState(null); // {data, hora, id_campo, link_local} quando editando
  async function salvarDadosPartida() {
    if (!editDados.data) { show(tr("jogos.informe_data"), "error"); return; }
    if (!linkLocalValido(editDados.link_local)) { show(tr("comum.link_invalido_recebido", { link: String(editDados.link_local).slice(0,60) }), "error"); return; }
    try {
      // REGRA 10 (também na edição): não colidir com outra partida do TIME
      // (qualquer temporada) na mesma data. Exclui a própria partida; se
      // esta está cancelada, ela não ocupa o dia e a edição é livre.
      if (partida.cancelada !== "S") {
        const ocupante = await partidaMesmaDataDoTime({ idTime, idTemporada: partida.id_temporada, dataDia: editDados.data, excluirIds: [partida.id_partida] });
        if (ocupante) {
          show(mensagemPartidaMesmaData(ocupante, partida.id_temporada, tr), "error");
          return;
        }
      }
      const novaData = montarDataHoraUTC(editDados.data, editDados.hora || "12:00");
      const body = {
        data: novaData,
        id_campo: editDados.id_campo ? Number(editDados.id_campo) : null,
        link_local: normalizarLink(editDados.link_local),
      };
      await rpcTransacional("salvar_partida_gols", { p_acao: "editar_dados", p_dados: { id_partida: partida.id_partida, ...body } });
      setPartida(u => ({ ...u, ...body }));
      setEditDados(null);
      show(tr("jogos.dados_atualizados"));
    } catch (e) { show(e.message, "error"); }
  }
  const { toast, show, close } = useToast();

  const { data: jogadores }     = useQuery(() => idTime ? api.get(`jogador?id_jogador=gt.0&id_time=eq.${idTime}&select=id_jogador,nome,apelido,camisa,id_posicao,data_inicio,data_fim,id_time,foto_url,jogador_forca_modulo(forca),posicao(nome)&order=camisa.asc`).then(r => achatarPrivado(r, "jogador_forca_modulo")) : Promise.resolve([]), [idTime]);
  // Meu time: tipo, raio padrão e coordenadas da cidade-sede — declarado ANTES das queries que usam meuTipoTime (evita TDZ no bundle de produção)
  const { data: meuTimeData } = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=id_time,nome,id_tipo_time,id_subtipo,modo_gol,raio_busca_km,numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos,cidade:id_cidade_sede(nome,estado,latitude,longitude)&limit=1`) : Promise.resolve([]), [idTime]);
  const meuTime = meuTimeData?.[0];
  const meuTipoTime = meuTime?.id_tipo_time;
  const meuTipoPosicoes = meuTime?.id_subtipo || meuTime?.id_tipo_time; // posições vêm do subtipo na turma
  const minhaCidade = meuTime?.cidade; // {nome, estado, latitude, longitude}
  const { data: _posicoesFicha } = useQuery(() => meuTipoPosicoes ? api.get(`posicao?id_tipo_time=eq.${meuTipoPosicoes}&select=id_posicao,nome,descricao,ordem,id_posicao_pai,data_fim,observacoes,id_tipo_time&order=ordem.asc`) : Promise.resolve([]), [meuTipoPosicoes]);
  const posicoes = posicoesSelecionaveis(_posicoesFicha);
  // Limite de titulares: o do time; se vazio, o da modalidade (subtipo/tipo).
  const { data: _tipoTitData } = useQuery(() => meuTipoPosicoes ? api.get(`tipo_time?id_tipo_time=eq.${meuTipoPosicoes}&select=numero_titulares&limit=1`) : Promise.resolve([]), [meuTipoPosicoes]);
  const limiteTitularesFicha = limiteTitularesValido(meuTime?.numero_titulares) ?? limiteTitularesValido(_tipoTitData?.[0]?.numero_titulares);
  const { data: advsFicha } = useQuery(() => idTime ? api.get(`adversario?id_time=eq.${idTime}&select=id_adversario,nome&order=nome.asc`) : Promise.resolve([]), [idTime]);
  const { data: camposFicha } = useQuery(() => idTime ? api.get(`campo?id_time=eq.${idTime}&select=id_campo,nome,link_local&order=nome.asc`) : Promise.resolve([]), [idTime]);
  // Raio ajustável na tela (inicia com o padrão do time; ajuste é temporário, não salva)
  const [raioKm, setRaioKm] = useState(null);
  useEffect(() => { if (meuTime?.raio_busca_km != null && raioKm === null) setRaioKm(meuTime.raio_busca_km); }, [meuTime]);
  // Buscar times disponíveis na mesma data (partida em branco, público, mesmo tipo)
  const dataPartida = partida.data ? partida.data.split("T")[0] : null;
  const semAdversario = !(partida.id_adversario);
  // v1.91: procurando de verdade = futuro sem placar; jogado/passado sem
  // adversario mostra "nao informado" (botao definir continua).
  const procurandoAdv = procurandoAdversario(partida, hojeLocalYMD());
  // A ordem dos blocos acompanha o estado: antes do jogo, convocar; depois, lançar placar/escalação/gols
  const jaAconteceu = partida.data ? dataParede(partida.data) < agoraParede() : false;
  const [verProcurando, setVerProcurando] = useState(false);
  // botão: ver times procurando jogo mesmo com adversário definido
  const mostrarDisponiveis = (procurandoAdv || verProcurando) && !!dataPartida;
  const { data: disponiveis, loading: loadingDisp } = useQuery(
    () => mostrarDisponiveis
      ? api.get(`partida?id_adversario=is.null&cancelada=eq.N&data=gte.${dataPartida}T00:00:00&data=lte.${dataPartida}T23:59:59&select=id_partida,data,temporada(id_time,time(id_time,nome,escudo_url,telefone,resp_redes_sociais,marca_jogos,data_fundacao,publico,destaque,id_tipo_time,cidade:id_cidade_sede(nome,estado,latitude,longitude),campo:id_campo(nome)))`)
      : Promise.resolve([]),
    [mostrarDisponiveis, dataPartida]
  );
  const [modalAdv, setModalAdv] = useState(false);
  const [advSel, setAdvSel] = useState("");
  const [savingAdv, setSavingAdv] = useState(false);
  const { data: participacoes, loading: _loadPart, error: _erroPart, reload: reloadPart } = useQuery(
    () => api.get(`participacao?id_partida=eq.${partida.id_partida}&id_jogador=gt.0&select=id_participacao,id_jogador,id_partida,id_posicao,camisa,titular,capitao,cartao_amarelo,cartao_vermelho,gols_contra,observacoes,gols,assistencias,jogador(nome,apelido,camisa,foto_url),posicao(nome,id_posicao,id_posicao_pai,ordem)&order=camisa.asc`),
    [partida.id_partida]
  );
  // Esquema tático dos titulares (ex: 4-4-2), pela posição cadastrada nesta partida.
  const mapaPosicoes = {};
  [...(_posicoesFicha || []), ...(posicoes || [])].forEach(p => { mapaPosicoes[p.id_posicao] = p; });
  const esquemaTatico = calcularEsquema(participacoes, mapaPosicoes);
  const { data: gols, loading: _loadGols, error: _erroGols, reload: reloadGols } = useQuery(
    () => api.get(`gol?select=id_gol,id_participacao,periodo,minuto,penalti,gol_contra,id_assistente,observacoes,participacao!inner(id_partida,id_jogador,jogador(nome,apelido)),jogador(nome,apelido)&participacao.id_partida=eq.${partida.id_partida}&order=periodo.asc,minuto.asc`),
    [partida.id_partida]
  );
  // Jogador 0 (adversário) fora da query de escalação, mas o gol contra
  // a nosso favor dele conta nos marcados na conferência do placar.
  const { data: zeroFicha, loading: _loadZero, error: _erroZero, reload: reloadZeroFicha } = useQuery(
    () => api.get(`participacao?id_partida=eq.${partida.id_partida}&id_jogador=eq.0&select=id_participacao,id_jogador,gols,gols_contra&limit=1`),
    [partida.id_partida]
  );
  const idTimeP = idTime; // recebido por prop (filtrado pelo usuário logado)
  const { data: tiposMovP } = useQuery(() => idTimeP ? api.get(`tipo_movimento?id_time=eq.${idTimeP}&status=eq.Ativo&select=id_tipo_movimento,id_time,descricao,natureza,status,criado_em,codigo&order=descricao.asc`) : Promise.resolve([]), [idTimeP]);
  const { data: movsPartida, reload: reloadMovsP } = useQuery(
    () => partida?.id_partida ? api.get(`movimento_caixa?origem=eq.partida&id_partida=eq.${partida.id_partida}&select=id_movimento,id_time,id_tipo_movimento,natureza,valor,data_movimento,observacao,origem,id_partida,id_evento,id_mensalidade,criado_em,registrado_por,id_evento_vendedor,id_encontro,tipo_movimento(descricao)&order=id_movimento.asc`) : Promise.resolve([]),
    [partida.id_partida]
  );
  const [modalMovP, setModalMovP] = useState(false);
  const [formMovP, setFormMovP] = useState({});
  const [savingMovP, setSavingMovP] = useState(false);

  const [savingPlacar, setSavingPlacar] = useState(false);
  const [placar, setPlacar] = useState({ gols_marcados: p0.gols_marcados ?? "", gols_sofridos: p0.gols_sofridos ?? "" });
  const [modalEscalacao, setModalEscalacao] = useState(false);
  const [modalSubst, setModalSubst] = useState(null); // {sai, entra, minuto, erro, salvando}
  const [modalGol, setModalGol] = useState(false);
  const [editGol, setEditGol] = useState(null);

  async function salvarPlacar() {
    // Placar vazio NÃO é 0x0: Number("") vira 0 e a partida pendente fechava
    // como empate sem ninguém decidir. Vazio dos dois lados só salva como
    // empate com confirmação explícita; um lado só vazio é erro de digitação.
    const gmVazio = placar.gols_marcados === "" || placar.gols_marcados === null || placar.gols_marcados === undefined;
    const gsVazio = placar.gols_sofridos === "" || placar.gols_sofridos === null || placar.gols_sofridos === undefined;
    if (gmVazio !== gsVazio) { show(tr("jogos.placar_um_lado"), "error"); return; }
    if (gmVazio && gsVazio) {
      if (!(await confirmar(tr("jogos.placar_vazio_empate_confirma"), { textoOk: tr("jogos.salvar_empate_00") }))) return;
    }
    // REGRA 9 (parte 2): MENOS titulares que o parametrizado — inclusive
    // ZERO — só salva o placar com confirmação explícita.
    const numeroTitulares = limiteTitularesFicha;
    if (numeroTitulares) {
      const titularesEscalados = (participacoes || []).filter(p => p.titular === "S" && p.id_jogador > 0).length;
      if (titularesEscalados > numeroTitulares) {
        if (!(await confirmar(tr("jogos.titulares_mais_confirma", { atuais: titularesEscalados, limite: numeroTitulares }), { textoOk:tr("jogos.salvar_assim_mesmo") }))) return;
      }
      if (titularesEscalados < numeroTitulares) {
        const texto = titularesEscalados === 0
          ? tr("jogos.titulares_zero_confirma", { limite: numeroTitulares })
          : tr("jogos.titulares_menos_confirma", { atuais: titularesEscalados, limite: numeroTitulares });
        if (!(await confirmar(texto, { textoOk:tr("jogos.salvar_assim_mesmo") }))) return;
      }
    }
    const gm=gmVazio?0:Number(placar.gols_marcados), gs=gsVazio?0:Number(placar.gols_sofridos);
    if(!Number.isInteger(gm)||!Number.isInteger(gs)||gm<0||gs<0){show(tr("jogos.placar_inteiro"),"error");return;}
    // Conferência só dos marcados (inclui gol contra a nosso favor do
    // jogador 0); sofrido vem só do placar, gol contra do próprio
    // jogador é informativo e não entra na conta.
    const _leituraConfOk = !!participacoes && !!gols && !!zeroFicha
      && !_loadPart && !_loadGols && !_loadZero && !_erroPart && !_erroGols && !_erroZero;
    const _conf=somaPlacarConferencia([...(participacoes||[]), ...(zeroFicha||[])], gols);
    const somaGols=_conf.marcados;
    if(_leituraConfOk&&somaGols>0&&somaGols!==gm){
      if(!(await confirmar(tr("jogos.placar_nao_bate_confirma", { gm, gs, soma: somaGols }),{textoOk:tr("jogos.salvar_assim_mesmo")}))) return;
    }
    setSavingPlacar(true);
    try {
      await rpcTransacional("salvar_partida_gols", { p_acao: "salvar_placar", p_dados: { id_partida: partida.id_partida, gols_marcados: gm, gols_sofridos: gs } });
      setPlacar({ gols_marcados: gm, gols_sofridos: gs });
      setPartida(u => ({ ...u, gols_marcados: gm, gols_sofridos: gs }));
      show(tr("jogos.placar_salvo"));
    } catch (e) { show(e.message, "error"); }
    finally { setSavingPlacar(false); }
  }

  async function cancelarPartida() {
    if (!(await confirmar(tr("jogos.cancelar_partida_confirma"), { perigoso:true, textoOk:tr("jogos.sim_cancelar") }))) return;
    try {
      await rpcTransacional("salvar_partida_gols", { p_acao: "cancelar_partida", p_dados: { id_partida: partida.id_partida, cancelada: "S" } });
      setPartida(u => ({ ...u, cancelada: "S" }));
      show(tr("jogos.partida_cancelada_msg"));
    } catch (e) { show(e.message, "error"); }
  }

  async function definirAdversario() {
    const novoId = advSel ? Number(advSel) : null;
    const temPlacar = (partida.gols_marcados !== null && partida.gols_marcados !== undefined);
    // Ao remover adversário de partida com placar/gols, avisar que tudo será apagado
    if (!novoId && temPlacar) {
      if (!(await confirmar(tr("jogos.remover_adv_com_placar_confirma"), { perigoso:true, textoOk:tr("jogos.apagar_continuar") }))) return;
    }
    setSavingAdv(true);
    try {
      if (novoId) {
        await rpcTransacional("salvar_partida_gols", { p_acao: "definir_adversario", p_dados: { id_partida: partida.id_partida, id_adversario: novoId } });
        const adv = (advsFicha || []).find(a => String(a.id_adversario) === String(advSel));
        setPartida(u => ({ ...u, id_adversario: novoId, adversario: adv ? { nome: adv.nome } : u.adversario }));
        show(tr("jogos.adversario_definido"));
      } else {
        // v1.76: gols + participações + zerar partida numa transação só
        await rpcTransacional("salvar_partida_gols", { p_acao: "remover_adversario", p_dados: { id_partida: partida.id_partida } });
        setPartida(u => ({ ...u, id_adversario: null, adversario: null, id_campo: null, gols_marcados: null, gols_sofridos: null, link_local: null }));
        setPlacar({ gols_marcados: "", gols_sofridos: "" });
        show(tr("jogos.adversario_removido"));
      }
      setModalAdv(false); setAdvSel("");
    } catch (e) { show(e.message, "error"); }
    finally { setSavingAdv(false); }
  }

  async function removerGol(id_gol) {
    if (!(await confirmar(tr("jogos.remover_gol_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try {
      await rpcTransacional("salvar_partida_gols", { p_acao: "remover_gol", p_dados: { id_partida: partida.id_partida, id_gol } });
      show(tr("jogos.gol_removido")); reloadGols();
    } catch (e) { show(e.message, "error"); }
  }

  function abrirMovP() {
    setFormMovP({ id_tipo_movimento:"", valor:"", data_movimento: (partida.data ? partida.data.split("T")[0] : hojeLocalYMD()), observacao:"" });
    setModalMovP(true);
  }
  async function salvarMovP() {
    const tipo = (tiposMovP||[]).find(tp => String(tp.id_tipo_movimento)===String(formMovP.id_tipo_movimento));
    if (!tipo) { show(tr("eventos.selecione_tipo"), "error"); return; }
    if (!formMovP.valor || Number(formMovP.valor)<=0) { show(tr("eventos.valor_valido"), "error"); return; }
    setSavingMovP(true);
    try {
      await api.post(`movimento_caixa`, {
        id_time: idTimeP, id_tipo_movimento: tipo.id_tipo_movimento, natureza: tipo.natureza,
        valor: Number(formMovP.valor), data_movimento: formMovP.data_movimento,
        observacao: formMovP.observacao||null, origem:"partida", id_partida: partida.id_partida,
        registrado_por: emailUsuarioLogado(),
      });
      show(tr("eventos.lancamento_adicionado")); setModalMovP(false); reloadMovsP();
    } catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
    finally { setSavingMovP(false); }
  }
  async function removerMovP(m) {
    if (!(await confirmar(tr("eventos.remover_lancamento_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try { await api.delete(`movimento_caixa?id_movimento=eq.${m.id_movimento}`); show(tr("comum.removido")); reloadMovsP(); }
    catch(e){ show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  async function removerParticipacao(id) {
    if (!(await confirmar(tr("jogos.remover_jogador_partida_confirma"), { perigoso:true, textoOk:tr("comum.remover") }))) return;
    try {
      await rpcTransacional("salvar_partida_gols", { p_acao: "remover_participacao", p_dados: { id_partida: partida.id_partida, id_participacao: id } });
      show(tr("jogos.jogador_removido")); reloadPart();
    } catch (e) { show(e.message, "error"); }
  }

  const res = resultado(partida);
  const cancelada = partida.cancelada === "S";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Toast {...(toast || { msg: null })} onClose={close} />
      {dialogo}

      {/* Cabeçalho da partida */}
      <Card style={{ padding: "20px 24px" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 13, color: C.dim, marginBottom: 4 }}>{fmtData(partida.data)} · {fmtHora(partida.data)} · {partida.em_casa === "S" ? tr("jogos.em_casa") : tr("jogos.fora")}</div>
            {partida.id_adversario ? (
              <div style={{ fontSize: 24, fontWeight: 800, marginBottom: 6, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {partida.adversario?.nome || tr("comum.adversario")}
                {!readOnly && <button onClick={() => { setAdvSel(String(partida.id_adversario || "")); setModalAdv(true); }} title={tr("jogos.trocar_remover_adv_title")} style={{ background: "none", border: `1px solid ${C.border}`, color: C.dim, borderRadius: 6, padding: "2px 8px", fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{tr("jogos.alterar")}</button>}
              </div>
            ) : (
              <div style={{ marginBottom: 6 }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: procurandoAdv ? C.gold : C.cream }}>{procurandoAdv ? tr("jogos.procurando_adversario") : tr("publico.adversario_nao_informado")}</div>
                {!readOnly && <button onClick={() => { setAdvSel(""); setModalAdv(true); }} style={{ marginTop: 6, background: "none", border: `1px solid ${C.gold}`, color: C.gold, borderRadius: 8, padding: "4px 12px", fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{tr("jogos.definir_adversario_btn")}</button>}
              </div>
            )}
            <div style={{ fontSize: 13, color: C.dim }}>🏟️ {partida.campo?.nome || (partida.id_campo ? p0.campo?.nome : "")}</div>
            {partida.observacoes && <div style={{ fontSize: 13, color: C.dim, marginTop: 4 }}>📝 {partida.observacoes}</div>}
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
            <Badge label={res.label} cor={res.cor} />
            {esquemaTatico && (
              <div title={tr("jogos.esquema_title")} style={{ background: C.surf2, border: `1px solid ${C.gold}`, color: C.gold, borderRadius: 8, padding: "4px 12px", fontSize: 14, fontWeight: 800, letterSpacing: "2px" }}>
                {esquemaTatico}
              </div>
            )}
            {!cancelada && (
              <CompartilharResultado partida={partida} gols={gols} jogadores={jogadores} time={meuTimeData?.[0]} temporada={temporada} idTime={idTime} show={show}/>
            )}
            {!cancelada && !readOnly && (
              <Btn variant="secondary" style={{ fontSize: 12, padding: "6px 12px" }} onClick={()=>setEditDados({ data: dataDeTS(partida.data), hora: horaDeTS(partida.data), id_campo: partida.id_campo ? String(partida.id_campo) : "", link_local: partida.link_local || "" })}>{tr("jogos.editar_dados_btn")}</Btn>
            )}
          </div>
        </div>
      </Card>

      {/* Botão: ver times procurando jogo nesta data (quando a partida JÁ tem adversário) */}
      {!cancelada && !semAdversario && dataPartida && (
        <button type="button" aria-expanded={verProcurando} onClick={() => setVerProcurando(v => !v)}
          style={{ alignSelf: "flex-start", background: verProcurando ? C.surf2 : "none", border: `1px solid ${C.gold}`, color: C.gold, borderRadius: 8, padding: "8px 14px", fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          {verProcurando ? tr("jogos.ocultar_times_procurando") : tr("jogos.ver_times_procurando")}
        </button>
      )}

      {/* Link de confirmação de presença + convite para o WhatsApp (antes do jogo: primeira ação da tela) */}
      {!cancelada && !jaAconteceu && (
        <Card style={{ background:C.surf2, display:"flex", flexDirection:"column", gap:14 }}>
          <LinkConfirmacao tipo="partida" idRef={partida.id_partida} idTime={idTime} dataRef={partida.data} show={show} embutido readOnly={readOnly} />
          {!readOnly && <ConvocarPartida partida={partida} time={meuTimeData?.[0]} idTime={idTime} show={show}/>}
        </Card>
      )}

      {/* Placar */}
      {!cancelada && (
        <Card style={{ padding: "20px 24px" }}>
          <div style={{ fontSize: 13, color: C.gold, textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700, marginBottom: 16 }}>{tr("jogos.placar_final")}</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
            <Input label={tr("jogos.gols_marcados_label")} type="number" min="0" disabled={readOnly} value={placar.gols_marcados}
              onChange={e => setPlacar(p => ({ ...p, gols_marcados: e.target.value }))} style={{ width: 140 }} />
            <div style={{ fontSize: 28, fontWeight: 800, color: C.dim, marginBottom: 2 }}>×</div>
            <Input label={tr("jogos.gols_sofridos_label")} type="number" min="0" disabled={readOnly} value={placar.gols_sofridos}
              onChange={e => setPlacar(p => ({ ...p, gols_sofridos: e.target.value }))} style={{ width: 140 }} />
            <Btn onClick={salvarPlacar} disabled={savingPlacar || readOnly}>
              {savingPlacar ? tr("comum.salvando") : readOnly ? tr("comum.somente_leitura") : tr("jogos.salvar_placar")}
            </Btn>
          </div>
          {(() => {
            // v1.80: conferência de gols visível na ficha, só aviso —
            // salvar nunca é bloqueado por divergência (decisão do dono).
            // v1.82: compara com o placar DIGITADO (não o salvo) e só
            // com leitura completa: loading/erro vira aviso neutro,
            // nunca divergência inventada nem "conta fechada" falsa.
            const _placarDigitado = placar.gols_marcados === "" || placar.gols_marcados === null || placar.gols_marcados === undefined
              ? null : Number(placar.gols_marcados);
            if (_placarDigitado === null || !Number.isInteger(_placarDigitado) || _placarDigitado < 0) return null;
            const _leituraOk = !!participacoes && !!gols && !!zeroFicha
              && !_loadPart && !_loadGols && !_loadZero && !_erroPart && !_erroGols && !_erroZero;
            if (!_leituraOk) {
              return (
                <div role="status" style={{ marginTop:14, fontSize:13, lineHeight:1.5, color: C.dim,
                  background: C.surf2, border: `1px solid ${C.borderCampo}`, borderRadius:8, padding:"9px 12px" }}>
                  {tr((_erroPart || _erroGols || _erroZero) ? "jogos.conferencia_erro" : "jogos.conferencia_carregando")}
                </div>
              );
            }
            const conf = conferenciaGolsPartida({ ...partida, gols_marcados: _placarDigitado },
              [...(participacoes || []), ...(zeroFicha || [])], gols || []);
            const chave = conf.status === "ok" ? "jogos.conferencia_ok"
              : conf.status === "faltam" ? "jogos.conferencia_faltam"
              : conf.status === "excedem" ? "jogos.conferencia_excedem"
              : "jogos.conferencia_misto";
            return (
              <div role="status" style={{ marginTop:14, fontSize:13, lineHeight:1.5,
                color: conf.status === "ok" ? C.win : C.gold,
                background: (conf.status === "ok" ? C.win : C.gold) + "14",
                border: `1px solid ${(conf.status === "ok" ? C.win : C.gold)}44`,
                borderRadius:8, padding:"9px 12px" }}>
                {tr(chave, { marcados: conf.marcados, placar: conf.placar,
                  n: Math.abs(conf.diferenca || 0) })}
                {conf.modoMisto && conf.status !== "misto" && (
                  <div style={{ marginTop:6 }}>
                    {tr("jogos.conferencia_misto", { marcados: conf.marcados, placar: conf.placar })}
                  </div>
                )}
              </div>
            );
          })()}
        </Card>
      )}

      {/* Escalação */}
      {!cancelada && (
        <Card style={{ padding: "20px 24px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div style={{ fontSize: 13, color: C.gold, textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700 }}>
              {tr((participacoes || []).length === 1 ? "jogos.escalacao_titulo_sing" : "jogos.escalacao_titulo_plur", { n: (participacoes || []).length })}
            </div>
            {!readOnly && <Btn onClick={() => setModalEscalacao(true)}>{tr("jogos.add_jogador_btn")}</Btn>}
          </div>
          {(participacoes || []).length === 0
            ? <div style={{ color: C.dim, fontSize: 13 }}>{tr("jogos.nenhum_jogador_add")}</div>
            : (
              <div style={{ overflowX: "auto" }}>
                <table className="tabela-cards" style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                  <thead>
                    <tr style={{ background: C.surf2 }}>
                      {[["#", null], [tr("comum.jogador"), null], [tr("jogos.col_posicao"), null], [tr("jogos.col_titular"), null], [tr("jogos.col_capitao"), null], ["🟨", tr("jogos.col_amarelo_title")], ["🟥", tr("jogos.col_vermelho_title")], [tr("jogos.badge_gc"), tr("jogos.col_gc_title")], ["", null]].map(([h, tit], hi) => (
                        <th scope="col" key={hi} title={tit || undefined} style={{ padding: "10px 12px", textAlign: "left", fontSize: 12, color: C.dim, textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(participacoes || []).map((pa, i) => (
                      <tr key={pa.id_participacao} style={{ background: i % 2 === 0 ? C.surface : C.bg }}>
                        <td data-label="#" style={{ padding: "10px 12px" }}><CamisaCell pa={pa} reload={reloadPart} show={show} readOnly={readOnly} /></td>
                        <td className="td-titulo" style={{ padding: "10px 12px", fontWeight: 700 }}>{pa.jogador?.apelido || pa.jogador?.nome}</td>
                        <td data-label={tr("jogos.col_posicao")} style={{ padding: "10px 12px" }}><PosicaoCell pa={pa} posicoes={posicoes} reload={reloadPart} show={show} readOnly={readOnly} /></td>
                        <td data-label={tr("jogos.col_titular")} style={{ padding: "10px 12px", textAlign: "center" }}><ToggleCell pa={pa} field="titular" reload={reloadPart} show={show} readOnly={readOnly} idTime={idTime} limiteTitulares={limiteTitularesFicha} titularesAtuais={(participacoes||[]).filter(x=>x.titular==="S"&&x.id_jogador>0).length} /></td>
                        <td data-label={tr("jogos.col_capitao")} style={{ padding: "10px 12px", textAlign: "center" }}><ToggleCell pa={pa} field="capitao" reload={reloadPart} show={show} readOnly={readOnly} exclusivo /></td>
                        <td data-label="🟨" style={{ padding: "10px 12px", textAlign: "center" }}><NumCell pa={pa} field="cartao_amarelo" reload={reloadPart} show={show} readOnly={readOnly} /></td>
                        <td data-label="🟥" style={{ padding: "10px 12px", textAlign: "center" }}><NumCell pa={pa} field="cartao_vermelho" reload={reloadPart} show={show} readOnly={readOnly} /></td>
                        <td data-label={tr("jogos.badge_gc")} style={{ padding: "10px 12px", textAlign: "center" }}><NumCell pa={pa} field="gols_contra" reload={reloadPart} show={show} readOnly={readOnly} /></td>
                        <td className="td-acoes" style={{ padding: "10px 12px" }}>
                          {!readOnly && <button onClick={() => removerParticipacao(pa.id_participacao)} aria-label={tr("jogos.remover_jogador_aria")} style={{ background: "none", border: "none", color: C.loss, cursor: "pointer", fontSize: 16 }}>✕</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          }
        </Card>
      )}

      {/* Gols */}
      {!cancelada && (() => {
        // Modo implícito do jogo: se já há gols detalhados, é detalhado.
        // Senão, segue o modo do time. Turma fechada e modo nulo caem no detalhado (comportamento atual).
        const temGolDetalhado = (gols || []).length > 0;
        const modoSimples = meuTime?.modo_gol === "simples" && !temGolDetalhado;
        if (modoSimples) {
          return (
            <GolsSimples
              partida={partida}
              participacoes={participacoes || []}
              jogadores={jogadores || []}
              readOnly={readOnly}
              show={show}
              onMudou={() => { reloadPart(); reloadZeroFicha(); }}
            />
          );
        }
        return (
        <Card style={{ padding: "20px 24px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <div style={{ fontSize: 13, color: C.gold, textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700 }}>
              {tr("jogos.gols_titulo", { n: (gols || []).length })}
            </div>
            {!readOnly && <Btn onClick={() => { setEditGol(null); setModalGol(true); }}>{tr("jogos.registrar_gol_btn")}</Btn>}
          </div>
          {(gols || []).length === 0
            ? <div style={{ color: C.dim, fontSize: 13 }}>{tr("jogos.nenhum_gol")}</div>
            : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {(gols || []).map(g => {
                  const j = g.participacao?.jogador;
                  const ehAdv = g.participacao?.id_jogador === 0;
                  const nome = ehAdv ? tr("comum.adversario") : (j?.apelido || j?.nome || "?");
                  const assist = g.jogador;
                  return (
                    <div key={g.id_gol} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", background: C.surf2, borderRadius: 8 }}>
                      <span style={{ fontSize: 18 }}>⚽</span>
                      <div style={{ flex: 1 }}>
                        <span style={{ fontWeight: 700, color: C.gold }}>{nome}</span>
                        {ehAdv ? <Badge label={tr("jogos.gol_contra_favor")} cor={C.win} style={{ marginLeft: 6 }} />
                               : g.gol_contra === "S" && <Badge label={tr("jogos.badge_gc")} cor={C.loss} style={{ marginLeft: 6 }} />}
                        {!ehAdv && g.penalti === "S" && <Badge label={tr("jogos.badge_pen")} cor={C.draw} style={{ marginLeft: 6 }} />}
                        {assist && <span style={{ color: C.win, fontSize: 13, marginLeft: 8 }}>🅰️ {assist.apelido || assist.nome}</span>}
                      </div>
                      <span style={{ color: C.dim, fontSize: 13 }}>{tr("jogos.periodo_minuto", { periodo: g.periodo, minuto: g.minuto })}</span>
                      {!readOnly && <button onClick={() => removerGol(g.id_gol)} aria-label={tr("jogos.remover_gol_aria")} style={{ background: "none", border: "none", color: C.loss, cursor: "pointer", fontSize: 16 }}>✕</button>}
                    </div>
                  );
                })}
              </div>
            )
          }
        </Card>
        );
      })()}

      {/* Times disponíveis nesta data (quando procurando adversário OU quando o admin clica em "ver times procurando") */}
      {mostrarDisponiveis && partida.cancelada !== "S" && (() => {
        // Sei calcular distância? (meu time precisa ter cidade-sede com coordenadas)
        const temCoordenadas = !!(minhaCidade?.latitude != null && minhaCidade?.longitude != null);
        const raioAtual = raioKm ?? 50;
        // Filtra: público, mesmo tipo, não o próprio time; dedupe; calcula distância
        const vistos = new Set();
        let times = [];
        for (const pt of (disponiveis || [])) {
          const disp = pt.temporada?.time;
          if (!disp) continue;
          if (disp.id_time === idTime) continue;
          if (disp.publico === false) continue;
          if (meuTipoTime && disp.id_tipo_time !== meuTipoTime) continue;
          if (vistos.has(disp.id_time)) continue;
          vistos.add(disp.id_time);
          const dist = temCoordenadas ? distanciaKm(minhaCidade.latitude, minhaCidade.longitude, disp.cidade?.latitude, disp.cidade?.longitude) : null;
          times.push({ ...disp, _dist: dist });
        }
        // Se sei calcular distância, filtra pelo raio. Times sem coordenada calculável
        // (sem cidade-sede definida) são ocultados, pois não dá para saber se estão no raio.
        let semLocalizacao = 0;
        if (temCoordenadas) {
          semLocalizacao = times.filter(disp => disp._dist == null).length;
          times = times.filter(disp => disp._dist != null && disp._dist <= raioAtual);
          // Destaque primeiro; depois por distância
          times.sort((a, b) => (b.destaque === true) - (a.destaque === true) || a._dist - b._dist);
        } else {
          // Sem coordenadas: ao menos destaque vem primeiro, depois alfabético
          times.sort((a, b) => (b.destaque === true) - (a.destaque === true) || (a.nome || "").localeCompare(b.nome || ""));
        }
        return (
          <Card style={{ padding: "20px 24px", marginTop: 16 }}>
            <div style={{ fontSize: 13, color: C.gold, textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700, marginBottom: 4 }}>
              {tr("jogos.times_disponiveis_titulo")}
            </div>
            <div style={{ fontSize: 13, color: C.dim, marginBottom: 12 }}>
              {tr("jogos.times_disponiveis_desc", { data: fmtData(partida.data) })}
            </div>
            {!temCoordenadas && (
              <div style={{ fontSize: 13, color: C.gold, background: C.gold + "18", border: `1px solid ${C.gold}55`, borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
                {tr("jogos.sem_cidade_sede_aviso")}
              </div>
            )}
            {temCoordenadas && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
                <span style={{ fontSize: 13, color: C.dim }}>{tr("jogos.raio_busca")}</span>
                <input type="number" min="1" step="5" value={raioAtual} aria-label={tr("jogos.raio_aria")} onChange={e => setRaioKm(Number(e.target.value) || 1)}
                  style={{ width: 80, background: C.surf2, border: `1px solid ${C.borderCampo}`, borderRadius: 8, color: C.cream, fontFamily: "inherit", fontSize: 13, padding: "6px 10px" }} />
                <span style={{ fontSize: 13, color: C.dim }}>{tr("jogos.km_a_partir_de", { cidade: minhaCidade.nome })}</span>
              </div>
            )}
            {temCoordenadas && semLocalizacao > 0 && (
              <div style={{ fontSize: 12, color: C.dim, marginBottom: 12, fontStyle: "italic" }}>
                {tr(semLocalizacao === 1 ? "jogos.ocultos_sem_cidade_sing" : "jogos.ocultos_sem_cidade_plur", { n: semLocalizacao })}
              </div>
            )}
            {loadingDisp ? <Spinner /> : times.length === 0 ? (
              <div style={{ color: C.dim, fontSize: 13 }}>{temCoordenadas ? tr("jogos.nenhum_time_raio", { raio: raioAtual }) : tr("jogos.nenhum_time_data")}</div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px,1fr))", gap: 12 }}>
                {times.map(disp => (
                  <div key={disp.id_time} style={{ background: C.surface, borderRadius: 12, padding: "18px 16px", border: `1px solid ${C.border}`, textAlign: "center" }}>
                    {disp.escudo_url
                      ? <img loading="lazy" decoding="async" src={disp.escudo_url} alt={tr("jogos.escudo_de_alt", { nome: disp.nome })} style={{ width: 56, height: 56, borderRadius: "50%", objectFit: "cover", border: `2px solid ${C.gold}`, margin: "0 auto 10px", display: "block" }} />
                      : <div style={{ width: 56, height: 56, borderRadius: "50%", background: C.surf2, border: `2px solid ${C.gold}`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 10px", fontSize: 22 }}>⚽</div>
                    }
                    <div style={{ fontSize: 15, fontWeight: 800, textTransform: "uppercase", marginBottom: 6 }}>{disp.nome}</div>
                    {disp._dist != null && <div style={{ fontSize: 13, color: C.gold, fontWeight: 700, marginBottom: 4 }}>📏 ~{disp._dist} km</div>}
                    {disp.cidade && <div style={{ fontSize: 13, color: C.dim, marginBottom: 3 }}>📍 <span style={{ color: C.cream }}>{disp.cidade.nome}{disp.cidade.estado ? ` — ${disp.cidade.estado}` : ""}</span></div>}
                    {disp.campo && <div style={{ fontSize: 13, color: C.dim, marginBottom: 3 }}>🏟️ <span style={{ color: C.cream }}>{disp.campo.nome}</span></div>}
                    {disp.marca_jogos && <div style={{ fontSize: 13, color: C.dim, marginBottom: 3 }}>📋 <span style={{ color: C.cream }}>{disp.marca_jogos}</span></div>}
                    {disp.telefone && <div style={{ fontSize: 13, color: C.dim, marginBottom: 2 }}>📞 <span style={{ color: C.cream, fontWeight: 700 }}>{disp.telefone}</span></div>}
                    {disp.resp_redes_sociais && <div style={{ fontSize: 13, color: C.dim }}>📱 <span style={{ color: C.cream }}>{disp.resp_redes_sociais}</span></div>}
                    {!disp.telefone && !disp.resp_redes_sociais && <div style={{ fontSize: 12, color: C.dim, fontStyle: "italic" }}>{tr("jogos.sem_contato")}</div>}
                    {!readOnly && (
                      <BotaoContatoAdversario disp={disp} show={show}
                        mensagem={tr("contato.msg_jogo", { meu_time: meuTime?.nome || "", data: fmtData(partida.data) })} />
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        );
      })()}

      {/* Financeiro da Partida */}
      {partida.cancelada !== "S" && (() => {
        const receitas = (movsPartida||[]).filter(m=>m.natureza==="receita").reduce((s,m)=>s+Number(m.valor||0),0);
        const despesas = (movsPartida||[]).filter(m=>m.natureza==="despesa").reduce((s,m)=>s+Number(m.valor||0),0);
        const saldo = receitas - despesas;
        return (
          <Card style={{ padding:"20px 24px", marginTop:16 }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:16, flexWrap:"wrap", gap:8 }}>
              <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700 }}>
                {tr("jogos.fin_partida_titulo")}
              </div>
              {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px" }} onClick={abrirMovP}>{tr("jogos.lancar_receita_despesa")}</Btn>}
            </div>
            {(movsPartida||[]).length === 0 ? (
              <div style={{ color:C.dim, fontSize:13 }}>{tr("jogos.nenhum_lancamento_partida")}</div>
            ) : (
              <>
                <div style={{ display:"flex", flexDirection:"column", gap:6, marginBottom:14 }}>
                  {(movsPartida||[]).map(m => (
                    <div key={m.id_movimento} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"6px 0", borderBottom:`1px solid ${C.border}`, fontSize:13 }}>
                      <span style={{ color:C.cream }}>{nomeTipoMovExibicao(tr, m.tipo_movimento?.descricao)}{m.observacao?<span style={{ color:C.dim }}> — {m.observacao}</span>:""}</span>
                      <span style={{ display:"flex", gap:12, alignItems:"center" }}>
                        <span style={{ color: m.natureza==="receita"?C.win:C.loss, fontWeight:700 }}>{m.natureza==="receita"?"+":"−"} {fmtMoeda(m.valor, idioma)}</span>
                        {!readOnly && <button onClick={()=>removerMovP(m)} aria-label={tr("jogos.remover_lancamento_aria")} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:14 }}>✕</button>}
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

      {/* Link de confirmação + convite (depois do jogo: desce para o fim, sem atrapalhar o lançamento) */}
      {!cancelada && jaAconteceu && (
        <Card style={{ background:C.surf2, display:"flex", flexDirection:"column", gap:14 }}>
          <LinkConfirmacao tipo="partida" idRef={partida.id_partida} idTime={idTime} dataRef={partida.data} show={show} embutido readOnly={readOnly} />
          {!readOnly && <ConvocarPartida partida={partida} time={meuTimeData?.[0]} idTime={idTime} show={show}/>}
        </Card>
      )}

      {/* Craque da Partida — votação da galera (só depois do placar salvo) */}
      {!cancelada && (
        <BlocoCraque tipo="partida" idRef={partida.id_partida} idTime={idTime}
          placarPronto={partida.gols_marcados !== null && partida.gols_marcados !== undefined}
          estado={partida.votacao_craque} idCraque={partida.id_craque}
          time={meuTimeData?.[0]} subtitulo={partida.adversario?.nome ? tr("jogos.subtitulo_vs", { nome: partida.adversario.nome }) : tr("jogos.subtitulo_partida")}
          elegiveis={(participacoes||[]).map(pt => ({ id_jogador: pt.id_jogador, nome: pt.jogador?.nome, apelido: pt.jogador?.apelido, camisa: pt.camisa ?? pt.jogador?.camisa, foto_url: pt.jogador?.foto_url, posicao: nomePosicaoLimpo(pt.posicao?.nome) }))}
          dataRef={partida.data} show={show} readOnly={readOnly}
          onMudou={async () => { try { const r = await api.get(`partida?id_partida=eq.${partida.id_partida}&select=votacao_craque,id_craque&limit=1`); if (r?.[0]) setPartida(u => ({ ...u, ...r[0] })); } catch {} }} />
      )}

      {/* Status especial + substituições */}
      {!readOnly && (
        <Card style={{padding:"16px 20px"}}>
          <div style={{fontSize:13,color:C.gold,textTransform:"uppercase",letterSpacing:"0.1em",fontWeight:700,marginBottom:10}}>{tr("jogos.status_subst_titulo")}</div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:12}}>
            {cancelada ? (
              <Btn variant="secondary" style={{fontSize:12}} onClick={async()=>{ try{ await rpcTransacional("salvar_partida_gols",{p_acao:"cancelar_partida",p_dados:{id_partida:partida.id_partida,cancelada:"N"}}); setPartida(u=>({...u,cancelada:"N"})); show(tr("jogos.cancelamento_desfeito")); }catch(e){ show(tr("jogos.erro_desfazer"),"error"); } }}>{tr("jogos.desfazer_cancelamento")}</Btn>
            ) : (<>
              <Btn variant="secondary" style={{fontSize:12}} onClick={async()=>{ if(!(await confirmar(tr("jogos.wo_confirma"),{textoOk:tr("jogos.registrar_wo")})))return; const obs=`[WO] ${partida.observacoes||""}`.trim(); try{ await rpcTransacional("salvar_partida_gols",{p_acao:"registrar_status",p_dados:{id_partida:partida.id_partida,gols_marcados:3,gols_sofridos:0,observacoes:obs}}); setPartida(u=>({...u,gols_marcados:3,gols_sofridos:0,observacoes:obs})); setPlacar({gols_marcados:3,gols_sofridos:0}); show(tr("jogos.wo_registrado")); }catch(e){ show(tr("jogos.wo_erro"),"error"); } }}>{tr("jogos.wo_btn")}</Btn>
              <Btn variant="secondary" style={{fontSize:12}} onClick={async()=>{ const obs=`[ADIADA] ${partida.observacoes||""}`.trim(); try{ await rpcTransacional("salvar_partida_gols",{p_acao:"registrar_status",p_dados:{id_partida:partida.id_partida,observacoes:obs}}); setPartida(u=>({...u,observacoes:obs})); show(tr("jogos.adiada_msg")); }catch(e){ show(tr("jogos.adiada_erro"),"error"); } }}>{tr("jogos.adiada_btn")}</Btn>
              <Btn variant="secondary" style={{fontSize:12}} onClick={()=>setModalSubst({ sai:"", entra:"", minuto:"", erro:"", salvando:false })}>{tr("jogos.subst_btn")}</Btn>
            </>)}
          </div>
          {partida.observacoes && <div style={{fontSize:13,color:C.dim}}>📝 {partida.observacoes}</div>}
          <div style={{fontSize:12,color:C.dim,marginTop:6}}>{tr("jogos.comissao_nota")}</div>
        </Card>
      )}
      {!cancelada && !readOnly && (
        <div style={{ display:"flex", justifyContent:"flex-end", marginTop:8, paddingTop:16, borderTop:`1px solid ${C.border}` }}>
          <Btn variant="danger" style={{ fontSize: 12, padding: "8px 16px" }} onClick={cancelarPartida}>{tr("jogos.cancelar_partida_btn")}</Btn>
        </div>
      )}

      {/* Modais */}
      {!readOnly && modalSubst && (
        <Modal title={tr("jogos.subst_modal_titulo")} onClose={() => setModalSubst(null)} size="sm" bloqueado={!!modalSubst.salvando}>
          <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
            <Select label={tr("jogos.quem_saiu")} value={modalSubst.sai} onChange={e=>setModalSubst(m=>({...m, sai:e.target.value, erro:""}))}>
              <option value="">{tr("comum.selecione")}</option>
              {(participacoes||[]).map(pt => <option key={pt.id_participacao} value={pt.jogador?.apelido || pt.jogador?.nome || ""}>{pt.jogador?.apelido || pt.jogador?.nome}</option>)}
            </Select>
            <Input label={tr("jogos.quem_saiu_fora_lista")} value={modalSubst.sai} onChange={e=>setModalSubst(m=>({...m, sai:e.target.value, erro:""}))} placeholder={tr("jogos.nome_quem_saiu_ph")}/>
            <Select label={tr("jogos.quem_entrou")} value={modalSubst.entra} onChange={e=>setModalSubst(m=>({...m, entra:e.target.value, erro:""}))}>
              <option value="">{tr("comum.selecione")}</option>
              {(jogadores||[]).map(j => <option key={j.id_jogador} value={j.apelido || j.nome}>{j.apelido || j.nome}</option>)}
            </Select>
            <Input label={tr("jogos.quem_entrou_fora_lista")} value={modalSubst.entra} onChange={e=>setModalSubst(m=>({...m, entra:e.target.value, erro:""}))} placeholder={tr("jogos.nome_quem_entrou_ph")}/>
            <Input label={tr("jogos.minuto_opcional")} type="number" min="0" value={modalSubst.minuto} onChange={e=>setModalSubst(m=>({...m, minuto:e.target.value}))}/>
            {modalSubst.erro && <div role="alert" style={{fontSize:13,color:C.loss,background:C.loss+"18",border:`1px solid ${C.loss}55`,borderRadius:8,padding:"8px 10px"}}>❌ {modalSubst.erro}</div>}
            <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
              <Btn variant="secondary" disabled={!!modalSubst.salvando} onClick={()=>setModalSubst(null)}>{tr("comum.cancelar")}</Btn>
              <Btn disabled={modalSubst.salvando} onClick={async()=>{
                const sai=modalSubst.sai.trim(), entra=modalSubst.entra.trim(), min=modalSubst.minuto.trim();
                if(!sai || !entra){ setModalSubst(m=>({...m, erro:tr("jogos.subst_informe")})); return; }
                if(sai.toLowerCase()===entra.toLowerCase()){ setModalSubst(m=>({...m, erro:tr("jogos.subst_mesma_pessoa")})); return; }
                const linha=tr("jogos.subst_linha", { min: min ? ` ${min}'` : "", sai, entra });
                const obs=[partida.observacoes,linha].filter(Boolean).join(" ");
                setModalSubst(m=>({...m, salvando:true, erro:""}));
                try{
                  await rpcTransacional("salvar_partida_gols",{p_acao:"registrar_status",p_dados:{id_partida:partida.id_partida,observacoes:obs}});
                  setPartida(u=>({...u,observacoes:obs})); setModalSubst(null); show(tr("jogos.subst_registrada"));
                }catch(e){ setModalSubst(m=>({...m, salvando:false, erro:tr("jogos.subst_erro_registrar", { msg: e.message })})); show(tr("jogos.subst_erro"),"error"); }
              }}>{modalSubst.salvando ? tr("comum.registrando") : tr("comum.registrar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {!readOnly && editDados && (
        <Modal title={tr("jogos.editar_dados_titulo")} onClose={() => setEditDados(null)}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={tr("comum.data")} type="date" value={editDados.data} onChange={e=>setEditDados(d=>({...d, data:e.target.value}))}/>
              <Input label={tr("comum.horario")} type="time" value={editDados.hora} onChange={e=>setEditDados(d=>({...d, hora:e.target.value}))}/>
            </div>
            <Select label={tr("comum.campo")} value={editDados.id_campo} onChange={e=>{ const c=(camposFicha||[]).find(x=>String(x.id_campo)===String(e.target.value)); setEditDados(d=>({...d, id_campo:e.target.value, link_local: c?.link_local || ""})); }}>
              <option value="">{tr("jogos.sem_campo_definido")}</option>
              {(camposFicha||[]).map(c=><option key={c.id_campo} value={c.id_campo}>{c.nome}</option>)}
            </Select>
            <Input label={tr("comum.link_local_opcional")} placeholder="https://maps.google.com/..." value={editDados.link_local} onChange={e=>setEditDados(d=>({...d, link_local:e.target.value}))}/>
            <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
              <Btn variant="secondary" onClick={()=>setEditDados(null)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvarDadosPartida}>{tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {!readOnly && modalAdv && (
        <Modal title={partida.id_adversario || p0.id_adversario ? tr("jogos.trocar_remover_adv_titulo") : tr("jogos.definir_adv_titulo")} onClose={() => setModalAdv(false)} bloqueado={savingAdv}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Select label={tr("comum.adversario")} value={advSel} onChange={e => setAdvSel(e.target.value)}>
              <option value="">{tr("jogos.procurando_adv_opcao")}</option>
              {(advsFicha || []).map(a => <option key={a.id_adversario} value={a.id_adversario}>{a.nome}</option>)}
            </Select>
            <div style={{ fontSize: 13, color: C.dim }}>{tr("jogos.adv_modal_dica")}</div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Btn variant="secondary" disabled={savingAdv} onClick={() => setModalAdv(false)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={definirAdversario} disabled={savingAdv}>{savingAdv ? tr("comum.salvando") : tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {!readOnly && modalMovP && (
        <Modal title={tr("jogos.lancar_mov_partida_titulo")} onClose={() => setModalMovP(false)} bloqueado={savingMovP}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Select label={tr("jogos.tipo_receita_despesa_label")} value={formMovP.id_tipo_movimento} onChange={e=>setFormMovP(f=>({...f,id_tipo_movimento:e.target.value}))}>
              <option value="">{tr("comum.selecione")}</option>
              <optgroup label={tr("comum.receitas")}>
                {(tiposMovP||[]).filter(tp=>tp.natureza==="receita").map(tp=><option key={tp.id_tipo_movimento} value={tp.id_tipo_movimento}>{nomeTipoMovExibicao(tr, tp.descricao)}</option>)}
              </optgroup>
              <optgroup label={tr("comum.despesas")}>
                {(tiposMovP||[]).filter(tp=>tp.natureza==="despesa").map(tp=><option key={tp.id_tipo_movimento} value={tp.id_tipo_movimento}>{nomeTipoMovExibicao(tr, tp.descricao)}</option>)}
              </optgroup>
            </Select>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={tr("comum.valor_rs")} type="number" min="0" step="0.01" value={formMovP.valor||""} onChange={e=>setFormMovP(f=>({...f,valor:e.target.value}))}/>
              <Input label={tr("comum.data")} type="date" value={formMovP.data_movimento||""} onChange={e=>setFormMovP(f=>({...f,data_movimento:e.target.value}))}/>
            </div>
            <Input label={tr("comum.observacao")} value={formMovP.observacao||""} onChange={e=>setFormMovP(f=>({...f,observacao:e.target.value}))}/>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
              <Btn variant="secondary" disabled={savingMovP} onClick={()=>setModalMovP(false)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvarMovP} disabled={savingMovP}>{savingMovP?tr("comum.salvando"):tr("comum.adicionar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
      {!readOnly && modalEscalacao && (
        <Modal title={tr("jogos.add_jogador_titulo")} onClose={() => setModalEscalacao(false)}>
          <FormEscalacao
            partida={partida}
            jogadores={jogadores || []}
            posicoes={posicoes || []}
            participacoes={participacoes || []}
            meuTime={meuTime ? { ...meuTime, numero_titulares: limiteTitularesFicha } : meuTime}
            idTime={idTime}
            onSalvo={() => { setModalEscalacao(false); reloadPart(); show(tr("jogos.jogador_adicionado")); }}
            show={show}
            readOnly={readOnly}
          />
        </Modal>
      )}
      {!readOnly && modalGol && (
        <Modal title={tr("jogos.registrar_gol_titulo")} onClose={() => setModalGol(false)}>
          <FormGol
            partida={partida}
            participacoes={participacoes || []}
            meuTime={meuTime}
            onSalvo={() => { setModalGol(false); reloadGols(); show(tr("jogos.gol_registrado")); }}
            show={show}
            readOnly={readOnly}
          />
        </Modal>
      )}
    </div>
  );
}

// ── Células editáveis da escalação ────────────────────────────
export function ToggleCell({ pa, field, reload, show, readOnly = false, exclusivo = false, limiteTitulares=null, titularesAtuais=0, idTime=null }) {
  const { t: tr } = useIdioma();
  const [val, setVal]     = useState(pa[field]);
  const [saving, setSaving] = useState(false);
  // sem isso, um toggle "exclusivo" (capitão) não refletiria nas OUTRAS linhas
  // quando o reload trouxer o valor "N" atualizado — cada célula guarda seu
  // próprio estado local e não resincroniza sozinha com a prop.
  useEffect(() => { setVal(pa[field]); }, [pa[field]]);
  async function toggle() {
    if (saving || readOnly) return; // v1.131 (telas M7)
    setSaving(true);
    const novo = val === "S" ? "N" : "S";
    try {
      if (field === "titular" && novo === "S") {
        // Limite do time/modalidade + contagem FRESCA no banco: a lista da
        // tela não recarregava entre toggles e o 12º titular passava.
        const limite = await resolverLimiteTitulares(idTime, limiteTitulares);
        if (limite) {
          let atuais = titularesAtuais;
          try { atuais = await contarTitularesBanco(pa.id_partida, pa.id_participacao); } catch (e) { /* usa a contagem da tela */ }
          if (atuais >= limite) {
            show(tr("jogos.titulares_completo_toggle", { limite, atuais }), "error");
            setSaving(false); reload && reload(); return;
          }
        }
      }
      // campo exclusivo (capitão): desmarcar os outros + marcar este numa transação
      if (exclusivo && pa.id_partida) {
        await rpcTransacional("salvar_partida_gols", { p_acao: "capitao_exclusivo", p_dados: { id_partida: pa.id_partida, id_participacao: pa.id_participacao, novo } });
      } else {
        await api.patch(`participacao?id_participacao=eq.${pa.id_participacao}`, { [field]: novo });
      }
      setVal(novo);
      reload && reload(); // contagem de titulares/capitão da tela precisa refletir já
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }
  return (
    <button className="ndc-toggle-denso" onClick={toggle} aria-disabled={saving || readOnly || undefined} aria-busy={saving || undefined} aria-pressed={val === "S"} aria-label={field === "titular" ? tr("jogos.col_titular") : tr("jogos.col_capitao")} style={{ background: val === "S" ? C.win + "33" : C.surf2, border: `1px solid ${val === "S" ? C.win : C.border}`, borderRadius: 6, padding: "3px 10px", color: val === "S" ? C.win : C.dim, fontFamily: "inherit", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
      {val === "S" ? tr("comum.sim") : tr("comum.nao")}
    </button>
  );
}
export function NumCell({ pa, field, reload, show, readOnly = false }) {
  const { t: tr } = useIdioma();
  const [val, setVal]     = useState(pa[field] || 0);
  const [saving, setSaving] = useState(false);
  // Sem isto, o vermelho gravado pelo 2º amarelo só aparecia ao reabrir a
  // ficha: o reload traz pa.cartao_vermelho novo, mas a célula guardava o
  // estado local inicial (mesmo motivo do useEffect no ToggleCell).
  useEffect(() => { setVal(pa[field] || 0); }, [pa[field]]);
  async function change(novo) {
    if (novo < 0 || saving || readOnly) return; // v1.131 (telas M7)
    setSaving(true);
    try {
      const extra = field==="cartao_amarelo"&&novo>=2 ? {cartao_vermelho: Math.max(1,pa.cartao_vermelho||0)} : {};
      await api.patch(`participacao?id_participacao=eq.${pa.id_participacao}`, { [field]: novo, ...extra });
      setVal(novo); if(extra.cartao_vermelho) { show(tr("jogos.segundo_amarelo")); reload&&reload(); }
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
      <button onClick={() => change(val - 1)} aria-disabled={val <= 0 || saving || readOnly || undefined} aria-busy={saving || undefined} aria-label={tr("jogos.diminuir_aria")} style={{ background: C.surf2, border: `1px solid ${C.borderCampo}`, borderRadius: 4, width: 22, height: 22, color: C.dim, cursor: "pointer", fontFamily: "inherit", fontWeight: 700 }}>−</button>
      <span style={{ minWidth: 16, textAlign: "center", fontWeight: 700, color: val > 0 ? C.cream : C.dim }}>{val}</span>
      <button onClick={() => change(val + 1)} aria-disabled={saving || readOnly || undefined} aria-busy={saving || undefined} aria-label={tr("jogos.aumentar_aria")} style={{ background: C.surf2, border: `1px solid ${C.borderCampo}`, borderRadius: 4, width: 22, height: 22, color: C.dim, cursor: "pointer", fontFamily: "inherit", fontWeight: 700 }}>+</button>
    </div>
  );
}

// ── FORM ESCALAÇÃO ────────────────────────────────────────────
// Célula editável de camisa (input inline)
// v1.131 (auditoria v1.129 telas M3): padrao do CampoInline -- botao
// real (nao span role=button), aria-label com jogador e valor atual
// (20 linhas nao anunciam 20 botoes iguais), Escape cancela sem
// salvar (blur seguinte nao confirma), foco VOLTA pro botao ao
// fechar (antes caia no body e o teclado recomecava do topo) e alvo
// com altura minima tambem no desktop.
export function CamisaCell({ pa, reload, show, readOnly }) {
  const { t: tr } = useIdioma();
  const [val, setVal] = useState(pa.camisa || "");
  const [editando, setEditando] = useState(false);
  const devolverFoco = useRef(false);
  const ignorarBlur = useRef(false);
  const salvandoRef = useRef(false);
  useEffect(() => { if (!editando) setVal(pa.camisa || ""); }, [pa.camisa, editando]);
  const nome = pa.jogador?.apelido || pa.jogador?.nome || "";
  function fechar() { devolverFoco.current = true; setEditando(false); }
  async function salvar() {
    if (ignorarBlur.current) { ignorarBlur.current = false; return; }
    if (salvandoRef.current) return;
    salvandoRef.current = true;
    fechar();
    const nova = camisaNormalizada(val);
    try {
      if (nova === camisaNormalizada(pa.camisa)) { setVal(pa.camisa || ""); return; }
      // REGRA 2 (edição inline): mesma trava do adicionar — camisa vazia não
      // bloqueia; repetida volta para o valor antigo com mensagem clara.
      const dono = await camisaEmUsoBanco(pa.id_partida, nova, pa.id_participacao);
      if (dono) { show(mensagemCamisaDuplicada(nova, dono, tr), "error"); setVal(pa.camisa || ""); reload && reload(); return; }
      exigirLinhas(await api.patch(`participacao?id_participacao=eq.${pa.id_participacao}`, { camisa: nova }), tr("jogos.camisa_erro_trocar"));
      reload();
    } catch (e) { show(tr("jogos.camisa_erro_conferir", { msg: e.message }), "error"); setVal(pa.camisa || ""); reload && reload(); }
    finally { salvandoRef.current = false; }
  }
  function cancelar() {
    ignorarBlur.current = true;
    setVal(pa.camisa || "");
    fechar();
  }
  if (readOnly) return <span style={{ fontWeight:800, color:C.gold }}>{pa.camisa}</span>;
  return editando
    ? <input autoFocus value={val} aria-label={tr("jogos.camisa_editar_aria", { nome, valor: pa.camisa || "—" })} onChange={e => setVal(e.target.value)} onBlur={salvar}
        onKeyDown={e => {
          if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelar(); }
        }}
        style={{ width:42, background:C.bg, border:`1px solid ${C.gold}`, borderRadius:4, color:C.cream, fontSize:13, padding:"4px 6px", fontFamily:"inherit", textAlign:"center" }} />
    : <button type="button" ref={el => { if (el && devolverFoco.current) { devolverFoco.current = false; el.focus(); } }}
        onClick={() => setEditando(true)}
        aria-label={tr("jogos.camisa_editar_aria", { nome, valor: pa.camisa || "—" })}
        style={{ fontWeight:800, color:C.gold, cursor:"pointer", background:"none", border:"none", borderBottom:`1px dotted ${C.gold}66`, fontFamily:"inherit", fontSize:"inherit", minHeight:32, minWidth:32, padding:"4px 6px" }}>{pa.camisa || "—"}</button>;
}
// REGRA 3: posição padrão do cadastro, editável inline (select)
// v1.131 (telas M3): mesmo padrao da CamisaCell acima.
export function PosicaoCell({ pa, posicoes, reload, show, readOnly }) {
  const { t: tr } = useIdioma();
  const [editando, setEditando] = useState(false);
  const devolverFoco = useRef(false);
  const nome = pa.jogador?.apelido || pa.jogador?.nome || "";
  const atual = nomePosicaoExibicao(tr, pa.posicao?.nome) || "—";
  function fechar() { devolverFoco.current = true; setEditando(false); }
  async function muda(novo) {
    fechar();
    try { await api.patch(`participacao?id_participacao=eq.${pa.id_participacao}`, { id_posicao: novo ? Number(novo) : null }); reload(); }
    catch (e) { show(e.message, "error"); }
  }
  if (readOnly) return <span style={{ color:C.dim, fontSize:13 }}>{nomePosicaoExibicao(tr, pa.posicao?.nome)}</span>;
  const selecionaveis = posicoesSelecionaveis(posicoes);
  const idsComFilhas = new Set(selecionaveis.filter(p => p.id_posicao_pai).map(p => p.id_posicao_pai));
  const opcoes = selecionaveis.filter(p => p.id_posicao_pai || !idsComFilhas.has(p.id_posicao));
  return editando
    ? <select autoFocus defaultValue={pa.id_posicao || ""} aria-label={tr("jogos.posicao_selecionar_aria", { nome })} onChange={e => muda(e.target.value)} onBlur={fechar}
        onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fechar(); } }}
        style={{ background:C.bg, border:`1px solid ${C.gold}`, borderRadius:4, color:C.cream, fontSize:13, padding:"4px 6px", fontFamily:"inherit" }}>
        <option value="">—</option>
        {opcoes.map(p => <option key={p.id_posicao} value={p.id_posicao}>{nomePosicaoExibicao(tr, p.nome)}</option>)}
      </select>
    : <button type="button" ref={el => { if (el && devolverFoco.current) { devolverFoco.current = false; el.focus(); } }}
        onClick={() => setEditando(true)}
        aria-label={tr("jogos.posicao_editar_aria", { nome, valor: atual })}
        style={{ color:C.dim, fontSize:13, cursor:"pointer", background:"none", border:"none", borderBottom:`1px dotted ${C.dim}66`, fontFamily:"inherit", minHeight:32, padding:"4px 6px", textAlign:"left" }}>{atual}</button>;
}

export function FormEscalacao({ partida, jogadores, posicoes, participacoes, meuTime, onSalvo, show, readOnly = false, idTime = null }) {
  const { t: tr } = useIdioma();
  const jaEscalados = new Set((participacoes).map(p => p.id_jogador));
  const disponiveis = jogadores.filter(j => !jaEscalados.has(j.id_jogador));

  const numeroTitulares = limiteTitularesValido(meuTime?.numero_titulares);
  const titularesAtuais = (participacoes || []).filter(p => p.titular === "S" && p.id_jogador > 0).length;
  const escalacaoCompleta = !!(numeroTitulares && titularesAtuais >= numeroTitulares);

  const [form, setForm] = useState({ id_jogador: "", camisa: "", id_posicao: "", titular: escalacaoCompleta ? "N" : "S", capitao: "N" });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Traz confirmados "Vou" (jogadores cadastrados) como reservas. Convidados ignorados.
  // Entram como reserva (titular "N") para não estourar o limite de titulares; o admin promove.
  async function trazerConfirmados() {
    setSaving(true);
    try {
      const links = await api.get(`link_confirmacao?tipo=eq.partida&id_ref=eq.${partida.id_partida}&select=id_link&limit=1`);
      if (!links?.[0]) { show(tr("jogos.sem_link_partida"), "error"); setSaving(false); return; }
      const confs = await api.get(`confirmacao_presenca?id_link=eq.${links[0].id_link}&status=eq.vou&id_jogador=not.is.null&select=id_jogador`);
      let escaladosAgora = jaEscalados;
      // REGRA 2 (trazer confirmados em lote): camisas já usadas na partida,
      // conferidas frescas no banco; o lote também não duplica entre si.
      const camisasUsadas = new Set((participacoes||[]).map(x => camisaNormalizada(x.camisa)).filter(Boolean));
      try {
        const atuais = await api.get(`participacao?id_partida=eq.${partida.id_partida}&id_jogador=gt.0&select=id_jogador,camisa`);
        escaladosAgora = new Set((atuais||[]).map(x => x.id_jogador));
        camisasUsadas.clear();
        (atuais||[]).forEach(x => { const c = camisaNormalizada(x.camisa); if (c) camisasUsadas.add(c); });
      } catch (e) { /* usa a lista da tela */ }
      const aAdicionar = (confs||[]).filter(c => !escaladosAgora.has(c.id_jogador));
      const convidados = await api.get(`confirmacao_presenca?id_link=eq.${links[0].id_link}&status=eq.vou&id_jogador=is.null&select=id_confirmacao`);
      if (aAdicionar.length === 0) {
        show((convidados||[]).length > 0 ? tr("jogos.confirmados_ja_escalados_convidados", { n: convidados.length }) : tr("jogos.nenhum_confirmado_novo"));
        setSaving(false); return;
      }
      const semCamisa = [];
      const _atribuicoes = aAdicionar.map(c => {
        const jog = jogadores.find(j => j.id_jogador === c.id_jogador);
        let camisa = camisaNormalizada(jog?.camisa);
        if (camisa && camisasUsadas.has(camisa)) {
          semCamisa.push(tr("jogos.sem_camisa_item", { nome: jog?.apelido || jog?.nome || tr("comum.jogador"), camisa }));
          camisa = null;
        } else if (camisa) camisasUsadas.add(camisa);
        return { id_jogador: c.id_jogador, camisa, id_posicao: jog?.id_posicao || null };
      });
      await rpcTransacional("salvar_partida_gols", { p_acao: "trazer_confirmados", p_dados: { id_partida: partida.id_partida, atribuicoes: _atribuicoes } });
      const aviso = (convidados||[]).length > 0 ? tr("jogos.convidados_ignorados_sufixo", { n: convidados.length }) : "";
      const avisoCamisa = semCamisa.length ? tr("jogos.sem_camisa_aviso", { lista: semCamisa.join(", ") }) : "";
      show(tr(aAdicionar.length === 1 ? "jogos.confirmados_add_sing" : "jogos.confirmados_add_plur", { n: aAdicionar.length }) + aviso + avisoCamisa, semCamisa.length ? "error" : undefined);
      onSalvo();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  // REGRA 2/3: camisa e posição vêm do cadastro do jogador (editáveis aqui).
  useEffect(() => {
    if (form.id_jogador) {
      const j = jogadores.find(j => j.id_jogador === Number(form.id_jogador));
      if (j) setForm(f => ({ ...f, camisa: j.camisa || "", id_posicao: j.id_posicao ? String(j.id_posicao) : "" }));
    }
  }, [form.id_jogador]);

  async function salvar() {
    if (!form.id_jogador) { show(tr("jogos.selecione_jogador"), "error"); return; }

    // REGRA 12: não escalar em partida cancelada
    if (partida.cancelada === "S") { show(tr("jogos.partida_cancelada_sem_jogadores"), "error"); return; }

    // REGRA 2: camisa não pode repetir na mesma partida (vazia não bloqueia)
    const camisaNova = camisaNormalizada(form.camisa);
    if (camisaNova) {
      const donoTela = (participacoes || []).find(p => p.id_jogador > 0 && camisaNormalizada(p.camisa) === camisaNova);
      if (donoTela) { show(mensagemCamisaDuplicada(camisaNova, donoTela, tr), "error"); return; }
    }

    setSaving(true);
    try {
      if (camisaNova) {
        const dono = await camisaEmUsoBanco(partida.id_partida, camisaNova, null);
        if (dono) { show(mensagemCamisaDuplicada(camisaNova, dono, tr), "error"); setSaving(false); return; }
      }
      // REGRA 9: número de titulares do time/modalidade, contagem fresca no banco
      if (form.titular === "S") {
        const limite = await resolverLimiteTitulares(idTime, numeroTitulares);
        if (limite) {
          let atuais = titularesAtuais;
          try { atuais = await contarTitularesBanco(partida.id_partida, null); } catch (e) { /* usa a contagem da tela */ }
          if (atuais >= limite) {
            show(tr("jogos.titulares_completo_add", { limite, atuais }), "error");
            setSaving(false); return;
          }
        }
      }
      await api.post("participacao", {
        id_partida: partida.id_partida,
        id_jogador: Number(form.id_jogador),
        camisa: camisaNova,
        id_posicao: form.id_posicao ? Number(form.id_posicao) : null,
        titular: form.titular,
        capitao: form.capitao,
        cartao_amarelo: 0, cartao_vermelho: 0, gols_contra: 0,
      });
      onSalvo();
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {numeroTitulares && (
        <div style={{ fontSize: 13, color: escalacaoCompleta ? C.gold : C.dim, background: C.surf2, borderRadius: 8, padding: "8px 12px" }}>
          {tr("jogos.titulares_contador", { atuais: titularesAtuais, limite: numeroTitulares })}{escalacaoCompleta ? tr("jogos.titulares_completa_nota") : ""}
        </div>
      )}
      <Select label={tr("jogos.jogador_obrigatorio_label")} disabled={readOnly} value={form.id_jogador} onChange={e => set("id_jogador", e.target.value)}>
        <option value="">{tr("comum.selecione")}</option>
        {disponiveis.map(j => <option key={j.id_jogador} value={j.id_jogador}>#{j.camisa} — {j.apelido || j.nome}</option>)}
      </Select>
      <div className="form-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Input label={tr("jogos.camisa_label")} disabled={readOnly} value={form.camisa} onChange={e => set("camisa", e.target.value)} />
        <Select label={tr("jogos.col_posicao")} disabled={readOnly} value={form.id_posicao} onChange={e => set("id_posicao", e.target.value)}>
          <option value="">{tr("comum.selecione")}</option>
          {(() => {
            // IDs que são grupos-pai (têm filhas) — esses não são selecionáveis, só organizam.
            const selecionaveis = posicoesSelecionaveis(posicoes);
            const idsComFilhas = new Set(selecionaveis.filter(p => p.id_posicao_pai).map(p => p.id_posicao_pai));
            // Selecionáveis: posições planas (sem pai e sem filhas) + posições filhas.
            return selecionaveis
              .filter(p => p.id_posicao_pai || !idsComFilhas.has(p.id_posicao))
              .map(p => <option key={p.id_posicao} value={p.id_posicao}>{nomePosicaoExibicao(tr, p.nome)}</option>);
          })()}
        </Select>
      </div>
      <div className="form-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Select label={tr("jogos.col_titular")} disabled={readOnly} value={form.titular} onChange={e => set("titular", e.target.value)}>
          <option value="S" disabled={escalacaoCompleta}>{escalacaoCompleta ? tr("jogos.sim_completo") : tr("comum.sim")}</option><option value="N">{tr("comum.nao")}</option>
        </Select>
        <Select label={tr("jogos.col_capitao")} disabled={readOnly} value={form.capitao} onChange={e => set("capitao", e.target.value)}>
          <option value="N">{tr("comum.nao")}</option><option value="S">{tr("comum.sim")}</option>
        </Select>
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
        <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? tr("comum.salvando") : readOnly ? tr("comum.somente_leitura") : tr("comum.adicionar")}</Btn>
        {!readOnly && <Btn variant="secondary" onClick={trazerConfirmados} disabled={saving}>{tr("comum.trazer_confirmados")}</Btn>}
      </div>
    </div>
  );
}

// ── FORM GOL ──────────────────────────────────────────────────
export function FormGol({ partida, participacoes, meuTime, onSalvo, show, readOnly = false }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [form, setForm] = useState({ id_participacao: "", periodo: "1", minuto: "", penalti: "N", gol_contra: "N", id_assistente: "" });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // Parâmetros do time (com defaults seguros caso não definidos)
  const qtdPeriodos   = meuTime?.quantidade_periodos || 2;
  const minPorPeriodo = meuTime?.minutos_padrao_periodo || 45;
  const permiteAcres  = (meuTime?.permite_acrescimos || "N") === "S";

  async function salvar() {
    const ehAdversario = form.id_participacao === "ADVERSARIO";
    if ((!form.id_participacao) || !form.minuto) { show(tr("jogos.selecione_autor_minuto"), "error"); return; }

    // REGRA 12: não registrar em partida cancelada
    if (partida.cancelada === "S") { show(tr("jogos.partida_cancelada_sem_gols"), "error"); return; }

    const periodo = Number(form.periodo);
    const minuto  = Number(form.minuto);

    // REGRA 6: período não pode passar do número de períodos do time
    if (periodo > qtdPeriodos) {
      show(tr("jogos.periodo_invalido_qtd", { qtd: qtdPeriodos, periodo }), "error"); return;
    }
    if (periodo < 1) { show(tr("jogos.periodo_invalido"), "error"); return; }

    // REGRA 4: acréscimos — gol após o tempo padrão do período
    if (minuto > minPorPeriodo) {
      if (!permiteAcres) {
        show(tr("jogos.sem_acrescimos", { min: minPorPeriodo }), "error"); return;
      } else {
        if (!(await confirmar(tr("jogos.acrescimo_confirma", { minuto, min: minPorPeriodo }), { textoOk:tr("comum.registrar") }))) return;
      }
    }

    setSaving(true);
    try {
      // v1.76: jogador 0 (se adversário) + gol na mesma transação
      await rpcTransacional("salvar_partida_gols", { p_acao: "registrar_gol", p_dados: {
        id_partida: partida.id_partida, adversario: ehAdversario,
        id_participacao: ehAdversario ? null : Number(form.id_participacao),
        periodo, minuto, penalti: form.penalti, gol_contra: form.gol_contra,
        id_assistente: (!ehAdversario && form.gol_contra !== "S" && form.id_assistente) ? Number(form.id_assistente) : null,
      }});
      onSalvo();
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  const ehAdversario = form.id_participacao === "ADVERSARIO";

  // A assistência só pode ser de quem ESTÁ ESCALADO nesta partida (mesmo critério
  // do autor do gol) e nunca do próprio autor — ninguém assiste o próprio gol.
  const idJogadorAutor = participacoes.find(pa => String(pa.id_participacao) === String(form.id_participacao))?.id_jogador;
  const assistentesElegiveis = participacoes.filter(pa => !idJogadorAutor || pa.id_jogador !== idJogadorAutor);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {dialogo}
      <Select label={tr("jogos.quem_fez_gol_label")} disabled={readOnly} value={form.id_participacao}
        onChange={e => {
          const v = e.target.value;
          // se o novo autor era o assistente escolhido, limpa a assistência
          const novoAutor = participacoes.find(pa => String(pa.id_participacao) === String(v))?.id_jogador;
          setForm(f => ({ ...f, id_participacao: v,
            id_assistente: (novoAutor && String(f.id_assistente) === String(novoAutor)) ? "" : f.id_assistente }));
        }}>
        <option value="">{tr("comum.selecione")}</option>
        {participacoes.map(pa => <option key={pa.id_participacao} value={pa.id_participacao}>#{pa.camisa} — {pa.jogador?.apelido || pa.jogador?.nome}</option>)}
        <option value="ADVERSARIO">{tr("jogos.gol_contra_adv_opcao")}</option>
      </Select>
      {ehAdversario && (
        <div style={{ fontSize: 13, color: C.dim, background: C.surf2, borderRadius: 8, padding: "8px 12px" }}>
          {tr("jogos.gol_adv_nota")}
        </div>
      )}
      <div className="form-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Select label={tr("jogos.periodo_label")} disabled={readOnly} value={form.periodo} onChange={e => set("periodo", e.target.value)}>
          {Array.from({ length: qtdPeriodos }, (_, i) => i + 1).map(n => <option key={n} value={n}>{tr("jogos.periodo_n", { n })}</option>)}
        </Select>
        <Input label={tr("jogos.minuto_padrao_label", { min: minPorPeriodo })} type="number" min="1" disabled={readOnly} value={form.minuto} onChange={e => set("minuto", e.target.value)} />
      </div>
      {!ehAdversario && (
        <div className="form-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {form.gol_contra !== "S" && (
            <Select label={tr("jogos.penalti_label")} disabled={readOnly} value={form.penalti} onChange={e => set("penalti", e.target.value)}>
              <option value="N">{tr("comum.nao")}</option><option value="S">{tr("comum.sim")}</option>
            </Select>
          )}
          <Select label={tr("jogos.gol_contra_label")} disabled={readOnly} value={form.gol_contra}
            onChange={e => {
              const v = e.target.value;
              // gol contra não é pênalti nem tem assistência: limpa os dois
              setForm(f => ({ ...f, gol_contra: v, penalti: v === "S" ? "N" : f.penalti, id_assistente: v === "S" ? "" : f.id_assistente }));
            }}>
            <option value="N">{tr("comum.nao")}</option><option value="S">{tr("comum.sim")}</option>
          </Select>
        </div>
      )}
      {!ehAdversario && form.gol_contra !== "S" && (
        <Select label={tr("jogos.assistencia_opcional_label")} disabled={readOnly} value={form.id_assistente} onChange={e => set("id_assistente", e.target.value)}>
          <option value="">{tr("jogos.sem_assistencia")}</option>
          {assistentesElegiveis.map(pa => <option key={pa.id_participacao} value={pa.id_jogador}>#{pa.camisa} — {pa.jogador?.apelido || pa.jogador?.nome}</option>)}
        </Select>
      )}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
        <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? tr("comum.salvando") : readOnly ? tr("comum.somente_leitura") : tr("jogos.registrar_gol_titulo")}</Btn>
      </div>
    </div>
  );
}

// ── APP ADMIN ─────────────────────────────────────────────────
export function LinkConfirmacao({ tipo, idRef, idTime, dataRef, show, embutido, readOnly }) {
  const { t: tr, idioma } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  // Busca TODOS os links deste item (pode haver duplicado antigo): o vigente é
  // o mais recente, mas as respostas de qualquer um deles contam na lista.
  // Somente leitura (demo): resumo sem token via RPC. v1.118: o banco
  // guarda só o hash -- ninguém lê o token de volta, nem quem edita.
  // A tela mostra o link só ao criar/rotacionar nesta sessão.
  const { data: resumoRO, error: erroResumoRO, loading: carregandoResumoRO, reload: reloadRO } = useQuery(
    () => (readOnly && tipo && idRef) ? api.post("rpc/link_confirmacao_resumo", { p_tipo: tipo, p_id_ref: idRef }) : Promise.resolve(null),
    [readOnly, tipo, idRef]
  );
  const { data: linksEdit, reload: reloadEdit } = useQuery(
    () => (!readOnly && tipo && idRef) ? api.get(`link_confirmacao?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=id_link,tipo,id_ref,id_time,expira_em,criado_em&order=id_link.desc`) : Promise.resolve([]),
    [readOnly, tipo, idRef]
  );
  // v1.81.3: falha/sem permissão no resumo NUNCA vira "nenhum link" (vazio mascarado)
  const erroResumo = readOnly ? (erroResumoRO || (resumoRO?.erro ? tr("comum.erro_leitura") : null)) : null;
  const links = readOnly ? (resumoRO?.links || []) : linksEdit;
  const reload = readOnly ? reloadRO : reloadEdit;
  const [gerando, setGerando] = useState(false);
  const [revogando, setRevogando] = useState(false);
  const [tokenSessao, setTokenSessao] = useState(null); // v1.118: só nesta sessão
  const link = links?.[0];
  const idsLinks = (links || []).map(l => l.id_link).filter(Boolean);
  const urlBase = (typeof window !== "undefined") ? `${window.location.origin}/confirmar?t=` : "/confirmar?t=";

  async function gerar() {
    setGerando(true);
    try {
      const token = gerarTokenSeguro();
      const expira = expiracaoLinkConfirmacao(dataRef); // fim do dia do item (regra da confirmação)
      exigirLinhas(await api.post("link_confirmacao?select=id_link", { token_hash: await hashTokenLink(token), tipo, id_ref: idRef, id_time: idTime, expira_em: expira }), tr("link.erro_criar"));
      setTokenSessao(token);
      show(tr("link.gerado")); reload();
    } catch (e) { show(tr("link.erro_gerar", { erro: e.message }), "error"); } finally { setGerando(false); }
  }
  function copiar() {
    const url = urlBase + tokenSessao;
    if (navigator?.clipboard) navigator.clipboard.writeText(url).then(() => show(tr("link.copiado"))).catch(() => show(tr("link.erro_copiar"),"error"));
    else show(tr("link.copie_manual"),"error");
  }
  async function revogar() {
    if (!(await confirmar(tr("link.revogar_confirmar"), { perigoso:true, textoOk:tr("link.revogar_btn") }))) return;
    setRevogando(true);
    try {
      const novo = gerarTokenSeguro();
      // Revogação total: duplicado antigo (pré-v1.73) morre junto, senão o
      // link "revogado" continuava aceitando resposta.
      const outros = (links || []).filter(l => l.id_link !== link.id_link).map(l => l.id_link);
      if (outros.length) await api.delete(`link_confirmacao?id_link=in.(${outros.join(",")})&select=id_link`, { permitirZero:true });
      exigirLinhas(await api.patch(`link_confirmacao?id_link=eq.${link.id_link}&select=id_link`, { token_hash: await hashTokenLink(novo), expira_em: expiracaoLinkConfirmacao(dataRef) }),
        tr("link.erro_revogar_sem_permissao"));
      setTokenSessao(novo);
      show(tr("link.revogado"));
      reload(); reloadConfs();
    } catch(e) { show(tr("link.erro_revogar", { erro: e.message }), "error"); }
    finally { setRevogando(false); }
  }
  // Respostas do link: colunas explicitas sem embed/ordenação por coluna incerta e SEM
  // engolir erro — antes qualquer falha virava [] e a lista sumia em silêncio.
  const { data: confsEdit, error: erroConfs, loading: carregandoConfs, reload: reloadConfs } = useQuery(
    () => (!readOnly && idsLinks.length) ? api.get(`confirmacao_presenca?id_link=in.(${idsLinks.join(",")})&select=id_confirmacao,id_link,id_jogador,nome_convidado,status,observacao,respondido_em`) : Promise.resolve([]),
    [readOnly, idsLinks.join(",")]
  );
  const confsLink = readOnly ? (resumoRO?.respostas || []) : confsEdit;
  const idsJogadores = [...new Set((confsLink || []).map(c => c.id_jogador).filter(Boolean))];
  const { data: jogadoresConfs } = useQuery(
    () => idsJogadores.length ? api.get(`jogador?id_jogador=in.(${idsJogadores.join(",")})&select=id_jogador,nome,apelido`) : Promise.resolve([]),
    [idsJogadores.join(",")]
  );
  const nomeJogador = (id) => { const j = (jogadoresConfs || []).find(x => String(x.id_jogador) === String(id)); return j?.apelido || j?.nome || null; };
  // Última resposta de cada pessoa (jogador ou convidado pelo nome).
  const respostas = (() => {
    const porPessoa = {};
    [...(confsLink || [])].sort((a,b) => (a.id_confirmacao||0) - (b.id_confirmacao||0)).forEach(c => {
      const chave = c.id_jogador ? `j${c.id_jogador}` : `c${String(c.nome_convidado || c.nome || "").trim().toLowerCase()}`;
      porPessoa[chave] = c;
    });
    return Object.values(porPessoa);
  })();
  const rotulo = (c) => c.id_jogador
    ? (nomeJogador(c.id_jogador) || tr("link.jogador"))
    : `${c.nome_convidado || c.nome || tr("link.convidado")} ${tr("link.convidado_tag")}`;
  const grupos = [
    { status:"vou",     titulo:tr("link.vao"),     cor:C.win },
    { status:"talvez",  titulo:tr("link.talvez"),  cor:C.gold },
    { status:"nao_vou", titulo:tr("link.nao_vao"), cor:C.loss },
  ].map(g => ({ ...g, lista: respostas.filter(c => c.status === g.status) }));

  const Wrap = embutido ? "div" : Card;
  return (
    <Wrap style={embutido ? {} : { background:C.surf2 }}>
      {dialogo}
      <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginBottom:10 }}>{tr(readOnly ? "link.titulo_ro" : "link.titulo")}</div>
      {erroResumo ? (
        <div role="alert" style={{ fontSize:13, color:C.loss }}>⚠️ {tr("comum.erro_leitura")} <button onClick={reloadRO} style={{ background:"none", border:"none", color:C.gold, cursor:"pointer", fontFamily:"inherit", fontSize:13, fontWeight:700, padding:0 }}>{tr("link.tentar_novo")}</button></div>
      ) : readOnly && carregandoResumoRO && !resumoRO ? (
        <div style={{ fontSize:13, color:C.dim }}>{tr("link.carregando_respostas")}</div>
      ) : !link ? (
        readOnly
          ? <div style={{ fontSize:13, color:C.dim }}>{tr("link.nenhum_ro")}</div>
          : (
            <div style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
              <div style={{ fontSize:13, color:C.dim, flex:1, minWidth:180 }}>{tr("link.gerar_desc")}</div>
              <Btn onClick={gerar} disabled={gerando}>{gerando ? tr("link.gerando") : tr("link.gerar_btn")}</Btn>
            </div>
          )
      ) : (
        <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
          {!readOnly && (tokenSessao ? (
            <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
              <input readOnly aria-label={tr("link.url_aria")} value={urlBase + tokenSessao} onFocus={e => e.target.select()}
                style={{ flex:1, minWidth:200, background:C.bg, border:`1px solid ${C.border}`, borderRadius:6, color:C.cream, fontSize:13, padding:"8px 10px", fontFamily:"monospace" }} />
              <Btn onClick={copiar}>{tr("link.copiar")}</Btn>
              <Btn variant="secondary" style={{color:C.loss}} onClick={revogar} disabled={revogando}>{revogando ? tr("link.revogando") : tr("link.revogar_btn")}</Btn>
            </div>
          ) : (
            <div style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
              <div style={{ fontSize:13, color:C.dim, flex:1, minWidth:180 }}>{tr("link.existente_sem_exibir")}</div>
              <Btn onClick={revogar} disabled={revogando}>{revogando ? tr("link.revogando") : tr("link.gerar_novo_btn")}</Btn>
            </div>
          ))}
          {/* Presença confirmada pelo link — sempre visível na ficha */}
          <div style={{ fontSize:13, color:C.dim, lineHeight:1.7 }}>
            <b style={{ color:C.cream }}>{tr(respostas.length === 1 ? "link.presenca_sing" : "link.presenca_plur", { n: respostas.length })}</b><br/>
            {erroConfs ? (
              <span role="alert" style={{ color:C.loss }}>{tr("link.erro_respostas", { erro: erroConfs })} <button onClick={reloadConfs} style={{ background:"none", border:"none", color:C.gold, cursor:"pointer", fontFamily:"inherit", fontSize:13, fontWeight:700, padding:0 }}>{tr("link.tentar_novo")}</button></span>
            ) : carregandoConfs && !confsLink ? tr("link.carregando_respostas")
            : respostas.length === 0 ? tr(readOnly ? "link.nenhuma_resposta_ro" : "link.nenhuma_resposta")
            : grupos.filter(g => g.lista.length > 0).map(g => (
                <span key={g.status}><b style={{color:g.cor}}>{g.titulo} ({g.lista.length}):</b> {g.lista.map(rotulo).join(", ")}<br/></span>
              ))}
          </div>
          <div style={{ fontSize:12, color:C.dim }}>
            {(() => { const efetiva = expiracaoEfetivaLink(link.expira_em, dataRef); return efetiva ? tr("link.expira", { data: `${new Date(efetiva).toLocaleDateString(localeAtual(idioma))} ${new Date(efetiva).toLocaleTimeString(localeAtual(idioma),{hour:"2-digit",minute:"2-digit"})}` }) : tr("link.sem_expiracao"); })()} {!readOnly && tr("link.qualquer_pessoa")}
          </div>
        </div>
      )}
    </Wrap>
  );
}

// ── SORTEIO DE TIMES (turma fechada) ──────────────────────────
// Distribui jogadores entre os times internos escolhidos, equilibrando
// POSIÇÃO e FORÇA juntas. Posição/força podem ser ajustadas só para o
// encontro (sem alterar o cadastro). Algoritmo validado em testes.

// Resolve o grupo de posição (id do pai, ou o próprio) e a ordem do grupo.
export function BlocoCraque({ tipo, idRef, idTime, placarPronto, estado, idCraque, elegiveis, dataRef, time, subtitulo, onMudou, show, readOnly }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [token, setToken] = useState(null);
  const [tally, setTally] = useState(null);
  const [tallyErro, setTallyErro] = useState(null);
  const [tallyCarregando, setTallyCarregando] = useState(false);
  const [abrindo, setAbrindo] = useState(false);
  const [modalCoroar, setModalCoroar] = useState(false);
  const [escolhaCraque, setEscolhaCraque] = useState(null);
  const urlBase = (typeof window !== "undefined") ? `${window.location.origin}/craque?t=` : "/craque?t=";

  // v1.118: banco guarda só o hash -- token existente não é lido de
  // volta nem reexibido; `token` aqui é só o criado/rotacionado nesta
  // sessão. Apuração sempre pela RPC por referência (gated por 'ver').
  async function apurar() {
    setTallyCarregando(true); setTallyErro(null);
    try {
      const r = await api.post("rpc/craque_apurar_ref", { p_tipo: tipo, p_id_ref: idRef });
      if (r?.erro) throw new Error(r.erro);
      setTally(r?.resultado || []);
    } catch (e) { setTallyErro(e.message || tr("comum.erro_leitura")); }
    finally { setTallyCarregando(false); }
  }
  useEffect(() => {
    if (estado !== "aberta" && estado !== "encerrada") return;
    apurar();
    /* eslint-disable-next-line */
  }, [estado, tipo, idRef]);

  async function garantirToken() {
    // Abrir/reabrir/copiar rotaciona (30 dias de validade): o link
    // anterior para de valer, votos já dados são mantidos.
    const expiraNova = () => new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const existentes = await api.get(`link_craque?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=id_link,expira_em&order=id_link.desc&limit=1`);
    const novo = gerarTokenSeguro();
    if (existentes?.[0]?.id_link) {
      exigirLinhas(await api.patch(`link_craque?id_link=eq.${existentes[0].id_link}&select=id_link`,
        { token_hash: await hashTokenLink(novo), expira_em: expiraNova() }), tr("craque.revogar_sem_permissao"));
    } else {
      await api.post("link_craque?select=id_link", { token_hash: await hashTokenLink(novo), tipo, id_ref: idRef, id_time: idTime, expira_em: expiraNova() });
    }
    setToken(novo);
    return novo;
  }

  async function abrirVotacao() {
    setAbrindo(true);
    try {
      await garantirToken();
      const tabela = tipo === "partida" ? "partida" : "encontro";
      const idCol = tipo === "partida" ? "id_partida" : "id_encontro";
      await api.patch(`${tabela}?${idCol}=eq.${idRef}`, { votacao_craque: "aberta", id_craque: null });
      show(tr("craque.votacao_aberta_msg"));
      onMudou && onMudou();
    } catch (e) { show(tr("craque.erro_abrir", { msg: e.message }), "error"); }
    finally { setAbrindo(false); }
  }

  async function reabrir() {
    try {
      await garantirToken();
      const tabela = tipo === "partida" ? "partida" : "encontro";
      const idCol = tipo === "partida" ? "id_partida" : "id_encontro";
      await api.patch(`${tabela}?${idCol}=eq.${idRef}`, { votacao_craque: "aberta", id_craque: null });
      show(tr("craque.votacao_reaberta")); onMudou && onMudou();
    } catch (e) { show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  function abrirCoroar() {
    const ord = [...(tally || [])].sort((a, b) => b.votos - a.votos);
    setEscolhaCraque(ord?.[0]?.id_jogador || null);
    setModalCoroar(true);
  }

  async function coroar() {
    if (!escolhaCraque) { show(tr("craque.escolha_craque"), "error"); return; }
    try {
      const tabela = tipo === "partida" ? "partida" : "encontro";
      const idCol = tipo === "partida" ? "id_partida" : "id_encontro";
      await api.patch(`${tabela}?${idCol}=eq.${idRef}`, { votacao_craque: "encerrada", id_craque: escolhaCraque });
      show(tr("craque.coroado_msg")); setModalCoroar(false); onMudou && onMudou();
    } catch (e) { show(tr("comum.erro_prefixo", { msg: e.message }), "error"); }
  }

  async function copiarLink() {
    try {
      const tk = await garantirToken();
      await navigator.clipboard.writeText(urlBase + tk);
      show(tr("craque.link_copiado"));
    } catch { show(tr("craque.erro_copiar"), "error"); }
  }

  const inic = (j) => ((j.apelido || j.nome || "?").trim().slice(0, 2)).toUpperCase();
  const ord = [...(tally || [])].sort((a, b) => b.votos - a.votos);

  // ── Card compartilhável do craque coroado (canvas, padrão dos outros cards) ──
  const [gerandoCard, setGerandoCard] = useState(false);
  function carregarFoto(url) {
    return new Promise((resolve) => {
      if (!url || cardSemFotoAtual()) { resolve(null); return; }
      const img = new Image(); img.crossOrigin = "anonymous";
      const timer = setTimeout(() => resolve(null), 4000);
      img.onload = () => { clearTimeout(timer); resolve(img); };
      img.onerror = () => { clearTimeout(timer); resolve(null); };
      img.src = url;
    });
  }
  async function desenharCardCraque() {
    const W = 1080, H = 1080;
    await carregarLogo();
    const craque = (elegiveis || []).find(j => j.id_jogador === idCraque);
    const votos = ord.find(x => x.id_jogador === idCraque)?.votos || 0;
    const foto = await carregarFoto(craque?.foto_url);
    const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createRadialGradient(W/2, 360, 60, W/2, 360, 820);
    grad.addColorStop(0, "#0a4030"); grad.addColorStop(1, "#00332a");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    const GOLD = "#E8A020", CREAM = "#F0E8D0", DIM = "#A8C3B2", SURF = "#14422E";
    ctx.textAlign = "center";

    // cabeçalho
    ctx.fillStyle = GOLD; ctx.font = "800 44px Arial";
    ctx.fillText(tr(tipo === "encontro" ? "craque.card_titulo_encontro" : "craque.card_titulo_partida"), W/2, 92);
    ctx.fillStyle = DIM; ctx.font = "26px Arial";
    const dataFmt = dataRef ? fmtDataParede(dataRef) : "";
    ctx.fillText([subtitulo, dataFmt].filter(Boolean).join(" · ").slice(0, 48), W/2, 134);

    // foto circular com borda dourada
    const cx = W/2, cy = 360, r = 150;
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.closePath(); ctx.clip();
    if (foto) {
      const s = Math.max((2*r)/foto.width, (2*r)/foto.height);
      const dw = foto.width*s, dh = foto.height*s;
      ctx.drawImage(foto, cx-dw/2, cy-dh/2, dw, dh);
    } else {
      ctx.fillStyle = SURF; ctx.fillRect(cx-r, cy-r, 2*r, 2*r);
      ctx.fillStyle = CREAM; ctx.font = "800 110px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(craque ? inic(craque) : "🏆", cx, cy+4); ctx.textBaseline = "alphabetic";
    }
    ctx.restore();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2); ctx.stroke();
    // medalha
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(cx+r-20, cy+r-20, 46, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = "#00332a"; ctx.font = "44px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("🏆", cx+r-20, cy+r-16); ctx.textBaseline = "alphabetic";

    // nome
    ctx.fillStyle = CREAM; ctx.font = "800 80px Arial"; ctx.textAlign = "center";
    ctx.fillText((craque ? (craque.apelido || craque.nome) : "—").toUpperCase().slice(0, 18), W/2, 620);
    ctx.fillStyle = DIM; ctx.font = "30px Arial";
    const sub = [craque?.posicao ? nomePosicaoExibicao(tr, craque.posicao) : null, craque?.camisa != null ? tr("craque.camisa_n", { n: craque.camisa }) : null].filter(Boolean).join(" · ");
    if (sub) ctx.fillText(sub, W/2, 664);

    // selo de votos
    ctx.font = "700 34px Arial";
    const txt = tr(votos === 1 ? "craque.card_votos_sing" : "craque.card_votos_plur", { n: votos });
    const tw = ctx.measureText(txt).width + 76;
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
    const bx = W/2 - tw/2, by = 716, bh = 74;
    ctx.beginPath(); ctx.moveTo(bx+37, by); ctx.arcTo(bx+tw, by, bx+tw, by+bh, 37); ctx.arcTo(bx+tw, by+bh, bx, by+bh, 37); ctx.arcTo(bx, by+bh, bx, by, 37); ctx.arcTo(bx, by, bx+tw, by, 37); ctx.closePath();
    ctx.fillStyle = "rgba(232,160,32,0.15)"; ctx.fill(); ctx.stroke();
    ctx.fillStyle = CREAM; ctx.fillText(txt, W/2, by+49);

    // frase
    ctx.fillStyle = DIM; ctx.font = "28px Arial";
    ctx.fillText(tr("craque.card_frase"), W/2, 860);

    // rodapé marca
    desenharLogoCard(ctx, logoCacheAtual(), 90, H-92, 40, "⚽");
    ctx.textAlign = "left";
    ctx.fillStyle = GOLD; ctx.font = "800 30px Arial"; ctx.fillText(time?.nome || "Nerd do Campo", 150, H-96);
    ctx.fillStyle = DIM; ctx.font = "24px Arial"; ctx.fillText("nerddocampo.com.br", 150, H-60);
    ctx.textAlign = "center";
    return canvas;
  }
  async function compartilharCard() {
    setGerandoCard(true);
    try {
      await compartilharCanvas(desenharCardCraque,`${tr("craque.arquivo_card")}.png`,null,show);
    } catch (e) { if (e?.name !== "AbortError") show(tr("craque.card_erro"), "error"); }
    finally { setGerandoCard(false); }
  }

  const maxVotos = ord?.[0]?.votos || 1;
  const empatados = ord.filter(x => x.votos === maxVotos);
  const craqueObj = (elegiveis || []).find(j => j.id_jogador === idCraque);

  return (
    <Card style={{ padding: "20px 24px" }}>
      {dialogo}
      <div style={{ fontSize: 13, color: C.gold, textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700, marginBottom: 14 }}>
        {tr(tipo === "encontro" ? "craque.titulo_encontro" : "craque.titulo_partida")}
      </div>

      {/* Sem placar: trava */}
      {!placarPronto && (estado == null || estado === undefined) ? (
        <div style={{ color: C.dim, fontSize: 13 }}>
          {tr("craque.travado_antes")}<b style={{ color: C.cream }}>{tr("craque.travado_negrito")}</b>{tr("craque.travado_depois")}
        </div>
      ) : estado == null || estado === undefined ? (
        <>
          <div style={{ color: C.dim, fontSize: 13, marginBottom: 14 }}>{tr(readOnly ? "craque.sem_votacao_ro" : "craque.abrir_desc")}</div>
          {!readOnly && <Btn onClick={abrirVotacao} disabled={abrindo}>{abrindo ? tr("craque.abrindo") : tr("craque.abrir_btn")}</Btn>}
        </>
      ) : estado === "aberta" ? (
        <>
          <div style={{ background: C.surf2, borderRadius: 8, padding: "10px 12px", fontSize: 13, color: C.dim, marginBottom: 14 }}>
            {tr("craque.aberta_status_antes")}<b style={{ color: C.win }}>{tr("craque.aberta_negrito")}</b>{tallyErro ? "" : tallyCarregando && !tally ? tr("craque.apurando") : tr((tally || []).reduce((s, x) => s + Number(x.votos), 0) === 1 ? (readOnly ? "craque.aberta_votos_ro_sing" : "craque.aberta_votos_sing") : (readOnly ? "craque.aberta_votos_ro_plur" : "craque.aberta_votos_plur"), { n: (tally || []).reduce((s, x) => s + Number(x.votos), 0) })}
          </div>
          {tallyErro && (
            <div role="alert" style={{ fontSize:13, color:C.loss, marginBottom:14 }}>⚠️ {tr("comum.erro_leitura")} <button onClick={() => apurar()} style={{ background:"none", border:"none", color:C.gold, cursor:"pointer", fontFamily:"inherit", fontSize:13, fontWeight:700, padding:0 }}>{tr("link.tentar_novo")}</button></div>
          )}
          {ord.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 14 }}>
              {ord.map((x, i) => (
                <div key={x.id_jogador} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 26, textAlign: "center", fontWeight: 800, color: i === 0 ? C.gold : C.dim }}>{i === 0 ? "🥇" : (i + 1)}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 3 }}>
                      <span style={{ color: C.cream, fontWeight: 600 }}>{x.apelido || x.nome}{x.camisa != null ? ` #${x.camisa}` : ""}</span>
                      <span style={{ color: C.gold, fontWeight: 800 }}>{x.votos}</span>
                    </div>
                    <div style={{ height: 9, background: C.surf2, borderRadius: 5, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${(x.votos / maxVotos) * 100}%`, background: C.gold, borderRadius: 5 }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {!readOnly && token && <input readOnly value={urlBase+token} aria-label={tr("craque.link_aria")} onFocus={e=>e.target.select()} style={{width:"100%",boxSizing:"border-box",background:C.bg,border:`1px solid ${C.border}`,borderRadius:6,color:C.cream,fontSize:13,padding:"8px 10px",fontFamily:"monospace",marginBottom:10}}/>}
          {!readOnly && <div style={{fontSize:12,color:C.dim,marginBottom:10}}>{tr("craque.qualquer_pessoa_vota")} {!token && tr("craque.link_sem_exibir")}</div>}
          {!readOnly && (
            <div style={{ display: "flex", gap: 8 }}>
              <Btn variant="secondary" style={{ flex: 1 }} onClick={copiarLink}>{tr("craque.copiar_link_btn")}</Btn>
              <Btn variant="secondary" style={{ flex: 1, color:C.loss }} onClick={async()=>{ if(!(await confirmar(tr("craque.revogar_confirma"), { perigoso:true, textoOk:tr("craque.revogar_btn") })))return; try{ const novo=gerarTokenSeguro(); const todos=await api.get(`link_craque?tipo=eq.${tipo}&id_ref=eq.${idRef}&select=id_link&order=id_link.desc`); const vigente=todos?.[0]?.id_link; const outros=(todos||[]).slice(1).map(l=>l.id_link); if(outros.length) await api.delete(`link_craque?id_link=in.(${outros.join(",")})&select=id_link`,{permitirZero:true}); exigirLinhas(await api.patch(`link_craque?id_link=eq.${vigente}&select=id_link`,{token_hash: await hashTokenLink(novo)}), tr("craque.revogar_sem_permissao")); setToken(novo); show(tr("craque.revogado_msg")); }catch(e){ show(tr("craque.revogar_erro", { msg: e.message }),"error"); } }}>{tr("craque.revogar_btn")}</Btn>
              <Btn style={{ flex: 1 }} onClick={abrirCoroar} disabled={ord.length === 0}>{tr("craque.encerrar_coroar_btn")}</Btn>
            </div>
          )}
        </>
      ) : (
        <>
          {/* encerrada */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
            {craqueObj?.foto_url
              ? <img loading="lazy" decoding="async" src={craqueObj.foto_url} alt={tr("craque.foto_alt", { nome: craqueObj.apelido || craqueObj.nome || "" })} style={{ width: 52, height: 52, borderRadius: "50%", objectFit: "cover", border: `2px solid ${C.gold}` }} />
              : <span style={{ width: 52, height: 52, borderRadius: "50%", background: C.surf2, border: `2px solid ${C.gold}`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800 }}>{craqueObj ? inic(craqueObj) : "🏆"}</span>}
            <div>
              <div style={{ fontSize: 12, color: C.gold, fontWeight: 700, textTransform: "uppercase" }}>{tr("craque.eleito_label")}</div>
              <div style={{ fontSize: 18, fontWeight: 900, color: C.cream }}>{craqueObj ? (craqueObj.apelido || craqueObj.nome) : "—"}</div>
            </div>
          </div>
          {!readOnly && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Btn style={{ flex: 1, minWidth: 160 }} onClick={compartilharCard} disabled={gerandoCard}>{gerandoCard ? tr("comum.gerando") : tr("craque.compartilhar_card_btn")}</Btn>
              <Btn variant="secondary" style={{ flex: 1, minWidth: 120 }} onClick={reabrir}>{tr("craque.reabrir_btn")}</Btn>
              <Btn variant="secondary" style={{ flex: 1, minWidth: 120 }} onClick={copiarLink}>{tr("craque.link_btn")}</Btn>
            </div>
          )}
        </>
      )}

      {!readOnly && modalCoroar && (
        <Modal title={tr("craque.modal_coroar_titulo")} onClose={() => setModalCoroar(false)}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {empatados.length > 1 && (
              <div style={{ background: C.surf2, borderRadius: 8, padding: "10px 12px", fontSize: 13, color: C.gold }}>
                {tr(maxVotos === 1 ? "craque.empate_sing" : "craque.empate_plur", { n: maxVotos })}
              </div>
            )}
            <Select label={tr("craque.craque_label")} value={escolhaCraque || ""} onChange={e => setEscolhaCraque(Number(e.target.value))}>
              <option value="">{tr("comum.selecione")}</option>
              {ord.map(x => <option key={x.id_jogador} value={x.id_jogador}>{tr(x.votos === 1 ? "craque.opcao_votos_sing" : "craque.opcao_votos_plur", { nome: x.apelido || x.nome, n: x.votos })}</option>)}
            </Select>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <Btn variant="secondary" onClick={() => setModalCoroar(false)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={coroar}>{tr("craque.coroar_btn")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </Card>
  );
}
