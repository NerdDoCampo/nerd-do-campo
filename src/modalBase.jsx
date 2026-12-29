// v1.114 (auditoria v1.112 telas M-T1+M-T7): Modal/Toast/Spinner/
// useConfirm/useToast UNICOS p/ Admin e Super. Antes cada copia
// corrigia separado (guarda de descarte existia 2x). Paleta, textos
// e Btn/Card entram por parametro: Admin passa i18n, Super passa pt
// fixo (fora do i18n por decisao do dono). Logica mora so aqui.
import React, { useState, useEffect, useRef } from "react";
import { useModalAcessivel } from "./modalAcessivel";

export function SpinnerBase({ paleta, rotulo, alinharCentro = false }) {
  return (
    <div role="status" aria-label={rotulo} style={{ display: "flex", justifyContent: "center", alignItems: alinharCentro ? "center" : undefined, padding: 60 }}>
      <div style={{ width: 36, height: 36, border: `3px solid ${paleta.border}`, borderTop: `3px solid ${paleta.gold}`, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}

export function ToastBase({ msg, type, onClose, paleta, fecharRotulo, paisagemBaixa = false }) {
  if (!msg) return null;
  const cor = type === "error" ? paleta.loss : paleta.win;
  return (
    <div role={type === "error" ? "alert" : "status"} aria-live={type === "error" ? "assertive" : "polite"} className="ndc-toast"
      style={{ position: "fixed", bottom: "calc(24px + env(safe-area-inset-bottom))", right: 16, left: 16, margin: "0 0 0 auto", maxWidth: 480, width: "fit-content",
        background: paleta.surf2, border: `1px solid ${cor}`, borderRadius: 10, padding: "12px 16px", color: cor,
        fontWeight: 700, fontSize: 14, zIndex: 9999, boxShadow: "0 4px 20px #00000088",
        display: "flex", alignItems: "center", gap: 12 }}>
      <style>{paisagemBaixa
        ? `@media (max-width:768px), (max-height:600px) and (orientation:landscape){.ndc-toast{bottom:calc(88px + env(safe-area-inset-bottom)) !important;}}`
        : `@media (max-width:768px){.ndc-toast{bottom:calc(88px + env(safe-area-inset-bottom)) !important;}}`}</style>
      <span>{type === "error" ? "❌" : "✅"} {msg}</span>
      {onClose && (
        <button onClick={onClose} aria-label={fecharRotulo}
          style={{ background: "none", border: "none", color: paleta.dim, fontSize: 16, cursor: "pointer", padding: 4, lineHeight: 1, flexShrink: 0, minWidth: 44, minHeight: 44 }}>
          ✕
        </button>
      )}
    </div>
  );
}

export function useToastBase() {
  const [toast, setToast] = useState(null);
  const timerRef = useRef(null);
  const close = () => { if (timerRef.current) clearTimeout(timerRef.current); setToast(null); };
  const show = (msg, type = "success") => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ msg, type });
    // Erros ficam mais tempo; mensagens longas ganham tempo proporcional à leitura.
    const base = type === "error" ? 7000 : 4000;
    const leitura = String(msg || "").length * 60;
    const dur = Math.min(base + leitura, type === "error" ? 16000 : 9000);
    timerRef.current = setTimeout(() => setToast(null), dur);
  };
  return { toast, show, close };
}

// Valor comparavel de um campo da guarda (switch/checkbox/radio/texto).
function valorCampo(el) {
  if (el.getAttribute && el.getAttribute("role") === "switch") return String(el.getAttribute("aria-checked"));
  if (el.type === "checkbox" || el.type === "radio") return String(el.checked);
  return String(el.value ?? "");
}
function ehCampoGuarda(el) {
  return el && el.type !== "search" && !(el.dataset && el.dataset.semGuarda);
}

export function ModalBase({ title, children, onClose, size = "md", bloqueado = false, paleta, textos, Btn, Card, ariaLabel, ariaDescribedby }) {
  const ref = useRef(null);
  const titleId = React.useId();
  const larguras = { sm: 420, md: 560, lg: 760 };
  // v1.77: fechar não perde alteração em silêncio. bloqueado (salvando)
  // nem fecha. v1.114 (M-T1): foto VIVA por elemento (WeakMap, chave
  // estavel sem posicao/nome): campo que nasce depois da foto (condicional
  // "controlar venda" revela valor/meta, async) registra o valor de
  // nascimento via MutationObserver; editar esse campo tambem marca
  // pendencia. Campo tardio pre-preenchido e intacto nao alarma (v1.112).
  const fotoRef = useRef(null); // WeakMap elemento -> valor inicial
  // v1.123 (auditoria v1.121 telas M-T6): registro forte dos elementos
  // fotografados p/ detectar LINHA REMOVIDA -- campo que sai do DOM
  // depois de interacao e pendencia (antes sumia da foto e fechar
  // descartava a remocao em silencio).
  const registradosRef = useRef(null); // Set de elementos
  const mexeuRef = useRef(false);
  // v1.123 (M-T1): salvando detectado no proprio modal -- Btn marca
  // aria-busy enquanto a acao assincrona roda; qualquer botao ocupado
  // dentro do modal bloqueia fechar/cancelar mesmo se o chamador
  // esquecer bloqueado={saving} (os CRUDs passam explicito tambem).
  const [salvandoDetectado, setSalvandoDetectado] = useState(false);
  const bloqueadoEfetivo = bloqueado || salvandoDetectado;
  const bloqueadoRef = useRef(false);
  bloqueadoRef.current = bloqueadoEfetivo;
  // v1.120 (M-T5): mudanca por BOTAO (remover/trocar imagem, linha
  // dinamica) nao aparece em campo nenhum p/ a foto comparar. Botao
  // com data-guarda marca pendencia direta: fechar pede confirmacao.
  const sujoBotaoRef = useRef(false);
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);
  // v1.126 (telas M3): alerta de descarte recebe o foco (botão seguro
  // "continuar editando"), é descrito pelo título do alerta e Escape
  // cancela o ALERTA (não re-dispara fechar); cancelar devolve o foco
  // a quem estava focado quando o alerta abriu.
  const descarteRef = useRef(null);
  const descarteTituloId = React.useId();
  const focoAntesDescarteRef = useRef(null);
  const confirmarDescarteRef = useRef(false);
  confirmarDescarteRef.current = confirmarDescarte;
  useEffect(() => {
    if (!confirmarDescarte) return;
    focoAntesDescarteRef.current = document.activeElement;
    descarteRef.current?.querySelector("button")?.focus();
  }, [confirmarDescarte]);
  const cancelarDescarte = () => {
    setConfirmarDescarte(false);
    const alvo = focoAntesDescarteRef.current;
    if (alvo && alvo !== document.body && document.contains(alvo)) alvo.focus();
  };
  const campos = () => [...(ref.current?.querySelectorAll("input, select, textarea, [role=\"switch\"]") || [])].filter(ehCampoGuarda);
  const registrarNovos = () => {
    if (!fotoRef.current) fotoRef.current = new WeakMap();
    if (!registradosRef.current) registradosRef.current = new Set();
    campos().forEach((el) => {
      if (!fotoRef.current.has(el)) fotoRef.current.set(el, valorCampo(el));
      registradosRef.current.add(el);
    });
  };
  const mudouDesdeFoto = () => {
    if (!fotoRef.current) return false;
    // Campo ainda sem registro (nasceu e foi editado antes do observer
    // rodar) conta como pendencia se houve interacao: nao da p/ provar
    // que esta intacto, e fechar descartaria digitacao em silencio.
    return campos().some((el) => !fotoRef.current.has(el) || fotoRef.current.get(el) !== valorCampo(el));
  };
  useEffect(() => {
    registrarNovos();
    if (typeof MutationObserver === "undefined" || !ref.current) return undefined;
    const obs = new MutationObserver(() => {
      registrarNovos();
      setSalvandoDetectado(!!ref.current?.querySelector('button[aria-busy="true"]'));
    });
    obs.observe(ref.current, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-busy"] });
    return () => obs.disconnect();
  }, []);
  // v1.112 (B-T5): Enter num campo submete pelo botao primario do
  // modal (nunca danger/secundario, nunca em textarea/select).
  // v1.115 (auditoria v1.112 telas B-T1): so campo de texto (Enter em
  // date/time/number/color e gesto do seletor, nao submissao) e o
  // primario e o primeiro DEPOIS do campo (modal com 2+ primarios
  // submetia o ultimo do DOM, que podia ser outra acao).
  const enterSubmete = (e) => {
    if (e.key !== "Enter" || bloqueadoEfetivo || confirmarDescarte) return;
    const alvo = e.target;
    if (!alvo || alvo.tagName !== "INPUT" ||
        !["text", "email", "tel", "url", "password", ""].includes(alvo.type)) return;
    const botoes = [...(ref.current?.querySelectorAll('button[data-variant="primary"]:not([disabled]):not([aria-disabled="true"])') || [])];
    if (!botoes.length) return;
    e.preventDefault();
    const seguinte = botoes.find((b) =>
      alvo.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    (seguinte || botoes[botoes.length - 1]).click();
  };
  // Campo fotografado que saiu do DOM = linha removida (ou bloco
  // condicional fechado): conta sozinho, sem exigir digitacao --
  // remover linha e fechar nao descarta em silencio (M-T6).
  const linhaRemovida = () => !!(registradosRef.current && ref.current &&
    [...registradosRef.current].some((el) => !ref.current.contains(el)));
  const tentarFechar = () => {
    if (bloqueadoRef.current) return;
    // v1.126 (M3): com o alerta de descarte aberto, Escape (e qualquer
    // nova tentativa de fechar) cancela o alerta e volta a editar.
    if (confirmarDescarteRef.current) { cancelarDescarte(); return; }
    if (sujoBotaoRef.current || linhaRemovida() || (mexeuRef.current && mudouDesdeFoto())) {
      setConfirmarDescarte(true);
      return;
    }
    onClose();
  };
  // v1.69: foco inicial, armadilha de Tab, Escape e devolução de foco.
  useModalAcessivel(ref, tentarFechar);

  return (
    <div onClick={(e) => { if (e.target === e.currentTarget) tentarFechar(); }} className="ndc-modal-overlay"
      style={{ position: "fixed", inset: 0, background: "#00000088", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 500, padding: 24 }}>
      <style>{`
        @media(max-width:768px){
          .ndc-modal-card{ max-width:92vw !important; width:100% !important; max-height:90dvh !important; }
          .ndc-modal-overlay{ padding:12px !important; }
          .ndc-modal-fechar{min-width:44px; min-height:44px;}
        }
      `}</style>
      <Card className="ndc-modal-card" style={{ width: "100%", maxWidth: larguras[size] || 560, maxHeight: "90vh", overflowY: "auto" }}>
        <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={ariaLabel ? undefined : (title ? titleId : undefined)} aria-label={ariaLabel || undefined} aria-describedby={ariaDescribedby} aria-busy={bloqueadoEfetivo || undefined} data-salvando={bloqueadoEfetivo || undefined} style={{ outline: "none" }} className="ndc-modal-card-inner"
          onFocusCapture={() => registrarNovos()}
          onClickCapture={(e) => {
            // v1.123 (M-T1): salvando, nenhum outro botao do modal age
            // (Cancelar incluso, mesmo sem disabled explicito do
            // chamador): fechar achando que cancelou nao cancela.
            // Excecao: dialogo de confirmacao aberto DE DENTRO do
            // modal (o Btn que pediu confirmacao esta aria-busy
            // esperando a resposta; barrar o Confirmar/Cancelar
            // dele travaria o fluxo).
            if (bloqueadoRef.current && e.target.closest?.("button") &&
                !e.target.closest('button[aria-busy="true"]') &&
                !e.target.closest("[data-confirmacao]")) {
              e.preventDefault(); e.stopPropagation(); return;
            }
            if (e.target.closest?.("[data-guarda]")) { mexeuRef.current = true; sujoBotaoRef.current = true; }
            if (e.target.closest?.('[role="switch"]') || (e.target.type === "checkbox" || e.target.type === "radio")) mexeuRef.current = true;
          }}
          onKeyDownCapture={enterSubmete}
          onInputCapture={() => { mexeuRef.current = true; }}
          onChangeCapture={() => { mexeuRef.current = true; }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: `1px solid ${paleta.border}` }}>
            <h2 id={titleId} style={{ fontWeight: 700, fontSize: 16, textTransform: "uppercase", letterSpacing: "0.06em", color: paleta.cream, margin: 0 }}>{title}</h2>
            <button className="ndc-modal-fechar" onClick={tentarFechar} aria-disabled={bloqueadoEfetivo || undefined} aria-label={textos.fechar} style={{ background: "none", border: "none", color: paleta.dim, fontSize: 20, cursor: bloqueadoEfetivo ? "not-allowed" : "pointer", lineHeight: 1, padding: 8, margin: -8 }}>✕</button>
          </div>
          <div style={{ padding: 20 }}>
            {confirmarDescarte && (
              <div ref={descarteRef} role="alertdialog" aria-labelledby={descarteTituloId} style={{ background: "#E5393522", border: "1px solid #E5393555", borderRadius: 8, padding: "12px 16px", marginBottom: 16 }}>
                <div id={descarteTituloId} style={{ color: "#FF9E94", fontWeight: 700, marginBottom: 10 }}>⚠️ {textos.descartarTitulo}</div>
                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
                  <Btn variant="secondary" onClick={cancelarDescarte}>{textos.continuarEditando}</Btn>
                  <Btn variant="danger" onClick={() => { setConfirmarDescarte(false); onClose(); }}>{textos.descartar}</Btn>
                </div>
              </div>
            )}
            {children}
          </div>
        </div>
      </Card>
    </div>
  );
}

// ── Confirmação estilizada: substitui o window.confirm() nativo ──
// Modal/Btn/paleta/textos do chamador (Admin i18n x Super pt fixo).
export function useConfirmBase({ Modal, Btn, paleta, textos }) {
  const [estado, setEstado] = useState(null); // { msg, resolve, titulo?, perigoso?, textoOk? }
  const msgId = React.useId();
  const botoesRef = useRef(null);
  // v1.126 (telas M3): a mensagem descreve o diálogo (aria-describedby)
  // e o foco pousa num botão — Cancelar quando é destrutivo (seguro),
  // Confirmar nos demais. setTimeout: depois do foco inicial do modal.
  useEffect(() => {
    if (!estado) return undefined;
    const id = setTimeout(() => {
      const botoes = botoesRef.current?.querySelectorAll("button");
      if (botoes?.length) botoes[estado.perigoso ? 0 : botoes.length - 1].focus();
    }, 0);
    return () => clearTimeout(id);
  }, [estado]);
  const estadoRef = useRef(null);
  // v1.77: segunda confirmação resolve a anterior com false — nenhuma
  // Promise fica pendurada esperando um diálogo que já foi trocado.
  const confirmar = (msg, opts = {}) => new Promise((resolve) => {
    estadoRef.current?.resolve(false);
    const novo = { msg, resolve, ...opts };
    estadoRef.current = novo;
    setEstado(novo);
  });
  const responder = (ok) => {
    const e = estadoRef.current;
    estadoRef.current = null;
    setEstado(null);
    e?.resolve(ok);
  };
  useEffect(() => () => { estadoRef.current?.resolve(false); estadoRef.current = null; }, []);
  const dialogo = estado ? (
    <Modal title={estado.titulo || textos.titulo} ariaLabel={estado.titulo || String(estado.msg || "").split("\n")[0].slice(0, 80) || textos.titulo} onClose={() => responder(false)} size="sm" ariaDescribedby={msgId}>
      <div id={msgId} data-confirmacao="true" style={{ fontSize: 14, color: paleta.cream, whiteSpace: "pre-line", marginBottom: 20, lineHeight: 1.5 }}>
        {estado.msg}
      </div>
      <div ref={botoesRef} data-confirmacao="true" style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <Btn variant="secondary" onClick={() => responder(false)}>{textos.cancelar}</Btn>
        <Btn variant={estado.perigoso ? "danger" : "primary"} onClick={() => responder(true)}>
          {estado.textoOk || textos.confirmar}
        </Btn>
      </div>
    </Modal>
  ) : null;
  return { confirmar, dialogo };
}
