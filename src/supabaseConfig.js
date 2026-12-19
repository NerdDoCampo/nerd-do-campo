// v1.88 fail-closed: sem env do ambiente, NENHUM banco e usado.
// Antes o fallback apontava producao: um deploy de teste/preview sem
// env leria/escreveria no banco real. Agora URL/chave vazias fazem a
// chamada falhar visivel em vez de acertar o ambiente errado.
export const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL || "";
export const SUPABASE_KEY = process.env.REACT_APP_SUPABASE_ANON || "";
export const SUPABASE_CONFIGURADO = Boolean(SUPABASE_URL && SUPABASE_KEY);
