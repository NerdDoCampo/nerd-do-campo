// Edge Function: criar-usuario-time
// ------------------------------------------------------------
// Cria um usuário no Supabase Auth com uma senha definida pelo
// superadmin, já confirmado (sem precisar validar e-mail), e
// retorna o user_id para o app vincular ao time.
//
// Segurança:
//  - Usa a SERVICE_ROLE_KEY (só existe no servidor, nunca no navegador).
//  - Exige que quem chama seja um superadmin (valida o token JWT
//    enviado no header Authorization contra a tabela usuario_time).
//
// Deploy (uma vez):
//   supabase functions deploy criar-usuario-time
// As variáveis SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já são
// injetadas automaticamente pelo Supabase no ambiente da função.
// ============================================================
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
Deno.serve(async (req)=>{
  // Preflight CORS
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: CORS
    });
  }
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const ANON = Deno.env.get("SUPABASE_ANON_KEY");
    // 1) Validar que quem chama é um superadmin.
    //    Usamos o token do usuário logado (vem no header Authorization).
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace("Bearer ", "").trim();
    if (!token) {
      return json({
        success: false,
        error: "Sem token de autenticação."
      }, 401);
    }
    // Cliente "como usuário" para descobrir quem é (auth.uid via getUser)
    const asUser = createClient(SUPABASE_URL, ANON, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    });
    const { data: userData, error: userErr } = await asUser.auth.getUser();
    if (userErr || !userData?.user) {
      return json({
        success: false,
        error: "Token inválido."
      }, 401);
    }
    const callerId = userData.user.id;
    if ((userData.user.email || "").toLowerCase() === "vemtestar@nerddocampo.com.br") {
      return json({ success: false, error: "Demonstração somente leitura." }, 403);
    }
    // Cliente admin (service_role) para as operações privilegiadas
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
    // Confere na tabela usuario_time se o chamador é superadmin
    const { data: perm, error: permErr } = await admin.from("usuario_time").select("role").eq("user_id", callerId).eq("role", "superadmin").limit(1);
    if (permErr) return json({
      success: false,
      error: "Erro ao validar permissão: " + permErr.message
    }, 500);
    if (!perm || perm.length === 0) {
      return json({
        success: false,
        error: "Acesso negado: apenas superadmins."
      }, 403);
    }
    // 2) Ler os dados enviados
    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();
    const senha = String(body.senha || "");
    if (!email || !/\S+@\S+\.\S+/.test(email)) {
      return json({
        success: false,
        error: "E-mail inválido."
      }, 400);
    }
    if (email === "vemtestar@nerddocampo.com.br") {
      return json({ success: false, error: "E-mail reservado para a demonstração." }, 403);
    }
    if (senha.length < 6) {
      return json({
        success: false,
        error: "A senha precisa ter ao menos 6 caracteres."
      }, 400);
    }
    // 3) Verificar se o usuário já existe (idempotente).
    //    Procuramos pelo e-mail na lista de usuários do Auth.
    let user_id = null;
    let ja_existia = false;
    // listUsers é paginado; procuramos o e-mail
    let existente = null;
    for (let page = 1; page <= 20 && !existente; page++) {
      const { data: listData, error: listErr } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (listErr) return json({
        success: false,
        error: "Erro ao listar usuários: " + listErr.message
      }, 500);
      existente = listData?.users?.find((u)=>(u.email || "").toLowerCase() === email) || null;
      if (!listData?.users?.length || listData.users.length < 1000) break;
    }
    if (existente) {
      // v1.81: aprovar quem ja tem conta NUNCA troca a senha dele.
      user_id = existente.id;
      ja_existia = true;
    } else {
      // 4) Criar o usuário já confirmado, com a senha definida
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password: senha,
        email_confirm: true
      });
      if (createErr) return json({
        success: false,
        error: "Erro ao criar usuário: " + createErr.message
      }, 500);
      user_id = created.user?.id ?? null;
    }
    if (!user_id) return json({
      success: false,
      error: "Não foi possível obter o ID do usuário."
    }, 500);
    return json({
      success: true,
      user_id,
      ja_existia
    });
  } catch (e) {
    return json({
      success: false,
      error: String(e?.message || e)
    }, 500);
  }
});
function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      ...CORS,
      "Content-Type": "application/json"
    }
  });
}
