// NERD DO CAMPO — Edge Function: criar-time-self  (v1.86.0)
// Autocadastro: cria conta + time + vínculo + permissões numa chamada, com
// validações, kill-switch e rate limit. Publicar no Supabase Dashboard como
// função "criar-time-self" (Deploy > New Function), igual à criar-usuario-time.
// A SERVICE ROLE já vem no ambiente (SUPABASE_SERVICE_ROLE_KEY) — nada a configurar.
// ============================================================================
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const json = (obj, status = 200)=>new Response(JSON.stringify(obj), {
    status,
    headers: {
      ...CORS,
      "Content-Type": "application/json"
    }
  });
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
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") return new Response("ok", {
    headers: CORS
  });
  if (req.method !== "POST") return json({
    success: false,
    error: "método inválido"
  }, 405);
  let body;
  try {
    body = await req.json();
  } catch  {
    return json({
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
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "desconhecido";
  // ── Validações de servidor (nunca confiar no front) ──────────────────────
  if (hp !== "") return json({
    success: false,
    error: "envio inválido"
  }, 400); // bot
  if (t0 && Date.now() - t0 < 4000) return json({
    success: false,
    error: "envio muito rápido — tente novamente"
  }, 400); // bot
  if (nome_time.length < 3 || nome_time.length > 60) return json({
    success: false,
    error: "nome do time deve ter entre 3 e 60 caracteres"
  }, 400);
  if (email === "vemtestar@nerddocampo.com.br") return json({
    success: false,
    error: "e-mail reservado para a demonstração"
  }, 403);
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 120) return json({
    success: false,
    error: "e-mail inválido"
  }, 400);
  if (senha.length < 6 || senha.length > 72) return json({
    success: false,
    error: "a senha deve ter pelo menos 6 caracteres"
  }, 400);
  if (telefone.length < 10 || telefone.length > 13) return json({
    success: false,
    error: "telefone inválido — informe DDD + número"
  }, 400);
  const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), {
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
  const cairNoFallback = async (motivo)=>{
    const umDiaAtrasFb = new Date(Date.now() - 86400_000).toISOString();
    const { count: pendEmail } = await admin.from("solicitacao_time")
      .select("id", { count: "exact", head: true })
      .eq("email_responsavel", email).eq("status", "pendente")
      .gte("criado_em", umDiaAtrasFb);
    const { count: pendIp } = await admin.from("solicitacao_time")
      .select("id", { count: "exact", head: true })
      .eq("ip", ip).eq("status", "pendente").gte("criado_em", umDiaAtrasFb);
    const { count: pendDia } = await admin.from("solicitacao_time")
      .select("id", { count: "exact", head: true })
      .eq("status", "pendente").gte("criado_em", umDiaAtrasFb);
    if ((pendEmail ?? 0) < 1 && (pendIp ?? 0) < 3 && (pendDia ?? 0) < 20) {
      await admin.from("solicitacao_time").insert({
        ...solicitacaoBase,
        status: "pendente"
      });
    }
    return json({
      success: true,
      fallback: true,
      motivo
    });
  };
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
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
      return json({
        success: false,
        error: "não foi possível concluir agora — tente novamente em alguns minutos"
      }, 503);
    }
    if (!tentativa?.permitido) {
      return json({
        success: false,
        error: "muitas tentativas — aguarde um pouco e tente novamente"
      }, 429);
    }
    // ── Criar a conta — ou VINCULAR, se o e-mail já existir e a senha bater ──
    // (caso multi-time: um admin logado criando o 2º time com o mesmo e-mail)
    let user_id;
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
        return json({
          success: false,
          error: "não foi possível concluir agora — tente novamente em alguns minutos"
        }, 500);
      }
      // E-mail já cadastrado: prova de posse — a senha informada precisa bater com a conta.
      const login = await fetch(authUrl, {
        method: "POST",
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
        return json({
          success: false,
          error: "Não foi possível concluir com esses dados. Confira o e-mail e a senha: se você já usa o Nerd do Campo, a senha precisa ser a mesma da sua conta — ou recupere a senha em nerddocampo.com.br/admin."
        }, 409);
      }
      user_id = login.user.id;
      usuarioNovo = false; // dono confirmado: o time novo será vinculado à conta existente
    }
    // Daqui pra baixo, qualquer falha limpa SÓ o que esta chamada criou
    let idTimeCriado = null;
    const desfazer = async (etapa, detalhe)=>{
      try {
        if (idTimeCriado) await admin.from("time").delete().eq("id_time", idTimeCriado);
      } catch { /* best-effort */ }
      try {
        if (usuarioNovo) await admin.auth.admin.deleteUser(user_id);
      } catch { /* best-effort */ }
      return json({
        success: false,
        error: `falha ao criar o time (${etapa}): ${detalhe}`
      }, 500);
    };
    // ── Parâmetros do tipo + raio padrão (paridade com a aprovação manual) ──
    let paramsTipo = {};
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
    await admin.from("solicitacao_time").insert({
      ...solicitacaoBase,
      status: "aprovado",
      id_time_criado: id_time
    });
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
    return json({
      success: true,
      id_time
    });
  } catch (e) {
    return json({
      success: false,
      error: "erro inesperado: " + String(e?.message || e)
    }, 500);
  }
});
