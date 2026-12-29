import React, { useState, useEffect, useMemo } from "react";
import { useIdioma } from "../i18n";
import { camisaNormalizada, telefoneValido, emailValido, excecaoVigenteJogador, escudoNovaTemporada, publicoImportado } from "../regras";
import { localeNerd, UFS_BR, C, NIVEIS_FORCA, api, achatarPrivado, timeAdmin, temporadasAdmin, exigirLinhas, ImageUpload, hojeLocalYMD, fmtDataParede, linkLocalValido, normalizarLink, carregarTodasCidades, exportarExcel, lerExcel, BotoesImportExport, rpcTransacional, resultadoFalhaImportacao, ModalImportacao, calcularIdade, sortData, f, Card, EstadoVazio, Btn, Input, Select, Spinner, Modal, useConfirm, useQuery, SinalAtualizando, propsAtualizando, _semAcento, nomeNormalizado, nomePosicaoLimpo, nomePosicaoExibicao, descricaoPosicaoExibicao, posicoesSelecionaveis, posicoesSomenteAtivas, fmtData, resultado, _corAvatar, _iniciais, sb, fmtMoeda, nomeMes, limparCamposModulo } from "./compartilhado";
import { EscolherModoGol } from "./acompanhar";

export function TabelaJogadores({ grupo, lista, onEditar, onInativar, onReativar, readOnly, mapaPosJog }) {
  const { t, idioma } = useIdioma();
  if (!lista.length) return null;
  const inativoGrupo = grupo === "Inativos";
  return (
    <div>
      <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{inativoGrupo ? t("cadjogadores.grupo_inativos") : grupo === "Ativos" ? t("cadjogadores.grupo_ativos") : grupo} ({lista.length})</div>
      <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
        {lista.map((j) => {
          const nomeExib = j.apelido || j.nome;
          const nomeForcaJ = NIVEIS_FORCA[j.forca||2] ? t("cadjogadores.forca_nome_" + (j.forca||2)) : "";
          const posTxt = j.posicao?.nome ? (j.posicao.id_posicao_pai && mapaPosJog[j.posicao.id_posicao_pai] ? `${nomePosicaoExibicao(t, mapaPosJog[j.posicao.id_posicao_pai])} › ${nomePosicaoExibicao(t, j.posicao.nome)}` : nomePosicaoExibicao(t, j.posicao.nome)) : null;
          const idade = calcularIdade(j.data_nascimento);
          const fmtData = (d) => { if (!d) return "—"; const s = String(d); return new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString(localeNerd()); };
          const forcaTxt = `${NIVEIS_FORCA[j.forca||2]?.estrelas || "⭐⭐"} ${nomeForcaJ}`.trim();
          // Todos os campos do cadastro — sempre exibidos, na mesma ordem, independente da ordenação
          const campos = [
            [t("cadjogadores.lbl_nome_completo"), j.nome || "—"],
            [t("cadjogadores.lbl_apelido"), j.apelido || "—"],
            [t("cadjogadores.lbl_camisa_n"), (j.camisa != null && j.camisa !== "") ? j.camisa : "—"],
            [t("cadjogadores.lbl_posicao"), posTxt || "—"],
            [t("cadjogadores.lbl_forca"), forcaTxt],
            [t("cadjogadores.lbl_nascimento"), j.data_nascimento ? `${fmtData(j.data_nascimento)}${idade != null ? ` · ${t("cadjogadores.anos", { n: idade })}` : ""}` : "—"],
            [t("cadjogadores.lbl_telefone"), j.telefone || "—"],
            [t("cadjogadores.lbl_email"), j.email || "—"],
            [t("cadjogadores.lbl_entrada"), fmtData(j.data_inicio)],
          ];
          if (j.data_fim) campos.push([t("cadjogadores.lbl_saida"), fmtData(j.data_fim)]);
          if (j.mensalidade_individual != null) campos.push([t("cadjogadores.lbl_mensalidade_individual"),
            j.mensalidade_individual === 0 ? t("mensal.status_isento") : fmtMoeda(j.mensalidade_individual, idioma)]);
          return (
            <Card key={j.id_jogador} style={{ padding:12, opacity: inativoGrupo ? 0.7 : 1 }}>
              {/* Topo: identidade rápida + ações */}
              <div style={{ display:"flex", alignItems:"center", gap:13 }}>
                <div style={{ position:"relative", flexShrink:0 }}>
                  {j.foto_url
                    ? <img loading="lazy" decoding="async" src={j.foto_url} alt={nomeExib} style={{ width:50, height:50, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.border}` }}/>
                    : <div style={{ width:50, height:50, borderRadius:"50%", background:_corAvatar(j.nome), display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontWeight:800, fontSize:17 }}>{_iniciais(j.nome)}</div>}
                  {j.camisa != null && j.camisa !== "" && (
                    <span style={{ position:"absolute", bottom:-3, right:-3, background:C.gold, color:"#0B3D2E", fontSize:12, fontWeight:800, minWidth:22, height:22, borderRadius:11, display:"flex", alignItems:"center", justifyContent:"center", border:`2px solid ${C.surface}`, padding:"0 4px" }}>{j.camisa}</span>)}
                </div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:7, flexWrap:"wrap" }}>
                    <span style={{ fontWeight:800, fontSize:16, color:C.cream }}>{nomeExib}</span>
                    {posTxt && <span style={{ fontSize:12, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.gold, border:`1px solid ${C.border}`, textTransform:"uppercase", letterSpacing:"0.04em" }}>{posTxt}</span>}
                    <span role="img" aria-label={nomeForcaJ || undefined} title={nomeForcaJ || undefined} style={{ color:C.gold, letterSpacing:"1px", fontSize:13 }}>{NIVEIS_FORCA[j.forca||2]?.estrelas || "⭐⭐"}</span>
                  </div>
                </div>
                <div style={{ display:"flex", flexDirection:"column", gap:8, flexShrink:0 }}>
                  <Btn variant="secondary" style={{ fontSize:12, padding:"6px 12px" }} onClick={() => onEditar(j)}>{readOnly ? t("comum.ver") : t("comum.editar")}</Btn>
                  {!j.data_fim && !readOnly && <Btn variant="danger" style={{ fontSize:12, padding:"6px 12px" }} onClick={() => onInativar(j)}>{t("comum.inativar")}</Btn>}
                  {j.data_fim && !readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"6px 12px", color:C.win, borderColor:C.win }} onClick={() => onReativar(j)}>{t("comum.reativar")}</Btn>}
                </div>
              </div>

              {/* Todos os dados do cadastro — sempre visíveis */}
              <div style={{ marginTop:12, paddingTop:12, borderTop:`1px solid ${C.border}`, display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(150px, 1fr))", gap:"8px 14px" }}>
                {campos.map(([label, valor]) => (
                  <div key={label} style={{ minWidth:0 }}>
                    <span style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, display:"block" }}>{label}</span>
                    <span style={{ fontSize:13, color:C.cream, display:"block", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }} title={String(valor)}>{valor}</span>
                  </div>
                ))}
              </div>
              {/* Observações em largura cheia */}
              <div style={{ marginTop:8 }}>
                <span style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, display:"block" }}>{t("comum.observacoes")}</span>
                <span style={{ fontSize:13, color: j.observacoes ? C.cream : C.dim, display:"block" }}>{j.observacoes || "—"}</span>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}


export function CrudJogadores({ idTime, show, readOnly }) {
  const { t, idioma } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [busca, setBusca] = useState("");
  const _idTimeJ = idTime; // recebido por prop (filtrado pelo usuário logado)
  // Tipo de time, para filtrar as posições disponíveis
  const { data: _timeInfo } = useQuery(() => _idTimeJ ? timeAdmin(_idTimeJ) : Promise.resolve([]), [_idTimeJ]);
  const _tipoTimeJ = _timeInfo?.[0]?.id_subtipo || _timeInfo?.[0]?.id_tipo_time;
  // v1.72: telefone/e-mail/nascimento/observações saíram de jogador para
  // tabelas privadas (RLS por módulo Jogadores); aqui só mescla p/ a tela.
  const { data: _jogadoresRaw, loading, refreshing, reload } = useQuery(() =>
    _idTimeJ ? api.get(`jogador?id_jogador=gt.0&id_time=eq.${_idTimeJ}&select=id_jogador,nome,apelido,camisa,id_posicao,data_inicio,data_fim,id_time,foto_url,jogador_forca_modulo(forca),posicao(nome,ordem,id_posicao_pai),jogador_contato(telefone,email),jogador_dados_privados(data_nascimento,observacoes)&order=camisa.asc`) : Promise.resolve([]),
    [_idTimeJ]
  );
  const jogadores = React.useMemo(() => (_jogadoresRaw || []).map(j => {
    const contato = Array.isArray(j.jogador_contato) ? j.jogador_contato[0] : j.jogador_contato;
    const privado = Array.isArray(j.jogador_dados_privados) ? j.jogador_dados_privados[0] : j.jogador_dados_privados;
    const forcaPriv = Array.isArray(j.jogador_forca_modulo) ? j.jogador_forca_modulo[0] : j.jogador_forca_modulo;
    return { ...j, forca: forcaPriv?.forca ?? null,
      telefone: contato?.telefone || null, email: contato?.email || null,
      data_nascimento: privado?.data_nascimento || null,
      observacoes: privado?.observacoes || null };
  }), [_jogadoresRaw]);
  async function gravarDadosPrivados(idJogador, dados) {
    const agora = new Date().toISOString();
    exigirLinhas(await sb(`jogador_contato?on_conflict=id_jogador`, { method:"POST",
      prefer:"resolution=merge-duplicates,return=representation",
      body: JSON.stringify({ id_jogador:Number(idJogador), id_time:Number(idTime),
        telefone: dados.telefone || null, email: dados.email || null, atualizado_em: agora }) }), t("comum.nada_alterado"));
    exigirLinhas(await sb(`jogador_dados_privados?on_conflict=id_jogador`, { method:"POST",
      prefer:"resolution=merge-duplicates,return=representation",
      body: JSON.stringify({ id_jogador:Number(idJogador), id_time:Number(idTime),
        data_nascimento: dados.data_nascimento || null,
        observacoes: dados.observacoes || null, atualizado_em: agora }) }), t("comum.nada_alterado"));
  }
  // Todas as posições (para resolver nome do grupo pai no front) e só as do tipo (para o select)
  const { data: todasPosicoes } = useQuery(() => api.get(`posicao?select=id_posicao,nome&order=nome.asc`));
  const mapaPosJog = React.useMemo(() => {
    const m = {}; (todasPosicoes||[]).forEach(p => { m[p.id_posicao] = nomePosicaoLimpo(p.nome); }); return m;
  }, [todasPosicoes]);
  // Posições do tipo de time: só ativas/únicas com nome limpo (mesclada não entra)
  const { data: _posicoesJog } = useQuery(() => _tipoTimeJ ? api.get(`posicao?id_tipo_time=eq.${_tipoTimeJ}&select=id_posicao,nome,descricao,ordem,id_posicao_pai,data_fim,observacoes,id_tipo_time&order=ordem.asc,nome.asc`) : Promise.resolve([]), [_tipoTimeJ]);
  const posicoes = posicoesSelecionaveis(_posicoesJog);
  const posicoesLista = posicoes;
  // v1.62: exceção individual de mensalidade (vigência por jogador).
  // Tolerante sem o SQL: campo some do cálculo, cadastro segue normal.
  const { data: vigJogadores, reload: reloadVigJog } = useQuery(
    () => _idTimeJ ? api.getAll(`jogador_mensalidade_vigencia?id_time=eq.${_idTimeJ}&select=id_jogador,ano_inicio,mes_inicio,valor&order=ano_inicio.asc,mes_inicio.asc`) : Promise.resolve(null),
    [_idTimeJ]
  );
  const _hojeJog = new Date();
  const excecaoAtual = (j) => {
    const exc = excecaoVigenteJogador((vigJogadores||[]).filter(v=>v.id_jogador===j.id_jogador),
      _hojeJog.getFullYear(), _hojeJog.getMonth()+1);
    return (exc===undefined || exc===null) ? null : exc;
  };
  async function gravarExcecao(idJogador, valor, ano, mes) {
    exigirLinhas(await sb(`jogador_mensalidade_vigencia?on_conflict=id_jogador,ano_inicio,mes_inicio`, { method:"POST",
      prefer:"resolution=merge-duplicates,return=representation",
      body: JSON.stringify({ id_time:Number(idTime), id_jogador:Number(idJogador),
        ano_inicio:ano, mes_inicio:mes, valor, origem:"cadastro" }) }), t("comum.nada_alterado"));
  }
  const [modal, setModal] = useState(null);
  const [form, setForm]   = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  function abrirNovo() { setForm({ nome:"", apelido:"", camisa:"", id_posicao:"", forca:2, telefone:"", email:"", data_nascimento:"", data_inicio:"", observacoes:"", mensalidade_individual:"" }); setModal("novo"); }
  function abrirEditar(j) { setForm({ ...j, id_posicao: j.id_posicao ? String(j.id_posicao) : "", forca: j.forca || 2, mensalidade_individual: excecaoAtual(j) ?? "" }); setModal(j); }

  // ── Colar lista de nomes (v1.54 ativação): um por linha, prévia com
  // duplicados marcados (já cadastrado ou repetido na lista) e fora do envio.
  const [modalColar, setModalColar] = useState(false);
  const [textoColar, setTextoColar] = useState("");
  const [salvandoColar, setSalvandoColar] = useState(false);
  const nomesColados = (() => {
    const existentes = new Set((jogadores||[]).flatMap(j => [nomeNormalizado(j.nome), nomeNormalizado(j.apelido)]).filter(Boolean));
    const vistos = new Set();
    return textoColar.split(/\r?\n/)
      .map(l => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim())
      .filter(Boolean)
      .map(nome => {
        const chave = nomeNormalizado(nome);
        const duplicado = existentes.has(chave) || vistos.has(chave);
        vistos.add(chave);
        return { nome, duplicado };
      });
  })();
  const novosColados = nomesColados.filter(n => !n.duplicado);
  async function salvarColados() {
    if (!novosColados.length) return;
    setSalvandoColar(true);
    const falhas = [];
    let ok = 0;
    for (const item of novosColados) {
      try { await api.post("jogador", { nome: item.nome, forca: 2, id_time: idTime || null }); ok++; }
      catch (e) { falhas.push(item.nome); }
    }
    setSalvandoColar(false);
    reload();
    if (falhas.length) {
      setTextoColar(falhas.join("\n"));
      show(t("cadjogadores.colar_parcial", { ok, falhas: falhas.length }), "error");
    } else {
      show(t("cadjogadores.colar_criados", { n: ok }));
      setTextoColar(""); setModalColar(false);
    }
  }

  async function salvar() {
    if (!form.nome?.trim()) { show(t("comum.nome_obrigatorio"), "error"); return; }
    if (form.telefone && !telefoneValido(form.telefone)) { show(t("comum.telefone_invalido"), "error"); return; }
    if (form.email && !emailValido(form.email)) { show(t("comum.email_invalido"), "error"); return; }
    if (form.camisa && String(form.camisa).trim() && !form.data_fim) {
      const dono=(jogadores||[]).find(j=>!j.data_fim&&camisaNormalizada(j.camisa)===camisaNormalizada(form.camisa)&&j.id_jogador!==form.id_jogador);
      if(dono){ show(t("cadjogadores.camisa_de_outro",{n:form.camisa,nome:dono.apelido||dono.nome}),"error"); return; }
    }
    if (form.data_nascimento && String(form.data_nascimento).slice(0,10) > hojeLocalYMD()) { show(t("comum.nascimento_futuro"),"error"); return; }
    const _mensTxt = String(form.mensalidade_individual ?? "").trim();
    const _mensNova = _mensTxt === "" ? null : Number(_mensTxt.replace(",", "."));
    if (_mensNova !== null && !(_mensNova >= 0)) { show(t("cadjogadores.mensalidade_invalida"), "error"); return; }
    const _mensAtual = modal === "novo" ? null : excecaoAtual(form);
    const _mensMudou = _mensNova !== _mensAtual;
    if (_mensMudou && modal !== "novo") {
      const okMens = await confirmar(t("cadjogadores.mensalidade_confirma", {
        valor: _mensNova === null ? t("cadjogadores.mensalidade_valor_time")
          : _mensNova === 0 ? t("mensal.status_isento") : fmtMoeda(_mensNova, idioma),
        mes: nomeMes(idioma, _hojeJog.getMonth()+1), ano: _hojeJog.getFullYear(),
      }), { textoOk: t("comum.salvar") });
      if (!okMens) return;
    }
    setSaving(true);
    try {
      const body = { nome: form.nome.trim(), apelido: form.apelido||null, camisa: form.camisa||null, id_posicao: form.id_posicao ? Number(form.id_posicao) : null, forca: Number(form.forca)||2, data_inicio: form.data_inicio||null, foto_url: form.foto_url||null, id_time: idTime||null };
      let _idJog = form.id_jogador;
      if (modal === "novo") { const _criado = await api.post("jogador", body); _idJog = Array.isArray(_criado) ? _criado[0]?.id_jogador : _criado?.id_jogador; }
      else await api.patch(`jogador?id_jogador=eq.${form.id_jogador}`, body);
      try {
        await gravarDadosPrivados(_idJog, form);
      } catch(e) { show(t("cadjogadores.erro_salvar"), "error"); setModal(null); reload(); return; }
      if (_mensMudou && _idJog) {
        // Novo jogador: exceção nasce no mês de entrada; edição vale do
        // mês atual em diante. Nunca retroage sobre mês já cobrado.
        const _ini = modal === "novo" && form.data_inicio ? String(form.data_inicio).slice(0,7).split("-") : null;
        try {
          await gravarExcecao(_idJog, _mensNova,
            _ini ? Number(_ini[0]) : _hojeJog.getFullYear(),
            _ini ? Number(_ini[1]) : _hojeJog.getMonth()+1);
          reloadVigJog && reloadVigJog();
        } catch(e) { show(t("cadjogadores.mensalidade_erro"), "error"); setModal(null); reload(); return; }
      }
      show(modal === "novo" ? t("cadjogadores.criado") : t("cadjogadores.atualizado")); setModal(null); reload();
    } catch (e) { show(t("cadjogadores.erro_salvar"), "error"); } finally { setSaving(false); }
  }

  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);
  const [_sk, _setSk] = useState("camisa");
  const [_asc, _setAsc] = useState(true);

  async function confirmarImport() {
    setSaving(true);
    try {
      // v1.76: lote inteiro numa RPC (jogador+contato+privados+exceção por
      // linha, tudo-ou-nada no lote)
      const _linhas = resultadoImport._dados.map((row, _i) => {
        const pos = posicoes.find(p => nomeNormalizado(p.nome) === nomeNormalizado(row.posicao));
        let gravar_excecao = false, valor_excecao = null;
        if (row["mensalidade_individual"] !== undefined) {
          const _txt = String(row["mensalidade_individual"]).trim();
          const _val = _txt === "" ? null : Number(_txt.replace(",", "."));
          const _atual = row.id_jogador ? excecaoAtual({ id_jogador: Number(row.id_jogador) }) : null;
          if (_val !== _atual) { gravar_excecao = true; valor_excecao = _val; }
        }
        return { _linha: row._linha || _i + 2, id_jogador: row.id_jogador || null,
          nome: String(row.nome||"").trim(), apelido: row.apelido||null,
          camisa: row.camisa ? String(row.camisa) : null,
          id_posicao: pos?.id_posicao || null,
          data_inicio: row.data_inicio||null, data_fim: row.data_fim||null,
          telefone: row.telefone||null, email: row.email||null,
          data_nascimento: row.data_nascimento||null, observacoes: row.observacoes||null,
          gravar_excecao, valor_excecao,
          ano_inicio: _hojeJog.getFullYear(), mes_inicio: _hojeJog.getMonth()+1 };
      });
      await rpcTransacional("importar_jogadores", { p_id_time: idTime, p_linhas: _linhas });
      show(t("cadjogadores.importados", { n: resultadoImport._dados.length })); setResultadoImport(null); reload(); reloadVigJog && reloadVigJog();
    } catch(e) {
      setResultadoImport(resultadoFalhaImportacao(resultadoImport, e));
      show(e.message, "error");
    } finally { setSaving(false); }
  }

  async function inativar(j) {
    if (!(await confirmar(t("cadjogadores.inativar_confirma", { nome: j.apelido || j.nome }), { perigoso:true, textoOk:t("comum.inativar") }))) return;
    try { await api.patch(`jogador?id_jogador=eq.${j.id_jogador}`, { data_fim: hojeLocalYMD() }); show(t("cadjogadores.inativado")); reload(); }
    catch (e) { show(e.message, "error"); }
  }

  async function reativar(j) {
    if (!(await confirmar(t("cadjogadores.reativar_confirma", { nome: j.apelido || j.nome }), { textoOk:t("comum.reativar") }))) return;
    try { await api.patch(`jogador?id_jogador=eq.${j.id_jogador}`, { data_fim: null }); show(t("cadjogadores.reativado")); reload(); }
    catch (e) { show(e.message, "error"); }
  }

  if (loading) return <Spinner />;
  const _comIdade = (jogadores||[]).map(j => ({ ...j, idade_sort: calcularIdade(j.data_nascimento) ?? -1, mensalidade_individual: excecaoAtual(j) }));
  const _filtrados = busca.trim()
    ? _comIdade.filter(j => _semAcento(j.nome).includes(_semAcento(busca)) || _semAcento(j.apelido).includes(_semAcento(busca)) || String(j.camisa||"").includes(busca.trim()))
    : _comIdade;
  const ativos   = _filtrados.filter(j => !j.data_fim);
  const inativos = _filtrados.filter(j =>  j.data_fim);

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        <BotoesImportExport readOnly={readOnly}
          onExportar={() => exportarExcel(
            (jogadores||[]).filter(j=>!j.data_fim).map(j => ({...j, posicao_nome: nomePosicaoLimpo(j.posicao?.nome), mensalidade_individual: excecaoAtual(j) ?? ""})),
            [
              { key:"id_jogador",    label:"id",          width:8,  descricao:t("cadjogadores.planilha_id_desc") },
              { key:"nome",          label:"nome",        width:25, descricao:t("cadjogadores.planilha_nome_desc") },
              { key:"apelido",       label:"apelido",     width:20, descricao:t("cadjogadores.planilha_apelido_desc") },
              { key:"camisa",        label:"camisa",      width:8,  descricao:t("cadjogadores.planilha_camisa_desc") },
              { key:"posicao_nome",  label:"posicao",     width:20, descricao:t("cadjogadores.planilha_posicao_desc") },
              { key:"telefone",      label:"telefone",    width:18, descricao:t("cadjogadores.planilha_telefone_desc") },
              { key:"email",         label:"email",       width:30, descricao:t("cadjogadores.planilha_email_desc") },
              { key:"data_inicio",   label:"data_inicio", width:14, descricao:t("cadjogadores.planilha_inicio_desc") },
              { key:"data_fim",      label:"data_fim",    width:14, descricao:t("cadjogadores.planilha_fim_desc") },
              { key:"observacoes",   label:"observacoes", width:40, descricao:t("cadjogadores.planilha_obs_desc") },
              { key:"mensalidade_individual", label:"mensalidade_individual", width:16, descricao:t("cadjogadores.planilha_individual_desc") },
            ],
            "jogadores",
            [t("comum.planilha_inst_atualiza"), t("comum.planilha_inst_cria"), t("cadjogadores.planilha_inst_posicao")]
          )}
          onImportar={async (file) => {
            setLoadingImport("jogadores");
            try {
              const rows = await lerExcel(file);
              const erros = []; const validos = [];
              // camisa normalizada -> dono (ativo); importação não fura
              // duplicidade nem em linha nova nem em atualização
              const camisasVistas = new Map((jogadores||[]).filter(j=>!j.data_fim&&camisaNormalizada(j.camisa)).map(j=>[camisaNormalizada(j.camisa), String(j.id_jogador)]));
              rows.forEach((row, i) => {
                const linha = i + 2;
                const nome = String(row["nome"]||"").trim();
                if (!nome) { erros.push({ linha, mensagem: t("comum.campo_nome_obrigatorio") }); return; }
                const posNome = String(row["posicao"]||"").trim();
                if (posNome && !posicoesLista.find(p => nomeNormalizado(p.nome) === nomeNormalizado(posNome)))
                  erros.push({ linha, mensagem: t("cadjogadores.erro_posicao", { pos: posNome }) });
                const camisa = row["camisa"] ? String(row["camisa"]).trim() : null;
                const camisaNorm = camisaNormalizada(camisa);
                const linhaInativa = !!String(row["data_fim"]||"").trim();
                if (camisaNorm && !linhaInativa) {
                  const donoId = camisasVistas.get(camisaNorm);
                  if (donoId && donoId !== String(row["id_jogador"]||""))
                    erros.push({ linha, mensagem: t("cadjogadores.erro_camisa", { camisa }) });
                  else camisasVistas.set(camisaNorm, String(row["id_jogador"]||`linha${linha}`));
                }
                if (row["telefone"] && !telefoneValido(row["telefone"])) erros.push({ linha, mensagem: t("cadjogadores.telefone_invalido") });
                if (row["email"] && !emailValido(row["email"])) erros.push({ linha, mensagem: t("cadjogadores.email_invalido") });
                if (row["mensalidade_individual"] !== undefined && String(row["mensalidade_individual"]).trim() !== ""
                    && !(Number(String(row["mensalidade_individual"]).replace(",", ".")) >= 0))
                  erros.push({ linha, mensagem: t("cadjogadores.mensalidade_invalida") });
                if (!erros.find(e => e.linha === linha)) validos.push(row);
              });
              setResultadoImport({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r.id_jogador).length, new: validos.filter(r=>!r.id_jogador).length }, _dados: validos });
            } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
          }}
          loadingImport={loadingImport==="jogadores"}
        />
        {!readOnly && (
          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
            <Btn variant="secondary" onClick={() => setModalColar(true)}>{t("cadjogadores.colar_btn")}</Btn>
            <Btn onClick={abrirNovo}>{t("cadjogadores.novo_btn")}</Btn>
          </div>
        )}
      </div>
      <Input aria-label={t("comum.buscar_nome")} placeholder={`🔍 ${t("comum.buscar_nome")}`} value={busca} onChange={e => setBusca(e.target.value)}
        aria-label={t("comum.buscar_lista")} style={{ maxWidth:320 }} />
      <ModalImportacao readOnly={readOnly} resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving}/>
      {(ativos.length > 0 || inativos.length > 0) && (
        <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
          <span style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700 }}>{t("comum.ordenar")}</span>
          {[["camisa",t("cadjogadores.ord_camisa")],["apelido",t("cadjogadores.ord_nome")],["idade_sort",t("cadjogadores.ord_idade")],["forca",t("cadjogadores.lbl_forca")]].map(([k,lbl]) => (
            <button key={k} type="button" aria-pressed={_sk===k} onClick={()=>{ if(_sk===k)_setAsc(a=>!a); else {_setSk(k); _setAsc(true);} }}
              style={{ background:_sk===k?C.gold:C.surf2, color:_sk===k?"#0B3D2E":C.dim, border:"none", borderRadius:6, padding:"5px 10px", minHeight:24, fontFamily:"inherit", fontSize:12, fontWeight:700, cursor:"pointer" }}>
              {lbl}{_sk===k ? (_asc?" ↑":" ↓") : ""}
            </button>
          ))}
        </div>
      )}
      {ativos.length === 0 && inativos.length === 0 && !loading && !refreshing && (
        busca.trim()
          ? <EstadoVazio icone="🔍" titulo={t("cadjogadores.busca_vazia_titulo")} texto={t("cadjogadores.busca_vazia_texto", { busca })} acaoLabel={t("cadjogadores.busca_vazia_limpar")} onAcao={()=>setBusca("")}/>
          : <EstadoVazio icone="👟" titulo={t("cadjogadores.vazio_titulo")}
              texto={t("cadjogadores.vazio_texto")}
              acaoLabel={!readOnly ? t("cadjogadores.cadastrar_primeiro") : null} onAcao={!readOnly ? abrirNovo : null}/>
      )}
      {refreshing && <div><SinalAtualizando ativo rotulo={t("comum.atualizando")}/></div>}
      {ativos.length > 0 && (
        <TabelaJogadores grupo="Ativos" lista={sortData(ativos, _sk, _asc)}
          onEditar={abrirEditar} onInativar={inativar} onReativar={reativar} readOnly={readOnly} mapaPosJog={mapaPosJog}/>
      )}
      {inativos.length > 0 && (
        <TabelaJogadores grupo="Inativos" lista={sortData(inativos, _sk, _asc)}
          onEditar={abrirEditar} onInativar={inativar} onReativar={reativar} readOnly={readOnly} mapaPosJog={mapaPosJog}/>
      )}
      {modalColar && (
        <Modal title={t("cadjogadores.colar_titulo")} onClose={() => setModalColar(false)} size="lg" bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
            <div style={{ fontSize:13, color:C.dim, lineHeight:1.5 }}>{t("cadjogadores.colar_texto")}</div>
            <textarea value={textoColar} onChange={e => setTextoColar(e.target.value)} rows={8}
              placeholder={t("cadjogadores.colar_ph")} aria-label={t("cadjogadores.colar_titulo")}
              style={{ width:"100%", background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, color:C.cream,
                fontFamily:"inherit", fontSize:14, padding:"10px 12px", boxSizing:"border-box", outline:"none", resize:"vertical" }}/>
            {nomesColados.length > 0 && (
              <>
                <div style={{ fontSize:13, color:C.dim }}>
                  {t("cadjogadores.colar_resumo", { novos: novosColados.length, duplicados: nomesColados.length - novosColados.length })}
                </div>
                <div style={{ maxHeight:220, overflowY:"auto", display:"flex", flexDirection:"column", gap:4 }}>
                  {nomesColados.map((item, i) => (
                    <div key={i} style={{ display:"flex", alignItems:"center", gap:8, fontSize:13,
                      color: item.duplicado ? C.dim : C.cream, textDecoration: item.duplicado ? "line-through" : "none",
                      background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, padding:"6px 10px" }}>
                      <span aria-hidden="true">{item.duplicado ? "⚠️" : "✅"}</span>
                      <span style={{ flex:1, minWidth:0, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{item.nome}</span>
                      {item.duplicado && <span style={{ fontSize:12, color:C.gold, flexShrink:0 }}>{t("cadjogadores.colar_duplicado")}</span>}
                    </div>
                  ))}
                </div>
              </>
            )}
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:4 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModalColar(false)}>{t("comum.cancelar")}</Btn>
              <Btn onClick={salvarColados} disabled={salvandoColar || !novosColados.length}>
                {salvandoColar ? t("comum.salvando") : t("cadjogadores.colar_salvar", { n: novosColados.length })}
              </Btn>
            </div>
          </div>
        </Modal>
      )}
      {modal && (
        <Modal title={modal === "novo" ? t("cadjogadores.modal_novo") : readOnly ? t("comum.ver") : t("cadjogadores.modal_editar")} onClose={() => setModal(null)} size="lg" bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <ImageUpload readOnly={readOnly}
              label={t("cadjogadores.foto")}
              value={form.foto_url||""}
              onUpload={url => set("foto_url", url)}
              bucket="jogadores"
              nomeArquivo={`jogador_${form.id_jogador||"novo_"+Date.now()}`}
            />
            <Input disabled={readOnly} label={t("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} />
              <Input disabled={readOnly} label={t("cadjogadores.lbl_apelido")} value={form.apelido||""} onChange={e => set("apelido", e.target.value)} />
            </div>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input disabled={readOnly} label={t("cadjogadores.camisa")} value={form.camisa||""} onChange={e => set("camisa", e.target.value)} />
              <Select disabled={readOnly} label={t("cadjogadores.lbl_posicao")} value={form.id_posicao||""} onChange={e => set("id_posicao", e.target.value)}>
                <option value="">{t("comum.selecione")}</option>
                {(() => {
                  const idsComFilhas = new Set(posicoes.filter(p => p.id_posicao_pai).map(p => p.id_posicao_pai));
                  return posicoes
                    .filter(p => p.id_posicao_pai || !idsComFilhas.has(p.id_posicao))
                    .map(p => <option key={p.id_posicao} value={p.id_posicao}>{nomePosicaoExibicao(t, p.nome)}</option>);
                })()}
              </Select>
              <Select disabled={readOnly} label={t("cadjogadores.forca_sorteio")} value={form.forca||2} onChange={e => set("forca", e.target.value)}>
                <option value={1}>{NIVEIS_FORCA[1].estrelas} {t("cadjogadores.forca_nome_1")}</option>
                <option value={2}>{NIVEIS_FORCA[2].estrelas} {t("cadjogadores.forca_nome_2")}</option>
                <option value={3}>{NIVEIS_FORCA[3].estrelas} {t("cadjogadores.forca_nome_3")}</option>
                <option value={4}>{NIVEIS_FORCA[4].estrelas} {t("cadjogadores.forca_nome_4")}</option>
              </Select>
            </div>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input disabled={readOnly} label={t("cadjogadores.data_nascimento")} type="date" value={form.data_nascimento ? String(form.data_nascimento).split("T")[0] : ""} onChange={e => set("data_nascimento", e.target.value)} />
            </div>
            {posicoes.length === 0 && (
              <div style={{ fontSize:13, color:C.gold, marginTop:-4 }}>
                {t("cadjogadores.sem_posicao")}
              </div>
            )}
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input disabled={readOnly} label={t("cadjogadores.lbl_telefone")} value={form.telefone||""} onChange={e => set("telefone", e.target.value)} />
              <Input disabled={readOnly} label={t("cadjogadores.lbl_email")} type="email" value={form.email||""} onChange={e => set("email", e.target.value)} />
            </div>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input disabled={readOnly} label={t("cadjogadores.data_inicio")} type="date" value={form.data_inicio||""} onChange={e => set("data_inicio", e.target.value)} />
              <Input disabled={readOnly} label={t("cadjogadores.lbl_mensalidade_individual")} type="number" min="0" step="0.01"
                placeholder={_timeInfo?.[0]?.valor_mensalidade != null ? fmtMoeda(_timeInfo[0].valor_mensalidade, idioma) : ""}
                value={form.mensalidade_individual ?? ""} onChange={e => set("mensalidade_individual", e.target.value)} />
            </div>
            <div style={{ fontSize:13, color:C.dim, marginTop:-6, lineHeight:1.5 }}>{t("cadjogadores.mensalidade_ajuda")}</div>
            <Input disabled={readOnly} label={t("comum.observacoes")} value={form.observacoes||""} onChange={e => set("observacoes", e.target.value)} />
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModal(null)}>{t("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? t("comum.salvando") : readOnly ? t("comum.somente_leitura") : t("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}


// P0 v1.81.1: temporada com encontro/partida/evento não exclui — antes o
// encontro caía em cascata (FK CASCADE) levando presenças e estatísticas,
// com a confirmação prometendo o contrário. Pré-checagem aqui + FK RESTRICT.
export async function excluirTemporada({id,nome,show,reload,onMudou,confirmar,tr}) {
  try {
    const [enc, par, eve] = await Promise.all([
      api.get(`encontro?id_temporada=eq.${id}&select=id_encontro&limit=1`),
      api.get(`partida?id_temporada=eq.${id}&select=id_partida&limit=1`),
      api.get(`evento?id_temporada=eq.${id}&select=id_evento&limit=1`),
    ]);
    if ((enc||[]).length || (par||[]).length || (eve||[]).length) {
      show(tr("comum.excluir_com_historico", { nome }), "error");
      return;
    }
  } catch(e) {
    show(tr("comum.excluir_erro", { nome, msg: e.message }), "error");
    return;
  }
  return excluirCadastro({tabela:"temporada",idCol:"id_temporada",id,nome,show,reload,onMudou,confirmar,tr});
}

export async function excluirCadastro({tabela,idCol,id,nome,show,reload,onMudou,confirmar,tr}) {
  // Confirmação estilizada (useConfirm), NÃO window.confirm: diálogo nativo é
  // dispensado em silêncio em webview/navegador automatizado e o botão parecia morto.
  if (!confirmar) { show(tr("comum.excluir_sem_confirmacao"), "error"); return; }
  const ok = await confirmar(tr("comum.excluir_confirma", { nome }), { perigoso:true, textoOk: tr("comum.excluir") });
  if (!ok) return;
  try {
    exigirLinhas(await api.delete(`${tabela}?${idCol}=eq.${id}`, { prefer:"return=representation" }),
      tr("comum.excluir_nao_excluido", { nome }));
    show(tr("comum.excluido_nome", { nome })); reload&&reload(); onMudou&&onMudou();
  } catch(e){
    const fk = /23503|foreign key|violates/i.test(e.detalheCru||e.message||"");
    show(fk ? tr("comum.excluir_com_historico", { nome })
            : tr("comum.excluir_erro", { nome, msg: e.message }), "error");
    reload&&reload();
  }
}

// ── CRUD ADVERSÁRIOS ──────────────────────────────────────────
export function CrudAdversarios({ idTime, show, readOnly }) {
  const { t } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [busca, setBusca] = useState("");
  const _idTimeA = idTime; // recebido por prop (filtrado pelo usuário logado)
  const { data: _adversariosRaw, loading, refreshing, reload } = useQuery(() => 
    _idTimeA ? api.get(`adversario?id_time=eq.${_idTimeA}&select=id_adversario,nome,id_campo,id_cidade,data_fim,id_time,adversario_dados_modulo(contato,observacoes),campo:id_campo(nome),cidade(nome,estado)&order=nome.asc`) : Promise.resolve([]),
    [_idTimeA]
  );
  const adversarios = React.useMemo(() => achatarPrivado(_adversariosRaw, "adversario_dados_modulo"), [_adversariosRaw]);
  const [_sk] = useState("nome"); const [_asc] = useState(true);
  const { data: campos }  = useQuery(() => _idTimeA ? api.get(`campo?id_time=eq.${_idTimeA}&select=id_campo,nome,endereco,id_cidade,data_fim,observacoes,id_time,link_local&order=nome.asc`) : Promise.resolve([]), [_idTimeA]);
  const [ufAdv, setUfAdv] = useState("RS");
  const { data: cidades } = useQuery(() => ufAdv ? api.get(`cidade?estado=eq.${ufAdv}&select=id_cidade,nome,estado&order=nome.asc`) : Promise.resolve([]), [ufAdv]);
  const [modal, setModal]   = useState(null);
  const [form, setForm]     = useState({});
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function confirmarImport() {
    setSaving(true);
    try {
      const _linhas = resultadoImport._dados.map((row, _i) => {
        const campo = (campos||[]).find(c => c.nome.toUpperCase() === String(row.campo||"").trim().toUpperCase());
        return { _linha: row._linha || _i + 2, id_adversario: row.id_adversario || null,
          nome: String(row.nome||"").trim(), id_campo: campo?.id_campo||null,
          contato: row.contato||null, observacoes: row.observacoes||null };
      });
      await rpcTransacional("importar_adversarios", { p_id_time: idTime, p_linhas: _linhas });
      show(t("comum.registros_importados", { n: resultadoImport._dados.length })); setResultadoImport(null); reload();
    } catch(e) {
      setResultadoImport(resultadoFalhaImportacao(resultadoImport, e));
      show(e.message, "error");
    } finally { setSaving(false); }
  }

  function abrirNovo() { setForm({ nome:"", id_campo:"", id_cidade:"", contato:"", observacoes:"" }); setModal("novo"); }
  function abrirEditar(a) { setForm({ ...a, id_campo: a.id_campo?String(a.id_campo):"", id_cidade: a.id_cidade?String(a.id_cidade):"" }); setModal(a); if (a.id_cidade) { api.get(`cidade?id_cidade=eq.${a.id_cidade}&select=estado&limit=1`).then(d => { if (d?.[0]?.estado) setUfAdv(d[0].estado); }).catch(()=>{}); } }

  async function salvar() {
    if (!form.nome?.trim()) { show(t("comum.nome_obrigatorio"), "error"); return; }
    if (form.contato && String(form.contato).trim()) {
      const c = String(form.contato).trim();
      const okContato = c.includes("@") ? emailValido(c) : telefoneValido(c);
      if (!okContato) { show(t(c.includes("@") ? "comum.email_invalido" : "comum.telefone_invalido"), "error"); return; }
    }
    setSaving(true);
    try {
      const body = { nome: form.nome.trim(), id_campo: form.id_campo?Number(form.id_campo):null, id_cidade: form.id_cidade?Number(form.id_cidade):null, contato: form.contato||null, observacoes: form.observacoes||null, id_time: idTime||null };
      if (modal === "novo") await api.post("adversario", body);
      else {
        await api.patch(`adversario?id_adversario=eq.${form.id_adversario}`, body);
        await limparCamposModulo("adversario", form.id_adversario, modal, form,
          ["contato", "observacoes"]);
      }
      show(t("comum.salvo")); setModal(null); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  if (loading) return <Spinner />;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        <BotoesImportExport readOnly={readOnly}
          onExportar={() => exportarExcel(
            (adversarios||[]).filter(a=>!a.data_fim).map(a => ({...a, campo: a.campo?.nome||""})),
            [
              { key:"id_adversario", label:"id",          width:8,  descricao:t("cadadv.planilha_id_desc") },
              { key:"nome",          label:"nome",        width:30, descricao:t("cadadv.planilha_nome_desc") },
              { key:"campo",         label:"campo",       width:30, descricao:t("cadadv.planilha_campo_desc") },
              { key:"contato",       label:"contato",     width:25, descricao:t("cadadv.planilha_contato_desc") },
              { key:"observacoes",   label:"observacoes", width:40, descricao:t("cadadv.planilha_obs_desc") },
            ],
            "adversarios",
            [t("comum.planilha_inst_atualiza"), t("comum.planilha_inst_cria"), t("cadadv.planilha_inst_campo")]
          )}
          onImportar={async (file) => {
            setLoadingImport("adversarios");
            try {
              const rows = await lerExcel(file);
              const erros = []; const validos = [];
              rows.forEach((row, i) => {
                const linha = i + 2;
                const nome = String(row["nome"]||"").trim();
                if (!nome) { erros.push({ linha, mensagem: t("comum.campo_nome_obrigatorio") }); return; }
                const campoNome = String(row["campo"]||"").trim();
                if (campoNome && !(campos||[]).find(c => c.nome.toUpperCase() === campoNome.toUpperCase()))
                  erros.push({ linha, mensagem: t("cadadversarios.erro_campo_nao_encontrado", { campo: campoNome }) });
                const contatoImp = String(row["contato"]||"").trim();
                if (contatoImp && !(contatoImp.includes("@") ? emailValido(contatoImp) : telefoneValido(contatoImp)))
                  erros.push({ linha, mensagem: t(contatoImp.includes("@") ? "comum.email_invalido" : "comum.telefone_invalido") });
                if (!erros.find(e => e.linha === linha)) validos.push(row);
              });
              setResultadoImport({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r.id_adversario).length, new: validos.filter(r=>!r.id_adversario).length }, _dados: validos });
            } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
          }}
          loadingImport={loadingImport==="adversarios"}
        />
        {!readOnly && <Btn onClick={abrirNovo}>{t("cadadversarios.novo_btn")}</Btn>}
      </div>
      <Input aria-label={t("comum.buscar_nome")} placeholder={`🔍 ${t("comum.buscar_nome")}`} value={busca} onChange={e => setBusca(e.target.value)}
        aria-label={t("comum.buscar_lista")} style={{ maxWidth:320 }} />
      <ModalImportacao readOnly={readOnly} resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving}/>
      <Card {...propsAtualizando(refreshing, { padding:0, overflow:"hidden" })}>
        {(adversarios||[]).length === 0 && !loading && !refreshing && (
          <EstadoVazio icone="👥" titulo={t("cadadversarios.vazio_titulo")}
            texto={t("cadadversarios.vazio_texto")}
            acaoLabel={!readOnly ? t("cadadversarios.cadastrar") : null} onAcao={!readOnly ? abrirNovo : null}/>
        )}
        <div style={{ display:"flex", flexDirection:"column", gap:10, padding:(adversarios||[]).length?14:0 }}>
          {(sortData((adversarios||[]).filter(a => !busca.trim() || _semAcento(a.nome).includes(_semAcento(busca))), _sk, _asc)||[]).map((a) => {
            const inativo = !!a.data_fim;
            return (
              <Card key={a.id_adversario} style={{ padding:12, display:"flex", alignItems:"center", gap:13, opacity: inativo ? 0.6 : 1 }}>
                <div style={{ width:48, height:48, borderRadius:12, background:C.surf2, border:`1px solid ${C.borderCampo}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, flexShrink:0 }}>🆚</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:7, flexWrap:"wrap" }}>
                    <span style={{ fontWeight:800, fontSize:16, color:C.cream }}>{a.nome}</span>
                    {a.cidade && <span style={{ fontSize:12, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.gold, border:`1px solid ${C.border}`, textTransform:"uppercase", letterSpacing:"0.04em" }}>{a.cidade.nome}/{a.cidade.estado}</span>}
                    {inativo && <span style={{ fontSize:12, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.dim, border:`1px solid ${C.border}` }}>{t("comum.inativo")}</span>}
                  </div>
                  {(a.campo?.nome || a.contato) && (
                    <div style={{ display:"flex", gap:14, flexWrap:"wrap", marginTop:4, fontSize:13, color:C.dim }}>
                      {a.campo?.nome && <span>📍 {a.campo.nome}</span>}
                      {a.contato && <span>📞 {a.contato}</span>}
                    </div>
                  )}
                  {a.observacoes && <div style={{ fontSize:13, color:C.dim, marginTop:3, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }} title={a.observacoes}>{a.observacoes}</div>}
                </div>
                {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"6px 12px", flexShrink:0 }} onClick={() => abrirEditar(a)}>{t("comum.editar")}</Btn>}
                {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"6px 12px", flexShrink:0, color:C.loss }} onClick={() => excluirCadastro({tabela:"adversario",idCol:"id_adversario",id:a.id_adversario,nome:a.nome,show,reload,confirmar,tr:t})}>{t("comum.excluir")}</Btn>}
              </Card>
            );
          })}
        </div>
      </Card>
      {modal && (
        <Modal title={modal === "novo" ? t("cadadversarios.modal_novo") : t("cadadversarios.modal_editar")} onClose={() => setModal(null)} bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={t("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} />
            <Select label={t("cadadversarios.campo")} value={form.id_campo||""} onChange={e => set("id_campo", e.target.value)}>
              <option value="">{t("comum.selecione")}</option>
              {(campos||[]).map(c => <option key={c.id_campo} value={c.id_campo}>{c.nome}</option>)}
            </Select>
            <Select label={t("comum.estado_uf")} value={ufAdv} onChange={e => { setUfAdv(e.target.value); set("id_cidade", ""); }}>
              {UFS_BR.map(u => <option key={u} value={u}>{u}</option>)}
            </Select>
            <Select label={t("comum.cidade")} value={form.id_cidade||""} onChange={e => set("id_cidade", e.target.value)}>
              <option value="">{cidades === null ? t("comum.carregando") : t("comum.selecione")}</option>
              {(cidades||[]).map(c => <option key={c.id_cidade} value={c.id_cidade}>{c.nome}</option>)}
            </Select>
            <Input label={t("cadadversarios.contato")} value={form.contato||""} onChange={e => set("contato", e.target.value)} />
            <Input label={t("comum.observacoes")} value={form.observacoes||""} onChange={e => set("observacoes", e.target.value)} />
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModal(null)}>{t("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? t("comum.salvando") : readOnly ? t("comum.somente_leitura") : t("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── CRUD CAMPOS ───────────────────────────────────────────────
export function CrudCampos({ idTime, show, readOnly }) {
  const { t } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const [busca, setBusca] = useState("");
  const { data: campos, loading, refreshing, reload } = useQuery(() => idTime ? api.get(`campo?id_time=eq.${idTime}&select=id_campo,nome,endereco,id_cidade,data_fim,observacoes,id_time,link_local,cidade(nome,estado)&order=nome.asc`) : Promise.resolve([]), [idTime]);
  const [ufCampo, setUfCampo] = useState("RS");
  const { data: cidades } = useQuery(() => ufCampo ? api.get(`cidade?estado=eq.${ufCampo}&select=id_cidade,nome,estado&order=nome.asc`) : Promise.resolve([]), [ufCampo]);
  // Base nacional completa (para a planilha de referência e validação da importação por nome+UF)
  const [cidadesBR, setCidadesBR] = useState([]);
  useEffect(() => { carregarTodasCidades().then(setCidadesBR).catch(()=>{}); }, []);
  const [_sk] = useState("nome"); const [_asc] = useState(true);
  const [modal, setModal]   = useState(null);
  const [form, setForm]     = useState({});
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function confirmarImport() {
    setSaving(true);
    try {
      const _linhas = resultadoImport._dados.map((row, _i) => {
        const cidadeNome = String(row.cidade||"").trim().toUpperCase();
        const ufRow = String(row.uf||"").trim().toUpperCase();
        let cidade = null;
        if (cidadeNome) {
          let cand = (cidadesBR||[]).filter(c => c.nome.toUpperCase() === cidadeNome);
          if (ufRow) cand = cand.filter(c => (c.estado||"").toUpperCase() === ufRow);
          cidade = cand[0] || null;
        }
        return { _linha: row._linha || _i + 2, id_campo: row.id_campo || null,
          nome: String(row.nome||"").trim(), endereco: row.endereco||null,
          id_cidade: cidade?.id_cidade||null };
      });
      await rpcTransacional("importar_campos", { p_id_time: idTime, p_linhas: _linhas });
      show(t("comum.registros_importados", { n: resultadoImport._dados.length })); setResultadoImport(null); reload();
    } catch(e) {
      setResultadoImport(resultadoFalhaImportacao(resultadoImport, e));
      show(e.message, "error");
    } finally { setSaving(false); }
  }

  function abrirNovo() { setForm({ nome:"", endereco:"", id_cidade:"", observacoes:"" }); setModal("novo"); }
  function abrirEditar(c) { setForm({ ...c, id_cidade: c.id_cidade?String(c.id_cidade):"" }); setModal(c); if (c.id_cidade) { api.get(`cidade?id_cidade=eq.${c.id_cidade}&select=estado&limit=1`).then(d => { if (d?.[0]?.estado) setUfCampo(d[0].estado); }).catch(()=>{}); } }

  async function salvar() {
    if (!form.nome) { show(t("comum.nome_obrigatorio"), "error"); return; }
    if (form.link_local && !linkLocalValido(form.link_local)) { show(t("cadcampos.link_invalido"), "error"); return; }
    setSaving(true);
    try {
      const body = { nome: form.nome, endereco: form.endereco||null, id_cidade: form.id_cidade?Number(form.id_cidade):null, link_local: form.link_local ? normalizarLink(form.link_local) : null, observacoes: form.observacoes||null, id_time: idTime||null };
      if (modal === "novo") await api.post("campo", body);
      else await api.patch(`campo?id_campo=eq.${form.id_campo}`, body);
      show(t("comum.salvo")); setModal(null); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  if (loading) return <Spinner />;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        <BotoesImportExport readOnly={readOnly}
          onExportar={() => exportarExcel(
            (campos||[]).map(c => ({...c, cidade: c.cidade ? `${c.cidade.nome}` : "", uf: c.cidade ? c.cidade.estado : ""})),
            [
              { key:"id_campo",  label:"id",       width:8,  descricao:t("cadcampos.planilha_id_desc") },
              { key:"nome",      label:"nome",     width:30, descricao:t("cadcampos.planilha_nome_desc") },
              { key:"endereco",  label:"endereco", width:40, descricao:t("cadcampos.planilha_endereco_desc") },
              { key:"uf",        label:"uf",       width:8,  descricao:t("cadcampos.planilha_uf_desc") },
              { key:"cidade",    label:"cidade",   width:25, descricao:t("cadcampos.planilha_cidade_desc") },
            ],
            "campos",
            [t("comum.planilha_inst_atualiza"), t("comum.planilha_inst_cria"), t("cadcampos.planilha_inst_cidade")]
          )}
          onImportar={async (file) => {
            setLoadingImport("campos");
            try {
              const rows = await lerExcel(file);
              const erros = []; const validos = [];
              rows.forEach((row, i) => {
                const linha = i + 2;
                const nome = String(row["nome"]||"").trim();
                if (!nome) { erros.push({ linha, mensagem: t("comum.campo_nome_obrigatorio") }); return; }
                const cidadeNome = String(row["cidade"]||"").trim();
                const ufRow = String(row["uf"]||"").trim().toUpperCase();
                if (cidadeNome) {
                  // Valida contra a base NACIONAL (não só o UF do dropdown da tela).
                  let candidatos = (cidadesBR||[]).filter(c => c.nome.toUpperCase() === cidadeNome.toUpperCase());
                  if (ufRow) candidatos = candidatos.filter(c => (c.estado||"").toUpperCase() === ufRow);
                  if (candidatos.length === 0) {
                    erros.push({ linha, mensagem: t("cadcampos.erro_cidade_nao_encontrada", { cidade: cidadeNome, uf: ufRow ? ` (${ufRow})` : "" }) });
                  } else if (candidatos.length > 1) {
                    erros.push({ linha, mensagem: t("cadcampos.erro_cidade_ambigua", { cidade: cidadeNome }) });
                  }
                }
                if (!erros.find(e => e.linha === linha)) validos.push(row);
              });
              setResultadoImport({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r.id_campo).length, new: validos.filter(r=>!r.id_campo).length }, _dados: validos });
            } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
          }}
          loadingImport={loadingImport==="campos"}
        />
        {!readOnly && <Btn onClick={abrirNovo}>{t("cadcampos.novo_btn")}</Btn>}
      </div>
      <Input aria-label={t("comum.buscar_nome")} placeholder={`🔍 ${t("comum.buscar_nome")}`} value={busca} onChange={e => setBusca(e.target.value)}
        aria-label={t("comum.buscar_lista")} style={{ maxWidth:320 }} />
      <ModalImportacao readOnly={readOnly} resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving}/>
      <Card {...propsAtualizando(refreshing, { padding:0, overflow:"hidden" })}>
        {(campos||[]).length === 0 && !loading && !refreshing && (
          <EstadoVazio icone="📍" titulo={t("cadcampos.vazio_titulo")}
            texto={t("cadcampos.vazio_texto")}
            acaoLabel={!readOnly ? t("cadcampos.cadastrar") : null} onAcao={!readOnly ? abrirNovo : null}/>
        )}
        <div style={{ display:"flex", flexDirection:"column", gap:10, padding:(campos||[]).length?14:0 }}>
          {(sortData((campos||[]).filter(c => !busca.trim() || _semAcento(c.nome).includes(_semAcento(busca)) || _semAcento(c.cidade?.nome).includes(_semAcento(busca))), _sk, _asc)||[]).map((c) => {
            const inativo = !!c.data_fim;
            return (
              <Card key={c.id_campo} style={{ padding:12, display:"flex", alignItems:"center", gap:13, opacity: inativo ? 0.6 : 1 }}>
                <div style={{ width:48, height:48, borderRadius:12, background:C.surf2, border:`1px solid ${C.borderCampo}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, flexShrink:0 }}>📍</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:7, flexWrap:"wrap" }}>
                    <span style={{ fontWeight:800, fontSize:16, color:C.cream }}>{c.nome}</span>
                    {c.cidade && <span style={{ fontSize:12, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.gold, border:`1px solid ${C.border}`, textTransform:"uppercase", letterSpacing:"0.04em" }}>{c.cidade.nome}/{c.cidade.estado}</span>}
                    {inativo && <span style={{ fontSize:12, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.dim, border:`1px solid ${C.border}` }}>{t("comum.inativo")}</span>}
                  </div>
                  {c.endereco && <div style={{ fontSize:13, color:C.dim, marginTop:4 }}>{c.endereco}</div>}
                  {c.link_local && <a href={c.link_local} target="_blank" rel="noopener noreferrer" style={{ fontSize:13, color:C.gold, marginTop:4, display:"inline-block", textDecoration:"none" }}>🔗 {t("comum.abrir_mapa")}</a>}
                </div>
                {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"6px 12px", flexShrink:0 }} onClick={() => abrirEditar(c)}>{t("comum.editar")}</Btn>}
                {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"6px 12px", flexShrink:0, color:C.loss }} onClick={() => excluirCadastro({tabela:"campo",idCol:"id_campo",id:c.id_campo,nome:c.nome,show,reload,confirmar,tr:t})}>{t("comum.excluir")}</Btn>}
              </Card>
            );
          })}
        </div>
      </Card>
      {modal && (
        <Modal title={modal === "novo" ? t("cadcampos.modal_novo") : t("cadcampos.modal_editar")} onClose={() => setModal(null)} bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={t("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} />
            <Input label={t("cadcampos.endereco")} value={form.endereco||""} onChange={e => set("endereco", e.target.value)} />
            <Input label={t("cadcampos.link_label")} value={form.link_local||""} onChange={e => set("link_local", e.target.value)} placeholder="https://maps.google.com/..." />
            <div style={{ fontSize:12, color:C.dim, marginTop:-4 }}>{t("cadcampos.link_dica")}</div>
            <Select label={t("comum.estado_uf")} value={ufCampo} onChange={e => { setUfCampo(e.target.value); set("id_cidade", ""); }}>
              {UFS_BR.map(u => <option key={u} value={u}>{u}</option>)}
            </Select>
            <Select label={t("comum.cidade")} value={form.id_cidade||""} onChange={e => set("id_cidade", e.target.value)}>
              <option value="">{cidades === null ? t("comum.carregando") : t("comum.selecione")}</option>
              {(cidades||[]).map(c => <option key={c.id_cidade} value={c.id_cidade}>{c.nome}</option>)}
            </Select>
            <Input label={t("comum.observacoes")} value={form.observacoes||""} onChange={e => set("observacoes", e.target.value)} />
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModal(null)}>{t("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? t("comum.salvando") : readOnly ? t("comum.somente_leitura") : t("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── CRUD TIMES INTERNOS (turma fechada) ──────────────────────
// Times internos pertencem ao TIME (histórico plurianual). Só os
// sem data_fim aparecem ao montar um jogo do encontro. Tela isolada,
// usada apenas quando o time é do tipo turma fechada.
export function CrudTimesInternos({ idTime, show, readOnly }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const { data: times, loading, refreshing, reload } = useQuery(() => idTime ? api.get(`time_interno?id_time=eq.${idTime}&select=id_time_interno,id_time,nome,cor,data_inicio,data_fim,observacao,criado_em&order=data_fim.asc.nullsfirst,nome.asc`) : Promise.resolve([]), [idTime]);
  const [modal, setModal]   = useState(null);
  const [form, setForm]     = useState({});
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function confirmarImport() {
    const dados = resultadoImport?._dados || [];
    setSaving(true);
    try {
      const _linhas = dados.map((row, _i) => ({ _linha: row._linha || _i + 2,
        id_time_interno: row["id"] || null, nome: String(row["nome"]||"").trim(),
        cor: String(row["cor"]||"").trim() || null,
        data_inicio: row["data_inicio"] || null, data_fim: row["data_fim"] || null,
        observacao: String(row["observacao"]||"").trim() || null }));
      await rpcTransacional("importar_times_internos", { p_id_time: idTime, p_linhas: _linhas });
      show(tr("comum.importacao_concluida")); setResultadoImport(null); reload();
    } catch(e) {
      setResultadoImport(resultadoFalhaImportacao(resultadoImport, e));
      show(e.message, "error");
    } finally { setSaving(false); }
  }


  function abrirNovo() { setForm({ nome:"", cor:"#E8A020", data_inicio:"", data_fim:"", observacao:"" }); setModal("novo"); }
  function abrirEditar(ti) {
    setForm({
      ...ti,
      data_inicio: ti.data_inicio ? String(ti.data_inicio).split("T")[0] : "",
      data_fim:    ti.data_fim ? String(ti.data_fim).split("T")[0] : "",
      cor: ti.cor || "#E8A020",
      observacao: ti.observacao || "",
    });
    setModal(ti);
  }

  async function salvar() {
    if (!form.nome || !form.nome.trim()) { show(tr("comum.nome_obrigatorio"), "error"); return; }
    setSaving(true);
    try {
      const body = {
        nome: form.nome.trim(),
        cor: form.cor || null,
        data_inicio: form.data_inicio || null,
        data_fim: form.data_fim || null,
        observacao: form.observacao || null,
        id_time: idTime || null,
      };
      if (modal === "novo") await api.post("time_interno", body);
      else await api.patch(`time_interno?id_time_interno=eq.${form.id_time_interno}`, body);
      show(tr("comum.salvo")); setModal(null); reload();
    } catch (e) { show(e.message, "error"); } finally { setSaving(false); }
  }

  if (loading) return <Spinner />;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        {dialogo}
        <div style={{ fontSize:13, color:C.dim }}>{tr("timesint.descricao")}</div>
        <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
          <BotoesImportExport readOnly={readOnly}
            onExportar={() => exportarExcel(
              (times||[]),
              [
                { key:"id_time_interno", label:"id",          width:8,  descricao:tr("timesint.planilha_id_desc") },
                { key:"nome",            label:"nome",        width:25, descricao:tr("timesint.planilha_nome_desc") },
                { key:"cor",             label:"cor",         width:12, descricao:tr("timesint.planilha_cor_desc") },
                { key:"data_inicio",     label:"data_inicio", width:14, descricao:tr("timesint.planilha_inicio_desc") },
                { key:"data_fim",        label:"data_fim",    width:14, descricao:tr("timesint.planilha_fim_desc") },
                { key:"observacao",      label:"observacao",  width:30, descricao:tr("timesint.planilha_obs_desc") },
              ],
              tr("timesint.arquivo"),
              [tr("timesint.planilha_inst1"), tr("timesint.planilha_inst2"), tr("timesint.planilha_inst3")]
            )}
            onImportar={async (file) => {
              setLoadingImport("ti");
              try {
                const rows = await lerExcel(file);
                const erros = []; const validos = [];
                rows.forEach((row, i) => {
                  const linha = i + 2;
                  if (!String(row["nome"]||"").trim()) { erros.push({ linha, mensagem: tr("comum.campo_nome_obrigatorio") }); return; }
                  validos.push(row);
                });
                setResultadoImport({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r["id"]).length, new: validos.filter(r=>!r["id"]).length }, _dados: validos });
              } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
            }}
            loadingImport={loadingImport==="ti"}
          />
          {!readOnly && <Btn onClick={abrirNovo}>{tr("timesint.novo_btn")}</Btn>}
        </div>
      </div>
      <ModalImportacao readOnly={readOnly} resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImport} salvando={saving}/>
      <Card {...propsAtualizando(refreshing, { padding:0, overflow:"hidden" })}>
        {(times||[]).length === 0 && !loading && !refreshing && (
          <EstadoVazio icone="🎽" titulo={tr("timesint.vazio_titulo")}
            texto={tr("timesint.vazio_texto")}
            acaoLabel={!readOnly ? tr("timesint.cadastrar_btn") : null} onAcao={!readOnly ? abrirNovo : null}/>
        )}
        <div style={{ display:"flex", flexDirection:"column", gap:10, padding:(times||[]).length?14:0 }}>
          {(times||[]).map((ti) => {
            const inativo = !!ti.data_fim;
            return (
              <Card key={ti.id_time_interno} style={{ padding:12, display:"flex", alignItems:"center", gap:13, opacity: inativo ? 0.6 : 1 }}>
                {/* Avatar na cor real do time interno */}
                <div style={{ width:48, height:48, borderRadius:"50%", background:ti.cor||C.surf2, border:`2px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, flexShrink:0 }}>🎽</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                    <span style={{ fontWeight:800, fontSize:16, color:C.cream }}>{ti.nome}</span>
                    {inativo
                      ? <span style={{ fontSize:12, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.dim, border:`1px solid ${C.border}` }}>{tr("timesint.encerrado")}</span>
                      : <span style={{ fontSize:12, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.win+"22", color:C.win, border:`1px solid ${C.win}` }}>{tr("comum.ativo")}</span>}
                  </div>
                  <div style={{ fontSize:13, color:C.dim, marginTop:4 }}>
                    {inativo
                      ? `${ti.data_inicio ? fmtDataParede(ti.data_inicio) : "—"} — ${fmtDataParede(ti.data_fim)}`
                      : (ti.data_inicio ? tr("timesint.desde_data", { data: fmtDataParede(ti.data_inicio) }) : "—")}
                  </div>
                </div>
                {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"6px 12px", flexShrink:0 }} onClick={() => abrirEditar(ti)}>{tr("comum.editar")}</Btn>}
                {!readOnly && !ti.data_fim && <Btn variant="secondary" style={{ fontSize:12, padding:"6px 12px", flexShrink:0, color:C.loss }} onClick={async()=>{ if(!(await confirmar(tr("timesint.encerrar_confirma", { nome: ti.nome }), { perigoso:true, textoOk:tr("timesint.encerrar") })))return; try{ exigirLinhas(await api.patch(`time_interno?id_time_interno=eq.${ti.id_time_interno}`,{data_fim:hojeLocalYMD()}), tr("timesint.encerrar_erro_sem_permissao")); show(tr("timesint.encerrado_msg")); reload(); }catch(e){ show(tr("timesint.encerrar_erro", { msg: e.message }),"error"); } }}>{tr("timesint.encerrar")}</Btn>}
                {!readOnly && <Btn variant="secondary" style={{ fontSize:12, padding:"6px 12px", flexShrink:0, color:C.loss }} onClick={() => excluirCadastro({tabela:"time_interno",idCol:"id_time_interno",id:ti.id_time_interno,nome:ti.nome,show,reload,confirmar,tr})}>{tr("comum.excluir")}</Btn>}
              </Card>
            );
          })}
        </div>
      </Card>
      {modal && (
        <Modal title={modal === "novo" ? tr("timesint.modal_novo") : tr("timesint.modal_editar")} onClose={() => setModal(null)} bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={tr("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} placeholder={tr("timesint.nome_placeholder")} />
            <div>
              <label htmlFor="timesint-cor" style={{ display:"block", fontSize:13, color:C.dim, marginBottom:6 }}>{tr("timesint.cor")}</label>
              <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                <input id="timesint-cor" type="color" aria-label={tr("timesint.cor_aria")} value={form.cor||"#E8A020"} onChange={e => set("cor", e.target.value)} style={{ width:48, height:38, border:`1px solid ${C.border}`, borderRadius:8, background:C.surf2, cursor:"pointer" }} />
                <Input value={form.cor||""} onChange={e => set("cor", e.target.value)} placeholder="#E8A020" style={{ flex:1 }} />
              </div>
            </div>
            <Input label={tr("timesint.data_inicio")} type="date" value={form.data_inicio||""} onChange={e => set("data_inicio", e.target.value)} />
            <Input label={tr("timesint.encerrado_em_label")} type="date" value={form.data_fim||""} onChange={e => set("data_fim", e.target.value)} />
            <Input label={tr("comum.observacao")} value={form.observacao||""} onChange={e => set("observacao", e.target.value)} />
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModal(null)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? tr("comum.salvando") : readOnly ? tr("comum.somente_leitura") : tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── ENCONTROS (turma fechada) ────────────────────────────────
// Lista de encontros (como a lista de partidas) → abre a ficha do dia.
// A ficha tem: jogos do rodízio (placar entre times internos) +
// estatísticas agregadas por jogador no dia + validações.
export function CrudPosicoes({ idTime, show, readOnly }) {
  const { t } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  // Tela de CONSULTA: o admin apenas visualiza as posições do tipo do seu time.
  // A gestão de posições é feita pelo super admin (no cadastro do Tipo de Time).
  const { data: _timeInfoP } = useQuery(() => idTime ? api.get(`time?id_time=eq.${idTime}&select=id_tipo_time,id_subtipo&limit=1`) : Promise.resolve([]), [idTime]);
  const _tipoTimeP = _timeInfoP?.[0]?.id_subtipo || _timeInfoP?.[0]?.id_tipo_time;
  const { data: _tiposP } = useQuery(() => api.get(`tipo_time?select=id_tipo_time,descricao`));
  const _tipoNomeP = (_tiposP||[]).find(tp => String(tp.id_tipo_time) === String(_tipoTimeP))?.descricao;
  const { data: posicoes, loading, refreshing, reload } = useQuery(() =>
    _tipoTimeP ? api.get(`posicao?id_tipo_time=eq.${_tipoTimeP}&select=id_posicao,nome,descricao,ordem,id_posicao_pai,data_fim,observacoes,id_tipo_time&order=ordem.asc,nome.asc`) : Promise.resolve([]), [_tipoTimeP]
  );
  // Mapa id_posicao → nome, para resolver o grupo pai no front (evita self-join frágil do PostgREST)
  const posicoesAtivas = posicoesSomenteAtivas(posicoes);
  const qtdOcultas = (posicoes||[]).length - posicoesAtivas.length;
  const mapaPosicoes = React.useMemo(() => {
    const m = {};
    (posicoes||[]).forEach(p => { m[p.id_posicao] = nomePosicaoLimpo(p.nome); });
    return m;
  }, [posicoes]);
  const [modal, setModal]   = useState(null);
  const [form, setForm]     = useState({});
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  function abrirNovo() { setForm({ nome:"", descricao:"", ordem:"", id_posicao_pai:"" }); setModal("novo"); }
  function abrirEditar(p) { setForm({ ...p, id_posicao_pai: p.id_posicao_pai ? String(p.id_posicao_pai) : "" }); setModal(p); }

  async function salvar() {
    if (!form.nome?.trim()) { show(t("comum.nome_obrigatorio"), "error"); return; }
    // Não duplicar posição no mesmo tipo (nome normalizado), nem ao renomear.
    const repetida = posicoesAtivas.find(p => nomeNormalizado(p.nome) === nomeNormalizado(form.nome) && p.id_posicao !== form.id_posicao);
    if (repetida) { show(t("posicoes.ja_existe", { nome: repetida.nome }), "error"); return; }
    setSaving(true);
    try {
      const body = { nome: form.nome.trim(), descricao: form.descricao || null, ordem: form.ordem ? Number(form.ordem) : null, id_posicao_pai: form.id_posicao_pai ? Number(form.id_posicao_pai) : null, id_tipo_time: _tipoTimeP || null };
      if (modal === "novo") await api.post("posicao", body);
      else await api.patch(`posicao?id_posicao=eq.${form.id_posicao}`, body);
      show(t("comum.salvo")); setModal(null); reload();
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  async function inativar(p) {
    if (!(await confirmar(t("cadposicoes.inativar_confirma", { nome: p.nome }), { perigoso:true, textoOk:t("comum.inativar") }))) return;
    try { await api.patch(`posicao?id_posicao=eq.${p.id_posicao}`, { data_fim: hojeLocalYMD() }); show(t("comum.inativado")); reload(); }
    catch (e) { show(e.message, "error"); }
  }

  if (loading) return <Spinner />;

  const grupos = posicoesAtivas.filter(p => !p.id_posicao_pai);
  const filhas  = posicoesAtivas.filter(p =>  p.id_posicao_pai);

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {dialogo}
      <div style={{ background:C.surf2, border:`1px solid ${C.borderCampo}`, borderRadius:8, padding:"10px 14px", fontSize:13, color:C.dim }}>
        ℹ️ {t("cadposicoes.info_antes")}{_tipoNomeP ? <> (<b style={{color:C.cream}}>{_tipoNomeP}</b>)</> : ""} {t("cadposicoes.info_depois")}
      </div>
      {qtdOcultas > 0 && (
        <div style={{ fontSize:13, color:C.dim }}>ℹ️ {t("cadposicoes.ocultas", { n: qtdOcultas })}</div>
      )}
      {posicoesAtivas.length === 0 && (
        <div style={{ fontSize:13, color:C.gold, background:C.gold+"18", border:`1px solid ${C.gold}55`, borderRadius:8, padding:"10px 12px" }}>{t("cadposicoes.nenhuma_ativa")}</div>
      )}
      {[t("cadposicoes.grupos"), t("cadposicoes.detalhadas")].map((titulo, gi) => {
        const lista = gi === 0 ? grupos : filhas;
        if (!lista.length) return null;
        return (
          <div key={titulo}>
            <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:10, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{titulo}</div>
            <Card {...propsAtualizando(refreshing, { padding:0, overflow:"hidden" })}>
              <div style={{ display:"flex", flexDirection:"column", gap:8, padding:14 }}>
                {lista.map((p) => {
                  const inativo = !!p.data_fim;
                  return (
                    <div key={p.id_posicao} style={{ display:"flex", alignItems:"center", gap:12, background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"10px 12px", opacity: inativo ? 0.55 : 1 }}>
                      <div style={{ width:28, height:28, borderRadius:7, background:C.surf2, border:`1px solid ${C.borderCampo}`, color:C.gold, fontWeight:800, fontSize:14, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>{p.ordem ?? "—"}</div>
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ display:"flex", alignItems:"center", gap:7, flexWrap:"wrap" }}>
                          <span style={{ fontWeight:700, fontSize:15, color:C.cream }}>{nomePosicaoExibicao(t, p.nome)}</span>
                          {mapaPosicoes[p.id_posicao_pai] && <span style={{ fontSize:12, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.gold, border:`1px solid ${C.border}`, textTransform:"uppercase", letterSpacing:"0.04em" }}>{nomePosicaoExibicao(t, mapaPosicoes[p.id_posicao_pai])}</span>}
                          {inativo && <span style={{ fontSize:12, fontWeight:700, padding:"2px 8px", borderRadius:5, background:C.surf2, color:C.dim, border:`1px solid ${C.border}` }}>{t("comum.inativa")}</span>}
                        </div>
                        {p.descricao && <div style={{ fontSize:13, color:C.dim, marginTop:2 }}>{descricaoPosicaoExibicao(t, p.descricao)}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        );
      })}
      {modal && (
        <Modal title={modal === "novo" ? t("cadposicoes.modal_novo") : t("cadposicoes.modal_editar")} onClose={() => setModal(null)} bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={t("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} />
            <Input label={t("cadposicoes.descricao_label")} value={form.descricao||""} onChange={e => set("descricao", e.target.value)} placeholder={t("cadposicoes.descricao_placeholder")} />
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={t("cadposicoes.ordem")} type="number" min="1" value={form.ordem||""} onChange={e => set("ordem", e.target.value)} />
              <Select label={t("cadposicoes.grupo_pai")} value={form.id_posicao_pai||""} onChange={e => set("id_posicao_pai", e.target.value)}>
                <option value="">{t("cadposicoes.e_grupo")}</option>
                {grupos.map(p => <option key={p.id_posicao} value={p.id_posicao}>{nomePosicaoExibicao(t, p.nome)}</option>)}
              </Select>
            </div>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModal(null)}>{t("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? t("comum.salvando") : readOnly ? t("comum.somente_leitura") : t("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── CRUD TEMPORADAS ───────────────────────────────────────────
export function CrudTemporadas({ idTime, show, readOnly, ehTurmaFechada, onMudou }) {
  const { t: tr } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const { data: temporadas, loading, refreshing, reload } = useQuery(() =>
    idTime ? temporadasAdmin(idTime) : Promise.resolve([]),
    [idTime]
  );
  const { data: times, reload: reloadTimesCrud } = useQuery(() => idTime ? timeAdmin(idTime) : Promise.resolve([]), [idTime]);
  const [_sk, _setSk] = useState("data_inicio"); const [_asc, _setAsc] = useState(false);
  const [modal, setModal]   = useState(null);
  const [form, setForm]     = useState({});
  const [saving, setSaving] = useState(false);
  const [loadingImport, setLoadingImport] = useState(null);
  const [resultadoImport, setResultadoImport] = useState(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function confirmarImportTemporadas() {
    setSaving(true);
    try {
      const _linhas = resultadoImport._dados.map((row, _i) => ({
        _linha: row._linha || _i + 2, id_temporada: row.id_temporada || null,
        nome: String(row.nome||"").trim(), data_inicio: row.data_inicio||null,
        data_fim: row.data_fim||null, publico: publicoImportado(row.publico),
        tecnico: row.tecnico||null, presidente: row.presidente||null,
        vice_presidente: row.vice_presidente||null, financeiro: row.financeiro||null,
        vice_financeiro: row.vice_financeiro||null, marca_jogos: row.marca_jogos||null,
        resp_redes_sociais: row.resp_redes_sociais||null, resp_eventos: row.resp_eventos||null,
        escudo_url: row.id_temporada ? null : escudoNovaTemporada(times?.[0], row.escudo_url) }));
      await rpcTransacional("importar_temporadas", { p_id_time: idTime, p_linhas: _linhas });
      show(tr(resultadoImport._dados.length === 1 ? "temporada.importadas_sing" : "temporada.importadas_plur", { n: resultadoImport._dados.length })); setResultadoImport(null); reload(); onMudou && onMudou();
    } catch(e) {
      setResultadoImport(resultadoFalhaImportacao(resultadoImport, e));
      show(e.message, "error");
    } finally { setSaving(false); }
  }

  function abrirNovo() {
    const t = times?.[0];
    // Trava: time normal precisa definir o modo de registro de gols antes de criar temporada.
    if (!ehTurmaFechada && t && !t.modo_gol) {
      show(tr("temporada.erro_modo_gol"), "error");
      return;
    }
    const ultima = temporadas?.[0]; // mais recente (ordenado por data_inicio desc)
    setForm({ nome:"", id_time: t ? String(t.id_time) : "", data_inicio:"", data_fim:"", publico: false, // v1.75: temporada nova nasce privada
      // Decisão do dono (v1.65): escudo da temporada nova é o padrão do
      // time, não o da última temporada (uniformes seguem herdando).
      escudo_url: escudoNovaTemporada(t),
      uniforme_1_url: ultima?.uniforme_1_url || null,
      uniforme_2_url: ultima?.uniforme_2_url || null,
      uniforme_3_url: ultima?.uniforme_3_url || null,
      tecnico: t?.tecnico||"", presidente: t?.presidente||"", vice_presidente: t?.vice_presidente||"", financeiro: t?.financeiro||"", vice_financeiro: t?.vice_financeiro||"", marca_jogos: t?.marca_jogos||"", resp_redes_sociais: t?.resp_redes_sociais||"", resp_eventos: t?.resp_eventos||"", observacoes:"" });
    setModal("novo");
  }
  function abrirEditar(t) { setForm({ ...t, publico: t.publico !== false, uniforme_1_url: t.uniforme_1_url||null, uniforme_2_url: t.uniforme_2_url||null, uniforme_3_url: t.uniforme_3_url||null, escudo_url: t.escudo_url||null, id_time: t.id_time ? String(t.id_time) : "" }); setModal(t); }

  async function salvar() {
    if (!form.nome || !form.data_inicio || !form.data_fim) { show(tr("temporada.erro_obrigatorios"), "error"); return; }
    if (String(form.data_inicio).slice(0,10) > String(form.data_fim).slice(0,10)) { show(tr("temporada.erro_datas"), "error"); return; }
    setSaving(true);
    try {
      const body = { nome: form.nome, id_time: idTime || (form.id_time ? Number(form.id_time) : null), data_inicio: form.data_inicio, data_fim: form.data_fim, publico: form.publico !== false, uniforme_1_url: form.uniforme_1_url||null, uniforme_2_url: form.uniforme_2_url||null, uniforme_3_url: form.uniforme_3_url||null, escudo_url: form.escudo_url||null, tecnico: form.tecnico||null, presidente: form.presidente||null, vice_presidente: form.vice_presidente||null, financeiro: form.financeiro||null, vice_financeiro: form.vice_financeiro||null, marca_jogos: form.marca_jogos||null, resp_redes_sociais: form.resp_redes_sociais||null, resp_eventos: form.resp_eventos||null, observacoes: form.observacoes||null };
      if (modal === "novo") await api.post("temporada", body);
      else {
        await api.patch(`temporada?id_temporada=eq.${form.id_temporada}`, body);
        await limparCamposModulo("temporada", form.id_temporada, modal, form,
          ["observacoes", "financeiro", "vice_financeiro"]);
      }
      show(tr("comum.salvo")); setModal(null); reload(); onMudou && onMudou();
    } catch (e) { show(tr("temporada.erro_salvar"), "error"); }
    finally { setSaving(false); }
  }

  if (loading) return <Spinner />;

  return (
    <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
      {/* Modo de gols pendente: o admin resolve aqui mesmo antes de criar temporada */}
      {!ehTurmaFechada && times?.[0] && !times[0].modo_gol && !readOnly && (
        <EscolherModoGol idTime={idTime} time={times[0]} show={show} onDefinido={()=>reloadTimesCrud()} compacto />
      )}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
        <BotoesImportExport readOnly={readOnly}
          onExportar={() => exportarExcel(
            temporadas||[],
            [
              { key:"id_temporada",      label:"id",                width:8,  descricao:tr("temporada.planilha_id") },
              { key:"nome",              label:"nome",              width:25, descricao:tr("temporada.planilha_nome") },
              { key:"data_inicio",       label:"data_inicio",       width:14, descricao:tr("temporada.planilha_inicio") },
              { key:"data_fim",          label:"data_fim",          width:14, descricao:tr("temporada.planilha_fim") },
              { key:"tecnico",           label:"tecnico",           width:20, descricao:tr("temporada.planilha_tecnico") },
              { key:"presidente",        label:"presidente",        width:20, descricao:tr("temporada.planilha_presidente") },
              { key:"vice_presidente",   label:"vice_presidente",   width:20, descricao:tr("temporada.planilha_vice_presidente") },
              { key:"financeiro",        label:"financeiro",        width:20, descricao:tr("temporada.planilha_financeiro") },
              { key:"vice_financeiro",   label:"vice_financeiro",   width:20, descricao:tr("temporada.planilha_vice_financeiro") },
              { key:"marca_jogos",       label:"marca_jogos",       width:20, descricao:tr("temporada.planilha_marca_jogos") },
              { key:"resp_redes_sociais",label:"resp_redes_sociais",width:20, descricao:tr("temporada.planilha_redes") },
              { key:"resp_eventos",      label:"resp_eventos",      width:20, descricao:tr("temporada.planilha_eventos") },
            ],
            "temporadas",
            [tr("temporada.planilha_inst1"), tr("temporada.planilha_inst2"), tr("temporada.planilha_inst3")]
          )}
          onImportar={async (file) => {
            setLoadingImport("temporadas");
            try {
              const rows = await lerExcel(file);
              const erros = []; const validos = [];
              rows.forEach((row, i) => {
                const linha = i + 2;
                if (!String(row["nome"]||"").trim()) erros.push({ linha, mensagem: tr("temporada.campo_obrigatorio", { campo: "nome" }) });
                if (!String(row["data_inicio"]||"").trim()) erros.push({ linha, mensagem: tr("temporada.campo_obrigatorio", { campo: "data_inicio" }) });
                if (!String(row["data_fim"]||"").trim()) erros.push({ linha, mensagem: tr("temporada.campo_obrigatorio", { campo: "data_fim" }) });
                const _dIni = String(row["data_inicio"]||"").slice(0,10), _dFim = String(row["data_fim"]||"").slice(0,10);
                if (/^\d{4}-\d{2}-\d{2}$/.test(_dIni) && /^\d{4}-\d{2}-\d{2}$/.test(_dFim) && _dIni > _dFim)
                  erros.push({ linha, mensagem: tr("temporada.erro_datas") });
                if (!erros.find(e => e.linha === linha)) validos.push(row);
              });
              setResultadoImport({ erros, validos: validos.length, resumo: { upd: validos.filter(r=>r.id_temporada).length, new: validos.filter(r=>!r.id_temporada).length }, _dados: validos });
            } catch(e) { show(e.message, "error"); } finally { setLoadingImport(null); }
          }}
          loadingImport={loadingImport==="temporadas"}
        />
        {!readOnly && <Btn onClick={abrirNovo}>+ {tr("temporada.nova")}</Btn>}
      </div>
      {dialogo}
      <ModalImportacao readOnly={readOnly} resultado={resultadoImport} onClose={() => setResultadoImport(null)} onConfirmar={confirmarImportTemporadas} salvando={saving}/>
      <Card {...propsAtualizando(refreshing, { padding:0, overflow:"hidden" })}>
        {(temporadas||[]).length === 0 && !loading && !refreshing && (
          <EstadoVazio icone="📆" titulo={tr("temporada.vazia_titulo")}
            texto={tr("temporada.vazia_texto")}
            acaoLabel={!readOnly ? tr("temporada.criar") : null} onAcao={!readOnly ? abrirNovo : null}/>
        )}
        {/* Ordenação compacta */}
        {(temporadas||[]).length > 1 && (
          <div style={{ display:"flex", alignItems:"center", gap:8, padding:"12px 16px", borderBottom:`1px solid ${C.border}` }}>
            <span style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700 }}>{tr("comum.ordenar")}</span>
            <button type="button" aria-pressed={_sk==="data_inicio"&&!_asc} onClick={()=>{_setSk("data_inicio"); _setAsc(false);}} style={{ background: _sk==="data_inicio"&&!_asc?C.gold:C.surf2, color: _sk==="data_inicio"&&!_asc?"#0B3D2E":C.dim, border:"none", borderRadius:6, padding:"5px 10px", minHeight:24, fontFamily:"inherit", fontSize:12, fontWeight:700, cursor:"pointer" }}>{tr("temporada.mais_recentes")}</button>
            <button type="button" aria-pressed={_sk==="data_inicio"&&_asc} onClick={()=>{_setSk("data_inicio"); _setAsc(true);}} style={{ background: _sk==="data_inicio"&&_asc?C.gold:C.surf2, color: _sk==="data_inicio"&&_asc?"#0B3D2E":C.dim, border:"none", borderRadius:6, padding:"5px 10px", minHeight:24, fontFamily:"inherit", fontSize:12, fontWeight:700, cursor:"pointer" }}>{tr("temporada.mais_antigas")}</button>
            <button type="button" aria-pressed={_sk==="nome"} onClick={()=>{_setSk("nome"); _setAsc(true);}} style={{ background: _sk==="nome"?C.gold:C.surf2, color: _sk==="nome"?"#0B3D2E":C.dim, border:"none", borderRadius:6, padding:"5px 10px", minHeight:24, fontFamily:"inherit", fontSize:12, fontWeight:700, cursor:"pointer" }}>{tr("comum.nome_label").replace(" *","")}</button>
          </div>
        )}

        {/* Lista de temporadas em cards (2 linhas cada) */}
        <div style={{ display:"flex", flexDirection:"column", gap:12, padding:16 }}>
          {(sortData(temporadas, _sk, _asc)||[]).map((t) => {
            const h = hojeLocalYMD();
            const ini = t.data_inicio ? String(t.data_inicio).split("T")[0] : null;
            const fim = t.data_fim ? String(t.data_fim).split("T")[0] : null;
            const atual = ini && ini <= h && (!fim || fim >= h);
            const fmt = (d) => d ? new Date(String(d).slice(0,10)+"T12:00:00Z").toLocaleDateString(localeNerd(),{timeZone:"UTC"}) : "—";
            const uniformes = [
              { url: t.uniforme_1_url, label:tr("temporada.uniforme_n", { n: 1 }), curto:tr("temporada.uniforme_curto", { n: 1 }) },
              { url: t.uniforme_2_url, label:tr("temporada.uniforme_n", { n: 2 }), curto:tr("temporada.uniforme_curto", { n: 2 }) },
              { url: t.uniforme_3_url, label:tr("temporada.uniforme_n", { n: 3 }), curto:tr("temporada.uniforme_curto", { n: 3 }) },
            ].filter(u => u.url);
            const comissao = [
              [tr("temporada.tecnico"), t.tecnico], [tr("temporada.presidente"), t.presidente], [tr("temporada.vice_pres"), t.vice_presidente],
              [tr("temporada.financeiro"), t.financeiro], [tr("temporada.vice_fin"), t.vice_financeiro], [tr("temporada.marca_jogos"), t.marca_jogos],
              [tr("temporada.redes"), t.resp_redes_sociais], [tr("temporada.eventos"), t.resp_eventos],
            ].filter(([,v]) => v);
            return (
              <div key={t.id_temporada} style={{ background:C.surface, border:`1px solid ${atual?C.gold:C.border}`, borderRadius:12, overflow:"hidden" }}>
                {/* Linha 1 — identidade: escudo + nome + período + ações */}
                <div style={{ display:"flex", alignItems:"center", gap:14, padding:14, background: atual ? C.gold+"11" : "transparent" }}>
                  {t.escudo_url
                    ? <img loading="lazy" decoding="async" src={t.escudo_url} alt={tr("temporada.escudo_alt", { nome: t.nome })} style={{ width:56, height:56, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}`, flexShrink:0 }}/>
                    : <div style={{ width:56, height:56, borderRadius:"50%", background:C.surf2, border:`2px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:26, flexShrink:0 }}>🏆</div>
                  }
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                      <span style={{ fontWeight:800, fontSize:17, color:C.gold }}>{t.nome}</span>
                      {atual && <span style={{ fontSize:12, background:C.gold+"22", border:`1px solid ${C.gold}`, color:C.gold, borderRadius:4, padding:"1px 6px", fontWeight:700 }}>{tr("temporada.atual")}</span>}
                      <span role="img" aria-label={t.publico !== false ? tr("temporada.publica") : tr("temporada.privada")} title={t.publico !== false ? tr("temporada.publica") : tr("temporada.privada")} style={{ fontSize:13 }}>{t.publico !== false ? "🌐" : "🔒"}</span>
                    </div>
                    <div style={{ fontSize:13, color:C.dim, marginTop:3 }}>{fmt(t.data_inicio)} &nbsp;—&nbsp; {fmt(t.data_fim)}</div>
                  </div>
                  {!readOnly && <Btn variant="secondary" style={{ fontSize:13, padding:"7px 14px", flexShrink:0 }} onClick={() => abrirEditar(t)}>{tr("comum.editar")}</Btn>}
                  {!readOnly && <Btn variant="secondary" style={{ fontSize:13, padding:"7px 14px", flexShrink:0, color:C.loss }} onClick={() => excluirTemporada({id:t.id_temporada,nome:t.nome,show,reload,onMudou,confirmar,tr})}>{tr("comum.excluir")}</Btn>}
                </div>

                {/* Linha 2 — uniformes em destaque + comissão */}
                {(uniformes.length > 0 || comissao.length > 0) && (
                  <div style={{ display:"flex", gap:16, flexWrap:"wrap", padding:"12px 14px", borderTop:`1px solid ${C.border}`, alignItems:"flex-start" }}>
                    {uniformes.length > 0 && (
                      <div style={{ display:"flex", gap:12 }}>
                        {uniformes.map((u,ui) => (
                          <div key={ui} style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:4 }}>
                            <img loading="lazy" decoding="async" src={u.url} alt={u.label} style={{ width:46, height:46, objectFit:"contain", background:C.surf2, borderRadius:8, border:`1px solid ${C.border}`, padding:3 }}/>
                            <span style={{ fontSize:12, color:C.dim }}>{u.curto}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {comissao.length > 0 && (
                      <div style={{ flex:1, minWidth:180, display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(130px, 1fr))", gap:"6px 14px" }}>
                        {comissao.map(([label,val]) => (
                          <div key={label} style={{ minWidth:0 }}>
                            <span style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.06em", fontWeight:700, display:"block" }}>{label}</span>
                            <span style={{ fontSize:13, color:C.cream, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", display:"block" }} title={val}>{val}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
      {modal && (
        <Modal title={modal === "novo" ? tr("temporada.nova") : tr("temporada.editar")} onClose={() => setModal(null)} size="lg" bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <Input label={tr("comum.nome_label")} value={form.nome||""} onChange={e => set("nome", e.target.value)} placeholder={tr("temporada.nome_placeholder")} />
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={tr("temporada.data_inicio")} type="date" value={form.data_inicio||""} onChange={e => set("data_inicio", e.target.value)} />
              <Input label={tr("temporada.data_fim")}   type="date" value={form.data_fim||""}    onChange={e => set("data_fim",    e.target.value)} />
            </div>
            <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginTop:4 }}>{tr("temporada.comissao")}</div>
            <div className="form-grid-2" style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <Input label={tr("temporada.tecnico")}          value={form.tecnico||""}          onChange={e => set("tecnico",          e.target.value)} />
              <Input label={tr("temporada.presidente")}       value={form.presidente||""}       onChange={e => set("presidente",       e.target.value)} />
              <Input label={tr("temporada.vice_presidente")}  value={form.vice_presidente||""}  onChange={e => set("vice_presidente",  e.target.value)} />
              <Input label={tr("temporada.financeiro")}       value={form.financeiro||""}       onChange={e => set("financeiro",       e.target.value)} />
              <Input label={tr("temporada.vice_financeiro")}  value={form.vice_financeiro||""}  onChange={e => set("vice_financeiro",  e.target.value)} />
              <Input label={tr("temporada.marca_jogos")}      value={form.marca_jogos||""}      onChange={e => set("marca_jogos",      e.target.value)} />
              <Input label={tr("temporada.resp_redes")}      value={form.resp_redes_sociais||""} onChange={e => set("resp_redes_sociais", e.target.value)} />
              <Input label={tr("temporada.resp_eventos")}    value={form.resp_eventos||""}     onChange={e => set("resp_eventos",     e.target.value)} />
            </div>
            <Input label={tr("comum.observacoes")} value={form.observacoes||""} onChange={e => set("observacoes", e.target.value)} />

            {/* Escudo da temporada */}
            <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginTop:4 }}>{tr("temporada.escudo_temporada")}</div>
            <div style={{ display:"flex", alignItems:"center", gap:16 }}>
              {form.escudo_url
                ? <img loading="lazy" decoding="async" src={form.escudo_url} alt={tr("temporada.escudo")} style={{ width:64, height:64, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }}/>
                : <div style={{ width:64, height:64, borderRadius:"50%", background:C.surf2, border:`2px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:24 }}>🏆</div>
              }
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                <ImageUpload readOnly={readOnly} bucket="escudos" value={form.escudo_url} onUpload={url => set("escudo_url", url)} style={{ fontSize:12 }}/>
                {form.escudo_url && !readOnly && <button data-guarda="escudo-temporada" onClick={() => set("escudo_url", null)} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:12 }}>✕ {tr("comum.remover")}</button>}
                <div style={{ fontSize:12, color:C.dim }}>{tr("temporada.escudo_opcional")}</div>
              </div>
            </div>

            {/* Uniformes */}
            <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginTop:4 }}>{tr("temporada.uniformes")}</div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(90px, 1fr))", gap:12 }}>
              {/* Uniforme 1 */}
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                <div style={{ fontSize:12, color:C.dim, fontWeight:700 }}>👕 {tr("temporada.uniforme_n", { n: 1 })}</div>
                {form.uniforme_1_url && (
                  <img loading="lazy" decoding="async" src={form.uniforme_1_url} alt={tr("temporada.uniforme_n", { n: 1 })}
                    style={{ width:"100%", height:80, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.borderCampo}` }}/>
                )}
                <ImageUpload readOnly={readOnly} bucket="uniformes" value={form.uniforme_1_url} onUpload={url => set("uniforme_1_url", url)} nomeArquivo={`uniforme_1_${form.id_temporada||'novo'}`}/>
                {form.uniforme_1_url && (
                  <button data-guarda="uniforme-1" onClick={() => !readOnly && set("uniforme_1_url", null)} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:12 }}>✕ {tr("comum.remover")}</button>
                )}
              </div>
              {/* Uniforme 2 */}
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                <div style={{ fontSize:12, color:C.dim, fontWeight:700 }}>👕 {tr("temporada.uniforme_n", { n: 2 })}</div>
                {form.uniforme_2_url && (
                  <img loading="lazy" decoding="async" src={form.uniforme_2_url} alt={tr("temporada.uniforme_n", { n: 2 })}
                    style={{ width:"100%", height:80, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.borderCampo}` }}/>
                )}
                <ImageUpload readOnly={readOnly} bucket="uniformes" value={form.uniforme_2_url} onUpload={url => set("uniforme_2_url", url)} nomeArquivo={`uniforme_2_${form.id_temporada||'novo'}`}/>
                {form.uniforme_2_url && (
                  <button data-guarda="uniforme-2" onClick={() => !readOnly && set("uniforme_2_url", null)} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:12 }}>✕ {tr("comum.remover")}</button>
                )}
              </div>
              {/* Uniforme 3 */}
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                <div style={{ fontSize:12, color:C.dim, fontWeight:700 }}>🧤 {tr("temporada.uniforme_n", { n: 3 })}</div>
                {form.uniforme_3_url && (
                  <img loading="lazy" decoding="async" src={form.uniforme_3_url} alt={tr("temporada.uniforme_n", { n: 3 })}
                    style={{ width:"100%", height:80, objectFit:"contain", borderRadius:8, background:C.surf2, border:`1px solid ${C.borderCampo}` }}/>
                )}
                <ImageUpload readOnly={readOnly} bucket="uniformes" value={form.uniforme_3_url} onUpload={url => set("uniforme_3_url", url)} nomeArquivo={`uniforme_3_${form.id_temporada||'novo'}`}/>
                {form.uniforme_3_url && (
                  <button data-guarda="uniforme-3" onClick={() => !readOnly && set("uniforme_3_url", null)} style={{ background:"none", border:"none", color:C.loss, cursor:"pointer", fontSize:12 }}>✕ {tr("comum.remover")}</button>
                )}
              </div>
            </div>

            {/* Toggle público temporada */}
            <div style={{ background: form.publico !== false ? C.win+"11" : C.loss+"11", border:`1px solid ${form.publico !== false ? C.win+"44" : C.loss+"44"}`, borderRadius:10, padding:"14px 16px", display:"flex", alignItems:"center", justifyContent:"space-between", gap:12 }}>
              <div>
                <div style={{ fontWeight:700, fontSize:13, color: form.publico !== false ? C.win : C.loss, marginBottom:2 }}>
                  {form.publico !== false ? tr("temporada.publica_titulo") : tr("temporada.privada_titulo")}
                </div>
                <div style={{ fontSize:12, color:C.dim }}>
                  {form.publico !== false ? tr("temporada.aparece_publico") : tr("temporada.nao_aparece_publico")}
                </div>
              </div>
              <button type="button" role="switch" aria-checked={form.publico !== false}
                aria-label={tr("temporada.publica_aria")}
                onClick={() => set("publico", form.publico === false ? true : false)}
                style={{ flexShrink:0, width:48, height:26, borderRadius:13, border:"none", cursor:"pointer", position:"relative", background: form.publico !== false ? C.win : C.dim, transition:"background 0.2s" }}>
                <span style={{ position:"absolute", top:3, left: form.publico !== false ? 24 : 3, width:20, height:20, borderRadius:"50%", background:"white", transition:"left 0.2s", display:"block" }}/>
              </button>
            </div>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => setModal(null)}>{tr("comum.cancelar")}</Btn>
              <Btn onClick={salvar} disabled={saving || readOnly}>{saving ? tr("comum.salvando") : readOnly ? tr("comum.somente_leitura") : tr("comum.salvar")}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── CONFIGURAÇÕES DO TIME ─────────────────────────────────────
