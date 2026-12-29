/**
 * Integridade do repositório (v1.71): versão única em todos os pontos
 * do bump, menu sem id repetido e chaves do menu existentes no PT.
 * Se um bump esquecer um arquivo, este teste quebra no CI.
 */
import fs from "fs";
import path from "path";
import PT from "./i18n/pt";
import { MENU_BASE, MENU_LABEL_KEY, MENU_GRUPO_KEY } from "./admin/menu";

const ler = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const versao = JSON.parse(ler("package.json")).version;

describe("versão consistente (bump completo)", () => {
  test("package-lock acompanha o package.json", () => {
    const lock = JSON.parse(ler("package-lock.json"));
    expect(lock.version).toBe(versao);
    expect(lock.packages[""].version).toBe(versao);
  });

  test("fallbacks de versão e cache do service worker", () => {
    expect(ler("src/admin/compartilhado.jsx")).toContain(`|| "${versao}"`);
    expect(ler("src/Super.jsx")).toContain(`|| "${versao}"`);
    expect(ler("public/sw.js")).toContain(`nerd-do-campo-${versao}`);
  });

  test("links dos manuais apontam pra versão atual", () => {
    // v1.98 (B11): versao do manual vem do APP_VERSION, sem hardcoded na tela
    expect(ler("src/admin/acompanhar.jsx")).toContain("manualDoIdioma(idioma)");
    expect(ler("src/Conheca.jsx")).toContain("manualDoIdioma(idioma)");
    expect(ler("src/i18n.js")).toContain(`|| "${versao}"`);
    expect(ler("src/Super.jsx")).toContain("functions/v1/manual-super");
    expect(ler("src/Super.jsx")).not.toContain("manual-super.pdf");
    expect(fs.existsSync(path.join(process.cwd(), "public/manual-super.pdf"))).toBe(false);
  });

  test("título e versão dos manuais HTML", () => {
    for (const arq of ["manual-usuario.html", "manual-usuario-en.html", "manual-usuario-es.html", "manual-super.html"]) {
      const html = ler(`docs/manuais/${arq}`);
      expect(html).toContain(`v${versao}</title>`);
      expect(html).toMatch(new RegExp(`${versao.replaceAll('.', '\\.')} · 20\\d\\d`)); // C7: ano nao quebra no bump
    }
  });
});

describe("menu do painel íntegro", () => {
  test("ids únicos e toda chave de rótulo/grupo existe no dicionário PT", () => {
    const ids = MENU_BASE.map(m => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of MENU_BASE) {
      expect(PT[MENU_LABEL_KEY[m.id]]).toBeTruthy();
      if (m.grupo) expect(PT[MENU_GRUPO_KEY[m.grupo]]).toBeTruthy();
    }
  });
});

describe("contrato de consulta (v1.78)", () => {
  test("nenhum select=* nem embed (*) no front", () => {
    const arquivos = [];
    const andar = (dir) => {
      for (const e of fs.readdirSync(path.join(process.cwd(), dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) andar(rel);
        else if (/\.(js|jsx)$/.test(e.name) && !e.name.endsWith(".test.js")) arquivos.push(rel);
      }
    };
    andar("src");
    const ofensores = arquivos.filter(a => /select=\*|\(\*\)/.test(ler(a)));
    expect(ofensores).toEqual([]);
  });
});

describe("segurança v1.81 (auditoria v1.80.1)", () => {
  test("demo recusada no autocadastro e na criação de usuário", () => {
    expect(ler("supabase/functions/criar-time-self/index.ts")).toContain("vemtestar@nerddocampo.com.br");
    expect(ler("supabase/functions/criar-usuario-time/index.ts")).toContain("vemtestar@nerddocampo.com.br");
  });
  test("aprovação não reseta senha de usuário existente", () => {
    expect(ler("supabase/functions/criar-usuario-time/index.ts")).not.toContain("updateUserById");
    expect(ler("src/Super.jsx")).toContain("vinculoExistia");
    expect(ler("src/Super.jsx")).not.toContain("usuario_permissao?user_id=eq.${user_id}&id_time=eq.${id_time}`, { permitirZero:true }");
  });
  test("notificação exige segredo e lê conteúdo do banco", () => {
    const f = ler("supabase/functions/notificar-solicitacao/index.ts");
    expect(f).toContain("NOTIFICACAO_SECRET");
    expect(f).toContain("x-notificacao-secret");
    expect(f).toContain("solicitacao_time?id=eq.");
  });
  test("SQL v1.81 trava demo no Auth e exclui demo de superadmin", () => {
    const sql = ler("docs/banco/v181-seguranca.sql.txt");
    expect(sql).toContain("trg_proteger_conta_demo");
    expect(sql).toContain("not public.eh_conta_demo()");
    expect(sql).toContain("__NOTIFICACAO_SECRET__");
  });
});

describe("P0 + vitrine v1.81.1 (escopo v1.80.2)", () => {
  test("SQL: FK encontro RESTRICT e token só quem edita lê", () => {
    const sql = ler("docs/banco/v1811-p0-vitrine.sql.txt");
    expect(sql).toContain("on delete restrict");
    expect(sql).toContain("create policy sel_editor on public.link_craque");
    expect(sql).toContain("create policy sel_editor on public.link_confirmacao");
    expect(sql).toContain("craque_apurar_ref");
    expect(sql).toContain("link_confirmacao_resumo");
    expect(ler("docs/banco/schema.sql.txt")).not.toContain("encontro_id_temporada_fkey FOREIGN KEY (id_temporada) REFERENCES temporada(id_temporada) ON DELETE CASCADE");
  });
  test("front somente-leitura não busca nem exibe token do Craque/presença", () => {
    const jogos = ler("src/admin/jogos.jsx");
    expect(jogos).toContain("rpc/craque_apurar_ref");
    expect(jogos).toContain("rpc/link_confirmacao_resumo");
    expect(jogos).toContain("{!readOnly && token && <input");
    expect(ler("src/admin/eventos.jsx")).toContain("rpc/links_confirmacao_eventos");
  });
  test("excluir temporada pré-checa histórico e autocadastro limpa sessão antiga", () => {
    const cad = ler("src/admin/cadastros.jsx");
    expect(cad).toContain("excluirTemporada");
    expect(cad).toContain("encontro?id_temporada=eq.");
    expect(ler("src/App.jsx")).toContain('sessionStorage.removeItem("ndc_token")');
  });
});

describe("demo somente leitura honesta v1.81.2 (bateria v1.81.1)", () => {
  test("placar da ficha travado com aviso em somente leitura", () => {
    const jogos = ler("src/admin/jogos.jsx");
    expect(jogos).toContain('disabled={savingPlacar || readOnly}');
    expect(jogos).toContain('readOnly ? tr("comum.somente_leitura") : tr("jogos.salvar_placar")');
    expect(jogos).toContain("{!readOnly && <Btn onClick={onNova}>");
  });
  test("importar/upload somem em somente leitura, exportar fica", () => {
    const comp = ler("src/admin/compartilhado.jsx");
    expect(comp).toContain("function BotoesImportExport({ onExportar, onImportar, loadingImport, readOnly = false })");
    expect(comp).toContain("function ImageUpload({ label, value, onUpload, bucket, nomeArquivo, readOnly = false })");
    expect(comp).toContain("if (!resultado || readOnly) return null;");
    for (const arq of ["src/admin/cadastros.jsx", "src/admin/configuracao.jsx", "src/admin/encontros.jsx", "src/admin/jogos.jsx"]) {
      expect(ler(arq)).toContain("readOnly={readOnly}");
    }
  });
  test("configuração, avaliar e modo de gol travados; editar jogador vira ver", () => {
    expect(ler("src/admin/configuracao.jsx")).toContain('<ImageUpload readOnly={readOnly}');
    expect(ler("src/admin/acompanhar.jsx")).toContain("if (readOnly || definido || time?.modo_gol) return null;");
    expect(ler("src/admin/acompanhar.jsx")).toContain("disabled={readOnly || enviando");
    expect(ler("src/admin/cadastros.jsx")).toContain('readOnly ? t("comum.ver") : t("comum.editar")');
    expect(ler("src/Admin.jsx")).toContain('readOnly={!canEdit("avaliar")}');
  });
});

describe("apuração/resumo sem token v1.81.3 (bateria v1.81.2)", () => {
  test("RPCs de leitura da vitrine liberadas pra demo na trava do front", () => {
    const comp = ler("src/admin/compartilhado.jsx");
    for (const rpc of ["rpc/craque_apurar_ref", "rpc/link_confirmacao_resumo", "rpc/links_confirmacao_eventos"]) {
      expect(comp).toContain(`"${rpc}"`);
    }
    expect(comp).toContain("export const RPC_LEITURA_DEMO");
  });
  test("erro de apuração/resumo aparece, nunca vira zerado/vazio mascarado", () => {
    const jogos = ler("src/admin/jogos.jsx");
    expect(jogos).toContain("tallyErro");
    expect(jogos).toContain("erroResumo");
    expect(jogos).toContain('"craque.aberta_votos_ro_plur"');
    expect(jogos).toContain('tr(readOnly ? "link.nenhuma_resposta_ro"');
    for (const lang of ["pt", "en", "es"]) {
      const dic = ler(`src/i18n/${lang}.js`);
      expect(dic).toContain('"craque.aberta_votos_ro_plur"');
      expect(dic).toContain('"link.nenhuma_resposta_ro"');
    }
  });
});

describe("demo honesta e erro nunca vazio (v1.83)", () => {
  test("login distingue servidor de credencial e nunca trava", () => {
    const s = ler("src/admin/compartilhado.jsx");
    expect(s).toContain('t("login.erro_servidor")');
    expect(s).toContain("_status: res.status");
  });
  test("tour e onboarding não aparecem para demo/somente-leitura", () => {
    expect(ler("src/Admin.jsx")).toContain("!ehDemoLogado() && !localStorage.getItem");
    expect(ler("src/admin/acompanhar.jsx")).toContain("configurado = pct === 100 || readOnly");
  });
  test("deep link só abre time público e ativo", () => {
    expect(ler("src/App.jsx")).toContain("publico=eq.true&status=neq.Inativo");
    expect(ler("src/App.jsx")).toContain("publico.time_nao_encontrado");
  });
  test("CI roda em branch de trabalho", () => {
    expect(ler(".github/workflows/ci.yml")).toContain("branches: ['**']");
  });
});

describe("banco reproduzivel e entrada livre (v1.84)", () => {
  test("delta v1.84 deduplica, cria indice unico e dropa trigger legado", () => {
    const sql = ler("docs/banco/v184-banco-reproduzivel.sql.txt");
    expect(sql).toContain("ux_participacao_partida_jogador");
    expect(sql).toContain("drop trigger if exists trg_partida_jogador_zero");
    expect(sql).toContain("on conflict (id_partida, id_jogador)");
  });
  test("login antes da manutencao e estados de entrada resetam", () => {
    const a = ler("src/Admin.jsx");
    expect(a.indexOf("if (!session) return <Login")).toBeLessThan(a.indexOf("if (loadManut)"));
    expect(a).toContain("setErroVinculo(false);\n    setSemVinculo(false);");
    expect(a).toContain("setTentativaVinculo(v => v + 1)");
    expect(a).toContain("limparIdentidade(); setDeveTrocarSenha(null); setSession(r)");
  });
});

describe("autocadastro e abuso com freio (v1.85)", () => {
  test("tentativa consome limite atomico antes de testar credencial", () => {
    const e = ler("supabase/functions/criar-time-self/index.ts");
    expect(e).toContain('rpc("registrar_tentativa_autocadastro"');
    expect(e.indexOf("registrar_tentativa_autocadastro")).toBeLessThan(e.indexOf("createUser"));
    expect(e).not.toContain("Este e-mail já tem cadastro");
    expect(e).toContain("registrar_solicitacao_fallback"); // v1.125 B7: tetos atomicos na RPC
  });
  test("delta v1.85 tem tetos de log, avaliacao e convidado", () => {
    const sql = ler("docs/banco/v185-autocadastro-freio.sql.txt");
    expect(sql).toContain("pg_advisory_xact_lock");
    expect(sql).toContain("trg_freio_log_erro");
    expect(sql).toContain("trg_freio_avaliacao");
    expect(sql).toContain("limite_convidados");
    expect(sql).toContain("with check (is_superadmin())");
  });
});

describe("leitura por modulo e fechamento (v1.86)", () => {
  test("delta fecha premiacao, avaliacao, buckets e residuos demo", () => {
    const sql = ler("docs/banco/v186-leitura-modulo.sql.txt");
    expect(sql).toContain("pode_modulo(te.id_time,'premiacao','ver')");
    expect(sql).toContain("avaliacao_publica");
    expect(sql).toContain('drop policy if exists "public read escudos"');
    expect(sql).toContain("time_financeiro_modulo");
    expect(sql).toContain("trg_voto_craque_demo");
    expect(sql).toContain("partida_id_craque_fkey");
    expect(sql).toContain("ck_link_craque_token");
  });
  test("front usa leitura mascarada e avaliacao publica", () => {
    expect(ler("src/App.jsx")).toContain("avaliacao_publica?select=");
    expect(ler("src/App.jsx")).toContain('setDeepLink("erro-rede")');
    expect(ler("src/admin/compartilhado.jsx")).toContain('rpc/time_admin');
    expect(ler("supabase/functions/criar-usuario-time/index.ts")).toContain("Demonstração somente leitura");
  });
  test("changelog dos manuais sem bullet duplicado da versao atual", () => {
    const v = require("../package.json").version;
    for (const f of ["docs/manuais/manual-usuario.html","docs/manuais/manual-usuario-en.html","docs/manuais/manual-usuario-es.html","docs/manuais/manual-super.html"]) {
      const ocorrencias = ler(f).split("• v" + v + ":").length - 1;
      expect(ocorrencias).toBe(1);
    }
  });
  test("CI valida contrato, SQL, Edge e dependencias", () => {
    const ci = ler(".github/workflows/ci.yml");
    expect(ci).toContain("validar-contrato.mjs");
    expect(ci).toContain("deno lint supabase/functions");
    expect(ci).toContain("validar-audit.py"); // v1.132 M5: high com prazo, nao aviso
  });
});

describe("fechamento fino (v1.86.1)", () => {
  test("delta fecha modulo por tipo, demo no link e FK diferivel", () => {
    const sql = ler("docs/banco/v1861-fechamento-fino.sql.txt");
    expect(sql).toContain("deferrable initially deferred");
    expect(sql).toContain("pode_modulo(b.id_time,'partidas','ver')");
    expect(sql).toContain("link_eh_demo");
    expect(sql).toContain("jogador_forca_modulo");
    expect(sql).toContain("voto_craque_votado_fkey");
  });
  test("v1.118: delta guarda so hash e front nao grava token em claro", () => {
    const sql = ler("docs/banco/v1118-token-hash.sql.txt");
    expect(sql).toContain("drop column if exists token");
    expect(sql).toContain("set token_hash = encode(sha256(convert_to(token, ''UTF8'')), ''hex'')");
    expect(sql).toContain("ck_link_conf_token_hash");
    expect(sql).toContain("ck_link_craque_token_hash");
    const jogos = ler("src/admin/jogos.jsx");
    expect(jogos).not.toMatch(/[{,]\s*token\s*:/);
    expect(jogos).not.toContain("select=token");
    expect(jogos).not.toContain("token,expira_em");
  });
  test("timeout publico e renovacao do link craque", () => {
    expect(ler("src/regras.js")).toContain("export async function fetchComTimeout");
    expect(ler("src/Craque.jsx")).toContain("fetchComTimeout");
    expect(ler("src/admin/jogos.jsx")).toContain("copiar rotaciona (30 dias de validade)");
  });
});

describe("porta de entrada (v1.87)", () => {
  test("delta storage derruba nomes reais de prod e por definicao", () => {
    const sql = ler("docs/banco/v187-porta-entrada.sql.txt");
    expect(sql).toContain("drop policy if exists escudos_public_read");
    expect(sql).toContain("drop policy if exists jogadores_public_read");
    expect(sql).toContain('drop policy if exists "Public read uniformes"');
    expect(sql).toContain("regexp_replace(lower(coalesce(qual,''))");
    expect(sql).toContain('"time select %s"');
    expect(sql).toContain("storage_pode_escrever(bucket_id, name)");
  });
  test("solicitacao_admin leitura so editar e trigger sem Bearer", () => {
    const sql = ler("docs/banco/v187-porta-entrada.sql.txt");
    expect(sql).toContain("pode_modulo(id_time::integer, 'time', 'editar')");
    expect(sql).toContain("verify_jwt=false");
    expect(sql).toContain("x-notificacao-secret");
  });
  test("aba publica sem shadowing, card teclado, gate e erro central", () => {
    const app = ler("src/App.jsx");
    expect(app).toContain("TABS.map((aba,i)");
    expect(app).toContain('t("cardtime.ligar_para"'); // v1.126 M12 card acessivel + tel:
    expect(app).toContain("criarErroBanco");
    const adm = ler("src/Admin.jsx");
    expect(adm).toContain("menuLiberado");
    expect(adm).toContain("onNavegar={navMenu}");
    expect(ler("src/admin/compartilhado.jsx")).toContain("criarErroBanco(pacote.txt, pacote.status, traduzirSalvo)");
  });
});

describe("bateria dev (v1.87.1)", () => {
  test("cards de recurso da home abrem por teclado", () => {
    const app = ler("src/App.jsx");
    // v1.89: so card COM imagem e botao (sem captura = placeholder honesto);
    // comportamento provado em entradas.test.js/telas-acessiveis.test.js
    expect(app).toContain('role={img ? "button" : undefined}');
    expect(app).toContain('e.key === "Enter" || e.key === " "');
  });
  test("visao publica: pode_modulo executavel pelo anon (fail-closed)", () => {
    const sql = ler("docs/banco/v1871-bateria-dev.sql.txt");
    expect(sql).toContain("grant execute on function public.pode_modulo(integer, text, text) to anon");
    expect(sql).toContain("grant execute on function public.pode_modulo_temporada(integer, text, text) to anon");
  });
  test("demo sem flash de sem acesso enquanto permissoes carregam", () => {
    const adm = ler("src/Admin.jsx");
    expect(adm).toContain("permissoesCarregando");
    expect(adm).toContain("ehDemo || menu === \"contato\" || MODULOS_ABERTOS.includes(permDoModulo(menu))"); // v1.109 contato pessoal
    expect(adm).toContain("!menuLiberado && !permissoesCarregando");
  });
});

describe("fechamento (v1.88)", () => {
  test("sem fallback de banco embutido, fail-closed total (v1.89)", () => {
    const arquivos = ["src/App.jsx","src/Conheca.jsx","src/Confirmar.jsx","src/Craque.jsx",
      "src/RecuperarSenha.jsx","src/Super.jsx","src/admin/compartilhado.jsx","src/index.js"];
    for (const a of arquivos) {
      expect(ler(a)).not.toContain("nxztffulmvohduvudbhg");
      expect(ler(a)).toContain("supabaseConfig");
    }
    const cfg = ler("src/supabaseConfig.js");
    expect(cfg).not.toContain("FALLBACK");
    expect(cfg).not.toContain("nxztffulmvohduvudbhg");
    expect(cfg).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/);
    expect(cfg).toContain("process.env.REACT_APP_SUPABASE_URL");
    expect(cfg).toContain("SUPABASE_CONFIGURADO");
  });
  test("contrato CI v1.92: schema ordenado, allowlist contada, fail-closed", () => {
    const v = ler("scripts/validar-contrato.mjs");
    expect(v).toContain("CADEIA_BANCO");
    expect(v).toContain("cadeia.json");
    expect(v).toContain("ALLOWLIST_DINAMICOS");
    expect(v).toContain("fail-closed");
    const ci = ler(".github/workflows/ci.yml");
    expect(ci).toContain("node scripts/validar-contrato.mjs");
    expect(ci).toContain("scripts/validar-contrato.test.mjs");
    expect(ci).toContain("validar-manuais.mjs");
  });
  test("Edge notificar sem chave Resend embutida, so secret", () => {
    const f = ler("supabase/functions/notificar-solicitacao/index.ts");
    expect(f).toContain('Deno.env.get("RESEND_API_KEY")');
    expect(f).not.toMatch(/re_[A-Za-z0-9]{10,}/);
  });
  test("trava de regeneracao dos manuais por manifest de hashes", () => {
    const man = JSON.parse(ler("docs/manuais/manifest.json"));
    expect(man.versao).toBe(versao);
    expect(Object.keys(man.arquivos)).toHaveLength(8);
    expect(ler("docs/manuais/gerar_manuais.py")).toContain("manifest.json");
  });
});
describe("erro de rede nunca cru (v1.92)", () => {
  test("upload de imagem e troca de senha provisoria usam ehErroRede", () => {
    const comp = ler("src/admin/compartilhado.jsx");
    expect(comp).toContain("criarErroBanco, ehErroRede, chaveErroAuth");
    expect(comp).toContain('msg: ehErroRede(e) ? t(chaveErroAuth(e.message, 0)) : e.message');
    expect(comp).toContain('aceita ? t("login.troca_marca_erro") : ehErroRede(e) ? t(chaveErroAuth(e.message, 0))');
    expect(comp).not.toContain('setErro(t("comum.imagem_erro", { msg: e.message }))');
  });
  test("nenhum helper de rede propaga texto cru do servidor/rede", () => {
    const arquivos = [];
    const andar = (dir) => {
      for (const e of fs.readdirSync(path.join(process.cwd(), dir), { withFileTypes: true })) {
        const rel = `${dir}/${e.name}`;
        if (e.isDirectory()) andar(rel);
        else if (/\.(js|jsx)$/.test(e.name) && !e.name.endsWith(".test.js")) arquivos.push(rel);
      }
    };
    andar("src");
    const ofensores = arquivos.filter(a => /throw new Error\(await res\.text\(\)\)/.test(ler(a)));
    expect(ofensores).toEqual([]);
    for (const a of ["src/App.jsx", "src/Conheca.jsx", "src/Confirmar.jsx", "src/Craque.jsx"]) {
      expect(ler(a)).toContain("throw criarErroBanco(String(e?.message || e), 0, traduzirSalvo)");
    }
  });
});
