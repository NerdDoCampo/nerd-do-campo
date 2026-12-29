import React, { useState, useEffect } from "react";
import { useIdioma } from "../i18n";
import { telefoneValido, valorVigenteMensalidade, mesNumero, anoMesDeNumero, chaveErroContato } from "../regras";
import { UFS_BR, C, emailUsuarioLogado, api, timeAdmin, sb, exigirLinhas, ImageUpload, hojeLocalYMD, f, Card, Btn, Input, Select, Spinner, Modal, useConfirm, useQuery, tiposSemDuplicar, posicaoMesclada, fmtMoeda, limparCamposModulo, idUsuarioLogado, ehDemoLogado } from "./compartilhado";

export const MODULOS_ADMIN = [
  { id:"inicio", ic:"🏠", chave:"menu.inicio" },
  { id:"app", ic:"👁️", chave:"menu.visaoapp" },
  { id:"partidas", ic:"📅", chave:"menu.partidas" },
  { id:"jogadores", ic:"👕", chave:"menu.jogadores" },
  { id:"premiacao", ic:"🏆", chave:"menu.premiacao" },
  { id:"adversarios", ic:"⚔️", chave:"menu.adversarios" },
  { id:"campos", ic:"🏟️", chave:"menu.campos" },
  { id:"posicoes", ic:"🎯", chave:"menu.posicoes" },
  { id:"temporadas", ic:"📆", chave:"menu.temporadas" },
  { id:"time", ic:"⚙️", chave:"menu.meutime" },
  { id:"mensalidades", ic:"💰", chave:"menu.mensalidades" },
  { id:"caixa", ic:"💵", chave:"menu.caixa" },
  { id:"eventos", ic:"🎉", chave:"menu.eventos" },
  { id:"tiposmov", ic:"🏷️", chave:"menu.tiposmov" },
  { id:"times_internos", ic:"🆚", chave:"menu.times_internos" },
];

// Admin logado solicita um novo administrador para o time (com permissões por módulo).
// Vira uma solicitação pendente que o Super aprova no painel dele.
// v1.129 (telas Md1): switch de modulo (nao remonta/perde foco).
export function SwPermissao({ on, onClick, rotulo }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={rotulo} onClick={onClick}
      style={{ width:38, height:22, borderRadius:11, border:"none", cursor:"pointer", position:"relative", background: on ? C.win : C.surf2, transition:"background .15s" }}>
      <span style={{ position:"absolute", top:2, left: on ? 18 : 2, width:18, height:18, borderRadius:"50%", background:"#fff", transition:"left .15s" }}/>
    </button>
  );
}
export function ModalSolicitarAdmin({ idTime, onClose, show }) {
  const { t } = useIdioma();
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [saving, setSaving] = useState(false);
  const [perms, setPerms] = useState(() => {
    const m = {}; MODULOS_ADMIN.forEach(x => { m[x.id] = { pode_ver: ["inicio","app","partidas","jogadores","premiacao"].includes(x.id), pode_editar: false }; }); return m;
  });
  function toggle(modulo, campo) {
    setPerms(prev => ({ ...prev, [modulo]: {
      ...prev[modulo], [campo]: !prev[modulo][campo],
      ...(campo === "pode_ver" && prev[modulo].pode_ver ? { pode_editar: false } : {}),
      ...(campo === "pode_editar" && !prev[modulo].pode_editar ? { pode_ver: true } : {}),
    }}));
  }
  function todos(ver, editar) {
    const m = {}; MODULOS_ADMIN.forEach(x => { m[x.id] = { pode_ver: ver, pode_editar: editar }; }); setPerms(m);
  }
  async function enviar() {
    const em = email.trim().toLowerCase();
    const tel = telefone.replace(/\D/g, "");
    if (!/\S+@\S+\.\S+/.test(em)) { show(t("soladmin.erro_email"), "error"); return; }
    if (tel.length < 10) { show(t("soladmin.erro_telefone"), "error"); return; }
    setSaving(true);
    try {
      await api.post("solicitacao_admin", {
        id_time: idTime,
        email: em,
        telefone: tel,
        permissoes: MODULOS_ADMIN.map(m => ({ modulo: m.id, pode_ver: perms[m.id].pode_ver, pode_editar: perms[m.id].pode_editar })),
        status: "pendente",
        solicitado_por: emailUsuarioLogado() || null,
      });
      show(t("soladmin.enviada"));
      onClose();
    } catch (e) { show(t("soladmin.erro_enviar"), "error"); }
    finally { setSaving(false); }
  }
  return (
    <Modal title={t("soladmin.titulo")} onClose={onClose} bloqueado={saving}>
      <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
        <div style={{ fontSize:13, color:C.dim, lineHeight:1.5 }}>
          {t("soladmin.intro_antes")}<b style={{color:C.cream}}>{t("soladmin.ver")}</b>{t("soladmin.intro_meio")}<b style={{color:C.cream}}>{t("soladmin.editar")}</b>{t("soladmin.intro_depois")}
        </div>
        <Input label={t("soladmin.email_label")} type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder={t("soladmin.email_placeholder")}/>
        <Input label={t("soladmin.telefone_label")} value={telefone} onChange={e=>setTelefone(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={13} placeholder={t("soladmin.telefone_placeholder")}/>
        <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
          <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px" }} onClick={()=>todos(true,true)}>{t("soladmin.liberar_tudo")}</Btn>
          <Btn variant="secondary" style={{ fontSize:12, padding:"5px 12px", color:C.loss }} onClick={()=>todos(false,false)}>{t("soladmin.bloquear_tudo")}</Btn>
        </div>
        <div style={{ border:`1px solid ${C.border}`, borderRadius:10, overflow:"hidden" }}>
          <div style={{ display:"flex", background:C.surf2, padding:"8px 12px", fontSize:12, color:C.dim, textTransform:"uppercase", fontWeight:700 }}>
            <span style={{ flex:1 }}>{t("soladmin.modulo")}</span><span style={{ width:60, textAlign:"center" }}>{t("soladmin.ver")}</span><span style={{ width:60, textAlign:"center" }}>{t("comum.editar")}</span>
          </div>
          {MODULOS_ADMIN.map((m,i) => (
            <div key={m.id} style={{ display:"flex", alignItems:"center", padding:"9px 12px", background: i%2===0?C.surface:C.bg, borderTop:`1px solid ${C.border}` }}>
              <span style={{ flex:1, fontSize:13, color:C.cream, fontWeight:600 }}>{m.ic} {t(m.chave)}</span>
              <span style={{ width:60, display:"flex", justifyContent:"center" }}><SwPermissao on={perms[m.id].pode_ver} rotulo={t("soladmin.permissao_aria", { modulo: t(m.chave), campo: t("soladmin.ver") })} onClick={()=>toggle(m.id,"pode_ver")}/></span>
              <span style={{ width:60, display:"flex", justifyContent:"center" }}><SwPermissao on={perms[m.id].pode_editar} rotulo={t("soladmin.permissao_aria", { modulo: t(m.chave), campo: t("comum.editar") })} onClick={()=>toggle(m.id,"pode_editar")}/></span>
            </div>
          ))}
        </div>
        <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
          <Btn variant="secondary" disabled={saving} onClick={onClose}>{t("comum.cancelar")}</Btn>
          <Btn onClick={enviar} disabled={saving}>{saving ? t("login.enviando") : t("soladmin.enviar")}</Btn>
        </div>
      </div>
    </Modal>
  );
}


// v1.102: opt-in pessoal do admin p/ ser chamado por admins de outros
// times. Fica no vinculo (usuario_time), nao no time: cada admin decide
// por si. Demo/viewer nao ve a secao (RPC tambem barra no banco).
// v1.109 (telas M-1): consentimento pessoal NAO depende da permissao de
// editar Meu Time -- a secao e sempre editavel pelo proprio admin (a RPC
// definir_contato_admin so exige vinculo admin proprio, sem pode_modulo).
// So a demo continua barrada.
export function ContatoAdmins({ idTime, show, onAlterado }) {
  const { t } = useIdioma();
  const uid = idUsuarioLogado();
  const { data: vinculos, loading: carregandoVinculo, error: erroVinculo, reload } = useQuery(
    () => uid && idTime && !ehDemoLogado()
      ? api.get(`usuario_time?user_id=eq.${uid}&id_time=eq.${idTime}&select=role,telefone,aceita_contato,canal_contato&limit=1`)
      : Promise.resolve([]),
    [uid, idTime]
  );
  const vinculo = vinculos?.[0];
  const [aceita, setAceita] = useState(null);
  const [canal, setCanal] = useState(null);
  const [telefone, setTelefone] = useState(null);
  const [salvando, setSalvando] = useState(false);
  // v1.114 (M-T6): verdade local pos-salvar. O sucesso limpa a
  // pendencia sem depender do reload (reload falho mantinha o aviso
  // "nao salvo" mentindo); o reload depois confirma do banco.
  const [salvoLocal, setSalvoLocal] = useState(null);
  useEffect(() => { setSalvoLocal(null); }, [idTime]);
  useEffect(() => {
    if (vinculo) {
      setAceita(!!vinculo.aceita_contato);
      setCanal(vinculo.canal_contato || "whatsapp");
      setTelefone(vinculo.telefone || "");
    }
  }, [vinculo?.aceita_contato, vinculo?.canal_contato, vinculo?.telefone]);
  const aceitaAtual = aceita ?? !!vinculo?.aceita_contato;
  const canalAtual = canal ?? vinculo?.canal_contato ?? "whatsapp";
  const telefoneAtual = telefone ?? vinculo?.telefone ?? "";
  // v1.105 (M1 telas): alteracao nao salva fica visivel. v1.106: alem
  // do aviso, sair/fechar/recarregar com pendencia pede confirmacao
  // (beforeunload) e o pai (ConfigTime) sabe da pendencia p/ avisar na
  // barra de salvar principal. Desligar o switch salva na hora (abaixo).
  const baseContato = salvoLocal || (vinculo ? {
    aceita: !!vinculo.aceita_contato,
    canal: vinculo.canal_contato || "whatsapp",
    telefone: String(vinculo.telefone || "").replace(/\D/g, ""),
  } : null);
  const contatoAlterado = !!vinculo && !!baseContato && (aceitaAtual !== baseContato.aceita
    || canalAtual !== baseContato.canal
    || telefoneAtual.replace(/\D/g, "") !== baseContato.telefone);
  useEffect(() => { if (onAlterado) onAlterado(contatoAlterado); },
    [contatoAlterado, onAlterado]);
  // v1.112 (B-T2): desmontar limpa a pendencia no pai (modulo contato
  // avulso nao tem o cleanup do ConfigTime).
  const onAlteradoRef = React.useRef(onAlterado);
  onAlteradoRef.current = onAlterado;
  useEffect(() => () => { if (onAlteradoRef.current) onAlteradoRef.current(false); }, []);
  useEffect(() => {
    if (!contatoAlterado) return undefined;
    const avisar = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [contatoAlterado]);
  if (ehDemoLogado()) return null;
  // v1.114 (M-T6): leitura falhou != secao some. Erro local com retry
  // e revogar acessivel mesmo sem ler o vinculo: desligar so precisa
  // do id do time (RPC valida o vinculo no banco) e grava so
  // aceita=false preservando canal/telefone do banco (null = manter,
  // ver definir_contato_admin). Quem quer sair nunca fica preso.
  if (!vinculo && (erroVinculo || carregandoVinculo)) {
    return (
      <div style={{ marginTop:24, paddingTop:20, borderTop:`1px solid ${C.border}` }}>
        <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:8, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("contato.titulo")}</div>
        {carregandoVinculo && !erroVinculo
          ? <div role="status" style={{ fontSize:13, color:C.dim }}>{t("geral.carregando")}</div>
          : (
            <div role="alert" style={{ display:"flex", flexDirection:"column", gap:10, alignItems:"flex-start" }}>
              <div style={{ fontSize:13, color:C.loss, lineHeight:1.5 }}>⚠️ {t("contato.erro_leitura")}</div>
              <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
                <Btn variant="secondary" onClick={() => reload()}>{t("contato.tentar_de_novo")}</Btn>
                <Btn variant="danger" disabled={salvando} onClick={async () => {
                  setSalvando(true);
                  try {
                    await api.post("rpc/definir_contato_admin", {
                      p_id_time: Number(idTime), p_aceita: false, p_canal: null, p_telefone: null,
                    });
                    show(t("contato.salvo"));
                    reload();
                  } catch (e) {
                    show(t(chaveErroContato(e?.message || e)), "error");
                  } finally { setSalvando(false); }
                }}>{t("contato.desligar_sem_leitura")}</Btn>
              </div>
            </div>
          )}
      </div>
    );
  }
  if (!vinculo || vinculo.role !== "admin") return null;
  async function salvarContato(aceitaOverride) {
    const aceitaSalvar = aceitaOverride === undefined ? aceitaAtual : aceitaOverride;
    if (aceitaSalvar && canalAtual === "whatsapp" && (!telefoneAtual.trim() || !telefoneValido(telefoneAtual))) {
      show(t("contato.erro_telefone"), "error"); return false;
    }
    setSalvando(true);
    try {
      // v1.114 (M-T6): DESLIGAR grava so aceita=false (canal/telefone
      // null = preservar o do banco na RPC): edicao nao salva de
      // canal/telefone nao vaza junto com o desligamento. Ligar/salvar
      // grava canal/telefone da tela como antes.
      await api.post("rpc/definir_contato_admin", {
        p_id_time: Number(idTime), p_aceita: aceitaSalvar,
        p_canal: aceitaSalvar ? canalAtual : null,
        p_telefone: aceitaSalvar ? (telefoneAtual || null) : null,
      });
      show(t("contato.salvo"));
      setSalvoLocal({
        aceita: aceitaSalvar,
        canal: aceitaSalvar ? canalAtual : (vinculo?.canal_contato || "whatsapp"),
        telefone: (aceitaSalvar ? telefoneAtual : String(vinculo?.telefone || "")).replace(/\D/g, ""),
      });
      if (!aceitaSalvar) {
        // tela volta ao que o banco preservou (edicao descartada some)
        setCanal(vinculo?.canal_contato || "whatsapp");
        setTelefone(vinculo?.telefone || "");
      }
      reload();
      return true;
    } catch (e) {
      show(t(chaveErroContato(e?.message || e)), "error");
      return false;
    } finally { setSalvando(false); }
  }
  // v1.106: DESLIGAR salva imediatamente -- sair sem salvar nunca
  // mantem o admin exposto achando que desligou. Se o salvar falhar,
  // o switch volta a ligado (verdade do banco) com o erro visivel.
  // Ligar segue manual: escolher canal/telefone e tocar Salvar contato
  // (antes disso ninguem e exposto).
  async function alternarAceita() {
    if (salvando) return;
    if (!aceitaAtual) { setAceita(true); return; }
    setAceita(false);
    const ok = await salvarContato(false);
    if (!ok) setAceita(true);
  }
  return (
    <div style={{ marginTop:24, paddingTop:20, borderTop:`1px solid ${C.border}` }}>
      <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:8, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("contato.titulo")}</div>
      <div style={{ fontSize:13, color:C.dim, lineHeight:1.5, marginBottom:12 }}>{t("contato.desc")}</div>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:16, marginBottom:12 }}>
        <div style={{ fontSize:14, fontWeight:700, color:C.cream }}>{t("contato.aceito")}</div>
        <button type="button" role="switch" aria-checked={aceitaAtual} aria-label={t("contato.aceito")}
          onClick={alternarAceita}
          style={{ flexShrink:0, width:52, height:28, borderRadius:14, border:"none", cursor:"pointer", position:"relative", background: aceitaAtual ? C.win : C.dim, transition:"background 0.2s" }}>
          <span style={{ position:"absolute", top:3, left: aceitaAtual ? 26 : 3, width:22, height:22, borderRadius:"50%", background:"white", transition:"left 0.2s", display:"block" }}/>
        </button>
      </div>
      {aceitaAtual && (
        <div className="cfg-grid-2" style={{ marginBottom:12 }}>
          <Select label={t("contato.canal")} value={canalAtual} onChange={e => setCanal(e.target.value)}>
            <option value="whatsapp">{t("contato.canal_whatsapp")}</option>
            <option value="email">{t("contato.canal_email")}</option>
          </Select>
          {canalAtual === "whatsapp"
            ? <Input label={t("contato.meu_telefone")} value={telefoneAtual} inputMode="tel" autoComplete="tel"
                onChange={e => setTelefone(e.target.value.replace(/[^\d()\s-]/g, ""))}/>
            : <div style={{ fontSize:13, color:C.dim, lineHeight:1.5, alignSelf:"end", paddingBottom:4 }}>{t("contato.canal_email_desc")}</div>}
        </div>
      )}
      {contatoAlterado && (
        <div role="alert" style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:10 }}>{t("contato.nao_salvo")}</div>
      )}
      <Btn onClick={() => salvarContato()} disabled={salvando}>{salvando ? t("comum.salvando") : t("contato.salvar")}</Btn>
    </div>
  );
}

export function ConfigTime({ idTime, show, readOnly, onPendenteSemSalvar }) {
  const { t } = useIdioma();
  const { confirmar, dialogo } = useConfirm();
  const { data: times, loading, reload } = useQuery(() => idTime ? timeAdmin(idTime) : Promise.resolve([]), [idTime]);
  const { data: campos  } = useQuery(() => idTime ? api.get(`campo?id_time=eq.${idTime}&select=id_campo,nome,endereco,id_cidade,data_fim,observacoes,id_time,link_local&order=nome.asc`) : Promise.resolve([]), [idTime]);
  const [ufSede, setUfSede] = useState("RS");
  const { data: cidades } = useQuery(() => ufSede ? api.get(`cidade?estado=eq.${ufSede}&select=id_cidade,nome,estado&order=nome.asc`) : Promise.resolve([]), [ufSede]);
  const { data: tipos   } = useQuery(() => api.get(`tipo_time?select=id_tipo_time,descricao,status,numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos,eh_turma_fechada&status=eq.Ativo&order=descricao.asc`));
  // Quantas posições cada tipo tem — entre tipos duplicados ("Futebol de Campo"
  // x2), o select mostra só o que tem posições, nunca o órfão vazio.
  const { data: _posPorTipo } = useQuery(() => api.get(`posicao?select=id_tipo_time,nome,data_fim`));
  const [form, setForm]   = useState(null);
  const [saving, setSaving] = useState(false);
  const [tipoOriginal, setTipoOriginal] = useState("");
  const [subtipoOriginal, setSubtipoOriginal] = useState("");
  const [confirmaTroca, setConfirmaTroca] = useState(null); // {qtd, motivo:'tipo'|'subtipo'} quando precisa confirmar
  const [textoConfirma, setTextoConfirma] = useState("");
  const [dirty, setDirty] = useState(false); // há alterações não salvas?
  const [contatoPendente, setContatoPendente] = useState(false); // v1.106 opt-in alterado sem salvar
  // v1.109 (telas M-2/M-3): guarda unica -- config dirty OU contato
  // pendente sobem p/ o Admin (irPara/trocarTime/Voltar/Sair) e o
  // beforeunload cobre fechar/recarregar a aba.
  const pendenteCbRef = React.useRef(onPendenteSemSalvar);
  pendenteCbRef.current = onPendenteSemSalvar;
  useEffect(() => {
    if (pendenteCbRef.current) pendenteCbRef.current({ config: dirty && !readOnly, contato: contatoPendente });
  }, [dirty, readOnly, contatoPendente]);
  useEffect(() => () => { if (pendenteCbRef.current) pendenteCbRef.current({ config: false, contato: false }); }, []);
  useEffect(() => {
    if (!((dirty && !readOnly) || contatoPendente)) return undefined;
    const avisar = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [dirty, readOnly, contatoPendente]);
  const [pedirAdmin, setPedirAdmin] = useState(false); // modal de solicitar novo admin
  const [mensalidadeTocada, setMensalidadeTocada] = useState(false);
  const _proxMes = anoMesDeNumero(mesNumero(new Date().getFullYear(), new Date().getMonth()+1)+1);
  const [vigenciaForm, setVigenciaForm] = useState({ mes:_proxMes.mes, ano:_proxMes.ano });
  const { data: vigencias, reload: reloadVigencias, error: erroVigencias } = useQuery(() => idTime ? api.get(`mensalidade_vigencia?id_time=eq.${idTime}&select=ano_inicio,mes_inicio,valor,origem&order=ano_inicio.asc,mes_inicio.asc`) : Promise.resolve(null), [idTime]);
  const _hojeCfg = new Date();
  const valorVigenteAtual = vigencias ? valorVigenteMensalidade(vigencias,_hojeCfg.getFullYear(),_hojeCfg.getMonth()+1,times?.[0]?.valor_mensalidade||0) : (times?.[0]?.valor_mensalidade||0);
  const { data: solicitacoesPend, reload: reloadSolic } = useQuery(() => idTime && !readOnly ? api.get(`solicitacao_admin?id_time=eq.${idTime}&status=eq.pendente&select=id,email,criado_em&order=criado_em.desc`) : Promise.resolve([]), [idTime, readOnly]);
  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setDirty(true); if (k === "valor_mensalidade") setMensalidadeTocada(true); };
  // v1.67: o campo da mensalidade mostra o valor VIGENTE de hoje. Antes
  // carregava time.valor_mensalidade (gravado); quando um reajuste futuro
  // entrava em vigor, salvar outro campo propunha voltar ao valor velho.
  useEffect(() => {
    if (vigencias && form && !mensalidadeTocada
        && Number(form.valor_mensalidade || 0) !== Number(valorVigenteAtual)) {
      setForm(f => (f ? { ...f, valor_mensalidade: valorVigenteAtual } : f));
    }
    // eslint-disable-next-line
  }, [vigencias]);
  // É turma fechada? (pelo tipo selecionado no form)
  const tipoSelecionado = (tipos||[]).find(tp => String(tp.id_tipo_time) === String(form?.id_tipo_time));
  const ehTurmaFechada = !!tipoSelecionado?.eh_turma_fechada;
  const _qtdPosPorTipo = {};
  (_posPorTipo||[]).forEach(p => { if (p.id_tipo_time && !p.data_fim && !posicaoMesclada(p)) _qtdPosPorTipo[p.id_tipo_time] = (_qtdPosPorTipo[p.id_tipo_time]||0) + 1; });
  const tiposUnicos = tiposSemDuplicar(tipos, _qtdPosPorTipo);
  // Se o time já está num tipo duplicado/órfão, ele continua na lista (pelo valor
  // atual) para a troca ser decisão do usuário, não efeito colateral silencioso.
  const tiposDoSelect = [...tiposUnicos];
  [form?.id_tipo_time, form?.id_subtipo].forEach(idAtual => {
    const atual = (tipos||[]).find(tp => String(tp.id_tipo_time) === String(idAtual));
    if (atual && !tiposDoSelect.some(tp => tp.id_tipo_time === atual.id_tipo_time)) tiposDoSelect.push(atual);
  });
  const subtiposDisponiveis = tiposDoSelect.filter(tp => !tp.eh_turma_fechada);

  useEffect(() => {
    if (times?.[0] && !form) {
      const tm = times[0];
      setForm({ ...tm, id_campo: tm.id_campo ? String(tm.id_campo) : "", id_cidade_sede: tm.id_cidade_sede ? String(tm.id_cidade_sede) : "", id_tipo_time: tm.id_tipo_time ? String(tm.id_tipo_time) : "", id_subtipo: tm.id_subtipo ? String(tm.id_subtipo) : "", data_fundacao: tm.data_fundacao ? tm.data_fundacao.split("T")[0] : "" });
      setTipoOriginal(tm.id_tipo_time ? String(tm.id_tipo_time) : "");
      setSubtipoOriginal(tm.id_subtipo ? String(tm.id_subtipo) : "");
      // Descobre a UF da cidade-sede atual para pré-selecionar o dropdown de estado
      if (tm.id_cidade_sede) {
        api.get(`cidade?id_cidade=eq.${tm.id_cidade_sede}&select=estado&limit=1`)
          .then(d => { if (d?.[0]?.estado) setUfSede(d[0].estado); })
          .catch(() => {});
      }
    }
  }, [times]);

  function aplicarTipo(id_tipo) {
    const tipo = (tipos||[]).find(tp => String(tp.id_tipo_time) === String(id_tipo));
    if (!tipo) return;
    setDirty(true);
    setForm(f => ({ ...f,
      id_tipo_time: String(id_tipo),
      numero_titulares: tipo.numero_titulares,
      quantidade_periodos: tipo.quantidade_periodos,
      minutos_padrao_periodo: tipo.minutos_padrao_periodo,
      permite_acrescimos: tipo.permite_acrescimos,
    }));
  }

  async function salvar() {
    if (!form?.nome?.trim()) { show(t("config.erro_nome"), "error"); return; }
    if (form.telefone && !telefoneValido(form.telefone)) { show(t("comum.telefone_invalido"), "error"); return; }
    if (form.data_fundacao && form.data_fundacao > hojeLocalYMD()) { show(t("config.erro_fundacao"), "error"); return; }
    if (form.valor_mensalidade !== "" && form.valor_mensalidade != null && !(Number(form.valor_mensalidade) >= 0)) { show(t("config.erro_mensalidade_neg"), "error"); return; }
    if (form.saldo_inicial !== "" && form.saldo_inicial != null && !(Number(form.saldo_inicial) >= 0)) { show(t("config.erro_saldo_neg"), "error"); return; }
    const _tit=Number(form.numero_titulares), _per=Number(form.quantidade_periodos), _min=Number(form.minutos_padrao_periodo);
    if (form.numero_titulares && (!Number.isInteger(_tit)||_tit<1||_tit>15)) { show(t("config.erro_titulares"), "error"); return; }
    if (form.quantidade_periodos && (!Number.isInteger(_per)||_per<1||_per>4)) { show(t("config.erro_periodos"), "error"); return; }
    if (form.minutos_padrao_periodo && (!Number.isInteger(_min)||_min<1||_min>90)) { show(t("config.erro_minutos"), "error"); return; }
    if (form.raio_busca_km && !(Number(form.raio_busca_km)>0&&Number(form.raio_busca_km)<=500)) { show(t("config.erro_raio"), "error"); return; }
    const _mensOriginal = valorVigenteAtual;
    if (form.valor_mensalidade !== "" && Number(form.valor_mensalidade) !== Number(_mensOriginal)) {
      const ef={ ano:Number(vigenciaForm.ano), mes:Number(vigenciaForm.mes) };
      if(!ef.ano || ef.mes<1 || ef.mes>12 || ef.ano > _hojeCfg.getFullYear()+5 || mesNumero(ef.ano,ef.mes) < mesNumero(_hojeCfg.getFullYear(),_hojeCfg.getMonth()+1)) { show(t("config.vigencia_passado"),"error"); return; }
      if (!(await confirmar(t("config.trocar_mensalidade_vigencia", { de: fmtMoeda(_mensOriginal), para: fmtMoeda(form.valor_mensalidade), mes:ef.mes, ano:ef.ano }), { textoOk:t("config.trocar_mensalidade_ok") }))) return;
    }
    // Detecta troca de tipo OU de subtipo — ambas zeram posições dos jogadores
    const tipoMudou = tipoOriginal && form.id_tipo_time && String(form.id_tipo_time) !== String(tipoOriginal);
    const subtipoMudou = ehTurmaFechada && form.id_subtipo && String(form.id_subtipo) !== String(subtipoOriginal);
    if ((tipoMudou || subtipoMudou) && !confirmaTroca) {
      try {
        const jogs = await api.get(`jogador?id_jogador=gt.0&id_time=eq.${form.id_time}&id_posicao=not.is.null&select=id_jogador`);
        setTextoConfirma("");
        setConfirmaTroca({ qtd: (jogs||[]).length, motivo: tipoMudou ? "tipo" : "subtipo" });
      } catch {
        setConfirmaTroca({ qtd: 0, motivo: tipoMudou ? "tipo" : "subtipo" });
      }
      return;
    }
    await salvarDefinitivo(false);
  }

  function aplicarSubtipo(id_sub) {
    // v1.111: modalidade da turma tambem marca pendencia (antes a
    // troca sumia em silencio ao navegar, sem barra nem guarda).
    setDirty(true);
    const sub = (tipos||[]).find(tp => String(tp.id_tipo_time) === String(id_sub));
    setForm(f => ({ ...f,
      id_subtipo: String(id_sub),
      ...(sub ? {
        numero_titulares: sub.numero_titulares,
        quantidade_periodos: sub.quantidade_periodos,
        minutos_padrao_periodo: sub.minutos_padrao_periodo,
        permite_acrescimos: sub.permite_acrescimos,
      } : {}),
    }));
  }

  async function salvarDefinitivo(zerarPosicoes) {
    // v1.77: vigência não carregada (erro) não salva valor direto pulando
    // a vigência — reajuste no mês errado é dado mentiroso.
    if ((erroVigencias || !vigencias) && form.valor_mensalidade !== ""
        && Number(form.valor_mensalidade) !== Number(times?.[0]?.valor_mensalidade || 0)) {
      show(t("comum.erro_leitura"), "error");
      reloadVigencias && reloadVigencias();
      return;
    }
    setSaving(true);
    try {
      const body = {
        nome: form.nome, telefone: form.telefone||null,
        escudo_url: form.escudo_url||null,
        id_campo: form.id_campo ? Number(form.id_campo) : null,
        id_cidade_sede: form.id_cidade_sede ? Number(form.id_cidade_sede) : null,
        id_tipo_time: form.id_tipo_time ? Number(form.id_tipo_time) : null,
        id_subtipo: (ehTurmaFechada && form.id_subtipo) ? Number(form.id_subtipo) : null,
        // Reajuste futuro não muda o valor vigente de hoje nem o passado:
        // vira vigência a partir do mês escolhido (abaixo).
        valor_mensalidade: (()=>{ const novo=form.valor_mensalidade?Number(form.valor_mensalidade):null;
          if(novo==null || !vigencias) return novo;
          const ef=mesNumero(Number(vigenciaForm.ano),Number(vigenciaForm.mes));
          const atual=mesNumero(_hojeCfg.getFullYear(),_hojeCfg.getMonth()+1);
          return ef<=atual ? novo : valorVigenteAtual; })(),
        saldo_inicial: form.saldo_inicial ? Number(form.saldo_inicial) : 0,
        data_fundacao: form.data_fundacao||null,
        numero_titulares: form.numero_titulares ? Number(form.numero_titulares) : null,
        quantidade_periodos: form.quantidade_periodos ? Number(form.quantidade_periodos) : null,
        minutos_padrao_periodo: form.minutos_padrao_periodo ? Number(form.minutos_padrao_periodo) : null,
        permite_acrescimos: form.permite_acrescimos||"N",
        tecnico: form.tecnico||null, presidente: form.presidente||null,
        vice_presidente: form.vice_presidente||null, financeiro: form.financeiro||null,
        vice_financeiro: form.vice_financeiro||null, marca_jogos: form.marca_jogos||null,
        resp_redes_sociais: form.resp_redes_sociais||null, resp_eventos: form.resp_eventos||null,
        raio_busca_km: form.raio_busca_km ? Number(form.raio_busca_km) : 50,
        observacoes: form.observacoes||null, publico: form.publico !== false
      };
      // Modo de registro de gols: só para time normal e nunca grava nulo
      // (regra: depois de definido, não volta a ficar indefinido).
      if (!ehTurmaFechada && (form.modo_gol === "simples" || form.modo_gol === "detalhado")) {
        body.modo_gol = form.modo_gol;
      }
      await api.patch(`time?id_time=eq.${form.id_time}`, body);
      await limparCamposModulo("time", form.id_time, times?.[0], form,
        ["telefone", "observacoes", "financeiro", "vice_financeiro"]);
      if (vigencias && form.valor_mensalidade !== "" && Number(form.valor_mensalidade) !== Number(valorVigenteAtual)) {
        // v1.67: vigência + valor gravado do time numa transação (RPC).
        // Sem a RPC (banco sem o SQL v1.67), volta ao upsert da vigência.
        try {
          await sb("rpc/salvar_reajuste_mensalidade", { method:"POST", body: JSON.stringify({
            p_id_time:Number(form.id_time), p_ano_inicio:Number(vigenciaForm.ano),
            p_mes_inicio:Number(vigenciaForm.mes), p_valor:Number(form.valor_mensalidade) }) });
        } catch(e) {
          if (!/PGRST202|salvar_reajuste_mensalidade|schema cache|Could not find/i.test(e?.detalheCru || e?.message || "")) throw e;
          exigirLinhas(await sb(`mensalidade_vigencia?on_conflict=id_time,ano_inicio,mes_inicio`, { method:"POST",
            prefer:"resolution=merge-duplicates,return=representation",
            body: JSON.stringify({ id_time:Number(form.id_time), ano_inicio:Number(vigenciaForm.ano), mes_inicio:Number(vigenciaForm.mes), valor:Number(form.valor_mensalidade), origem:"reajuste" }) }), t("comum.nada_alterado"));
        }
        setMensalidadeTocada(false);
        reloadVigencias && reloadVigencias();
      }
      // Se trocou o tipo de time: zera a posição dos jogadores (cadastro atual),
      // preservando o histórico das partidas (participacao não é tocada).
      if (zerarPosicoes) {
        try {
          await api.patch(`jogador?id_time=eq.${form.id_time}&id_jogador=gt.0`, { id_posicao: null }, { permitirZero:true });
          show(t("config.tipo_alterado"));
        } catch(e) {
          show(t("config.erro_limpar_posicoes"), "error");
        }
        setDirty(false); // v1.109: config salva nao fica "dirty" p/ sempre
      } else {
        // v1.106: salvar o time NAO salva o contato; se ele ficou
        // pendente, o aviso substitui o sucesso p/ ninguem sair
        // achando que desligou o opt-in.
        if (contatoPendente) show(t("contato.nao_salvo"), "error");
        else show(t("config.salvas"));
        setDirty(false);
      }
      setTipoOriginal(form.id_tipo_time ? String(form.id_tipo_time) : "");
      setSubtipoOriginal(form.id_subtipo ? String(form.id_subtipo) : "");
      setConfirmaTroca(null); setTextoConfirma("");
      reload();
    } catch (e) { show(e.message, "error"); }
    finally { setSaving(false); }
  }

  if (loading) return <Spinner />;
  if (!form) return (
    <Card style={{ padding:24, textAlign:"center" }}>
      <div style={{ fontSize:14, color:C.dim }}>{t("config.erro_carregar")}</div>
    </Card>
  );

  return (
    <Card style={{ padding:24 }}>
      <style>{`
        .identidade-row{display:flex;align-items:flex-start;gap:20px}
        .cfg-grid-2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
        .cfg-grid-auto{display:grid;grid-template-columns:repeat(auto-fit, minmax(140px, 1fr));gap:12px}
        .identidade-row .cfg-grid-2{flex:1}
        @media(max-width:480px){
          .identidade-row{flex-direction:column;align-items:center}
          .identidade-row .cfg-grid-2{width:100%}
          .cfg-grid-2{grid-template-columns:1fr}
          .cfg-grid-auto{grid-template-columns:1fr}
        }
      `}</style>
      {dialogo}
      <div style={{ display:"flex", flexDirection:"column", gap:20 }}>

        {/* Identidade do Time */}
        <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("config.identidade")}</div>
        <div className="identidade-row">
          <ImageUpload readOnly={readOnly} label={t("temporada.escudo")} value={form.escudo_url||""} onUpload={url => set("escudo_url", url)} bucket="escudos" nomeArquivo={`time_${form.id_time}`}/>
          <div className="cfg-grid-2">
            <Input disabled={readOnly} label={t("config.nome_time")} value={form.nome||""} onChange={e => set("nome", e.target.value)}/>
            <div><Input disabled={readOnly} label={t("config.telefone")} value={form.telefone||""} onChange={e => set("telefone", e.target.value)}/>{form.publico!==false&&<div style={{fontSize:12,color:C.gold,marginTop:4}}>{t("config.telefone_publico")}</div>}</div>
            <Input disabled={readOnly} label={t("config.data_fundacao")} type="date" value={form.data_fundacao||""} onChange={e => set("data_fundacao", e.target.value)}/>
            <Select disabled={readOnly} label={t("config.estado_uf")} value={ufSede} onChange={e => { setUfSede(e.target.value); set("id_cidade_sede", ""); }}>
              {UFS_BR.map(u => <option key={u} value={u}>{u}</option>)}
            </Select>
            <Select disabled={readOnly} label={t("config.cidade_sede")} value={form.id_cidade_sede||""} onChange={e => set("id_cidade_sede", e.target.value)}>
              <option value="">{cidades === null ? t("comum.carregando") : t("comum.selecione")}</option>
              {(cidades||[]).map(c => <option key={c.id_cidade} value={c.id_cidade}>{c.nome}</option>)}
            </Select>
            <Select disabled={readOnly} label={t("config.campo_principal")} value={form.id_campo||""} onChange={e => set("id_campo", e.target.value)}>
              <option value="">{t("comum.selecione")}</option>
              {(campos||[]).map(c => <option key={c.id_campo} value={c.id_campo}>{c.nome}</option>)}
            </Select>
            <div>
              <Input disabled={readOnly} label={t("config.valor_mensalidade")} type="number" min="0" step="0.01" value={form.valor_mensalidade||""} onChange={e => set("valor_mensalidade", e.target.value)}/>
              {vigencias && form.valor_mensalidade !== "" && Number(form.valor_mensalidade) !== Number(valorVigenteAtual) && (
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, marginTop:8 }}>
                  <Input disabled={readOnly} label={t("config.vigencia_mes")} type="number" min="1" max="12" value={vigenciaForm.mes} onChange={e=>{ setVigenciaForm(f=>({...f,mes:e.target.value})); setDirty(true); }}/>
                  <Input disabled={readOnly} label={t("config.vigencia_ano")} type="number" min="2000" max="2100" value={vigenciaForm.ano} onChange={e=>{ setVigenciaForm(f=>({...f,ano:e.target.value})); setDirty(true); }}/>
                </div>)}
              {vigencias?.length>0 && <div style={{ fontSize:12, color:C.dim, marginTop:6 }}>
                {t("config.vigencias_historico")}: {vigencias.map(v=>`${String(v.mes_inicio).padStart(2,"0")}/${v.ano_inicio}: ${fmtMoeda(v.valor)}`).join(" · ")}
              </div>}
            </div>
            <Input disabled={readOnly} label={t("config.raio_busca")} type="number" min="1" step="1" value={form.raio_busca_km ?? 50} onChange={e => set("raio_busca_km", e.target.value)}/>
            {!ehTurmaFechada && (
              <Select disabled={readOnly} label={t("config.registro_gols")} value={form.modo_gol||""} onChange={e => set("modo_gol", e.target.value)}>
                <option value="" disabled>{t("config.selecione_ellipsis")}</option>
                <option value="simples">{t("config.modo_simples")}</option>
                <option value="detalhado">{t("config.modo_detalhado")}</option>
              </Select>
            )}
            <Input disabled={readOnly} label={t("config.saldo_inicial")} type="number" step="0.01" value={form.saldo_inicial||""} onChange={e => set("saldo_inicial", e.target.value)}/>
          </div>
        </div>

        {/* Tipo de Time */}
        <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("config.tipo_time")}</div>
        <div className="cfg-grid-2" style={{ alignItems:"end" }}>
          <Select disabled={readOnly} label={t("config.tipo_time")} value={form.id_tipo_time||""} onChange={e => aplicarTipo(e.target.value)}>
            <option value="">{t("comum.selecione")}</option>
            {tiposDoSelect.map(tp => <option key={tp.id_tipo_time} value={tp.id_tipo_time}>{tp.descricao}</option>)}
          </Select>
          <div style={{ fontSize:12, color:C.dim, fontStyle:"italic", paddingBottom:4 }}>
            {t("config.tipo_dica")}
          </div>
        </div>

        {ehTurmaFechada && (
          <div className="cfg-grid-2" style={{ alignItems:"end" }}>
            <Select disabled={readOnly} label={t("config.modalidade")} value={form.id_subtipo||""} onChange={e => aplicarSubtipo(e.target.value)}>
              <option value="">{t("config.selecione_modalidade")}</option>
              {subtiposDisponiveis.map(tp => <option key={tp.id_tipo_time} value={tp.id_tipo_time}>{tp.descricao}</option>)}
            </Select>
            <div style={{ fontSize:12, color:C.dim, fontStyle:"italic", paddingBottom:4 }}>
              {t("config.modalidade_dica")}
            </div>
          </div>
        )}

        {/* Regras do Jogo */}
        <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("config.regras_jogo")}</div>
        <div className="cfg-grid-auto">
          <Input disabled={readOnly} label={t("config.num_titulares")}    type="number" min="1" value={form.numero_titulares||""} onChange={e => set("numero_titulares", e.target.value)} />
          <Input disabled={readOnly} label={t("config.qtd_periodos")}   type="number" min="1" value={form.quantidade_periodos||""} onChange={e => set("quantidade_periodos", e.target.value)} />
          <Input disabled={readOnly} label={t("config.min_periodo")} type="number" min="1" value={form.minutos_padrao_periodo||""} onChange={e => set("minutos_padrao_periodo", e.target.value)} />
          <Select disabled={readOnly} label={t("config.permite_acrescimos")} value={form.permite_acrescimos||"N"} onChange={e => set("permite_acrescimos", e.target.value)}>
            <option value="N">{t("comum.nao")}</option>
            <option value="S">{t("comum.sim")}</option>
          </Select>
        </div>

        <details open={!!(form.tecnico||form.presidente||form.vice_presidente||form.financeiro||form.vice_financeiro||form.marca_jogos||form.resp_redes_sociais||form.resp_eventos)}>
          <summary style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700, marginTop:4, borderLeft:`3px solid ${C.gold}`, paddingLeft:10, cursor:"pointer", listStyle:"none" }}>
            {t("config.comissao_atual")} <span style={{ color:C.dim, fontWeight:400, textTransform:"none" }}>{t("config.toque_expandir")}</span>
          </summary>
          <div className="cfg-grid-2" style={{ marginTop:14 }}>
            <Input disabled={readOnly} label={t("temporada.tecnico")}         value={form.tecnico||""}         onChange={e => set("tecnico",          e.target.value)} />
            <Input disabled={readOnly} label={t("temporada.presidente")}      value={form.presidente||""}      onChange={e => set("presidente",       e.target.value)} />
            <Input disabled={readOnly} label={t("temporada.vice_presidente")} value={form.vice_presidente||""} onChange={e => set("vice_presidente",  e.target.value)} />
            <Input disabled={readOnly} label={t("temporada.financeiro")}      value={form.financeiro||""}      onChange={e => set("financeiro",       e.target.value)} />
            <Input disabled={readOnly} label={t("temporada.vice_financeiro")} value={form.vice_financeiro||""} onChange={e => set("vice_financeiro",  e.target.value)} />
            <Input disabled={readOnly} label={t("temporada.marca_jogos")}     value={form.marca_jogos||""}     onChange={e => set("marca_jogos",      e.target.value)} />
            <Input disabled={readOnly} label={t("temporada.resp_redes")}     value={form.resp_redes_sociais||""} onChange={e => set("resp_redes_sociais", e.target.value)} />
            <Input disabled={readOnly} label={t("temporada.resp_eventos")}   value={form.resp_eventos||""}    onChange={e => set("resp_eventos",     e.target.value)} />
          </div>
        </details>
        <Input disabled={readOnly} label={t("comum.observacoes")} value={form.observacoes||""} onChange={e => set("observacoes", e.target.value)} />
        {/* Toggle público/privado */}
        <div style={{ background: form.publico !== false ? C.win+"11" : C.loss+"11", border:`1px solid ${form.publico !== false ? C.win+"44" : C.loss+"44"}`, borderRadius:10, padding:"16px 20px", display:"flex", alignItems:"center", justifyContent:"space-between", gap:16 }}>
          <div>
            <div style={{ fontWeight:700, fontSize:14, color: form.publico !== false ? C.win : C.loss, marginBottom:4 }}>
              {form.publico !== false ? t("config.perfil_publico") : t("config.perfil_privado")}
            </div>
            <div style={{ fontSize:13, color:C.dim, lineHeight:1.5 }}>
              {form.publico !== false
                ? t("config.perfil_publico_desc")
                : t("config.perfil_privado_desc")}
            </div>
          </div>
          <button type="button" role="switch" aria-checked={form.publico !== false}
            aria-label={t("config.perfil_publico_aria")} disabled={readOnly}
            onClick={() => set("publico", form.publico === false ? true : false)}
            style={{ flexShrink:0, width:52, height:28, borderRadius:14, border:"none", cursor:"pointer", position:"relative", background: form.publico !== false ? C.win : C.dim, transition:"background 0.2s" }}>
            <span style={{ position:"absolute", top:3, left: form.publico !== false ? 26 : 3, width:22, height:22, borderRadius:"50%", background:"white", transition:"left 0.2s", display:"block" }}/>
          </button>
        </div>
        {!dirty && !saving && !contatoPendente && (
          <div style={{ display:"flex", justifyContent:"flex-end", marginTop:8 }}>
            <Btn onClick={salvar} disabled={saving || readOnly}>{readOnly ? t("comum.somente_leitura") : t("config.salvar_config")}</Btn>
          </div>
        )}
      </div>

      {confirmaTroca && !readOnly && (
        <Modal title={confirmaTroca.motivo === "subtipo" ? t("config.trocar_modalidade_titulo") : t("config.trocar_tipo_titulo")} onClose={() => { setConfirmaTroca(null); setTextoConfirma(""); }} bloqueado={saving}>
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
            <div style={{ background:`${C.loss}1A`, border:`1px solid ${C.loss}55`, borderRadius:8, padding:"12px 14px", fontSize:14, color:C.cream, lineHeight:1.5 }}>
              {confirmaTroca.motivo === "subtipo"
                ? <>{t("config.troca_modalidade_antes")}<b>{t("config.posicoes_removidas")}</b></>
                : <>{t("config.troca_tipo_antes")}<b>{t("config.posicoes_removidas")}</b></>}
              {confirmaTroca.qtd > 0 ? <>{t("config.afeta_sing")}<b>{t("config.afeta_jogadores", { n: confirmaTroca.qtd })}</b>{t("config.afeta_depois")}</> : "."}
              <br/><br/>
              {t("config.recadastrar_antes")}<b>{t("config.recadastrar_negrito")}</b>{t("config.recadastrar_meio")}{confirmaTroca.motivo === "subtipo" ? t("config.nova_modalidade") : t("config.novo_tipo")}{t("config.historico_preservado")}
              <br/><br/>
              <b>{t("config.nao_desfeita")}</b>
            </div>
            <div>
              <div style={{ fontSize:13, color:C.dim, marginBottom:6 }}>{t("config.digite_antes")}<b style={{color:C.gold}}>{t("config.palavra_troca")}</b>{t("config.digite_depois")}</div>
              <Input disabled={readOnly} value={textoConfirma} onChange={e => setTextoConfirma(e.target.value)} placeholder={t("config.digite_placeholder")}/>
            </div>
            <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
              <Btn variant="secondary" disabled={saving} onClick={() => { setConfirmaTroca(null); setTextoConfirma(""); }}>{t("comum.cancelar")}</Btn>
              <Btn variant="danger" disabled={![t("config.palavra_troca"), "TROCAR"].includes(textoConfirma.trim().toUpperCase()) || saving}
                onClick={() => salvarDefinitivo(true)}>
                {saving ? t("comum.salvando") : t("config.confirmar_troca")}
              </Btn>
            </div>
          </div>
        </Modal>
      )}
      <ContatoAdmins idTime={idTime} show={show}
        onAlterado={(pendente) => setContatoPendente(pendente)}/>
        {/* Barra de salvar (v1.109 M-3): depois da secao de contato no
            DOM p/ acompanhar a rolagem ate la; aparece tambem com a
            config em somente leitura quando so o contato esta pendente. */}
        {(dirty || saving || contatoPendente) && (!readOnly || contatoPendente) ? (
          <div style={{ position:"sticky", bottom:0, background:"#091F15ee", backdropFilter:"blur(4px)",
            borderTop:`1px solid ${C.gold}`, borderRadius:"0 0 12px 12px", padding:"12px 16px",
            display:"flex", alignItems:"center", justifyContent:"flex-end", gap:10, zIndex:50,
            margin:"16px -24px 0 -24px" }}>
            <span style={{ marginRight:"auto", fontSize:13, color:C.gold, fontWeight:700 }}>{contatoPendente ? t("contato.nao_salvo") : t("config.alteracoes_nao_salvas")}</span>
            {!readOnly && <Btn onClick={salvar} disabled={saving}>{saving ? t("comum.salvando") : t("config.salvar_config")}</Btn>}
          </div>
        ) : null}

      {!readOnly && (
        <div style={{ marginTop:24, paddingTop:20, borderTop:`1px solid ${C.border}` }}>
          <div style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, marginBottom:8, borderLeft:`3px solid ${C.gold}`, paddingLeft:10 }}>{t("config.admins_time")}</div>
          <div style={{ fontSize:13, color:C.dim, lineHeight:1.5, marginBottom:12 }}>
            {t("config.admins_desc")}
          </div>
          <Btn onClick={() => setPedirAdmin(true)}>{t("config.solicitar_admin")}</Btn>
          {(solicitacoesPend||[]).map(sol=>(
            <div key={sol.id} style={{display:"flex",gap:10,alignItems:"center",marginTop:10,fontSize:13,color:C.dim}}>
              <span>{t("config.solicitacao_pendente")} <b style={{color:C.cream}}>{sol.email}</b></span>
              <Btn variant="secondary" style={{fontSize:12,padding:"4px 10px",color:C.loss}} onClick={async()=>{ if(!(await confirmar(t("config.cancelar_solicitacao_q", { email: sol.email }), { perigoso:true, textoOk:t("config.cancelar_solicitacao") })))return; try{ await api.patch(`solicitacao_admin?id=eq.${sol.id}&status=eq.pendente`,{status:"cancelada"}); show(t("config.solicitacao_cancelada")); reloadSolic(); }catch(e){ show(t("config.erro_cancelar_solicitacao"),"error"); } }}>{t("config.cancelar_solicitacao")}</Btn>
            </div>
          ))}
        </div>
      )}
      {pedirAdmin && !readOnly && <ModalSolicitarAdmin idTime={idTime} show={show} onClose={() => setPedirAdmin(false)}/>}
    </Card>
  );
}

// ============================================================================
// Craque da Partida / Encontro — votação da galera (bloco compartilhado)
// tipo: "partida" | "encontro" · placarPronto: trava (não abre sem placar salvo)
// ============================================================================
