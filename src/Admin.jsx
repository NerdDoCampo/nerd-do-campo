import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import { IdiomaProvider, useIdioma, SeletorIdioma } from "./i18n";
import { APP_VERSION, DEMO_EMAIL, C, emailUsuarioLogado, ehDemoLogado, buscarUsuarioAtual, setIdTimeAtivoGlobal, api, timeAdmin, temporadasAdmin, temporadaPadrao, Card, EstadoVazio, Btn, Toast, useToast, useQuery, useConfirm, AvisoErroLeitura, IndicadorAtualizando, Badge, TrocarSenhaProvisoria, Login, SeletorTemporada, obterSessionToken, limparTokensSessao, revogarSessaoAtual } from "./admin/compartilhado";
import { MENU_BASE, MENU_LABEL_KEY, MENU_GRUPO_KEY } from "./admin/menu";
import { resolverPermissoes } from "./regras";
import { urlComParams, aplicarHistorico, capturarCamposFormulario, agendarRestauracaoRascunho, salvarRascunhoSessao, lerRascunhoSessao, limparRascunhoSessao } from "./navegacao";

// v1.71 pacote por módulo: cada área do painel baixa só quando o gestor
// entra nela (antes o Admin era um chunk monolítico com tudo dentro).
const lazyNomeado = (carregar, nome) => React.lazy(() => carregar().then(m => ({ default: m[nome] })));
const VisaoAppPublico = lazyNomeado(() => import(/* webpackChunkName: "admin-publico" */ "./admin/publico"), "VisaoAppPublico");
const ListaPartidasWrapper = lazyNomeado(() => import(/* webpackChunkName: "admin-jogos" */ "./admin/jogos"), "ListaPartidasWrapper");
const FormNovaPartida = lazyNomeado(() => import(/* webpackChunkName: "admin-jogos" */ "./admin/jogos"), "FormNovaPartida");
const FichaPartida = lazyNomeado(() => import(/* webpackChunkName: "admin-jogos" */ "./admin/jogos"), "FichaPartida");
const ListaEncontros = lazyNomeado(() => import(/* webpackChunkName: "admin-encontros" */ "./admin/encontros"), "ListaEncontros");
const TourBoasVindas = lazyNomeado(() => import(/* webpackChunkName: "admin-acompanhar" */ "./admin/acompanhar"), "TourBoasVindas");
const PaginaInicio = lazyNomeado(() => import(/* webpackChunkName: "admin-acompanhar" */ "./admin/acompanhar"), "PaginaInicio");
const PaginaAvaliar = lazyNomeado(() => import(/* webpackChunkName: "admin-acompanhar" */ "./admin/acompanhar"), "PaginaAvaliar");
const PaginaIndique = lazyNomeado(() => import(/* webpackChunkName: "admin-acompanhar" */ "./admin/acompanhar"), "PaginaIndique");
const PaginaPremiacao = lazyNomeado(() => import(/* webpackChunkName: "admin-acompanhar" */ "./admin/acompanhar"), "PaginaPremiacao");
const PaginaDicas = lazyNomeado(() => import(/* webpackChunkName: "admin-acompanhar" */ "./admin/acompanhar"), "PaginaDicas");
const PaginaAjuda = lazyNomeado(() => import(/* webpackChunkName: "admin-acompanhar" */ "./admin/acompanhar"), "PaginaAjuda");
const CrudMensalidades = lazyNomeado(() => import(/* webpackChunkName: "admin-mensalidades" */ "./admin/mensalidades"), "CrudMensalidades");
const CrudTiposMov = lazyNomeado(() => import(/* webpackChunkName: "admin-financeiro" */ "./admin/financeiro"), "CrudTiposMov");
const CrudCaixa = lazyNomeado(() => import(/* webpackChunkName: "admin-financeiro" */ "./admin/financeiro"), "CrudCaixa");
const RelatorioFinanceiro = lazyNomeado(() => import(/* webpackChunkName: "admin-financeiro" */ "./admin/financeiro"), "RelatorioFinanceiro");
const CrudEventos = lazyNomeado(() => import(/* webpackChunkName: "admin-eventos" */ "./admin/eventos"), "CrudEventos");
const CrudJogadores = lazyNomeado(() => import(/* webpackChunkName: "admin-cadastros" */ "./admin/cadastros"), "CrudJogadores");
const CrudAdversarios = lazyNomeado(() => import(/* webpackChunkName: "admin-cadastros" */ "./admin/cadastros"), "CrudAdversarios");
const CrudCampos = lazyNomeado(() => import(/* webpackChunkName: "admin-cadastros" */ "./admin/cadastros"), "CrudCampos");
const CrudTimesInternos = lazyNomeado(() => import(/* webpackChunkName: "admin-cadastros" */ "./admin/cadastros"), "CrudTimesInternos");
const CrudPosicoes = lazyNomeado(() => import(/* webpackChunkName: "admin-cadastros" */ "./admin/cadastros"), "CrudPosicoes");
const CrudTemporadas = lazyNomeado(() => import(/* webpackChunkName: "admin-cadastros" */ "./admin/cadastros"), "CrudTemporadas");
const ConfigTime = lazyNomeado(() => import(/* webpackChunkName: "admin-configuracao" */ "./admin/configuracao"), "ConfigTime");
const ContatoAdmins = lazyNomeado(() => import(/* webpackChunkName: "admin-configuracao" */ "./admin/configuracao"), "ContatoAdmins");

export default function AdminAppCompleto() {
  return (
    <IdiomaProvider>
      <AdminAppConteudo/>
    </IdiomaProvider>
  );
}

function AdminAppConteudo() {
  const { t } = useIdioma();
  const [session, setSession]       = useState(obterSessionToken() ? {access_token: obterSessionToken()} : null);
  const [sessaoExpirou, setSessaoExpirou] = useState(false);
  // v1.66: sair revoga a sessão no Auth antes de limpar o navegador.
  // v1.82: sair/trocar conta limpa TODA a identidade na mesma aba —
  // isSuperadmin só virava true e o próximo usuário comum herdava a
  // UI de super e o seletor de todos os times até recarregar.
  function limparIdentidade() {
    setIsSuperadmin(false);
    setMeusTimes([]);
    setIdTime(null);
    setPartida(null);
    setNovaPartida(false);
    setMenu("inicio");
    try { aplicarHistorico("replace", urlComParams(window.location.href, { modulo: null, partida: null, nova: null })); } catch (e) { /* best-effort */ }
    setMenuAberto(false);
    setDeveTrocarSenha(false);
    setTimeInativo(false);
    setErroVinculo(false);
    setSemVinculo(false);
    setSessaoExpirou(false);
    try { sessionStorage.removeItem("ndc_id_time"); } catch (e) { /* best-effort */ }
  }
  // v1.109 (telas M-2/M-3): guarda unica de sair sem salvar -- config
  // do time dirty OU contato pendente. Vale p/ irPara, trocarTime,
  // Voltar do navegador (popstate) e Sair, sempre no useConfirm
  // estilizado (v1.108 usava o confirm nativo).
  // v1.117 (auditoria v1.115 telas M-T1): formulario inline tambem
  // entra -- pesos da premiacao, cabecalho do encontro e avaliar.
  const { confirmar: confirmarSaida, dialogo: dialogoSaida } = useConfirm();
  const pendenteRef = useRef({ config: false, contato: false, partida: false, premiacao: false, encontro: false, avaliar: false });
  const menuRef = useRef("inicio");
  async function podeSairSemSalvar(destino) {
    const pend = pendenteRef.current;
    if (!pend.config && !pend.contato && !pend.partida && !pend.premiacao && !pend.encontro && !pend.avaliar) return true;
    const atual = menuRef.current;
    // Clicar no modulo atual nao desmonta formulario inline (config,
    // contato, premiacao, encontro e avaliar seguem montados).
    // v1.111: excecao e a Nova Partida aberta com digitacao --
    // inclusive clicando no proprio modulo Partidas (fecha o form).
    if (destino && destino === atual && !pend.partida) return true;
    const ok = await confirmarSaida(
      pend.config ? t("config.sair_sem_salvar")
        : pend.partida ? t("jogos.sair_sem_salvar")
        : pend.premiacao ? t("premio.sair_sem_salvar")
        : pend.encontro ? t("encontro.sair_sem_salvar")
        : pend.avaliar ? t("avaliar.sair_sem_salvar")
        : t("contato.sair_sem_salvar"),
      { perigoso: true, textoOk: t("menu.sair") });
    if (ok) pendenteRef.current = { config: false, contato: false, partida: false, premiacao: false, encontro: false, avaliar: false };
    return ok;
  }
  const guardaRef = useRef(podeSairSemSalvar);
  guardaRef.current = podeSairSemSalvar;
  async function sair() {
    if (!(await podeSairSemSalvar(null))) return; // v1.109 logout tambem pergunta
    await revogarSessaoAtual();
    limparTokensSessao();
    sessionStorage.removeItem("ndc_token");
    sessionStorage.removeItem("ndc_refresh");
    limparRascunhoSessao();
    limparIdentidade();
    setSession(null);
  }
  const [idTime, setIdTime]         = useState(() => {
    // recupera o time escolhido na sessão (sobrevive ao refresh da página)
    try { const v = sessionStorage.getItem("ndc_id_time"); return v ? Number(v) : null; } catch(e) { return null; }
  });
  useEffect(() => { setIdTimeAtivoGlobal(idTime); }, [idTime]);
  const [meusTimes, setMeusTimes]   = useState([]); // vínculos do admin (pode ter vários times)
  // persiste o time escolhido para sobreviver ao refresh (multi-time)
  useEffect(() => {
    try {
      if (idTime) sessionStorage.setItem("ndc_id_time", String(idTime));
      else sessionStorage.removeItem("ndc_id_time");
    } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
  }, [idTime]);
  const [timeInativo, setTimeInativo] = useState(false);
  const [erroVinculo, setErroVinculo] = useState(false);
  const [tentativaVinculo, setTentativaVinculo] = useState(0);
  const [semVinculo, setSemVinculo] = useState(false);
  const [deveTrocarSenha, setDeveTrocarSenha] = useState(null); // null = ainda conferindo o vínculo
  const [isSuperadmin, setIsSuperadmin] = useState(false);
  // v1.99 (M4): modulo na URL (?modulo=) — voltar/refresh/deep-link
  // nao perdem o lugar. Id invalido cai no inicio (fail-safe).
  const [menu, setMenu] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      const m = q.get("modulo");
      const validos = [...MENU_BASE.map(x => x.id), "times_internos", "contato"];
      if (validos.includes(m)) return m;
      // v1.101 (T-2): link so com ?partida=/?nova= abre em Partidas.
      if (q.get("partida") || q.get("nova") === "1") return "partidas";
      return "inicio";
    } catch (e) { return "inicio"; }
  });
  const [menuAberto, setMenuAberto] = useState(false); // gaveta do menu no mobile
  menuRef.current = menu; // v1.109 guarda/popstate leem o modulo atual
  // v1.69 gaveta acessível: fechada no mobile sai da tabulação e do
  // leitor de tela (inert + visibility + aria-hidden); Escape fecha e o
  // foco volta para o botão que abriu (☰ ou "Mais" da barra inferior).
  const sidebarRef = useRef(null);
  const mainRef = useRef(null);
  const headerRef = useRef(null);
  const barraRef = useRef(null);
  const abridorMenuRef = useRef(null);
  const [ehMobile, setEhMobile] = useState(() => {
    try { return window.matchMedia("(max-width:768px), (max-height:600px) and (orientation:landscape)").matches; }
    catch (e) { return false; }
  });
  useEffect(() => {
    let mq;
    try { mq = window.matchMedia("(max-width:768px), (max-height:600px) and (orientation:landscape)"); }
    catch (e) { return undefined; }
    const onChange = (ev) => setEhMobile(ev.matches);
    setEhMobile(mq.matches);
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", onChange);
      else if (mq.removeListener) mq.removeListener(onChange);
    };
  }, []);
  const focoGavetaRef = useRef(false);
  // Sem lista de dependências de propósito: a sidebar só monta depois do
  // login, e o inert precisa valer já nesse primeiro render dela.
  useEffect(() => {
    const el = sidebarRef.current;
    if (!el) return;
    const inerte = ehMobile && !menuAberto;
    try { el.inert = inerte; } catch (e) { /* navegador antigo: visibility cobre */ }
    if (inerte && el.contains(document.activeElement)) {
      try { abridorMenuRef.current?.focus({ preventScroll: true }); } catch (e) { /* sem abridor */ }
    }
    if (menuAberto && ehMobile && !focoGavetaRef.current) {
      focoGavetaRef.current = true;
      const primeiro = el.querySelector("button");
      try { primeiro?.focus({ preventScroll: true }); } catch (e) { /* best-effort */ }
    }
    if (!menuAberto) focoGavetaRef.current = false;
  });
  // v1.120 (M-T6): gaveta aberta no mobile e modal leve -- fundo
  // inerte (header/main/barra inferior), scroll do body travado e
  // Tab preso dentro da gaveta. Fecha -> tudo restaurado.
  useEffect(() => {
    if (!menuAberto || !ehMobile) return undefined;
    const fundo = [headerRef.current, mainRef.current, barraRef.current].filter(Boolean);
    fundo.forEach((el) => { try { el.inert = true; } catch (e) { /* navegador antigo */ } });
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onTab = (e) => {
      if (e.key !== "Tab" || !sidebarRef.current) return;
      const focaveis = [...sidebarRef.current.querySelectorAll("button, a[href], select, input, [tabindex]")]
        .filter((el) => !el.disabled);
      if (!focaveis.length) return;
      const primeiro = focaveis[0], ultimo = focaveis[focaveis.length - 1];
      if (!sidebarRef.current.contains(document.activeElement)) {
        e.preventDefault(); primeiro.focus({ preventScroll: true });
      } else if (e.shiftKey && document.activeElement === primeiro) {
        e.preventDefault(); ultimo.focus({ preventScroll: true });
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault(); primeiro.focus({ preventScroll: true });
      }
    };
    document.addEventListener("keydown", onTab, true);
    return () => {
      fundo.forEach((el) => { try { el.inert = false; } catch (e) { /* idem */ } });
      document.body.style.overflow = overflowAnterior;
      document.removeEventListener("keydown", onTab, true);
    };
  }, [menuAberto, ehMobile]);
  useEffect(() => {
    if (!menuAberto) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      try { abridorMenuRef.current?.focus({ preventScroll: true }); } catch (err) { /* sem abridor */ }
      setMenuAberto(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuAberto]);
  function abrirMenu(e) { abridorMenuRef.current = e?.currentTarget || null; setMenuAberto(true); }
  function fecharMenu() {
    try { abridorMenuRef.current?.focus({ preventScroll: true }); } catch (e) { /* sem abridor */ }
    setMenuAberto(false);
  }
  // tour de boas-vindas: mostra uma vez por navegador
  const [mostrarTour, setMostrarTour] = useState(false);
  useEffect(() => {
    try {
      if (idTime && !ehDemoLogado() && !localStorage.getItem("ndc_tour_visto")) setMostrarTour(true);
    } catch(e) { /* localStorage indisponível: simplesmente não mostra */ }
  }, [idTime]);
  function fecharTour() {
    setMostrarTour(false);
    try { localStorage.setItem("ndc_tour_visto", "1"); } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
  }

  const emailSessaoRef = useRef(null);
  useEffect(() => { if (session?.user?.email) emailSessaoRef.current = session.user.email; }, [session]);
  useEffect(() => {
    const handler = () => {
      // v1.120 (M-T7): captura digitado+rota ANTES de derrubar a tela;
      // relogin do mesmo e-mail recoloca (outra conta descarta).
      try {
        salvarRascunhoSessao({
          email: emailSessaoRef.current,
          menu: menuRef.current,
          idTime: sessionStorage.getItem("ndc_id_time"),
          busca: window.location.search,
          campos: capturarCamposFormulario(),
        });
      } catch (e) { /* rascunho e best-effort */ }
      limparIdentidade(); setSessaoExpirou(true); setSession(null);
    };
    window.addEventListener("ndc-sessao-expirada", handler);
    return () => window.removeEventListener("ndc-sessao-expirada", handler);
  }, []);

  const [partida, setPartida]   = useState(null);
  const [novaPartida, setNovaPartida] = useState(() => {
    try { return new URLSearchParams(window.location.search).get("nova") === "1"; } catch (e) { return false; }
  });
  // v1.101 (T-2): ficha na URL (?partida=ID). Cache da sessao p/ o
  // Avancar do navegador reabrir sem buscar; refresh/deep-link busca
  // pelo id e so abre se a temporada for do time atual.
  const [partidaUrlId, setPartidaUrlId] = useState(() => {
    try { const v = Number(new URLSearchParams(window.location.search).get("partida")); return v > 0 ? v : null; } catch (e) { return null; }
  });
  const partidaCacheRef = useRef({});
  const empurrouFichaRef = useRef(false);
  useEffect(() => {
    const onPop = async () => {
      try {
        empurrouFichaRef.current = false;
        const q = new URLSearchParams(window.location.search);
        const m = q.get("modulo");
        const validos = [...MENU_BASE.map(x => x.id), "times_internos", "contato"];
        const destino = validos.includes(m) ? m : (q.get("partida") || q.get("nova") === "1" ? "partidas" : "inicio");
        // v1.109 (M-2): Voltar do navegador saindo de Meu Time/contato
        // com pendencia pergunta; cancelar reverte a URL p/ o modulo
        // atual e nada se perde.
        const atual = menuRef.current;
        const saindoNova = pendenteRef.current.partida && q.get("nova") !== "1";
        // v1.117: qualquer pendencia da guarda (config, contato,
        // premiacao, encontro, avaliar) pergunta no Voltar.
        const pendPop = pendenteRef.current;
        const algumaPendente = pendPop.config || pendPop.contato || pendPop.premiacao || pendPop.encontro || pendPop.avaliar;
        if ((destino !== atual && algumaPendente) || saindoNova) {
          const ok = await guardaRef.current(destino);
          if (!ok) {
            try { aplicarHistorico("replace", urlComParams(window.location.href, saindoNova
              ? { modulo: "partidas", partida: null, nova: 1 }
              : { modulo: atual, partida: null, nova: null })); } catch (e) { /* best-effort */ }
            return;
          }
        }
        setMenu(destino);
        setMenuAberto(false);
        if (q.get("nova") === "1") { setNovaPartida(true); setPartida(null); setPartidaUrlId(null); return; }
        setNovaPartida(false);
        const pid = Number(q.get("partida"));
        if (pid > 0) {
          const emCache = partidaCacheRef.current[pid];
          if (emCache) { setPartida(emCache); setPartidaUrlId(null); }
          else { setPartida(null); setPartidaUrlId(pid); }
        } else { setPartida(null); setPartidaUrlId(null); }
      } catch (e) { /* sem URL: mantem */ }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // Titulo da aba por modulo (historico/abas distinguiveis).
  useEffect(() => {
    try { document.title = `${t(MENU_LABEL_KEY[menu] || "menu.inicio")} — Nerd do Campo`; } catch (e) { /* titulo padrao */ }
  }, [menu, t]);
  const { toast, show, close }  = useToast();
  // v1.115 (B-T10): ?modulo=xyz nao cai no inicio em silencio.
  useEffect(() => {
    try {
      const m = new URLSearchParams(window.location.search).get("modulo");
      const validos = [...MENU_BASE.map(x => x.id), "times_internos", "contato"];
      if (m && !validos.includes(m)) show(t("comum.parametro_invalido"), "error");
    } catch (e) { /* sem URL */ }
    // eslint-disable-next-line
  }, []);
  useEffect(() => { // v1.89 aviso global (ex.: planilha nao carregou) vira toast, sem alert()
    const handler = (e) => show(String(e.detail || ""), "error");
    window.addEventListener("ndc-aviso", handler);
    return () => window.removeEventListener("ndc-aviso", handler);
  }, []); // eslint-disable-line

  // Verificar manutenção do sistema
  // v1.72: observacao_super saiu da tabela time (qualquer membro lia via
  // REST) para time_observacao_super, legível só pelo superadmin (RLS).
  const { data: _todosTimesSuperRaw } = useQuery(() =>
    isSuperadmin ? api.get(`time?select=id_time,nome,time_observacao_super(observacao)&order=nome.asc`) : Promise.resolve([]),
    [isSuperadmin]
  );
  const todosTimesSuper = (_todosTimesSuperRaw || []).map(tm => ({
    ...tm,
    observacao_super: (Array.isArray(tm.time_observacao_super)
      ? tm.time_observacao_super[0]?.observacao
      : tm.time_observacao_super?.observacao) || null,
  }));
  const observacaoSuperAtual = isSuperadmin
    ? (todosTimesSuper.find(tm => tm.id_time === idTime)?.observacao_super || null)
    : null;
  const { data: manutCfg, loading: loadManut, error: erroManut } = useQuery(() =>
    api.get(`config_sistema?chave=eq.sistema_manutencao&select=valor&limit=1`)
  );
  const emManutencao = ["true","1"].includes(String(manutCfg?.[0]?.valor ?? "").trim().toLowerCase());

  // Após refresh, o session é reconstruído só com o token (sem user.id).
  // Busca o usuário pelo token e completa o session, para o seletor de times reaparecer.
  useEffect(() => {
    if (session && !session.user?.id) {
      let vivo = true;
      buscarUsuarioAtual().then(u => {
        if (!vivo) return;
        if (u?.id) { setErroVinculo(false); setSession(s => ({ ...(s||{}), user: u })); }
        else setErroVinculo(true); // erro nao dispensa troca de senha nem libera painel
      });
      return () => { vivo = false; };
    }
  }, [session, tentativaVinculo]);

  // Buscar time do usuário logado
  const _uidAnterior = useRef(null);
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return; // espera o id do usuário estar disponível (evita query com user_id vazio = erro 400)
    if (_uidAnterior.current && _uidAnterior.current !== uid) limparIdentidade();
    _uidAnterior.current = uid;
    let vivo = true;
    setErroVinculo(false); setSemVinculo(false); setTimeInativo(false);
    api.get(`usuario_time?user_id=eq.${uid}&select=id,user_id,id_time,role,criado_em,telefone,deve_trocar_senha,eh_dono,time(id_time,nome,escudo_url,id_campo,data_fundacao,numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos,data_fim,tecnico,presidente,vice_presidente,marca_jogos,resp_redes_sociais,resp_eventos,publico,id_tipo_time,id_cidade_sede,status,raio_busca_km,destaque,id_subtipo,modo_gol)`)
      .then(data => {
        if (!vivo) return;
        if (data?.length) {
          setDeveTrocarSenha(data.some(ut => ut.deve_trocar_senha === true));
          // Superadmin: vê tudo (tem vínculo com role superadmin)
          const sa = data.find(ut => ut.role === 'superadmin');
          setIsSuperadmin(!!sa);
          if (sa) {
            setIsSuperadmin(true);
            // Mantém o time que o super estava observando se a página foi atualizada.
            // Sem time salvo, começa vendo tudo (null).
            let timeSalvo = null;
            try { const v = sessionStorage.getItem("ndc_id_time"); timeSalvo = v ? Number(v) : null; } catch (e){ /* best-effort: falha aqui não deve travar o fluxo */ }
            setIdTime(timeSalvo || null);
            return;
          }
          // Admin comum: pode ter vínculo com VÁRIOS times.
          // Considera só os times ativos.
          const ativos = data.filter(ut => ut.time?.status !== 'Inativo');
          if (ativos.length === 0) {
            // todos os times do usuário estão inativos
            setTimeInativo(true);
            return;
          }
          setMeusTimes(ativos);
          if (ativos.length === 1) {
            // só um time: entra direto nele
            setIdTime(ativos[0].id_time);
          } else if (ativos.length > 1) {
            // vários times: se havia um escolhido (restaurado da sessão) e ele
            // ainda é um time válido do usuário, mantém; senão, deixa escolher.
            setIdTime(prev => {
              if (prev && ativos.some(ut => ut.id_time === prev)) return prev;
              return null;
            });
          }
        } else {
          setIsSuperadmin(false);
          setMeusTimes([]);
          setSemVinculo(true);
          setDeveTrocarSenha(false);
        }
      }).catch(() => { if (vivo) setErroVinculo(true); });
    return () => { vivo = false; };
  }, [session, tentativaVinculo]);

  const { data: times, reload: reloadTimes, error: _errTimes }      = useQuery(() => 
    idTime ? timeAdmin(idTime) : Promise.resolve([]),
    [session, idTime]
  );

  // Flag de turma fechada — query simples na tipo_time (sem embedding, evita
  // ambiguidade de FK). Fica aqui junto dos demais hooks, ANTES de returns condicionais.
  const _idTipoTime = times?.[0]?.id_tipo_time;
  const { data: _tipoDoTime, error: _errTipoDoTime } = useQuery(() =>
    _idTipoTime ? api.get(`tipo_time?id_tipo_time=eq.${_idTipoTime}&select=eh_turma_fechada&limit=1`) : Promise.resolve([]),
    [_idTipoTime]
  );

  const { data: permissoesRaw, error: permissoesErro } = useQuery(() =>
    session?.user?.id && idTime
      ? api.get(`usuario_permissao?user_id=eq.${session.user.id}&id_time=eq.${idTime}&select=id,user_id,id_time,modulo,pode_ver,pode_editar,criado_em`)
      : Promise.resolve([]),
    [session, idTime]
  );

  const vinculoAtual = meusTimes.find(ut => ut.id_time === idTime) || null;
  const perms = React.useMemo(() => resolverPermissoes({
    linhas: permissoesRaw || [],
    ehDono: vinculoAtual?.eh_dono === true,
    role: vinculoAtual?.role,
    isSuperadmin,
  }), [permissoesRaw, vinculoAtual, isSuperadmin]);

  // Fail-closed: modulo de permissao desconhecido = negado (o banco tambem
  // nega via pode_modulo). Dicas/Indique/Avaliar/Ajuda nao sao modulos de
  // permissao: sao telas abertas a qualquer admin do time.
  const MODULOS_ABERTOS = ["dicas","indique","avaliar","ajuda"];
  // v1.80: demo somente leitura — vê a vitrine inteira, não edita nada
  // (banco também barra via pode_modulo; aqui a tela já nasce honesta).
  const ehDemo = ehDemoLogado();
  const permDoModulo = (id) => id === "relatorio" ? "caixa" : id;
  function canVer(modulo)  {
    // v1.109 (M-1): contato e consentimento pessoal -- admin do time
    // sempre alcanca a secao, mesmo sem ver Meu Time. Demo nao.
    if (modulo === "contato") return !ehDemo && vinculoAtual?.role === "admin";
    return ehDemo || MODULOS_ABERTOS.includes(modulo) || perms[modulo]?.ver    === true;
  }
  function canEdit(modulo) { return !ehDemo && (MODULOS_ABERTOS.includes(modulo) || perms[modulo]?.editar === true); }

  // Redirecionar para o primeiro menu permitido após carregar permissões
  useEffect(() => {
    // v1.101: sem usuario/vinculo carregados, permissoesRaw=[] e so
    // "ainda nao sei" — redirecionar aqui apagava deep-link no refresh.
    if (!permissoesRaw || !session?.user?.id || !idTime || !vinculoAtual) return;
    if (!canVer(permDoModulo(menu))) {
      const primeiro = MENU_BASE.find(m => canVer(permDoModulo(m.id)));
      // v1.101 (T-2): redirect por permissao troca a URL (replace):
      // refresh/link copiado batem com a tela, sem empilhar o negado.
      if (primeiro) irPara(primeiro.id, { modo: "replace" });
    }
  }, [permissoesRaw, menu]);

  const { data: temporadas, reload: reloadTemporadas, error: _errTemporadas } = useQuery(() => idTime ? temporadasAdmin(idTime) : Promise.resolve([]), [session, idTime]);
  // v1.101 (T-2): refresh/deep-link em ?partida=ID busca a ficha e so
  // abre se a temporada pertencer ao time atual; senao limpa a URL
  // (replace) e fica na lista — nunca abre partida de outro time.
  useEffect(() => {
    if (!partidaUrlId || partida || !idTime || !temporadas) return undefined;
    let vivo = true;
    api.get(`partida?id_partida=eq.${partidaUrlId}&select=id_partida,id_temporada,id_adversario,data,em_casa,cancelada,id_campo,observacoes,gols_marcados,gols_sofridos,link_local,votacao_craque,id_craque,adversario(nome),campo:id_campo(nome),participacao(id_partida,titular,id_jogador,gols,gols_contra,posicao(id_posicao,id_posicao_pai,ordem))&limit=1`)
      .then((r) => {
        if (!vivo) return;
        const p = r?.[0];
        if (p && (temporadas || []).some(tp => tp.id_temporada === p.id_temporada)) {
          partidaCacheRef.current[p.id_partida] = p;
          setPartida(p); setPartidaUrlId(null);
        } else {
          setPartidaUrlId(null);
          try { aplicarHistorico("replace", urlComParams(window.location.href, { partida: null })); } catch (e) { /* best-effort */ }
        }
      })
      .catch(() => { if (vivo) setPartidaUrlId(null); });
    return () => { vivo = false; };
  }, [partidaUrlId, partida, idTime, temporadas]);
  // Dados para onboarding
  const { data: _cidades }    = useQuery(() => api.get(`cidade?select=id_cidade&limit=1`), [session]);
  const { data: _campos, reload: _reloadCampos, error: _errCampos }     = useQuery(() => idTime ? api.get(`campo?id_time=eq.${idTime}&select=id_campo&limit=1`) : Promise.resolve([]), [session, idTime]);
  const { data: _posicoes }   = useQuery(() => api.get(`posicao?select=id_posicao&limit=1`), [session]);
  const { data: _adversarios, reload: _reloadAdversarios, error: _errAdversarios } = useQuery(() => idTime ? api.get(`adversario?id_time=eq.${idTime}&select=id_adversario&limit=1`) : Promise.resolve([]), [session, idTime]);
  const { data: _jogadores, reload: _reloadJogadores, error: _errJogadores }  = useQuery(() => idTime ? api.getAll(`jogador?id_time=eq.${idTime}&id_jogador=gt.0&select=id_jogador,data_fim&order=id_jogador.asc`) : Promise.resolve([]), [session, idTime]);
  const _idsTemp = (temporadas||[]).map(t=>t.id_temporada).join(",");
  // Dados ricos (com limite defensivo): alimentam tanto o checklist quanto a Home operacional
  const { data: _partidas, reload: _reloadPartidas, error: _errPartidas }   = useQuery(() => _idsTemp ? api.getAll(`partida?id_temporada=in.(${_idsTemp})&select=id_partida,data,cancelada,gols_marcados,gols_sofridos,id_adversario,adversario(nome)&order=data.asc,id_partida.asc`) : Promise.resolve([]), [_idsTemp]);
  const { data: _timesInternos, reload: _reloadTimesInternos, error: _errTimesInternos } = useQuery(() => idTime ? api.getAll(`time_interno?id_time=eq.${idTime}&select=id_time_interno&order=id_time_interno.asc`) : Promise.resolve([]), [session, idTime]);
  const { data: _encontros, reload: _reloadEncontros, error: _errEncontros }  = useQuery(() => _idsTemp ? api.getAll(`encontro?id_temporada=in.(${_idsTemp})&select=id_encontro,data,status&order=data.asc,id_encontro.asc`) : Promise.resolve([]), [_idsTemp]);
  // Ao voltar para o Início, refaz a busca de partidas/encontros — assim o que foi
  // cadastrado durante a sessão aparece na agenda sem precisar relogar.
  useEffect(() => {
    if (menu === "inicio" || menu === "partidas" || menu === "premiacao" || menu === "app") {
      reloadTemporadas && reloadTemporadas();
      _reloadCampos && _reloadCampos(); _reloadAdversarios && _reloadAdversarios();
      _reloadJogadores && _reloadJogadores(); _reloadTimesInternos && _reloadTimesInternos();
      _reloadPartidas && _reloadPartidas(); _reloadEncontros && _reloadEncontros();
    }
  }, [menu]);
  const [temporadaSel, setTemporadaSel] = useState(null);
  // Escolha manual vale só para o time em que foi feita. Sem escolha manual,
  // Partidas/Encontros abrem SEMPRE na temporada ATUAL: reavalia a cada lista
  // nova (temporada criada/editada, reload ao trocar de menu, troca de time).
  // Antes, uma seleção antiga ainda "válida" (ex.: 2025) ficava para sempre,
  // mesmo depois de existir a temporada atual (2026).
  const [temporadaManual, setTemporadaManual] = useState(null); // {idTime,idTemporada}
  function selecionarTemporada(t) {
    setTemporadaManual(t ? { idTime, idTemporada: t.id_temporada } : null);
    setTemporadaSel(t);
  }
  useEffect(() => {
    const lista = temporadas || [];
    if (lista.length === 0) { if (temporadaSel) setTemporadaSel(null); return; }
    const escolhida = temporadaManual && temporadaManual.idTime === idTime
      ? lista.find(t => t.id_temporada === temporadaManual.idTemporada) : null;
    setTemporadaSel(escolhida || temporadaPadrao(lista));
    // eslint-disable-next-line
  }, [temporadas, temporadaManual, idTime]);

  if (!session) return <Login onLogin={(r) => {
    limparIdentidade(); setDeveTrocarSenha(null); setSession(r);
    // v1.120 (M-T7): mesmo e-mail volta p/ modulo/time e o digitado
    // e recolocado quando o modulo (lazy) montar; outra conta, fora.
    const rascunho = lerRascunhoSessao();
    if (rascunho && rascunho.email && r?.user?.email === rascunho.email) {
      if (rascunho.menu) setMenu(rascunho.menu);
      if (rascunho.idTime) { try { sessionStorage.setItem("ndc_id_time", rascunho.idTime); } catch (e) { /* best-effort */ } setIdTime(Number(rascunho.idTime)); }
      try { aplicarHistorico("replace", window.location.pathname + (rascunho.busca || "")); } catch (e) { /* best-effort */ }
      // v1.122 (M-T3): restaura 1x por campo, so em campo vazio,
      // toast uma vez (antes 3x revertia correcao feita em <3s).
      agendarRestauracaoRascunho(rascunho.campos, {
        aoRestaurar: () => show(t("shell.rascunho_restaurado")),
        aoTerminar: () => limparRascunhoSessao(),
      });
    } else if (rascunho) {
      limparRascunhoSessao();
    }
  }} aviso={sessaoExpirou ? t("shell.sessao_expirou") : ""} />;
  if (loadManut) return <main id="conteudo" style={{minHeight:"100dvh",background:C.bg,color:C.cream,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"sans-serif"}}>{t("shell.carregando")}</main>;

  // Erro lendo a config de manutenção nunca libera em silêncio.
  if (erroManut && !isSuperadmin) {
    return (
      <div id="conteudo" style={{ minHeight:"100dvh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", padding:24, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif" }}>
        <div style={{ textAlign:"center", maxWidth:420 }}>
          <div role="alert" style={{ fontSize:15, color:C.cream, lineHeight:1.7, marginBottom:20 }}>{t("shell.erro_vinculo")}</div>
          <button onClick={() => window.location.reload()} style={{ background:C.gold, color:"#0B3D2E", border:"none", borderRadius:10, padding:"12px 32px", fontFamily:"inherit", fontWeight:800, fontSize:14, cursor:"pointer", textTransform:"uppercase", marginRight:12 }}>{t("shell.tentar_de_novo")}</button>
          <button onClick={sair} style={{ background:"none", color:C.gold, border:`1px solid ${C.gold}`, borderRadius:10, padding:"12px 32px", fontFamily:"inherit", fontWeight:800, fontSize:14, cursor:"pointer", textTransform:"uppercase" }}>{t("menu.sair")}</button>
        </div>
      </div>
    );
  }

  // Sistema em manutenção — bloqueia tudo, exceto superadmin já logado
  if (emManutencao && !isSuperadmin) {
    return (
      <div id="conteudo" style={{ minHeight:"100dvh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", padding:24, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif" }}>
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


  if (erroVinculo || semVinculo) return (
    <div id="conteudo" style={{ minHeight:"100dvh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", padding:24, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif" }}>
      <div style={{ textAlign:"center", maxWidth:420 }}>
        <div role="alert" style={{ fontSize:15, color:C.cream, lineHeight:1.7, marginBottom:20 }}>{t(erroVinculo ? "shell.erro_vinculo" : "shell.sem_vinculo")}</div>
        {erroVinculo && <button onClick={() => { setErroVinculo(false); setDeveTrocarSenha(null); setTentativaVinculo(v => v + 1); }} style={{ background:C.gold, color:"#0B3D2E", border:"none", borderRadius:10, padding:"12px 32px", fontFamily:"inherit", fontWeight:800, fontSize:14, cursor:"pointer", textTransform:"uppercase", marginRight:12 }}>{t("shell.tentar_de_novo")}</button>}
        <button onClick={sair} style={{ background:"none", color:C.gold, border:`1px solid ${C.gold}`, borderRadius:10, padding:"12px 32px", fontFamily:"inherit", fontWeight:800, fontSize:14, cursor:"pointer", textTransform:"uppercase" }}>{t("menu.sair")}</button>
      </div>
    </div>
  );

  if (deveTrocarSenha === null) return <div id="conteudo" style={{minHeight:"100dvh",background:C.bg,color:C.cream,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"sans-serif"}}>{t("shell.carregando")}</div>;

  if (deveTrocarSenha) return (
    <TrocarSenhaProvisoria
      onDone={() => setDeveTrocarSenha(false)}
      onSair={sair}
    />
  );

  // Bloqueio de time inativo
  if (timeInativo) {
    return (
      <div id="conteudo" style={{ minHeight:"100dvh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", padding:24, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif" }}>
        <div style={{ background:C.surface, borderRadius:16, padding:40, maxWidth:420, textAlign:"center", border:`1px solid ${C.border}` }}>
          <div style={{ fontSize:56, marginBottom:16 }}>🔒</div>
          <div style={{ fontSize:22, fontWeight:800, color:C.cream, marginBottom:12, textTransform:"uppercase", letterSpacing:"0.06em" }}>{t("shell.acesso_suspenso")}</div>
          <div style={{ fontSize:14, color:C.dim, lineHeight:1.7, marginBottom:24 }}>
            {t("shell.acesso_inativo_antes")}<b style={{ color:C.loss }}>{t("shell.inativo")}</b>{t("shell.acesso_inativo_depois")}
          </div>
          <div style={{ fontSize:13, color:C.gold, fontWeight:700, marginBottom:8 }}>
            nerddocampo10@gmail.com
          </div>
          <div style={{ fontSize:13, color:C.win, fontWeight:700, marginBottom:24 }}>
            📱 WhatsApp: <a href="https://wa.me/5551994418950" target="_blank" rel="noopener noreferrer" style={{ color:C.win, textDecoration:"none" }}>(51) 99441-8950</a>
          </div>
          <button onClick={sair}
            style={{ background:C.gold, color:"#0B3D2E", border:"none", borderRadius:10, padding:"12px 32px", fontFamily:"inherit", fontWeight:800, fontSize:14, cursor:"pointer", textTransform:"uppercase" }}>
            {t("menu.sair")}
          </button>
        </div>
      </div>
    );
  }

  const time = times?.[0];
  const ehTurmaFechada = !!_tipoDoTime?.[0]?.eh_turma_fechada;

  // v1.101 (T-2): navegacao central. push = clique do usuario;
  // replace = troca de time/redirect (URL bate com a tela sem
  // empilhar). Clicar no modulo atual nao empilha duplicado
  // (aplicarHistorico ignora URL identica e aqui nem reabre).
  // v1.108/v1.109 (telas M-2/M-3): sair de Meu Time/contato com
  // config dirty ou contato pendente pede confirmacao (descartar e
  // escolha, nao acidente) -- guarda unica em podeSairSemSalvar.
  async function irPara(id, { modo = "push" } = {}) {
    // v1.87 gate: navegacao interna tambem respeita permissao (menu
    // filtrado nao basta; onNavegar/onIr passam por aqui).
    if (permissoesRaw && !canVer(permDoModulo(id))) return false;
    if (!(await podeSairSemSalvar(id))) { setMenuAberto(false); return false; }
    if (modo === "push" && id === menu && !partida && !novaPartida) { setMenuAberto(false); return true; }
    if (menuAberto) { try { mainRef.current?.focus({ preventScroll: true }); } catch (e) { /* best-effort */ } }
    setMenu(id); setPartida(null); setPartidaUrlId(null); setNovaPartida(false); setMenuAberto(false);
    empurrouFichaRef.current = false;
    try {
      aplicarHistorico(modo, urlComParams(window.location.href, {
        modulo: id === "inicio" ? null : id, partida: null, nova: null,
      }));
    } catch (e) { /* URL indisponivel: navegacao interna segue */ }
    if (modo === "push") { try { window.scrollTo({ top: 0 }); } catch (e) { /* sem janela: ignora */ } }
    return true;
  }
  function navMenu(id) { irPara(id); }
  // Ficha/nova na URL: abrir empilha (Voltar fecha); botao Voltar da
  // ficha usa o historico quando fomos nos que empilhamos, senao
  // (deep-link/refresh) limpa com replace sem sair do site.
  function abrirPartida(p) {
    if (p?.id_partida) partidaCacheRef.current[p.id_partida] = p;
    setPartida(p); setNovaPartida(false);
    try {
      empurrouFichaRef.current = aplicarHistorico("push", urlComParams(window.location.href, { modulo: "partidas", partida: p?.id_partida, nova: null }));
    } catch (e) { empurrouFichaRef.current = false; }
  }
  function abrirNovaPartida() {
    setNovaPartida(true); setPartida(null);
    try {
      empurrouFichaRef.current = aplicarHistorico("push", urlComParams(window.location.href, { modulo: "partidas", partida: null, nova: 1 }));
    } catch (e) { empurrouFichaRef.current = false; }
  }
  async function fecharFicha() {
    // v1.111: Voltar/Cancelar da Nova Partida com digitacao pergunta
    // (o Cancelar do proprio form confirma la dentro e limpa a
    // pendencia antes de chamar aqui; este cobre o botao do topo).
    if (novaPartida && pendenteRef.current.partida && !(await podeSairSemSalvar("partidas"))) return;
    if (empurrouFichaRef.current) { empurrouFichaRef.current = false; window.history.back(); return; }
    setPartida(null); setPartidaUrlId(null); setNovaPartida(false);
    try { aplicarHistorico("replace", urlComParams(window.location.href, { partida: null, nova: null })); } catch (e) { /* best-effort */ }
  }
  async function trocarTime(v) {
    if (!(await podeSairSemSalvar("inicio"))) return; // v1.109 idem troca de time
    setIdTime(v ? Number(v) : null); setTemporadaSel(null); setTemporadaManual(null);
    irPara("inicio", { modo: "replace" });
  }
  // Menu base + item de Times Internos (só para turma fechada). Aditivo: times tradicionais não veem.
  const MENU_COM_TURMA = ehTurmaFechada
    ? (() => {
        // Turma fechada: remove Adversários (não há adversário externo),
        // renomeia Partidas→Encontros e adiciona Times Internos.
        const base = MENU_BASE
          .filter(m => m.id !== "adversarios")
          .map(m => m.id === "partidas" ? { ...m, label:t("menu.encontros"), icon:"📅" } : m);
        const idx = base.findIndex(m => m.id === "jogadores");
        const item = { id:"times_internos", label:t("menu.times_internos"), icon:"🆚", grupo:"Cadastros", hint:t("menu.hint.times_internos") };
        if (idx >= 0) base.splice(idx + 1, 0, item); else base.push(item);
        return base;
      })()
    : MENU_BASE;
  // o Relatório Financeiro herda a permissão do Caixa (permDoModulo acima)
  const MENU = (() => {
    const base = MENU_COM_TURMA.filter(m => canVer(permDoModulo(m.id)));
    // v1.109 (M-1): sem ver Meu Time, o admin ganha item proprio p/
    // alcancar o opt-in pessoal (revogar consentimento sempre pode).
    if (canVer("contato") && !canVer("time")) {
      base.splice(1, 0, { id:"contato", label:t("contato.titulo"), icon:"📞", grupo:"Configurar", hint:"" });
    }
    return base;
  })();

  const secTitle = (label) => (
    <h2 style={{ fontSize:18, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.06em", margin:"0 0 20px", display:"flex", alignItems:"center", gap:10 }}>
      <span aria-hidden="true" style={{ width:4, height:24, background:C.gold, borderRadius:2, flexShrink:0 }}/>
      <span>{label}</span>
    </h2>
  );

  // v1.87 gate de render: sem permissao carregada ou sem canVer, o
  // modulo nao monta (nem flash); banco continua sendo a trava real.
  // v1.87.1: demo e modulo aberto nao esperam permissoesRaw (canVer ja
  // e true pra eles) — esperar piscava "Sem acesso" na demo. Enquanto
  // carrega, tela de carregando, nunca "Sem acesso" (so apos carregar
  // e negar, ou erro de leitura: fail-closed).
  const menuLiberado = canVer(permDoModulo(menu))
    && (!!permissoesRaw || ehDemo || menu === "contato" || MODULOS_ABERTOS.includes(permDoModulo(menu)));
  const permissoesCarregando = !permissoesRaw && !permissoesErro && !menuLiberado;
  return (
    <div style={{ minHeight:"100dvh", background:C.bg, fontFamily:"'Oswald','Arial Narrow',Arial,sans-serif", color:C.cream, display:"flex", flexDirection:"column", overflowX:"clip", maxWidth:"100vw" }}>
      {dialogoSaida}
      <style>{`
        /* Nada rola a página inteira de lado. 'clip' (não 'hidden') impede a rolagem lateral
           SEM criar container de rolagem — assim o header 'sticky' continua fixo no topo. */
        html, body { overflow-x:clip; max-width:100vw; }
        /* ── Foco visível para navegação por teclado (WCAG 2.4.7) — não aparece no toque/clique ── */
        :focus-visible{outline:2px solid ${C.gold} !important;outline-offset:2px;border-radius:8px;}
        .admin-main:focus-visible{outline:none !important;}
        /* ── Navegação mobile: retrato (largura) OU paisagem de celular (altura baixa) ── */
        @media (max-width:768px), (max-height:600px) and (orientation:landscape){
          .admin-header{padding:0 12px !important; gap:8px !important;}
          .header-time-nome{display:none !important;}
          /* Header enxuto no mobile: título, versão, badges e link do site saem */
          .header-versao{display:none !important;}
          .header-link-publico{display:none !important;}
          .header-titulo{display:none !important;}
          .header-badge{display:none !important;}
          .header-sair-desktop{display:none !important;}
          .header-idioma-desktop{display:none !important;}
          /* Seletor de time (super/meus times) não pode empurrar nada pra fora */
          .header-time-select{max-width:150px !important;}
          /* Colunas secundárias de tabelas densas somem em telas pequenas */
          .col-ocultar-mobile{display:none !important;}
          .footer-tip-desktop{display:none !important;}
          .admin-layout{flex-direction:column !important;}
          /* Botão ☰, cabeçalho e rodapé da gaveta */
          .menu-toggle{display:flex !important; align-items:center; justify-content:center;}
          .menu-gaveta-head{display:flex !important;}
          .menu-gaveta-footer{display:block !important;}
          /* GAVETA: coluna estreita que desliza da esquerda. Tudo empilhado, largura travada. */
          .admin-sidebar{
            position:fixed !important; left:0 !important; top:0 !important;
            height:100dvh !important; max-height:none !important; width:82vw !important; max-width:300px !important;
            display:block !important; padding:14px 0 !important;
            transform:translateX(-100%); visibility:hidden;
            transition:transform .25s ease, visibility 0s linear .25s; z-index:200;
            border-right:1px solid ${C.border}; overflow-y:auto !important; overflow-x:hidden !important;
            box-shadow:4px 0 24px #0009;
          }
          .admin-sidebar.aberta{transform:translateX(0); visibility:visible; transition:transform .25s ease;}
          .admin-sidebar .menu-grupo{display:block !important; width:100% !important;}
          .admin-sidebar .menu-grupo-titulo{display:block !important;}
          .admin-sidebar button{width:100% !important; white-space:normal !important; flex-shrink:0;}
          .admin-main{padding:16px 12px 96px !important;}
          .admin-main table{max-width:100%;}
          input, select, textarea{max-width:100% !important; box-sizing:border-box !important;}
          /* ── v1.47 mobile opção A: alvos de toque ≥44px e respiro ── */
          .admin-main button, .admin-sidebar button{min-height:44px;}
          .admin-main input:not([type=checkbox]):not([type=radio]), .admin-main select, .admin-main textarea{min-height:44px;}
          .menu-toggle{min-width:44px; min-height:44px;}
          .header-time-select{min-height:44px; font-size:16px !important;}
          .header-time-unico{display:block !important; max-width:38vw; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
          /* Rodapé não-fixo no mobile (barra inferior ocupa o lugar) */
          .admin-footer{position:static !important; padding-bottom:88px !important;}
          /* ── Tabelas → cards empilhados (opção A). Mesma tabela/handlers;
                só a apresentação muda. Rótulo da coluna vem de data-label. ── */
          .tabela-cards{display:block; width:100%;}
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
            white-space:normal !important; max-width:none !important;}
          .tabela-cards td::before{content:attr(data-label); font-size:12px; color:${C.dim};
            text-transform:uppercase; letter-spacing:0.06em; font-weight:700; text-align:left; flex-shrink:0;}
          .tabela-cards td:not([data-label])::before, .tabela-cards td[data-label=""]::before{content:none;}
          .tabela-cards td.td-titulo{font-size:16px; justify-content:flex-start;}
          .tabela-cards td.td-titulo::before{content:none;}
          .tabela-cards td.td-acoes{justify-content:flex-start; gap:8px; padding-top:10px !important; flex-wrap:wrap;}
          .tabela-cards caption{display:block;}
          .tabela-cards td{overflow-wrap:anywhere;}
          .admin-main input[type=checkbox], .admin-main input[type=radio]{width:22px; height:22px; flex-shrink:0;}
          .admin-main img{max-width:100%;}
          .tabela-cards td.td-acoes::before{content:none;}
          .tabela-cards td.td-acoes button{flex:1; min-height:48px;}
          .tabela-cards td.td-vazio{justify-content:center; text-align:center;}
          .tabela-cards td.col-ocultar-mobile{display:none !important;}
          .tabela-cards td input[type=number]{width:72px !important; text-align:center;}
          /* ── Barra inferior de navegação (só mobile) ── */
          .barra-inferior{display:flex !important;}
        }
        .barra-inferior{display:none; position:fixed; left:0; right:0; bottom:0; z-index:120;
          background:#091F15; border-top:1px solid ${C.border}; padding:6px 4px calc(6px + env(safe-area-inset-bottom));
          box-shadow:0 -4px 20px #00000066;}
        .barra-inferior button{flex:1; min-height:52px; background:none; border:none; cursor:pointer;
          display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px;
          font-family:inherit; font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:${C.dim};}
        .barra-inferior button.ativo{color:${C.gold};}
        /* ── Empilhamento de campos: só telas realmente estreitas (retrato/celular pequeno) ── */
        @media(max-width:560px){
          .form-grid-2, .form-grid-3, .form-grid-auto{grid-template-columns:1fr !important;}
          .campo-flex{min-width:100% !important; flex:1 1 100% !important;}
          .presenca-acoes{flex-direction:column !important; align-items:stretch !important;}
          .presenca-acoes > *{width:100% !important; min-width:0 !important;}
        }
        /* Grids reutilizáveis (desktop) */
        .form-grid-2{display:grid; grid-template-columns:1fr 1fr; gap:12px;}
        /* Campos do encontro: grid que se adapta — nunca estoura nem sobrepõe.
           auto-fit + minmax garante colunas que encolhem até caber. */
        .campos-encontro{display:flex; flex-direction:column; gap:14px; max-width:420px;}
        .campos-encontro > *{width:100%;}
        .form-grid-3{display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px;}
        .form-grid-auto{display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:12px;}
      `}</style>
      <AvisoErroLeitura/>
      <IndicadorAtualizando rotulo={t("comum.atualizando")}/>
      <Toast {...(toast||{msg:null})} onClose={close} />

      {/* Header */}
      <header ref={headerRef} className="admin-header" style={{ background:"#091F15", borderBottom:`3px solid ${C.gold}`, padding:"0 24px", display:"flex", alignItems:"center", gap:16, height:64, position:"sticky", top:0, zIndex:100, boxShadow:"0 4px 20px #00000066" }}>
        <button className="menu-toggle" aria-label={t("header.abrir_menu")} aria-expanded={menuAberto} aria-controls="menu-lateral" onClick={abrirMenu}
          style={{ display:"none", background:"none", border:`1px solid ${C.border}`, borderRadius:8, color:C.gold, fontSize:20, lineHeight:1, padding:"5px 11px", cursor:"pointer", flexShrink:0 }}>☰</button>
        <img src="/logo.webp" alt="Nerd do Campo" style={{ width:36, height:36, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }}/>
        <h1 className="header-titulo" style={{ fontSize:18, fontWeight:800, letterSpacing:"0.06em", textTransform:"uppercase", color:C.cream, margin:0 }}>Nerd do Campo</h1>
        <div className="header-badge" style={{ fontSize:12, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", background:C.gold+"22", border:`1px solid ${C.gold}44`, borderRadius:6, padding:"2px 8px" }}>Admin</div>
        {process.env.REACT_APP_ENV === "development" && (
          <div className="header-badge" style={{ fontSize:12, color:"#FF9E94", textTransform:"uppercase", letterSpacing:"0.1em", background:"#ff6b6b22", border:"1px solid #ff6b6b44", borderRadius:6, padding:"2px 8px", fontWeight:700 }}>
            🧪 DEV
          </div>
        )}
        <div className="header-versao" style={{ fontSize:12, color:C.dim, letterSpacing:"0.05em" }}>
          v{APP_VERSION}
        </div>
        {emailUsuarioLogado()===DEMO_EMAIL && (
          <div className="header-badge" title={t("header.demonstracao_titulo")} style={{ fontSize:12, color:"#0B3D2E", textTransform:"uppercase", letterSpacing:"0.05em", background:C.gold, borderRadius:6, padding:"2px 8px", fontWeight:800 }}>{t("header.demonstracao")}</div>
        )}
        <div style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:12 }}>
          {isSuperadmin && (
            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
              <span className="header-badge" style={{ fontSize:12, color:C.gold, fontWeight:700, textTransform:"uppercase" }}>👑 Super</span>
              <select className="header-time-select" aria-label={t("header.selecione_time")} value={idTime||""} onChange={e => trocarTime(e.target.value)}
                style={{ background:C.surf2, color: idTime?C.cream:C.gold, border:`1px solid ${idTime?C.border:C.gold}`, borderRadius:8, padding:"6px 10px", fontFamily:"inherit", fontSize:13, fontWeight:700 }}>
                <option value="">{t("header.selecione_time")}</option>
                {(todosTimesSuper||[]).map(tm=>{
                  const obs = (tm.observacao_super||"").trim();
                  const obsCurta = obs.length > 45 ? obs.slice(0,45)+"…" : obs;
                  return <option key={tm.id_time} value={tm.id_time}>{tm.nome}{obsCurta ? ` — ${obsCurta}` : ""}</option>;
                })}
              </select>
            </div>
          )}
          {!isSuperadmin && meusTimes.length > 1 && (
            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
              <span className="header-badge" style={{ fontSize:12, color:C.gold, fontWeight:700, textTransform:"uppercase" }}>{t("header.meus_times")}</span>
              <select className="header-time-select" aria-label={t("header.selecione_time")} value={idTime||""} onChange={e => trocarTime(e.target.value)}
                style={{ background:C.surf2, color: idTime?C.cream:C.gold, border:`1px solid ${idTime?C.border:C.gold}`, borderRadius:8, padding:"6px 10px", fontFamily:"inherit", fontSize:13, fontWeight:700 }}>
                <option value="">{t("header.selecione_time")}</option>
                {meusTimes.map(ut=><option key={ut.id_time} value={ut.id_time}>{ut.time?.nome || t("shell.time_n", { n: ut.id_time })}</option>)}
              </select>
            </div>
          )}
          {time?.escudo_url
            ? <img loading="lazy" decoding="async" src={time.escudo_url} alt={time.nome} style={{ width:32, height:32, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}` }}/>
            : null
          }
          <span className={(isSuperadmin || meusTimes.length > 1) ? "header-time-nome" : "header-time-nome header-time-unico"} style={{ fontSize:13, color:C.dim }}>{time?.nome || ""}</span>
          {isSuperadmin && observacaoSuperAtual && (
            <span title={observacaoSuperAtual}
              style={{ fontSize:12, color:C.gold, background:C.gold+"22", border:`1px solid ${C.gold}66`, borderRadius:6, padding:"2px 8px", maxWidth:260, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", cursor:"help" }}>
              📝 {observacaoSuperAtual}
            </span>
          )}
          <span className="header-idioma-desktop"><SeletorIdioma C={C} tamanho={12}/></span>
          <a className="header-link-publico" href="/" target="_blank" rel="noopener noreferrer" title={t("header.abrir_site_publico")} style={{ background:"none", border:`1px solid ${C.border}`, borderRadius:8, color:C.gold, fontFamily:"inherit", fontSize:12, fontWeight:700, padding:"6px 12px", textDecoration:"none", whiteSpace:"nowrap" }}>{t("header.ver_site_publico")}</a>
          <span className="header-sair-desktop"><Btn variant="danger" style={{ fontSize:12, padding:"6px 12px" }} onClick={sair}>{t("menu.sair")}</Btn></span>
        </div>
      </header>

      <div className="admin-layout" style={{ display:"flex", flex:1 }}>
        {/* Fundo escuro que fecha a gaveta no mobile */}
        {menuAberto && <div className="menu-backdrop" onClick={fecharMenu} aria-hidden="true"
          style={{ position:"fixed", inset:0, background:"#000000aa", zIndex:150 }}/>}
        {/* Sidebar / gaveta */}
        <nav id="menu-lateral" ref={sidebarRef} aria-label={t("header.menu_principal")} aria-hidden={ehMobile && !menuAberto ? true : undefined} className={`admin-sidebar${menuAberto ? " aberta" : ""}`} style={{ width:210, background:"#091F15", borderRight:`1px solid ${C.border}`, padding:"16px 0", flexShrink:0, position:"sticky", top:64, height:"calc(100dvh - 64px)", overflowY:"auto" }}>
          {/* Cabeçalho da gaveta (só aparece no mobile) */}
          <div className="menu-gaveta-head" style={{ display:"none", alignItems:"center", justifyContent:"space-between", padding:"4px 16px 12px", borderBottom:`1px solid ${C.border}`, marginBottom:8 }}>
            <span style={{ fontSize:13, fontWeight:800, color:C.gold, textTransform:"uppercase", letterSpacing:"0.08em" }}>{t("header.menu")}</span>
            <button aria-label={t("header.fechar_menu")} onClick={fecharMenu} style={{ background:"none", border:"none", color:C.dim, fontSize:22, cursor:"pointer", lineHeight:1, padding:4, minWidth:44, minHeight:44 }}>✕</button>
          </div>
          {/* Item sem grupo: Início */}
          {MENU.filter(m => m.grupo === "").map(m => (
            <button key={m.id} onClick={() => navMenu(m.id)} title={t("menu.hint." + m.id)} aria-current={menu===m.id ? "page" : undefined} style={{
              display:"flex", alignItems:"center", gap:10, width:"100%", padding:"10px 20px",
              background: menu===m.id ? C.gold+"22" : "transparent",
              borderLeft: menu===m.id ? `3px solid ${C.gold}` : "3px solid transparent",
              borderTop:"none", borderRight:"none", borderBottom:"none", color: menu===m.id ? C.gold : C.cream,
              fontFamily:"inherit", fontWeight:700, fontSize:13, textTransform:"uppercase",
              letterSpacing:"0.06em", cursor:"pointer", textAlign:"left", transition:"all 0.15s",
            }}>
              <span aria-hidden="true">{m.icon}</span><span>{t(MENU_LABEL_KEY[m.id] || m.id)}</span>
            </button>
          ))}
          <div style={{ height:1, background:C.border, margin:"8px 0" }}/>
          {["Configurar","Cadastros","Jogos","Financeiro","Acompanhar"].map(grupo => {
            const itens = MENU.filter(m => m.grupo === grupo);
            if (!itens.length) return null;
            return (
              <div key={grupo} className="menu-grupo">
                <div className="menu-grupo-titulo" style={{ fontSize:12, color:C.dim, textTransform:"uppercase", letterSpacing:"0.12em", fontWeight:700, padding:"12px 20px 6px" }}>{t(MENU_GRUPO_KEY[grupo] || grupo)}</div>
                {itens.map(m => (
                  <button key={m.id} onClick={() => navMenu(m.id)} title={t("menu.hint." + m.id)} aria-current={menu===m.id ? "page" : undefined} style={{
                    display:"flex", alignItems:"center", gap:10, width:"100%", padding:"10px 20px",
                    background: menu===m.id ? C.gold+"22" : "transparent",
                    borderLeft: menu===m.id ? `3px solid ${C.gold}` : "3px solid transparent",
                    borderTop:"none", borderRight:"none", borderBottom:"none", color: menu===m.id ? C.gold : C.dim,
                    fontFamily:"inherit", fontWeight:700, fontSize:13, textTransform:"uppercase",
                    letterSpacing:"0.06em", cursor:"pointer", textAlign:"left", transition:"all 0.15s",
                  }}>
                    <span aria-hidden="true">{m.icon}</span><span>{t(MENU_LABEL_KEY[m.id] || m.id)}</span>
                  </button>
                ))}
              </div>
            );
          })}
          {/* Rodapé da gaveta: Sair sempre acessível no mobile (no desktop fica no header) */}
          <div className="menu-gaveta-footer" style={{ display:"none", padding:"14px 16px", borderTop:`1px solid ${C.border}`, marginTop:8 }}>
            {time?.nome && <div style={{ fontSize:13, color:C.dim, marginBottom:10 }}>{t("header.time")} <span style={{ color:C.cream, fontWeight:700 }}>{time.nome}</span></div>}
            <div style={{ fontSize:12, color:C.dim, lineHeight:1.5, marginBottom:10 }}>{t("footer.bug_curto_antes")} <b style={{color:C.cream}}>{t("footer.bug_negrito")}</b>{t("footer.bug_curto_depois")}<br/><a href="mailto:nerddocampo10@gmail.com?subject=Feedback%20Nerd%20do%20Campo" style={{ color:C.gold, fontWeight:700, textDecoration:"none" }}>nerddocampo10@gmail.com</a></div>
            <div style={{ fontSize:12, color:C.dim, lineHeight:1.5, marginBottom:10 }}>📱 WhatsApp: <a href="https://wa.me/5551994418950" target="_blank" rel="noopener noreferrer" style={{ color:C.win, fontWeight:700, textDecoration:"none" }}>(51) 99441-8950</a></div>
            <div style={{ marginBottom:12 }}><SeletorIdioma C={C} tamanho={13}/></div>
            <a href="/" target="_blank" rel="noopener noreferrer" style={{ display:"block", textAlign:"center", background:"none", border:`1px solid ${C.border}`, borderRadius:8, color:C.gold, fontSize:13, fontWeight:700, padding:"9px 12px", textDecoration:"none", marginBottom:8 }}>{t("header.ver_site_publico")}</a>
            <Btn variant="danger" style={{ width:"100%", fontSize:13 }} onClick={sair}>{t("menu.sair")}</Btn>
          </div>
        </nav>

        {/* Conteúdo */}
        <main id="conteudo" ref={mainRef} tabIndex={-1} className="admin-main" style={{ flex:1, padding:"28px 28px", minWidth:0, maxWidth:1150, margin:"0 auto", width:"100%", outline:"none" }}>
          <Suspense fallback={<div role="status" style={{ textAlign:"center", padding:"48px 20px", color:C.dim }}>{t("geral.carregando")}</div>}>
          {isSuperadmin && !idTime ? (
            <div style={{ textAlign:"center", padding:"60px 20px", color:C.dim }}>
              <div style={{ fontSize:48, marginBottom:16 }}>👑</div>
              <div style={{ fontSize:18, fontWeight:800, color:C.cream, marginBottom:8 }}>{t("shell.modo_super")}</div>
              <div style={{ fontSize:14, maxWidth:420, margin:"0 auto", lineHeight:1.6 }}>
                {t("shell.super_antes")}<b style={{ color:C.gold }}>👑 Super</b>{t("shell.super_meio")}<b>/super</b>.
              </div>
            </div>
          ) : !isSuperadmin && meusTimes.length > 1 && !idTime ? (
            <div style={{ textAlign:"center", padding:"60px 20px", color:C.dim }}>
              <div style={{ fontSize:48, marginBottom:16 }}>⚽</div>
              <div style={{ fontSize:18, fontWeight:800, color:C.cream, marginBottom:8 }}>{t("shell.gerencia_times", { n: meusTimes.length })}</div>
              <div style={{ fontSize:14, maxWidth:420, margin:"0 auto", lineHeight:1.6 }}>
                {t("header.selecione_time_menu")} <b style={{ color:C.gold }}>{t("header.meus_times")}</b> {t("header.no_topo")}
                {t("shell.comecar_gerenciar")}
              </div>
            </div>
          ) : (<>
          {ehDemo && (
            <div style={{ background:C.gold+"22", border:`1px solid ${C.gold}66`, borderRadius:8,
              padding:"10px 16px", marginBottom:16, display:"flex", alignItems:"center", gap:10, fontSize:13, flexWrap:"wrap" }}>
              <span style={{ color:C.cream, fontWeight:600 }}>{t("demo.banner")}</span>
              <a href="/?cadastro=1" style={{ marginLeft:"auto", background:C.gold, color:"#0B3D2E", borderRadius:8,
                padding:"7px 14px", fontWeight:800, fontSize:13, textDecoration:"none", textTransform:"uppercase" }}>{t("demo.criar_time")}</a>
            </div>
          )}
          {/* Badge somente leitura */}
          {menu !== "inicio" && menu !== "app" && menu !== "dicas" && menu !== "ajuda" && menu !== "indique" && menu !== "contato" && !canEdit(permDoModulo(menu)) && (
            <div style={{ background:C.gold+"22", border:`1px solid ${C.gold}44`, borderRadius:8,
              padding:"8px 16px", marginBottom:16, display:"flex", alignItems:"center", gap:8, fontSize:13 }}>
              <span style={{ fontSize:16 }}>👁️</span>
              <span style={{ color:C.gold, fontWeight:700 }}>{t("shell.somente_leitura")}</span>
              <span style={{ color:C.dim }}>{t("shell.somente_leitura_desc")}</span>
            </div>
          )}
          {permissoesCarregando && (
            <div role="status" style={{ textAlign:"center", padding:"48px 20px", color:C.dim }}>{t("geral.carregando")}</div>
          )}
          {!menuLiberado && !permissoesCarregando && (
            <EstadoVazio icone="🔒" titulo={t("fin.sem_acesso_titulo")} texto={t("fin.sem_acesso_texto")}/>
          )}
          {menuLiberado && menu === "inicio" && (
            <PaginaInicio
              key={idTime}
              dados={{ cidades:_cidades, campos:_campos, posicoes:_posicoes, adversarios:_adversarios, jogadores:_jogadores, temporadas, partidas:_partidas, ehTurmaFechada, timesInternos:_timesInternos, encontros:_encontros,
                erroLeitura: [_errTimes,_errTipoDoTime,_errTemporadas,_errCampos,_errAdversarios,_errJogadores,_errPartidas,_errTimesInternos,_errEncontros].some(Boolean),
                onRetry: () => { reloadTimes && reloadTimes(); reloadTemporadas && reloadTemporadas(); _reloadCampos && _reloadCampos(); _reloadAdversarios && _reloadAdversarios(); _reloadJogadores && _reloadJogadores(); _reloadPartidas && _reloadPartidas(); _reloadTimesInternos && _reloadTimesInternos(); _reloadEncontros && _reloadEncontros(); },
                carregando: ([times, temporadas, _campos, _adversarios, _jogadores, _partidas, _timesInternos, _encontros].some(d => d === null)
                  || (times?.[0]?.id_tipo_time && _tipoDoTime === null))
                  && ![_errTimes,_errTipoDoTime,_errTemporadas,_errCampos,_errAdversarios,_errJogadores,_errPartidas,_errTimesInternos,_errEncontros].some(Boolean) }}
              onNavegar={navMenu}
              idTime={idTime}
              time={time}
              show={show}
              onModoGolDefinido={() => reloadTimes && reloadTimes()}
              readOnly={!canEdit("inicio")}
            />)}
          {mostrarTour && <TourBoasVindas ehTurmaFechada={ehTurmaFechada} onFechar={fecharTour} onIr={navMenu} />}
          {menuLiberado && menu === "app" && (<>{secTitle(t("menu.visaoapp"))}
            <VisaoAppPublico time={(times||[])[0]} temporadas={temporadas} onNavegar={navMenu} readOnly={!canEdit("temporadas")}/></>)}
          {/* Turma fechada: "Partidas" vira "Encontros" */}
          {menuLiberado && menu === "partidas" && ehTurmaFechada && (<>{secTitle(t("menu.encontros"))}
            <SeletorTemporada temporadas={temporadas} temporadaSel={temporadaSel} onSelect={selecionarTemporada}/>
            <ListaEncontros idTime={idTime} temporada={temporadaSel} show={show} readOnly={!canEdit("partidas")} onPendenteSemSalvar={(pend) => { pendenteRef.current = { ...pendenteRef.current, encontro: pend }; }} />
          </>)}
          {menuLiberado && menu === "partidas" && !ehTurmaFechada && !temporadaSel && (
            <Card style={{ padding:32, textAlign:"center" }}>
              <div style={{ fontSize:40, marginBottom:12 }}>📆</div>
              <div style={{ fontSize:18, fontWeight:800, color:C.cream, marginBottom:8 }}>{t("shell.sem_temporada")}</div>
              <div style={{ fontSize:14, color:C.dim, marginBottom:20, maxWidth:420, margin:"0 auto 20px" }}>
                {t("shell.sem_temporada_desc")}
              </div>
              {canEdit("temporadas")
                ? <Btn onClick={() => navMenu("temporadas")}>{t("shell.criar_primeira_temporada")}</Btn>
                : <div style={{ fontSize:13, color:C.dim }}>{t("shell.pedir_admin_temporada")}</div>}
            </Card>
          )}
          {menuLiberado && menu === "partidas" && !ehTurmaFechada && !partida && !novaPartida && temporadaSel && (<>
            {secTitle(t("menu.partidas"))}
            <SeletorTemporada temporadas={temporadas} temporadaSel={temporadaSel} onSelect={selecionarTemporada}/>
            <ListaPartidasWrapper temporada={temporadaSel} onSelect={abrirPartida} onNova={abrirNovaPartida} show={show} readOnly={!canEdit("partidas")} />
          </>)}

          {menuLiberado && menu === "partidas" && !ehTurmaFechada && novaPartida && temporadaSel && (<>
            <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:20 }}>
              {secTitle(t("tela.nova_partida"))}
              <Btn variant="secondary" style={{ fontSize:12, padding:"6px 12px", marginTop:-20 }} onClick={fecharFicha}>{t("comum.voltar")}</Btn>
            </div>
            <Card style={{ padding:24 }}>
              <FormNovaPartida temporada={temporadaSel} onSalvo={fecharFicha} onCancelar={fecharFicha} readOnly={!canEdit("partidas")} onPendenteSemSalvar={(pend) => { pendenteRef.current = { ...pendenteRef.current, partida: pend }; }} />
            </Card>
          </>)}

          {menuLiberado && menu === "partidas" && !ehTurmaFechada && partida && !novaPartida && (<>
            <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:20 }}>
              {secTitle(t("tela.ficha_partida"))}
              <Btn variant="secondary" style={{ fontSize:12, padding:"6px 12px", marginTop:-20 }} onClick={fecharFicha}>{t("comum.voltar")}</Btn>
            </div>
            <FichaPartida partida={partida} onVoltar={fecharFicha} readOnly={!canEdit("partidas")} idTime={idTime} temporada={temporadaSel}/>
          </>)}

          {menuLiberado && menu === "jogadores"   && (<>{secTitle(t("menu.jogadores"))}<CrudJogadores idTime={idTime} show={show} readOnly={!canEdit("jogadores")} /></>)}
          {menuLiberado && menu === "adversarios" && (<>{secTitle(t("menu.adversarios"))}<CrudAdversarios idTime={idTime} show={show} readOnly={!canEdit("adversarios")} /></>)}
          {menuLiberado && menu === "campos"      && (<>{secTitle(t("menu.campos"))}<CrudCampos idTime={idTime} show={show} readOnly={!canEdit("campos")} /></>)}
          {menuLiberado && menu === "posicoes"    && (<>{secTitle(t("menu.posicoes"))}<CrudPosicoes idTime={idTime} show={show} readOnly={!canEdit("posicoes")} /></>)}
          {menuLiberado && menu === "times_internos" && (<>{secTitle(t("menu.times_internos"))}<CrudTimesInternos idTime={idTime} show={show} readOnly={!canEdit("times_internos")} /></>)}
          {menuLiberado && menu === "temporadas"  && (<>{secTitle(t("menu.temporadas"))}<CrudTemporadas idTime={idTime} show={show} readOnly={!canEdit("temporadas")} ehTurmaFechada={ehTurmaFechada} onMudou={reloadTemporadas} /></>)}
          {menuLiberado && menu === "premiacao"   && (<PaginaPremiacao idTime={idTime} temporada={temporadaSel} ehTurmaFechada={ehTurmaFechada} show={show} readOnly={!canEdit("premiacao")} onPendenteSemSalvar={(pend) => { pendenteRef.current = { ...pendenteRef.current, premiacao: pend }; }} />)}
          {menuLiberado && menu === "mensalidades" && (<>{secTitle(t("menu.mensalidades"))}<CrudMensalidades idTime={idTime} show={show} readOnly={!canEdit("mensalidades")}/></>)}
          {menuLiberado && menu === "caixa"         && (<>{secTitle(t("menu.caixa"))}<CrudCaixa idTime={idTime} show={show} readOnly={!canEdit("caixa")}/></>)}
          {menuLiberado && menu === "relatorio"     && (canVer("caixa") ? <RelatorioFinanceiro idTime={idTime} show={show}/> : <EstadoVazio icone="🔒" titulo={t("fin.sem_acesso_titulo")} texto={t("fin.sem_acesso_texto")}/>)}
          {menuLiberado && menu === "eventos"       && (<>{secTitle(t("menu.eventos"))}<CrudEventos idTime={idTime} show={show} readOnly={!canEdit("eventos")}/></>)}
          {menuLiberado && menu === "tiposmov"      && (<>{secTitle(t("menu.tiposmov"))}<CrudTiposMov idTime={idTime} show={show} readOnly={!canEdit("tiposmov")}/></>)}
          {menuLiberado && menu === "dicas"         && (<PaginaDicas ehTurmaFechada={ehTurmaFechada}/>)}
          {menuLiberado && menu === "indique"       && (<PaginaIndique show={show}/>)}
          {menuLiberado && menu === "avaliar"       && (<PaginaAvaliar idTime={idTime} meusTimes={meusTimes} session={session} show={show} onEnviado={() => {}} readOnly={!canEdit("avaliar")} onPendenteSemSalvar={(pend) => { pendenteRef.current = { ...pendenteRef.current, avaliar: pend }; }}/>)}
          {menuLiberado && menu === "ajuda"         && (<PaginaAjuda/>)}
          {menuLiberado && menu === "time"        && (<>{secTitle(t("tela.config_time"))}<ConfigTime idTime={idTime} show={show} readOnly={!canEdit("time")} onPendenteSemSalvar={(pend) => { pendenteRef.current = { ...pendenteRef.current, ...pend }; }} /></>)}
          {menuLiberado && menu === "contato"     && (<>{secTitle(t("contato.titulo"))}<Card style={{ padding:24 }}><ContatoAdmins idTime={idTime} show={show} onAlterado={(pendente) => { pendenteRef.current = { ...pendenteRef.current, contato: pendente }; }} /></Card></>)}
          </>)}
          </Suspense>
        </main>
      </div>
      <footer className="admin-footer" style={{ position:"sticky", bottom:0, zIndex:90, background:"#091F15", borderTop:`1px solid ${C.border}`,
        padding:"8px 20px", textAlign:"center", fontSize:13, color:C.dim, lineHeight:1.5 }}>
        <div>
          {t("footer.bug_antes")} <b style={{color:C.cream}}>{t("footer.bug_negrito")}</b>{t("footer.bug_depois")}{" "}
          <a href="mailto:nerddocampo10@gmail.com?subject=Feedback%20Nerd%20do%20Campo" style={{ color:C.gold, fontWeight:700, textDecoration:"none" }}>nerddocampo10@gmail.com</a>
        </div>
        <div style={{ marginTop:5 }}>
          {t("footer.whatsapp")}{" "}
          <a href="https://wa.me/5551994418950" target="_blank" rel="noopener noreferrer" style={{ color:C.win, fontWeight:700, textDecoration:"none" }}>(51) 99441-8950</a>
        </div>
        <div className="footer-tip-desktop" style={{ marginTop:6, paddingTop:6, borderTop:`1px solid ${C.border}66` }}>
          {t("footer.admins_antes")} <b style={{color:C.cream}}>{t("footer.admins_negrito1")}</b>{t("footer.admins_meio")} <b style={{color:C.cream}}>{t("footer.admins_negrito2")}</b> {t("footer.admins_ou")} <b style={{color:C.cream}}>{t("footer.admins_negrito3")}</b>.
          {canEdit("time") && <>{t("footer.admins_solicitar")}</>}
        </div>
      </footer>
      {/* Barra inferior mobile: Início / Jogos / Financeiro / Mais (gaveta).
          Respeita permissão (só itens do MENU) e tipo do time (Encontros na turma). */}
      <nav ref={barraRef} className="barra-inferior" aria-label={t("header.menu_principal")}>
        {MENU.some(m => m.id === "inicio") && (
          <button className={menuLiberado && menu === "inicio" ? "ativo" : ""} aria-current={menuLiberado && menu === "inicio" ? "page" : undefined} onClick={() => navMenu("inicio")}>
            <span aria-hidden="true" style={{ fontSize:18 }}>🏠</span>{t("menu.inicio")}
          </button>
        )}
        {MENU.some(m => m.id === "partidas") && (
          <button className={menuLiberado && menu === "partidas" ? "ativo" : ""} aria-current={menuLiberado && menu === "partidas" ? "page" : undefined} onClick={() => navMenu("partidas")}>
            <span aria-hidden="true" style={{ fontSize:18 }}>⚽</span>{ehTurmaFechada ? t("menu.encontros") : t("menu.grupo.jogos")}
          </button>
        )}
        {MENU.some(m => m.id === "mensalidades") && (
          <button className={["mensalidades","caixa","eventos","tiposmov","relatorio"].includes(menu) ? "ativo" : ""} aria-current={menuLiberado && menu === "mensalidades" ? "page" : undefined} onClick={() => navMenu("mensalidades")}>
            <span aria-hidden="true" style={{ fontSize:18 }}>💰</span>{t("menu.grupo.financeiro")}
          </button>
        )}
        <button aria-expanded={menuAberto} aria-controls="menu-lateral" onClick={abrirMenu}>
          <span aria-hidden="true" style={{ fontSize:18 }}>•••</span>{t("menu.mais")}
        </button>
      </nav>
    </div>
  );
}


// ── CRUD JOGADORES ────────────────────────────────────────────

// cor determinística p/ avatar sem foto (a partir do nome)
