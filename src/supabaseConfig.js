// v1.88.1 emergencia: producao oficial sem env na Vercel ficou sem banco.
// Fallback RESTAURADO so no dominio oficial; dev/preview/local sem env
// continuam fail-closed e nunca acertam o banco real por acidente.
const HOST_OFICIAL = typeof window !== "undefined" &&
  ["nerddocampo.com.br", "www.nerddocampo.com.br"].includes(window.location.hostname);
const FALLBACK_URL = HOST_OFICIAL ? "https://nxztffulmvohduvudbhg.supabase.co" : "";
const FALLBACK_KEY = HOST_OFICIAL ? "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im54enRmZnVsbXZvaGR1dnVkYmhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk0ODY5ODMsImV4cCI6MjA5NTA2Mjk4M30.CwEmjukApMTJhkbKh1jlp4Q-IYrM26u-5SYx9p20nsg" : "";
export const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL || FALLBACK_URL;
export const SUPABASE_KEY = process.env.REACT_APP_SUPABASE_ANON || FALLBACK_KEY;
export const SUPABASE_CONFIGURADO = Boolean(SUPABASE_URL && SUPABASE_KEY);
