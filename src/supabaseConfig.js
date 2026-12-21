// v1.89 fail-closed total: sem fallback embutido. As envs
// REACT_APP_SUPABASE_URL/ANON estao cadastradas na Vercel (producao e dev);
// ambiente sem env nao aponta para banco nenhum (nem o real por acidente,
// nem mistura URL de um projeto com chave de outro).
export const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL || "";
export const SUPABASE_KEY = process.env.REACT_APP_SUPABASE_ANON || "";
export const SUPABASE_CONFIGURADO = Boolean(SUPABASE_URL && SUPABASE_KEY);
