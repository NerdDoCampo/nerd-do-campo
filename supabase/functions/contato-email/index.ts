// NERD DO CAMPO — Edge Function: contato-email (v1.103; v1.105 estado/idempotencia; v1.108 chave no Resend; v1.116 hash da mensagem na idempotencia)
// Contato por e-mail pelo sistema entre admins (versao 2 do plano de
// 2026-12-21). Admin logado manda mensagem p/ admin de outro time que
// aceitou o canal e-mail; o endereco do destino NUNCA volta p/ o
// navegador — quem resolve destino/tetos e a RPC registrar_contato_email
// (so service_role) e o envio sai daqui via Resend, com reply_to do
// chamador (responder vai direto p/ ele).
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
// v1.89 CORS restrito: so dominio oficial + dev. Origem estranha nao recebe
// Access-Control-Allow-Origin (navegador bloqueia a leitura da resposta).
const ORIGENS_OK = new Set([
  "https://nerddocampo.com.br",
  "https://www.nerddocampo.com.br",
  "https://nerd-do-campo-dev.vercel.app",
]);
export function corsHeaders(req: Request): Record<string, string> {
  const origem = req.headers.get("Origin") || "";
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (ORIGENS_OK.has(origem)) h["Access-Control-Allow-Origin"] = origem;
  return h;
}
const json = (req: Request, obj: unknown, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { ...corsHeaders(req), "Content-Type": "application/json" },
});
const REMETENTE = "Nerd do Campo <naoresponda@nerddocampo.com.br>";
const esc = (v: unknown) => String(v ?? "").replace(/[<>&"']/g, (c: string) => ({
  "<": "&lt;",
  ">": "&gt;",
  "&": "&amp;",
  '"': "&quot;",
  "'": "&#39;",
} as Record<string, string>)[c] ?? c);
// Nome de time vai p/ assunto: sem quebra de linha (header) nem excesso.
const nomeSeguro = (v: unknown) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 80);

export type RegistroContato = {
  id_log?: number;
  ja_enviado?: boolean;
  email_destino: string;
  nome_time_destino: string;
  email_chamador: string;
  nome_time_chamador: string;
};
export type EmailContato = { to: string; replyTo: string; subject: string; html: string };
type Deps = {
  getUser: (token: string) => Promise<{ email?: string; id?: string } | null>;
  registrar: (userId: string, idTime: number, idempotencia: string, hashMensagem: string) => Promise<RegistroContato>;
  finalizar: (userId: string, idLog: number, enviado: boolean) => Promise<void>;
  enviar: (email: EmailContato, resendApiKey: string, idempotencia?: string) => Promise<void>;
  resendApiKey: string;
};
function depsReais(): Deps {
  return {
    // v1.103: chave so do secret RESEND_API_KEY, sem fallback embutido
    // (igual notificar-solicitacao desde a v1.88). Lida na chamada, nao
    // na carga do modulo.
    resendApiKey: Deno.env.get("RESEND_API_KEY") || "",
    getUser: async (token) => {
      const asUser = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data, error } = await asUser.auth.getUser();
      return error || !data?.user ? null : { email: data.user.email, id: data.user.id };
    },
    registrar: async (userId, idTime, idempotencia, hashMensagem) => {
      const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
        auth: { persistSession: false },
      });
      const { data, error } = await admin.rpc("registrar_contato_email", {
        p_user_id: userId,
        p_id_time: idTime,
        p_idempotencia: idempotencia || null,
        // v1.116 (B5): hash sha256 da mensagem; a RPC recusa a mesma
        // chave reusada com mensagem diferente.
        p_hash_mensagem: hashMensagem || null,
      });
      if (error) throw new Error(error.message || "erro_registro");
      return data as RegistroContato;
    },
    // v1.105 (M2): confirma (enviado) ou estorna (falhou) o registro
    // pendente. Falha aqui nao muda a resposta ao usuario: pendente
    // conta no teto ate expirar da janela, nunca duplica sozinho.
    finalizar: async (userId, idLog, enviado) => {
      const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
        auth: { persistSession: false },
      });
      await admin.rpc("finalizar_contato_email", {
        p_user_id: userId,
        p_id_log: idLog,
        p_enviado: enviado,
      });
    },
    enviar: async (email, resendApiKey, idempotencia) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      let res: Response;
      try {
        res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
          // v1.108 (banco M4): a chave do formulario vai ao Resend --
          // timeout com e-mail ja aceito + retry nao duplica la.
          ...(idempotencia ? { "Idempotency-Key": idempotencia } : {}),
        },
        body: JSON.stringify({
          from: REMETENTE,
          to: [email.to],
          reply_to: email.replyTo,
          subject: email.subject,
          html: email.html,
        }),
        });
        // v1.108: corpo lido com o timer armado (descarta sem ecoar:
        // pode citar o destino).
        await res.text().catch(() => "");
      } finally { clearTimeout(timer); }
      if (!res.ok) throw new Error("envio_falhou");
    },
  };
}
// Codigo da RPC -> status HTTP; o front traduz o codigo (i18n), nunca cru.
const STATUS_ERRO: Record<string, number> = {
  sem_permissao: 403,
  contato_indisponivel: 404,
  limite_contato: 429,
  envio_em_curso: 409,
  idempotencia_conflito: 409,
};
// v1.116 (B5): hash da mensagem p/ amarrar a chave de idempotencia
// ao conteudo (mesma chave + outra mensagem = conflito na RPC).
export async function hashMensagem(mensagem: string): Promise<string> {
  const bytes = new TextEncoder().encode(mensagem);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function handler(req: Request, deps?: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { ok: false, erro: "metodo_invalido" }, 405);
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "").trim();
  if (!token) return json(req, { ok: false, erro: "sem_permissao" }, 401);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(req, { ok: false, erro: "pedido_invalido" }, 400);
  }
  const idTime = Number(body.id_time);
  const mensagem = String(body.mensagem ?? "").trim();
  // v1.105: chave de idempotencia do formulario (retry nao duplica).
  const idempotencia = String(body.idempotencia ?? "").trim().slice(0, 80);
  if (!Number.isInteger(idTime) || idTime <= 0 || idTime > 2147483647) {
    return json(req, { ok: false, erro: "pedido_invalido" }, 400);
  }
  if (mensagem.length < 10 || mensagem.length > 1000) {
    return json(req, { ok: false, erro: "mensagem_invalida" }, 400);
  }
  const d = deps ?? depsReais();
  const user = await d.getUser(token);
  if (!user?.id) return json(req, { ok: false, erro: "sem_permissao" }, 401);
  // Demo e viewer (a RPC tambem barra); recusa cedo, sem gastar teto.
  if ((user.email || "").toLowerCase() === "vemtestar@nerddocampo.com.br") {
    return json(req, { ok: false, erro: "sem_permissao" }, 403);
  }
  // Sem secret nao envia — e nem registra (nao consome o teto do dia).
  if (!d.resendApiKey) return json(req, { ok: false, erro: "envio_indisponivel" }, 500);
  let registro: RegistroContato;
  try {
    registro = await d.registrar(
      user.id, idTime, idempotencia,
      idempotencia ? await hashMensagem(mensagem) : "");
  } catch (e) {
    const bruto = String((e as Error)?.message || e);
    const codigo = Object.keys(STATUS_ERRO).find((c) => bruto.includes(c));
    if (codigo) return json(req, { ok: false, erro: codigo }, STATUS_ERRO[codigo]);
    return json(req, { ok: false, erro: "erro_generico" }, 500);
  }
  // Retry de envio ja confirmado: sucesso sem reenviar nem cobrar.
  if (registro.ja_enviado) return json(req, { ok: true });
  const timeChamador = nomeSeguro(registro.nome_time_chamador) || "outro time";
  const timeDestino = nomeSeguro(registro.nome_time_destino);
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#0B3D2E;padding:32px;border-radius:12px;">
      <h1 style="color:#E8A020;font-size:20px;margin:0 0 8px;">⚽ Um admin quer falar com o ${esc(timeDestino)}</h1>
      <p style="color:#F0E8D0;font-size:14px;line-height:1.6;">O admin do <b>${esc(timeChamador)}</b> mandou esta mensagem pelo Nerd do Campo:</p>
      <div style="background:#103D2A;border-left:4px solid #E8A020;border-radius:6px;padding:16px;color:#F0E8D0;font-size:14px;line-height:1.6;">${esc(mensagem).replace(/\n/g, "<br>")}</div>
      <p style="color:#A8C3B2;font-size:12.5px;line-height:1.6;margin-top:20px;">Seu endereço de e-mail <b>não foi exposto</b> para quem mandou: a mensagem chegou pelo sistema porque você aceitou contato por e-mail em Meu Time. Para responder, é só responder este e-mail — a resposta vai direto para o admin do ${esc(timeChamador)}. Se não quiser mais receber, desligue o contato de outros admins em Meu Time.</p>
      <p style="color:#A8C3B2;font-size:12.5px;line-height:1.6;">⚠️ Links dentro da mensagem são de quem mandou, não do Nerd do Campo: confira antes de clicar e nunca informe senha por link recebido assim.</p>
      <p style="color:#A8C3B2;font-size:11px;margin-top:24px;">Nerd do Campo · contato entre admins</p>
    </div>`;
  try {
    await d.enviar({
      to: registro.email_destino,
      replyTo: registro.email_chamador,
      subject: `⚽ Contato pelo Nerd do Campo: admin do ${timeChamador} quer falar com o ${timeDestino}`,
      html,
    }, d.resendApiKey, idempotencia ? `contato-${user.id}-${idempotencia}` : undefined);
  } catch {
    // Estorna o teto: log vira falhou e nao conta (M2).
    if (registro.id_log) await d.finalizar(user.id, registro.id_log, false).catch(() => {});
    return json(req, { ok: false, erro: "envio_falhou" }, 502);
  }
  if (registro.id_log) await d.finalizar(user.id, registro.id_log, true).catch(() => {});
  return json(req, { ok: true });
}
if (import.meta.main) Deno.serve((req) => handler(req));
