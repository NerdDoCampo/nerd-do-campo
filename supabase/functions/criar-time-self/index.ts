// NERD DO CAMPO — Edge Function: criar-time-self  (v1.86.1)
// Autocadastro: cria conta + time + vínculo + permissões numa chamada, com
// validações, kill-switch e rate limit. Publicar no Supabase Dashboard como
// função "criar-time-self" (Deploy > New Function), igual à criar-usuario-time.
// A SERVICE ROLE já vem no ambiente (SUPABASE_SERVICE_ROLE_KEY) — nada a configurar.
// ============================================================================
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
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Vary": "Origin",
  };
  if (ORIGENS_OK.has(origem)) h["Access-Control-Allow-Origin"] = origem;
  return h;
}
const json = (req: Request, obj: unknown, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { ...corsHeaders(req), "Content-Type": "application/json" },
});
export function validarEntradasAutocadastro(e: { nome_time: string; email: string; senha: string; telefone: string; hp: string; t0: number }, agora = Date.now()): { status: number; error: string } | null {
  if (e.hp !== "") return { status: 400, error: "envio inválido" };
  // v1.132 (banco B5): t0 ausente/zero/futuro nao pula mais o freio
  // de tempo (antes t0=0 desligava a trava).
  if (!e.t0 || e.t0 > agora || agora - e.t0 < 4000) return { status: 400, error: "envio muito rápido — tente novamente" };
  if (e.nome_time.length < 3 || e.nome_time.length > 60) return { status: 400, error: "nome do time deve ter entre 3 e 60 caracteres" };
  if (e.email === "vemtestar@nerddocampo.com.br") return { status: 403, error: "e-mail reservado para a demonstração" };
  if (!/^\S+@\S+\.\S+$/.test(e.email) || e.email.length > 120) return { status: 400, error: "e-mail inválido" };
  if (e.senha.length < 8 || e.senha.length > 72 || !/[A-Za-z]/.test(e.senha) || !/\d/.test(e.senha)) return { status: 400, error: "a senha deve ter pelo menos 8 caracteres, com letra e número" };
  if (e.telefone.length < 10 || e.telefone.length > 13) return { status: 400, error: "telefone inválido — informe DDD + número" };
  return null;
}
const MODULOS = [
  "inicio",
  "app",
  "partidas",
  "jogadores",
  "adversarios",
  "campos",
  "posicoes",
  "temporadas",
  "time",
  "mensalidades",
  "caixa",
  "eventos",
  "tiposmov"
];
// v1.90 IP do freio: a posicao [0] do x-forwarded-for pode vir do
// cliente (header forjado). A plataforma (Cloudflare/Supabase) grava
// cf-connecting-ip e ACRESCENTA o IP real ao fim do x-forwarded-for;
// por isso: cf-connecting-ip primeiro, senao o ULTIMO item da lista.
export function ipCliente(req: Request): string {
  const cf = (req.headers.get("cf-connecting-ip") || "").trim();
  if (cf) return cf;
  const partes = (req.headers.get("x-forwarded-for") || "").split(",").map((p) => p.trim()).filter(Boolean);
  return partes[partes.length - 1] || "desconhecido";
}
export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, {
    success: false,
    error: "método inválido"
  }, 405);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch  {
    return json(req, {
      success: false,
      error: "corpo inválido"
    }, 400);
  }
  // ── Entradas ──────────────────────────────────────────────────────────────
  const nome_time = String(body.nome_time ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const senha = String(body.senha ?? "");
  const telefone = String(body.telefone ?? "").replace(/\D/g, "");
  const nome_resp = String(body.nome_responsavel ?? "").trim().slice(0, 80);
  const id_tipo = Number(body.id_tipo_time) || null;
  const id_subtipo = Number(body.id_subtipo) || null;
  const id_cidade = Number(body.id_cidade) || null;
  const cidadeTxt = body.cidade ? String(body.cidade).slice(0, 80) : null;
  const fundacao = body.data_fundacao ? String(body.data_fundacao).slice(0, 10) : null;
  const hp = String(body.hp ?? ""); // honeypot: humano não preenche
  const t0 = Number(body.t0) || 0; // timestamp do carregamento do form
  const ip = ipCliente(req);
  // ── Validações de servidor (nunca confiar no front) ──────────────────────
  const erroValidacao = validarEntradasAutocadastro({ nome_time, email, senha, telefone, hp, t0 });
  if (erroValidacao) return json(req, { success: false, error: erroValidacao.error }, erroValidacao.status);
  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: {
      persistSession: false
    }
  });
  // Registro da solicitação (usado nos dois caminhos: histórico + fonte do win-back)
  const solicitacaoBase = {
    nome_time,
    id_tipo_time: id_tipo,
    id_subtipo,
    data_fundacao: fundacao,
    cidade: cidadeTxt,
    id_cidade,
    nome_responsavel: nome_resp,
    email_responsavel: email,
    telefone,
    origem: "self",
    ip
  };
  // Fallback: grava como pendente (fluxo antigo assume) e avisa o front
  // v1.85: fallback com teto — dedupe por e-mail/24h, 3 pendentes/dia por IP,
  // 20 pendentes/dia no total. Acima do teto não grava nem dispara e-mail do
  // trigger, mas a resposta é a mesma (genérica, sem confirmar nada).
  const cairNoFallback = async (motivo: string)=>{
    // v1.125 (banco B7): tetos + insert atomicos na RPC
    // registrar_solicitacao_fallback (advisory lock no banco).
    // Antes contava 3x e inseria sem lock: chamadas paralelas
    // furavam os tetos 1/3/20. Resposta continua generica: acima
    // do teto nao grava nem dispara e-mail, sem confirmar nada.
    // Ordem de deploy: delta v1125 ANTES desta Edge.
    const { error: errFallback } = await admin
      .rpc("registrar_solicitacao_fallback", { p_dados: solicitacaoBase });
    if (errFallback) {
      console.error("criar-time-self fallback:", errFallback.message);
      return json(req, {
        success: false,
        error: "não foi possível concluir agora — tente novamente em alguns minutos"
      }, 503);
    }
    // v1.132 (B5): motivo interno (kill-switch etc.) so no log; a
    // resposta nao confirma o estado do sistema p/ quem chamou.
    console.error("criar-time-self fallback motivo:", motivo);
    return json(req, {
      success: true,
      fallback: true
    });
  };
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const authUrl = Deno.env.get("SUPABASE_URL") + "/auth/v1/token?grant_type=password";
  try {
    // ── Kill-switch ─────────────────────────────────────────────────────────
    const { data: cfg } = await admin.from("config_sistema").select("valor").eq("chave", "autocadastro_ativo").limit(1);
    const cfgVal = String(cfg?.[0]?.valor ?? "").trim().toLowerCase();
    if (![
      "true",
      "1",
      "sim"
    ].includes(cfgVal)) return await cairNoFallback("autocadastro desligado");
    // ── v1.85: tentativa consome limite atômico e-mail+IP ANTES de testar
    // credencial — senha errada de conta existente também conta (sem oráculo
    // ilimitado) e sem corrida entre chamadas simultâneas.
    const { data: tentativa, error: errTentativa } = await admin
      .rpc("registrar_tentativa_autocadastro", { p_email: email, p_ip: ip });
    if (errTentativa) {
      return json(req, {
        success: false,
        error: "não foi possível concluir agora — tente novamente em alguns minutos"
      }, 503);
    }
    if (!tentativa?.permitido) {
      return json(req, {
        success: false,
        error: "muitas tentativas — aguarde um pouco e tente novamente"
      }, 429);
    }
    // ── Criar a conta — ou VINCULAR, se o e-mail já existir e a senha bater ──
    // (caso multi-time: um admin logado criando o 2º time com o mesmo e-mail)
    let user_id: string;
    let usuarioNovo = true;
    const { data: novoUser, error: errUser } = await admin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true
    });
    if (novoUser?.user?.id) {
      user_id = novoUser.user.id;
    } else {
      const msg = String(errUser?.message || "");
      if (!/already|registered|exists/i.test(msg)) {
        return json(req, {
          success: false,
          error: "não foi possível concluir agora — tente novamente em alguns minutos"
        }, 500);
      }
      // E-mail já cadastrado: prova de posse — a senha informada precisa bater com a conta.
      const login = await fetch(authUrl, {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        headers: {
          apikey: anonKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          email,
          password: senha
        })
      }).then((r)=>r.json()).catch(()=>({}));
      if (!login?.user?.id) {
        return json(req, {
          success: false,
          error: "Não foi possível concluir com esses dados. Confira o e-mail e a senha: se você já usa o Nerd do Campo, a senha precisa ser a mesma da sua conta — ou recupere a senha em nerddocampo.com.br/admin."
        }, 409);
      }
      user_id = login.user.id;
      usuarioNovo = false; // dono confirmado: o time novo será vinculado à conta existente
    }
    // Daqui pra baixo, qualquer falha limpa SÓ o que esta chamada criou
    let idTimeCriado: number | null = null;
    const desfazer = async (etapa: string, detalhe: string)=>{
      try {
        if (idTimeCriado) await admin.from("time").delete().eq("id_time", idTimeCriado);
      } catch { /* best-effort */ }
      // v1.132 (B5): rollback do usuario com retry + log nomeado se
      // sobrar orfao (antes best-effort silencioso).
      if (usuarioNovo) {
        let apagou = false;
        for (let i = 0; i < 3 && !apagou; i++) {
          try {
            const { error } = await admin.auth.admin.deleteUser(user_id);
            apagou = !error;
          } catch { /* tenta de novo */ }
        }
        if (!apagou) console.error(
          `criar-time-self ORFAO: usuario ${user_id} nao apagado no rollback etapa=${etapa}`);
      }
      // v1.116 (B4): detalhe do banco so no log interno; a resposta
      // e generica (nao vaza estrutura/erro cru p/ quem chamou).
      console.error(`criar-time-self rollback etapa=${etapa}: ${detalhe}`);
      return json(req, {
        success: false,
        error: "não foi possível concluir agora — tente novamente em alguns minutos"
      }, 500);
    };
    // ── Parâmetros do tipo + raio padrão (paridade com a aprovação manual) ──
    let paramsTipo: Record<string, unknown> = {};
    const idTipoParams = id_subtipo || id_tipo;
    if (idTipoParams) {
      const { data: tt } = await admin.from("tipo_time").select("numero_titulares,quantidade_periodos,minutos_padrao_periodo,permite_acrescimos").eq("id_tipo_time", idTipoParams).limit(1);
      if (tt?.length) paramsTipo = tt[0];
    }
    let raioPadrao = 50;
    const { data: cfgRaio } = await admin.from("config_sistema").select("valor").eq("chave", "raio_busca_padrao_km").limit(1);
    if (cfgRaio?.[0]?.valor) raioPadrao = parseInt(cfgRaio[0].valor) || 50;
    // ── Time (nasce PRIVADO: publico=false, igual à aprovação) ──────────────
    const { data: timeRes, error: errTime } = await admin.from("time").insert({
      nome: nome_time,
      id_tipo_time: id_tipo,
      id_subtipo,
      data_fundacao: fundacao,
      telefone,
      id_cidade_sede: id_cidade,
      raio_busca_km: raioPadrao,
      publico: false,
      ...paramsTipo
    }).select("id_time").single();
    if (errTime || !timeRes?.id_time) return await desfazer("time", String(errTime?.message || "sem id"));
    const id_time = timeRes.id_time;
    idTimeCriado = id_time;
    // ── Vínculo admin + telefone ─────────────────────────────────────────────
    const { error: errVinc } = await admin.from("usuario_time").insert({
      user_id,
      id_time,
      role: "admin",
      eh_dono: true, // v1.74: dono explicito (fail-closed v1.72)
      telefone
    });
    if (errVinc) return await desfazer("vínculo", String(errVinc.message));
    // ── Permissões completas (ver + editar em todos os módulos) ─────────────
    const { error: errPerm } = await admin.from("usuario_permissao").insert(MODULOS.map((m)=>({
        user_id,
        id_time,
        modulo: m,
        pode_ver: true,
        pode_editar: true
      })));
    if (errPerm) return await desfazer("permissões", String(errPerm.message));
    // ── Registro histórico (status aprovado, origem self) ───────────────────
    // v1.125 (B7): erro aqui nao desfaz o cadastro (time ja existe),
    // mas nao some em silencio: log interno p/ o dono enxergar.
    const { error: errHistorico } = await admin.from("solicitacao_time").insert({
      ...solicitacaoBase,
      status: "aprovado",
      id_time_criado: id_time
    });
    if (errHistorico) console.error("criar-time-self historico:", errHistorico.message);
    // v1.85 posse do e-mail: confirmação prévia quebraria a ativação
    // (mailer_autoconfirm desligado: sem confirmar, nem o login automático
    // entra). Conta nova recebe aviso imediato — se não foi a dona do
    // e-mail, ela sabe na hora e recupera a senha. Best-effort.
    if (usuarioNovo) {
      const resendKey = Deno.env.get("RESEND_API_KEY");
      if (resendKey) {
        try {
          await fetch("https://api.resend.com/emails", {
            method: "POST",
            signal: AbortSignal.timeout(15000),
            headers: {
              Authorization: `Bearer ${resendKey}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              from: "Nerd do Campo <naoresponda@nerddocampo.com.br>",
              to: [email],
              subject: "Seu time foi criado no Nerd do Campo ⚽",
              text: `O time "${nome_time}" foi criado com este e-mail no Nerd do Campo.\n\nSe foi você, é só entrar em nerddocampo.com.br/admin.\nSe não foi você, recupere a senha em nerddocampo.com.br/admin e avise a gente respondendo este e-mail.`
            })
          });
        } catch { /* aviso nunca derruba o cadastro */ }
      }
    }
    return json(req, {
      success: true,
      id_time
    });
  } catch (e) { const _e = e as Error;
    // v1.116 (B4): erro cru so no log interno, resposta generica.
    console.error("criar-time-self erro inesperado:", String(_e?.message || e));
    return json(req, {
      success: false,
      error: "não foi possível concluir agora — tente novamente em alguns minutos"
    }, 500);
  }
}
if (import.meta.main) Deno.serve((req) => handler(req));
