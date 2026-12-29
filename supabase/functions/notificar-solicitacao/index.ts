// NERD DO CAMPO — Edge Function: notificar-solicitacao (v2)
// Chamada pelo trigger 'nova-solicitacao' (INSERT em solicitacao_time).
// NOVO: diferencia AUTOCADASTRO (origem 'self', já aprovado — e-mail de boa
// notícia, nenhuma ação necessária) de SOLICITAÇÃO PENDENTE (e-mail de fila,
// com chamada para aprovar no Super).
// Publicar por cima da função existente 'notificar-solicitacao'.
// ============================================================================
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
// v1.88: chave so do secret RESEND_API_KEY, sem fallback embutido
// (a antiga circulou no bundle e foi rotacionada/apagada). v1.125
// (banco B7): lida NA CHAMADA, nao na carga do modulo -- rotacao do
// secret pega sem esperar o isolate reciclar (igual contato-email).
const DESTINO = "nerddocampo10@gmail.com";
const REMETENTE = "Nerd do Campo <naoresponda@nerddocampo.com.br>";
export function segredoConfere(recebido: string, segredo: string): boolean {
  // v1.116 (B4): sem saida antecipada -- percorre sempre o maior
  // comprimento acumulando a diferenca (inclusive a de tamanho), p/
  // nao vazar posicao do primeiro erro nem comprimento pelo tempo.
  let diff = recebido.length ^ segredo.length;
  const n = Math.max(recebido.length, segredo.length);
  for (let i = 0; i < n; i++) {
    diff |= (recebido.charCodeAt(i) || 0) ^ (segredo.charCodeAt(i) || 0);
  }
  return segredo.length > 0 && diff === 0;
}
// v1.116 (B4): dedupe do aviso sem schema novo -- a Idempotency-Key
// do Resend (janela de 24h) faz replay do mesmo id nao reenviar o
// e-mail ao dono. O tipo entra na chave: pendente e autocadastro sao
// avisos diferentes p/ a mesma solicitacao.
export function chaveIdempotenciaAviso(idSol: unknown, ehSelf: boolean): string {
  return `notificar-solicitacao-${String(idSol)}-${ehSelf ? "self" : "pendente"}`;
}
// v1.125 (B7): nome do time vai p/ o assunto do e-mail: sem quebra
// de linha (header) nem excesso, igual ao nomeSeguro da contato-email.
export const nomeSeguro = (v: unknown) =>
  String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 80);
// v1.125 (B7): fetch com timeout de 15s (igual contato-email) --
// Resend/banco pendurado nao segura a Edge ate o teto da plataforma.
async function fetchComTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}
const esc = (v: unknown)=>String(v ?? "—").replace(/[<>&]/g, (c: string)=>({
      "<": "&lt;",
      ">": "&gt;",
      "&": "&amp;"
    } as Record<string,string>)[c] ?? c);
export async function handler(req: Request): Promise<Response> {
  try {
    // v1.81: so o trigger do banco chama. Segredo compartilhado no header
    // (secret NOTIFICACAO_SECRET; o trigger envia x-notificacao-secret).
    // Sem secret configurado, falha fechado: nao envia.
    const segredo = Deno.env.get("NOTIFICACAO_SECRET") || "";
    const recebido = req.headers.get("x-notificacao-secret") || "";
    if (!segredoConfere(recebido, segredo)) return new Response("Nao autorizado", { status: 401 });
    const payload = await req.json();
    const idSol = payload?.record?.id;
    if (!/^\d+$/.test(String(idSol ?? ""))) return new Response("Sem dados", {
      status: 400
    });
    // Conteudo vem do banco, nunca do payload: mesmo com o segredo,
    // ninguem forja nome/e-mail no aviso.
    const busca = await fetchComTimeout(
      `${Deno.env.get("SUPABASE_URL")}/rest/v1/solicitacao_time?id=eq.${encodeURIComponent(idSol)}&select=*&limit=1`,
      { headers: {
          apikey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
          Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`
        } }
    );
    const linhas = busca.ok ? await busca.json() : [];
    const sol = Array.isArray(linhas) ? linhas[0] : null;
    if (!sol) return new Response("Solicitacao nao encontrada", { status: 404 });
    const ehSelf = sol.origem === "self" && sol.status === "aprovado";
    const quando = new Date(sol.criado_em || Date.now()).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo"
    });
    const linha = (rotulo: string, valor: unknown)=>`<tr><td style="color:#7A9ABF;padding:4px 0;width:150px;">${rotulo}</td><td style="color:#F0E8D0;">${esc(valor)}</td></tr>`;
    const dadosTime = `
      <div style="background:#0F2340;border-radius:8px;padding:20px;margin:20px 0;">
        <h2 style="color:#F0E8D0;font-size:15px;margin:0 0 16px;border-bottom:1px solid #1E3A5F;padding-bottom:8px;">Dados do Time</h2>
        <table style="width:100%;font-size:13px;border-collapse:collapse;">
          ${linha("Nome do Time", sol.nome_time)}
          ${linha("Cidade", sol.cidade)}
          ${linha("Responsável", sol.nome_responsavel)}
          ${linha("E-mail", sol.email_responsavel)}
          ${linha("Telefone", sol.telefone)}
          ${linha("Recebido em", quando)}
        </table>
      </div>`;
    let assunto, html;
    if (ehSelf) {
      // ── AUTOCADASTRO: time entrou sozinho, acesso já criado ────────────────
      assunto = `🎉 Novo time no ar: ${nomeSeguro(sol.nome_time)}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#0B3D2E;padding:32px;border-radius:12px;">
          <h1 style="color:#E8A020;font-size:22px;margin-bottom:4px;">🎉 Novo time criado por autocadastro!</h1>
          <p style="color:#aaa;font-size:13px;margin-top:0;">O responsável criou a conta e <b style="color:#F0E8D0;">já está dentro do painel</b> — o acesso foi liberado automaticamente.</p>
          ${dadosTime}
          <div style="background:#10402c;border-left:4px solid #4CAF50;border-radius:6px;padding:12px 16px;color:#cfe0d4;font-size:13px;line-height:1.6;">
            ✅ <b>Nenhuma ação necessária.</b> O time nasceu <b>privado</b> e com as permissões completas.
            Ele aparece no Super com o selo <b>🆕 self</b> (aba Solicitações) e na lista de Times.
            Se quiser dar as boas-vindas, o telefone acima abre direto no WhatsApp. 📲
          </div>
          <p style="color:#7A9ABF;font-size:11px;margin-top:24px;">Nerd do Campo · aviso automático de autocadastro</p>
        </div>`;
    } else {
      // ── PENDENTE: caiu na fila (fluxo manual, limite ou autocadastro desligado)
      assunto = `📋 Aprovação pendente: ${nomeSeguro(sol.nome_time)}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#0B3D2E;padding:32px;border-radius:12px;">
          <h1 style="color:#E8A020;font-size:22px;margin-bottom:4px;">📋 Solicitação aguardando a sua aprovação</h1>
          <p style="color:#aaa;font-size:13px;margin-top:0;">Este pedido caiu no fluxo manual${sol.origem === "self" ? " (limite de cadastros atingido ou autocadastro desligado)" : ""} e precisa da sua análise.</p>
          ${dadosTime}
          <a href="https://nerddocampo.com.br/super" style="display:inline-block;background:#E8A020;color:#0B3D2E;font-weight:bold;font-size:14px;padding:12px 28px;border-radius:8px;text-decoration:none;">Abrir o Super e aprovar →</a>
          <p style="color:#7A9ABF;font-size:11px;margin-top:24px;">Nerd do Campo · aviso automático de solicitação</p>
        </div>`;
    }
    const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
    if (!resendApiKey) {
      // v1.116 (B4): detalhe so no log interno, resposta generica.
      console.error("notificar-solicitacao: RESEND_API_KEY ausente");
      return new Response(JSON.stringify({ ok: false, erro: "envio_indisponivel" }), { status: 500, headers: { "Content-Type": "application/json" } });
    }
    const res = await fetchComTimeout("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": chaveIdempotenciaAviso(idSol, ehSelf)
      },
      body: JSON.stringify({
        from: REMETENTE,
        to: [
          DESTINO
        ],
        subject: assunto,
        html
      })
    });
    if (!res.ok) {
      // v1.132 (B5): nem no log o corpo do provedor (pode citar
      // destino/conteudo); so o status. Corpo descartado.
      await res.text().catch(() => "");
      console.error("notificar-solicitacao: Resend recusou status", res.status);
      return new Response("Falha no envio", { status: 500 });
    }
    return new Response("ok", {
      status: 200
    });
  } catch (e) { const _e = e as Error;
    console.error("notificar-solicitacao erro inesperado:", String(_e?.message || e));
    return new Response("erro", { status: 500 });
  }
}
if (import.meta.main) serve(handler);
