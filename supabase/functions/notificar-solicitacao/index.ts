// NERD DO CAMPO — Edge Function: notificar-solicitacao (v2)
// Chamada pelo trigger 'nova-solicitacao' (INSERT em solicitacao_time).
// NOVO: diferencia AUTOCADASTRO (origem 'self', já aprovado — e-mail de boa
// notícia, nenhuma ação necessária) de SOLICITAÇÃO PENDENTE (e-mail de fila,
// com chamada para aprovar no Super).
// Publicar por cima da função existente 'notificar-solicitacao'.
// ============================================================================
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
// v1.88: chave so do secret RESEND_API_KEY, sem fallback embutido
// (a antiga circulou no bundle e foi rotacionada/apagada).
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") || "";
const DESTINO = "nerddocampo10@gmail.com";
const REMETENTE = "Nerd do Campo <naoresponda@nerddocampo.com.br>";
export function segredoConfere(recebido: string, segredo: string): boolean {
  let igual = segredo.length > 0 && recebido.length === segredo.length;
  for (let i = 0; igual && i < segredo.length; i++) {
    if (recebido.charCodeAt(i) !== segredo.charCodeAt(i)) igual = false;
  }
  return igual;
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
    if (!idSol) return new Response("Sem dados", {
      status: 400
    });
    // Conteudo vem do banco, nunca do payload: mesmo com o segredo,
    // ninguem forja nome/e-mail no aviso.
    const busca = await fetch(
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
      assunto = `🎉 Novo time no ar: ${sol.nome_time}`;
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
      assunto = `📋 Aprovação pendente: ${sol.nome_time}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#0B3D2E;padding:32px;border-radius:12px;">
          <h1 style="color:#E8A020;font-size:22px;margin-bottom:4px;">📋 Solicitação aguardando a sua aprovação</h1>
          <p style="color:#aaa;font-size:13px;margin-top:0;">Este pedido caiu no fluxo manual${sol.origem === "self" ? " (limite de cadastros atingido ou autocadastro desligado)" : ""} e precisa da sua análise.</p>
          ${dadosTime}
          <a href="https://nerddocampo.com.br/super" style="display:inline-block;background:#E8A020;color:#0B3D2E;font-weight:bold;font-size:14px;padding:12px 28px;border-radius:8px;text-decoration:none;">Abrir o Super e aprovar →</a>
          <p style="color:#7A9ABF;font-size:11px;margin-top:24px;">Nerd do Campo · aviso automático de solicitação</p>
        </div>`;
    }
    if (!RESEND_API_KEY) return new Response(JSON.stringify({ ok: false, erro: "RESEND_API_KEY ausente" }), { status: 500, headers: { "Content-Type": "application/json" } });
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json"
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
    if (!res.ok) return new Response("Falha no envio: " + await res.text(), {
      status: 500
    });
    return new Response("ok", {
      status: 200
    });
  } catch (e) { const _e = e as Error;
    return new Response("erro: " + String(_e?.message || e), {
      status: 500
    });
  }
}
if (import.meta.main) serve(handler);
