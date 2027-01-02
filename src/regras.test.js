import {
  limiteTitularesValido, camisaNormalizada, camisaDuplicada,
  normalizarStatusMensalidade, partesParede, dataParede,
  montarDataHoraUTC, horaDeTS, dataDeTS, telefoneValido, emailValido,
  totaisCaixa, extratoAcumulado, resumoCaixa, resumoPeriodo, contarGolsPorNome, contarAssistPorNome,
  sanitizarTextoLog, urlSegura,
  mesNumero, valorVigenteMensalidade, saldoJogadorMensalidade,
  excecaoVigenteJogador, valorVigenteJogador,
  escudoNovaTemporada, STATUS_SOLICITACAO_ADMIN, podeCancelarSolicitacaoAdmin,
  somaPlacarConferencia, eventoVencido, confirmacaoVencida, cabecalhoImportacaoValido, inteiroPlanilha,
  proximaPartidaInicio, ordenarGolsPublico,
  resolverPermissoes, rotaPermiteAnalytics, dominioPermiteAnalytics,
  agregarEstatisticas, montarGolsPublico, expiracaoLinkConfirmacao, expiracaoEfetivaLink, publicoImportado,
  celulaPlanilhaSegura, montarCsv, erroArquivoPlanilha, planoPaginacao, caminhoPagina, precoZeroPartes,
  ehContaDemo, conferenciaGolsPartida, relatorioDivergenciasGols, contaUnicaArtilharia, chaveErroBanco, criarErroBanco,
  classificarRota, ultimaEProximaPartida, timeVisivelDiretorio, chaveErroAuth, senhaAceitavel, procurandoAdversario, ehErroRede, criarErroSuper,
} from "./regras";
import PT from "./i18n/pt";
import EN from "./i18n/en";
import ES from "./i18n/es";
import { carregarIdioma, traduzirSalvo } from "./i18n";
const DICT = { pt: PT, en: EN, es: ES };

describe("titulares e camisa", () => {
  test("limite só inteiro positivo", () => {
    expect(limiteTitularesValido(11)).toBe(11);
    expect(limiteTitularesValido("7")).toBe(7);
    expect(limiteTitularesValido(0)).toBeNull();
    expect(limiteTitularesValido(-1)).toBeNull();
    expect(limiteTitularesValido(2.5)).toBeNull();
    expect(limiteTitularesValido("")).toBeNull();
    expect(limiteTitularesValido(null)).toBeNull();
  });
  test("camisa normalizada", () => {
    expect(camisaNormalizada("07")).toBe("7");
    expect(camisaNormalizada(7)).toBe("7");
    expect(camisaNormalizada(" 7 ")).toBe("7");
    expect(camisaNormalizada("")).toBeNull();
    expect(camisaNormalizada(null)).toBeNull();
    expect(camisaNormalizada(0)).toBe("0");
    expect(camisaNormalizada("a")).toBe("A");
  });
  test("camisa duplicada ignora a si e jogador 0", () => {
    const parts = [
      { id_participacao: 1, id_jogador: 10, camisa: "07" },
      { id_participacao: 2, id_jogador: 0, camisa: 9 },
    ];
    expect(camisaDuplicada(parts, 7, 99).id_participacao).toBe(1);
    expect(camisaDuplicada(parts, 7, 1)).toBeNull();
    expect(camisaDuplicada(parts, 9, 99)).toBeNull();
    expect(camisaDuplicada(parts, "", 99)).toBeNull();
  });
});

describe("mensalidade", () => {
  test("pago devendo metade vira parcial", () => {
    expect(normalizarStatusMensalidade("pago", 50, 25)).toBe("parcial");
    expect(normalizarStatusMensalidade("pago", 50, 0)).toBe("nao_pago");
    expect(normalizarStatusMensalidade("pago", 50, 50)).toBe("pago");
    expect(normalizarStatusMensalidade("pago", 50, 60)).toBe("pago");
  });
  test("parcial que cobre vira pago; parcial zero vira nao_pago", () => {
    expect(normalizarStatusMensalidade("parcial", 50, 50)).toBe("pago");
    expect(normalizarStatusMensalidade("parcial", 50, 0)).toBe("nao_pago");
    expect(normalizarStatusMensalidade("parcial", 50, 10)).toBe("parcial");
  });
  test("isento e nao_pago não reclassificam", () => {
    expect(normalizarStatusMensalidade("isento", 50, 0)).toBe("isento");
    expect(normalizarStatusMensalidade("nao_pago", 50, 50)).toBe("nao_pago");
  });
});

describe("data/hora da parede", () => {
  test("componentes literais, sem somar fuso", () => {
    expect(partesParede("2026-12-20T14:00:00")).toEqual({ ano: 2026, mes: 12, dia: 20, hora: 14, minuto: 0, temHora: true });
    expect(partesParede("2026-12-20T14:00:00+00:00").hora).toBe(14);
    expect(horaDeTS("2026-12-20T14:00:00")).toBe("14:00");
    expect(dataDeTS("2026-12-20T14:00:00Z")).toBe("2026-12-20");
    expect(dataParede("2026-12-20T14:00:00").getUTCHours()).toBe(14);
  });
  test("montar timestamp e inválidos", () => {
    expect(montarDataHoraUTC("2026-12-20", "9:05")).toBe("2026-12-20T09:05:00.000Z");
    expect(montarDataHoraUTC("2026-12-20", "")).toBe("2026-12-20T00:00:00.000Z");
    expect(montarDataHoraUTC("", "14:00")).toBeNull();
    expect(partesParede("lixo")).toBeNull();
    expect(horaDeTS(null)).toBe("");
  });
});

describe("contato", () => {
  test("telefone e email, vazio válido", () => {
    expect(telefoneValido("")).toBe(true);
    expect(telefoneValido("(51) 99999-0000")).toBe(true);
    expect(telefoneValido("abc")).toBe(false);
    expect(emailValido("")).toBe(true);
    expect(emailValido("a@b.com")).toBe(true);
    expect(emailValido("invalido@")).toBe(false);
  });
});

describe("caixa", () => {
  const movs = [
    { natureza: "receita", valor: 100 },
    { natureza: "despesa", valor: 30.5 },
    { natureza: "receita", valor: "20" },
    { natureza: "outra", valor: 999 },
  ];
  test("totais e saldo", () => {
    const t = totaisCaixa(movs, 10);
    expect(t.totalReceitas).toBe(120);
    expect(t.totalDespesas).toBe(30.5);
    expect(t.saldoAtual).toBe(99.5);
    expect(totaisCaixa([], 0).saldoAtual).toBe(0);
    expect(totaisCaixa(null, null).saldoAtual).toBe(0);
  });
  test("futuro fora do saldo atual: atual, previsto e projetado", () => {
    const r = resumoCaixa([
      { natureza:"receita", valor:1000, data_movimento:"2026-12-01" },
      { natureza:"despesa", valor:400, data_movimento:"2027-01-10" },
      { natureza:"receita", valor:300, data_movimento:"2027-01-05" },
      { natureza:"despesa", valor:50, data_movimento:"2026-12-15" },
    ], 0, "2026-12-15");
    expect(r.saldoAtual).toBe(950);
    expect(r.previstoLiquido).toBe(-100);
    expect(r.saldoProjetado).toBe(850);
    expect(r.qtdFuturos).toBe(2);
    expect(resumoCaixa([], 100, "2026-12-15").saldoProjetado).toBe(100);
  });
  test("período abre, movimenta e fecha (exemplo da análise)", () => {
    const movs = [
      { natureza:"receita", valor:1000, data_movimento:"2026-03-01" },
      { natureza:"despesa", valor:700, data_movimento:"2026-05-01" },
      { natureza:"receita", valor:200, data_movimento:"2026-07-10" },
      { natureza:"despesa", valor:50, data_movimento:"2026-07-20" },
      { natureza:"receita", valor:999, data_movimento:"2026-08-01" },
    ];
    const r = resumoPeriodo(movs, 100, { de:"2026-07-01", ate:"2026-07-31" });
    expect(r.abertura).toBe(400);
    expect(r.entradas).toBe(200);
    expect(r.saidas).toBe(50);
    expect(r.fechamento).toBe(550);
    expect(r.movimentos).toHaveLength(2);
    const tudo = resumoPeriodo(movs, 100, {});
    expect(tudo.abertura).toBe(100);
    expect(tudo.fechamento).toBe(1549);
  });
  test("extrato acumulado", () => {
    const e = extratoAcumulado(movs.slice(0, 3), 10);
    expect(e.map(m => m.saldoAcc)).toEqual([110, 79.5, 99.5]);
    expect(e.map(m => m.delta)).toEqual([100, -30.5, 20]);
  });
});

describe("gols e assistências, duas fontes", () => {
  const nomeDe = j => (j?.apelido || j?.nome || "").trim();
  test("detalhado manda quando existe", () => {
    const gols = [
      { participacao: { jogador: { nome: "Ana" } }, id_assistente: 2 },
      { participacao: { jogador: { nome: "Ana" } }, id_assistente: null },
    ];
    const parts = [{ jogador: { nome: "Beto" }, gols: 5, assistencias: 5 }];
    expect(contarGolsPorNome(gols, parts, nomeDe)).toEqual({ Ana: 2 });
    expect(contarAssistPorNome(gols, parts, [{ id_jogador: 2, nome: "Cida" }], nomeDe)).toEqual({ Cida: 1 });
  });
  test("gol contra próprio fora dos autores; jogador 0 entra a nosso favor", () => {
    const gols = [
      { participacao: { id_jogador: 1, jogador: { nome: "Ana" } }, gol_contra: "N" },
      { participacao: { id_jogador: 2, jogador: { nome: "Beto" } }, gol_contra: "S" },
      { participacao: { id_jogador: 0, jogador: null }, gol_contra: "S" },
    ];
    expect(contarGolsPorNome(gols, [], nomeDe, "Gol contra a nosso favor"))
      .toEqual({ Ana: 1, "Gol contra a nosso favor": 1 });
    const parts = [
      { id_jogador: 1, jogador: { nome: "Ana" }, gols: 2, gols_contra: 1 },
      { id_jogador: 0, jogador: null, gols: 0, gols_contra: 1 },
    ];
    expect(contarGolsPorNome([], parts, nomeDe, "Gol contra a nosso favor"))
      .toEqual({ Ana: 2, "Gol contra a nosso favor": 1 });
  });
  test("simples quando não há detalhado", () => {
    const parts = [
      { jogador: { apelido: "Duda", nome: "Eduarda" }, gols: 2, assistencias: 1 },
      { jogador: { nome: "Eva" }, gols: 0, assistencias: 0 },
    ];
    expect(contarGolsPorNome([], parts, nomeDe)).toEqual({ Duda: 2 });
    expect(contarAssistPorNome([], parts, [], nomeDe)).toEqual({ Duda: 1 });
  });
});

describe("sanitização de token", () => {
  test("remove token, senha, Bearer e JWT", () => {
    const s = sanitizarTextoLog("falha ?t=abc123 token=xyz Bearer aaa.bbb senha: 1234 eyJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJ4In0.assinatura");
    expect(s).not.toContain("abc123");
    expect(s).not.toContain("xyz");
    expect(s).not.toContain("aaa.bbb");
    expect(s).not.toContain("1234");
    expect(s).not.toContain("eyJhbGciOiJIUzI1NiJ9");
  });
  test("url segura mantém só time/cadastro", () => {
    const u = urlSegura("https://nerddocampo.com.br/confirmar?t=segredo&time=51#access_token=outro");
    expect(u.page_path).toBe("/confirmar?time=51");
    expect(u.page_location).not.toContain("segredo");
    expect(urlSegura("https://nerddocampo.com.br/?cadastro=1").page_path).toBe("/?cadastro=1");
  });
  test("url segura preserva origem utm saneada e referrer só com domínio (v1.133)", () => {
    const u = urlSegura(
      "https://nerddocampo.com.br/conheca?utm_source=instagram&utm_medium=bio&utm_campaign=divulgacao-2027&utm_content=liga&t=segredo",
      "https://www.instagram.com/nerd.do.campo/?igsh=abc123"
    );
    expect(u.page_path).toBe("/conheca?utm_source=instagram&utm_medium=bio&utm_campaign=divulgacao-2027&utm_content=liga");
    expect(u.page_location).not.toContain("segredo");
    expect(u.page_referrer).toBe("https://www.instagram.com/");
  });
  test("url segura descarta utm fora do padrão e referrer inválido (v1.133)", () => {
    const u = urlSegura(
      "https://nerddocampo.com.br/conheca?utm_source=Instagram%20Bio&utm_medium=" + "a".repeat(41) + "&utm_campaign=ok_2027",
      "javascript:alert(1)"
    );
    expect(u.page_path).toBe("/conheca?utm_campaign=ok_2027");
    expect(u.page_referrer).toBe("");
    expect(urlSegura("https://nerddocampo.com.br/conheca").page_referrer).toBe("");
  });
});

describe("i18n paridade", () => {
  test("pt/en/es com as mesmas chaves e sem vazio", () => {
    const idiomas = Object.keys(DICT);
    expect(idiomas.sort()).toEqual(["en", "es", "pt"]);
    const base = Object.keys(DICT.pt).sort();
    expect(base.length).toBeGreaterThan(2000);
    idiomas.forEach(id => {
      expect(Object.keys(DICT[id]).sort()).toEqual(base);
      Object.values(DICT[id]).forEach(v => {
        expect(typeof v).toBe("string");
        expect(v.trim().length).toBeGreaterThan(0);
      });
    });
  });
  test("carregamento sob demanda e fallback PT", async () => {
    expect(traduzirSalvo("geral.carregando")).toBe(PT["geral.carregando"]);
    const en = await carregarIdioma("en");
    expect(en["geral.carregando"]).toBe(EN["geral.carregando"]);
    expect(await carregarIdioma("xx")).toBe(PT);
  });
});

describe("financeiro v1.59 fase 1 (vigência/marco/saldo)", () => {
  const vig=[{ano_inicio:2026,mes_inicio:1,valor:30},{ano_inicio:2026,mes_inicio:12,valor:50}];
  test("reajuste não reescreve passado", () => {
    expect(valorVigenteMensalidade(vig,2026,10,50)).toBe(30);
    expect(valorVigenteMensalidade(vig,2026,12,50)).toBe(50);
    expect(valorVigenteMensalidade([],2026,10,50)).toBe(50);
  });
  test("v1.67: mês antes da primeira vigência usa o valor mais antigo conhecido, não o atual", () => {
    const vig2=[{ano_inicio:2026,mes_inicio:6,valor:30},{ano_inicio:2026,mes_inicio:12,valor:50}];
    expect(valorVigenteMensalidade(vig2,2026,1,50)).toBe(30);
    expect(valorVigenteMensalidade(vig2,2025,12,50)).toBe(30);
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:4},ate:{ano:2026,mes:6},
      vigencias:vig2,valorAtual:50,registros:[]});
    expect(r.deve).toBe(90); // abr+mai+jun a 30, nunca a 50
  });
  test("v1.67: duplicado pré-existente lê o registro mais recente, uma vez só", () => {
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:1},ate:{ano:2026,mes:1},
      vigencias:[{ano_inicio:2026,mes_inicio:1,valor:50}],valorAtual:50,
      registros:[{id_mensalidade:1,ano:2026,mes:1,status:"nao_pago",valor_esperado:50,valor_pago:0},
                 {id_mensalidade:2,ano:2026,mes:1,status:"pago",valor_esperado:50,valor_pago:50}]});
    expect(r.devido).toBe(50); expect(r.pago).toBe(50); expect(r.deve).toBe(0);
  });
  test("crédito abate mês seguinte: pagou 70, deve 30", () => {
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:1},ate:{ano:2026,mes:2},
      vigencias:[{ano_inicio:2026,mes_inicio:1,valor:50}],valorAtual:50,
      registros:[{ano:2026,mes:1,status:"pago",valor_esperado:50,valor_pago:70}]});
    expect(r.deve).toBe(30); expect(r.credito).toBe(0);
  });
  test("parcial antigo quita com pagamento seguinte", () => {
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:1},ate:{ano:2026,mes:2},
      vigencias:[{ano_inicio:2026,mes_inicio:1,valor:50}],valorAtual:50,
      registros:[{ano:2026,mes:1,status:"parcial",valor_esperado:50,valor_pago:20},
                 {ano:2026,mes:2,status:"pago",valor_esperado:50,valor_pago:80}]});
    expect(r.saldo).toBe(0); expect(r.deve).toBe(0);
  });
  test("marco e isento: antes do marco não cobra, isento deve 0", () => {
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:6},ate:{ano:2026,mes:7},
      vigencias:[{ano_inicio:2026,mes_inicio:1,valor:50}],valorAtual:50,
      registros:[{ano:2026,mes:6,status:"isento",valor_esperado:50,valor_pago:0}]});
    expect(r.devido).toBe(50); expect(r.meses).toHaveLength(2);
    expect(mesNumero(2026,12)).toBe(2026*12+12);
  });
  test("composição FIFO: crédito fecha mês antigo, aberto é o recente", () => {
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:1},ate:{ano:2026,mes:3},
      vigencias:[{ano_inicio:2026,mes_inicio:1,valor:50}],valorAtual:50,
      registros:[{ano:2026,mes:1,status:"pago",valor_esperado:50,valor_pago:70}]});
    expect(r.deve).toBe(80);
    expect(r.mesesAbertos.map(m=>[m.mes,m.restante])).toEqual([[2,30],[3,50]]);
  });
  test("quem tem crédito não deve nada no mês seguinte", () => {
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:1},ate:{ano:2026,mes:2},
      vigencias:[{ano_inicio:2026,mes_inicio:1,valor:50}],valorAtual:50,
      registros:[{ano:2026,mes:1,status:"pago",valor_esperado:50,valor_pago:100}]});
    expect(r.deve).toBe(0); expect(r.credito).toBe(0); expect(r.mesesAbertos).toEqual([]);
  });
  test("dívida antiga com vigência: out+nov+dez = 110, não 150", () => {
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:10},ate:{ano:2026,mes:12},
      vigencias:vig,valorAtual:50,registros:[]});
    expect(r.deve).toBe(110);
  });
});

describe("mensalidade individual v1.62 (exceção com vigência)", () => {
  const vigTime=[{ano_inicio:2026,mes_inicio:1,valor:50}];
  test("vazio usa o valor do time; exceção vale do mês dela em diante", () => {
    const vigJog=[{ano_inicio:2026,mes_inicio:3,valor:25}];
    expect(excecaoVigenteJogador(vigJog,2026,2)).toBeUndefined();
    expect(valorVigenteJogador(vigJog,vigTime,2026,2,50)).toBe(50);
    expect(valorVigenteJogador(vigJog,vigTime,2026,3,50)).toBe(25);
    expect(valorVigenteJogador([],vigTime,2026,3,50)).toBe(50);
    expect(valorVigenteJogador(null,vigTime,2026,3,50)).toBe(50);
  });
  test("zero é isento explícito, diferente de vazio", () => {
    const vigJog=[{ano_inicio:2026,mes_inicio:1,valor:0}];
    expect(excecaoVigenteJogador(vigJog,2026,1)).toBe(0);
    expect(valorVigenteJogador(vigJog,vigTime,2026,1,50)).toBe(0);
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:1},ate:{ano:2026,mes:3},
      vigencias:vigTime,vigenciasJogador:vigJog,valorAtual:50,registros:[]});
    expect(r.devido).toBe(0); expect(r.deve).toBe(0); expect(r.mesesAbertos).toEqual([]);
  });
  test("limpar a exceção volta ao valor do time sem retroagir", () => {
    const vigJog=[{ano_inicio:2026,mes_inicio:1,valor:25},{ano_inicio:2026,mes_inicio:3,valor:null}];
    expect(excecaoVigenteJogador(vigJog,2026,2)).toBe(25);
    expect(excecaoVigenteJogador(vigJog,2026,3)).toBeNull();
    expect(valorVigenteJogador(vigJog,vigTime,2026,3,50)).toBe(50);
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:1},ate:{ano:2026,mes:3},
      vigencias:vigTime,vigenciasJogador:vigJog,valorAtual:50,registros:[]});
    expect(r.deve).toBe(100); // 25 + 25 + 50
  });
  test("saldo mistura época do time e exceção; registro lançado manda", () => {
    const vigJog=[{ano_inicio:2026,mes_inicio:2,valor:25}];
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:1},ate:{ano:2026,mes:3},
      vigencias:vigTime,vigenciasJogador:vigJog,valorAtual:50,
      registros:[{ano:2026,mes:1,status:"pago",valor_esperado:50,valor_pago:50}]});
    expect(r.devido).toBe(100); expect(r.deve).toBe(50);
    expect(r.mesesAbertos.map(m=>[m.mes,m.restante])).toEqual([[2,25],[3,25]]);
  });
  test("reajuste do time não muda quem tem exceção; crédito cobre mês individual", () => {
    const vigTime2=[{ano_inicio:2026,mes_inicio:1,valor:50},{ano_inicio:2026,mes_inicio:2,valor:80}];
    const vigJog=[{ano_inicio:2026,mes_inicio:1,valor:25}];
    expect(valorVigenteJogador(vigJog,vigTime2,2026,2,80)).toBe(25);
    const r=saldoJogadorMensalidade({marco:{ano:2026,mes:1},ate:{ano:2026,mes:2},
      vigencias:vigTime2,vigenciasJogador:vigJog,valorAtual:80,
      registros:[{ano:2026,mes:1,status:"pago",valor_esperado:25,valor_pago:50}]});
    expect(r.deve).toBe(0); expect(r.credito).toBe(0);
  });
});

describe("decisões do dono v1.65", () => {
  test("temporada nova nasce com o escudo padrão do time, não o da última", () => {
    const time = { escudo_url: "padrao.png" };
    // mesmo existindo temporada anterior com escudo comemorativo, ela não entra
    expect(escudoNovaTemporada(time)).toBe("padrao.png");
    expect(escudoNovaTemporada(time, "planilha.png")).toBe("planilha.png");
    expect(escudoNovaTemporada({ escudo_url: null })).toBeNull();
    expect(escudoNovaTemporada(null)).toBeNull();
    expect(escudoNovaTemporada(undefined, "")).toBeNull();
  });
  test("solicitação de admin: cancelada é status final, só pendente cancela", () => {
    expect(STATUS_SOLICITACAO_ADMIN).toEqual(["pendente","aprovado","recusado","cancelada"]);
    expect(podeCancelarSolicitacaoAdmin("pendente")).toBe(true);
    expect(podeCancelarSolicitacaoAdmin("aprovado")).toBe(false);
    expect(podeCancelarSolicitacaoAdmin("recusado")).toBe(false);
    expect(podeCancelarSolicitacaoAdmin("cancelada")).toBe(false);
  });
});

describe("dados que mentem v1.68", () => {
  test("placar 3x1: jogador 0 conta marcado; gol contra próprio não entra em cálculo", () => {
    // Placar 3x1: João fez 2, um gol nosso foi feito por jogador deles
    // (jogador 0) e o zagueiro (id 2) tem 1 gol contra só informativo.
    const parts=[{id_jogador:1,gols:2,gols_contra:0},{id_jogador:2,gols:0,gols_contra:1},{id_jogador:0,gols:0,gols_contra:1}];
    const det=[{id_jogador:1,gol_contra:"N"},{id_jogador:1,gol_contra:"N"},{id_jogador:2,gol_contra:"S"},{id_jogador:0,gol_contra:"S"}];
    // detalhado manda (não dobra com o simples): 2 + 1 a favor = 3 marcados;
    // sofrido não é calculado (vem só do placar).
    expect(somaPlacarConferencia(parts,det)).toEqual({marcados:3});
    // simples: gols dos nossos + gol contra a favor do jogador 0;
    // gols_contra do próprio jogador (id 2) fica fora.
    expect(somaPlacarConferencia(parts,[])).toEqual({marcados:3});
    expect(somaPlacarConferencia([],[])).toEqual({marcados:0});
    // só gol contra próprio registrado: nenhum marcado, nenhuma conferência de sofrido
    expect(somaPlacarConferencia([{id_jogador:2,gols:0,gols_contra:2}],[])).toEqual({marcados:0});
    expect(somaPlacarConferencia([],[{id_jogador:2,gol_contra:"S"}])).toEqual({marcados:0});
  });
  test("evento passado aberto está vencido; encerrado/futuro não", () => {
    expect(eventoVencido({status:"aberto",data_evento:"2026-12-01"},"2026-12-15")).toBe(true);
    expect(eventoVencido({status:"encerrado",data_evento:"2026-12-01"},"2026-12-15")).toBe(false);
    expect(eventoVencido({status:"aberto",data_evento:"2026-12-20"},"2026-12-15")).toBe(false);
    expect(eventoVencido({status:"aberto"},"2026-12-15")).toBe(false);
  });
  test("confirmação vence no fim do dia do jogo", () => {
    expect(confirmacaoVencida("2026-12-10T20:00:00", new Date(2026,11,10,23,59))).toBe(false);
    expect(confirmacaoVencida("2026-12-10T20:00:00", new Date(2026,11,11,0,1))).toBe(true);
    expect(confirmacaoVencida(null)).toBe(false);
  });
  test("cabeçalho de exportação de encontros é aceito na importação", () => {
    expect(cabecalhoImportacaoValido(["id","time_a","placar_a","placar_b","time_b"])).toBe(true);
    expect(cabecalhoImportacaoValido(["id_jogador","jogador","camisa","gols"])).toBe(true);
    expect(cabecalhoImportacaoValido(["foo","bar"])).toBe(false);
  });
  test("inteiro de planilha recusa negativo e decimal", () => {
    expect(inteiroPlanilha("")).toBe(0); expect(inteiroPlanilha("3")).toBe(3);
    expect(inteiroPlanilha("-1")).toBeNull(); expect(inteiroPlanilha("1.5")).toBeNull();
    expect(inteiroPlanilha("abc")).toBeNull();
  });
});

describe("hotfix v1.71.1 bateria", () => {
  test("próxima partida ignora jogada hoje (placar lançado) e cancelada", () => {
    const agora = dataParede("2026-12-16T08:00:00");
    const jogadaHoje = { id_partida:1, data:"2026-12-16T14:00:00", gols_marcados:0, gols_sofridos:0, cancelada:"N" };
    const cancelada = { id_partida:2, data:"2026-12-16T18:00:00", gols_marcados:null, cancelada:"S" };
    const proxima = { id_partida:3, data:"2026-12-17T20:00:00", gols_marcados:null, cancelada:"N" };
    expect(proximaPartidaInicio([jogadaHoje,cancelada,proxima], agora)).toBe(proxima);
    // hoje mais tarde sem placar continua sendo a próxima
    const hojeSemPlacar = { id_partida:4, data:"2026-12-16T20:00:00", gols_marcados:null };
    expect(proximaPartidaInicio([jogadaHoje,hojeSemPlacar,proxima], agora)).toBe(hojeSemPlacar);
    // só jogada/passada: nenhuma próxima
    expect(proximaPartidaInicio([jogadaHoje], agora)).toBeNull();
    expect(proximaPartidaInicio([], agora)).toBeNull();
  });
  test("aba GOLS pública em ordem decrescente de data, jogo em ordem interna", () => {
    const gols=[
      {data_partida:"2026-12-01",periodo:1,minuto:10,jogador:"A"},
      {data_partida:"2026-12-15",periodo:2,minuto:30,jogador:"C"},
      {data_partida:"2026-12-15",periodo:1,minuto:5,jogador:"B"},
      {data_partida:"2026-12-10",periodo:1,minuto:20,jogador:"D"},
    ];
    expect(ordenarGolsPublico(gols).map(g=>g.jogador)).toEqual(["B","C","D","A"]);
    expect(gols[0].jogador).toBe("A"); // não muta a lista original
  });
});

describe("segurança crítica v1.72", () => {
  test("zero linhas de permissão = nenhum módulo (fail-closed)", () => {
    const m = resolverPermissoes({ linhas: [], ehDono: false, role: "admin" });
    expect(Object.values(m).every(p => !p.ver && !p.editar)).toBe(true);
  });
  test("dono só com marca explícita; convidado vale a linha exata", () => {
    expect(resolverPermissoes({ linhas: [], ehDono: true, role: "admin" }).caixa)
      .toEqual({ ver: true, editar: true });
    const m = resolverPermissoes({ ehDono: false, role: "admin", linhas: [
      { modulo: "caixa", pode_ver: true, pode_editar: false },
    ]});
    expect(m.caixa).toEqual({ ver: true, editar: false });
    expect(m.jogadores).toEqual({ ver: false, editar: false });
  });
  test("viewer nunca edita, nem dono nem com pode_editar", () => {
    expect(resolverPermissoes({ linhas: [], ehDono: true, role: "viewer" }).caixa)
      .toEqual({ ver: true, editar: false });
    expect(resolverPermissoes({ ehDono: false, role: "viewer", linhas: [
      { modulo: "caixa", pode_ver: true, pode_editar: true },
    ]}).caixa).toEqual({ ver: true, editar: false });
  });
  test("analytics só domínio oficial, rota pública, sem token e deslogado", () => {
    const oficial = "nerddocampo.com.br";
    expect(dominioPermiteAnalytics(oficial)).toBe(true);
    expect(dominioPermiteAnalytics("www.nerddocampo.com.br")).toBe(true);
    expect(dominioPermiteAnalytics("WWW.NERDDOCAMPO.COM.BR.")).toBe(true);
    for (const host of ["nerd-do-campo-dev.vercel.app", "nerd-do-campo-git-x.vercel.app", "localhost", "127.0.0.1", "evilnerddocampo.com.br", "nerddocampo.com.br.evil.com", "", null]) {
      expect(dominioPermiteAnalytics(host)).toBe(false);
      expect(rotaPermiteAnalytics("/conheca", "", host, false)).toBe(false);
    }
    expect(rotaPermiteAnalytics("/", "", oficial, false)).toBe(true);
    expect(rotaPermiteAnalytics("/conheca", "", "www.nerddocampo.com.br", false)).toBe(true);
    expect(rotaPermiteAnalytics("/conheca", "", oficial, true)).toBe(false);
    expect(rotaPermiteAnalytics("/admin", "", oficial, false)).toBe(false);
    expect(rotaPermiteAnalytics("/super", "", oficial, false)).toBe(false);
    expect(rotaPermiteAnalytics("/confirmar", "?t=x", oficial, false)).toBe(false);
    expect(rotaPermiteAnalytics("/craque", "", oficial, false)).toBe(false);
    expect(rotaPermiteAnalytics("/", "#access_token=x&type=recovery", oficial, false)).toBe(false);
  });
});

describe("hotfix bateria v1.74.0", () => {
  test("estatísticas não soma campo + turma do mesmo jogador", () => {
    const stats=[{id_jogador:1,jogador:"A",total_partidas:2,gols_marcados:3,assistencias:1}];
    const turma=[{id_jogador:1,nome:"A",presencas:4,gols:5,assistencias:2}];
    expect(agregarEstatisticas(stats,turma,false)[0].gols_marcados).toBe(3);
    const t=agregarEstatisticas(stats,turma,true);
    expect(t[0].total_partidas).toBe(4); expect(t[0].gols_marcados).toBe(5);
    expect(t[0].assistencias).toBe(2);
  });
  test("aba GOLS mostra modo simples e não dobra partida com detalhe", () => {
    const partidas=[{id_partida:1,data:"2026-12-15",adversario:{nome:"X"}},{id_partida:2,data:"2026-12-16",adversario:{nome:"Y"}}];
    const det=[{id_partida:2,data_partida:"2026-12-16",periodo:1,minuto:10,jogador:"B",gol_contra:"N"}];
    const parts=[
      {id_partida:1,id_jogador:9,gols:3,assistencias:1,gols_contra:1,jogador:{apelido:"A",camisa:9}},
      {id_partida:1,id_jogador:0,gols:1,assistencias:0,gols_contra:0,jogador:null},
      {id_partida:2,id_jogador:8,gols:2,assistencias:0,gols_contra:0,jogador:{apelido:"B"}},
      {id_partida:99,id_jogador:9,gols:5,assistencias:0,gols_contra:0,jogador:{apelido:"A"}},
    ];
    const lista=montarGolsPublico(det,parts,partidas);
    expect(lista).toHaveLength(4); // detalhe B + simples A(3) + GC A + jogador 0
    expect(lista[0].jogador).toBe("B"); // mais recente primeiro
    const simplesA=lista.find(g=>g.simples&&g.jogador==="A"&&g.gol_contra==="N");
    expect(simplesA.qtd).toBe(3); expect(simplesA.assistencias).toBe(1);
    expect(lista.find(g=>g.ehAdversario).qtd).toBe(1);
    expect(lista.some(g=>g.id_partida===99)).toBe(false);
  });
  test("expiração do link = fim do dia do item, texto segue a regra", () => {
    expect(expiracaoLinkConfirmacao("2026-12-15T14:00:00.000Z")).toBe("2026-12-16T03:00:00.000Z");
    expect(expiracaoEfetivaLink("2026-12-31T14:00:00.000Z","2026-12-15T14:00:00.000Z"))
      .toBe("2026-12-16T03:00:00.000Z");
    expect(expiracaoEfetivaLink("2026-12-15T20:00:00.000Z","2026-12-15T14:00:00.000Z"))
      .toBe("2026-12-15T20:00:00.000Z");
    const semData=expiracaoLinkConfirmacao(null,new Date("2026-12-16T12:00:00.000Z"));
    expect(semData).toBe("2026-12-23T12:00:00.000Z");
  });
  test("público na importação é opt-in (v1.75)", () => {
    expect(publicoImportado("SIM")).toBe(true);
    expect(publicoImportado(" sim ")).toBe(true);
    expect(publicoImportado(true)).toBe(true);
    expect(publicoImportado("NAO")).toBe(false);
    expect(publicoImportado("")).toBe(false);
    expect(publicoImportado(null)).toBe(false);
    expect(publicoImportado(undefined)).toBe(false);
    expect(publicoImportado(false)).toBe(false);
  });
});

describe("tela não mente (v1.77)", () => {
  test("CSV neutraliza fórmula e mantém número/texto normal", () => {
    expect(celulaPlanilhaSegura("=2+2")).toBe("'=2+2");
    expect(celulaPlanilhaSegura("+cmd")).toBe("'+cmd");
    expect(celulaPlanilhaSegura("-cmd")).toBe("'-cmd");
    expect(celulaPlanilhaSegura("@cmd")).toBe("'@cmd");
    expect(celulaPlanilhaSegura("\t=cmd")).toBe("'\t=cmd");
    expect(celulaPlanilhaSegura("Time A")).toBe("Time A");
    expect(celulaPlanilhaSegura(-5)).toBe(-5);
    const csv = montarCsv(["Nome", "Valor"], [["=HYPERLINK(1)", 10], ['a"b', "1,5"]]);
    expect(csv).toContain('"\'=HYPERLINK(1)";"10"');
    expect(csv).toContain('"a""b";"1,5"');
  });
  test("tetos da planilha importada", () => {
    expect(erroArquivoPlanilha({ tamanho: 6 * 1024 * 1024 })).toBe("tamanho");
    expect(erroArquivoPlanilha({ linhas: 1001 })).toBe("linhas");
    expect(erroArquivoPlanilha({ colunas: 51 })).toBe("colunas");
    expect(erroArquivoPlanilha({ tamanho: 100, linhas: 1000, colunas: 50 })).toBeNull();
  });
  test("plano de paginação só para lista que truncaria", () => {
    expect(planoPaginacao("time?select=id")).toEqual({ total: null, pagina: 1000 });
    expect(planoPaginacao("cidade?select=id&limit=2000")).toEqual({ total: 2000, pagina: 1000 });
    expect(planoPaginacao("time?select=id&limit=5")).toBeNull();
    expect(planoPaginacao("time?select=id&limit=1000&offset=1000")).toBeNull();
    expect(planoPaginacao("rpc/foo", "POST")).toBeNull();
    expect(planoPaginacao("time?select=id", "PATCH")).toBeNull();
    expect(caminhoPagina("partida?id_temporada=in.(1,2)&order=data.asc", 1000, 1000))
      .toBe("partida?id_temporada=in.(1,2)&order=data.asc,id_partida.asc&limit=1000&offset=1000");
    expect(caminhoPagina("cidade?limit=2000&order=nome.asc", 1000, 1000))
      .toBe("cidade?limit=1000&order=nome.asc,id_cidade.asc&offset=1000");
    expect(caminhoPagina("avaliacao?select=id", 0, 1000)).toBe("avaliacao?select=id&order=id.asc&limit=1000&offset=0");
  });
});

describe("hotfix v1.79.1 bateria", () => {
  test("preço zero segue a moeda do idioma (sem R$ em EN/ES)", () => {
    expect(precoZeroPartes("pt")).toEqual({ simbolo: "R$", separador: ",00" });
    expect(precoZeroPartes("en")).toEqual({ simbolo: "$", separador: ".00" });
    expect(precoZeroPartes("es")).toEqual({ simbolo: "$", separador: ",00" });
    expect(precoZeroPartes(undefined)).toEqual({ simbolo: "R$", separador: ",00" });
  });
});

describe("pontos negociados v1.80", () => {
  test("demo é só a conta pública, sem caixa/espaço", () => {
    expect(ehContaDemo("vemtestar@nerddocampo.com.br")).toBe(true);
    expect(ehContaDemo(" VemTestar@NerdDoCampo.com.br ")).toBe(true);
    expect(ehContaDemo("dono@time.com")).toBe(false);
    expect(ehContaDemo(null)).toBe(false);
  });
  test("conferência só avisa: faltam, excedem, misto, ok, sem placar", () => {
    const p = { id_partida:1, gols_marcados:3, gols_sofridos:1, cancelada:"N" };
    // simples: João 2 + jogador 0 (gol nosso de adversário) 1 = 3, fecha
    expect(conferenciaGolsPartida(p,
      [{id_jogador:2,gols:2},{id_jogador:0,gols_contra:1}], []).status).toBe("ok");
    // só 2 autores pra placar 3: faltam (avisa, não bloqueia)
    const faltam = conferenciaGolsPartida(p, [{id_jogador:2,gols:2}], []);
    expect(faltam).toMatchObject({ status:"faltam", marcados:2, diferenca:-1, divergente:true });
    // autores acima do placar
    expect(conferenciaGolsPartida(p, [{id_jogador:2,gols:4}], []).status).toBe("excedem");
    // detalhe manda; simples residual = modo misto divergente, sem dobrar
    const misto = conferenciaGolsPartida(p,
      [{id_jogador:2,gols:2}],
      [{id_jogador:2,gol_contra:"N"},{id_jogador:3,gol_contra:"N"},{id_jogador:0,gol_contra:"S"}]);
    expect(misto).toMatchObject({ marcados:3, fonte:"detalhado", modoMisto:true, status:"misto" });
    // gol contra do próprio jogador não entra na conta
    expect(conferenciaGolsPartida({id_partida:1,gols_marcados:0,cancelada:"N"},
      [{id_jogador:2,gols:0,gols_contra:1}], []).status).toBe("ok");
    expect(conferenciaGolsPartida({id_partida:1,gols_marcados:null}, [], []).status).toBe("sem_placar");
    expect(conferenciaGolsPartida({id_partida:1,gols_marcados:2,cancelada:"S"}, [], []).status).toBe("cancelada");
  });
  test("relatório lista só divergentes da temporada", () => {
    const partidas = [
      { id_partida:1, gols_marcados:2, cancelada:"N" },
      { id_partida:2, gols_marcados:3, cancelada:"N" },
      { id_partida:3, gols_marcados:null, cancelada:"N" },
      { id_partida:4, gols_marcados:5, cancelada:"S" },
    ];
    const parts = [
      { id_partida:1, id_jogador:2, gols:2 },
      { id_partida:2, id_jogador:2, gols:1 },
    ];
    const rel = relatorioDivergenciasGols(partidas, parts, []);
    expect(rel).toHaveLength(1);
    expect(rel[0].partida.id_partida).toBe(2);
    expect(rel[0].status).toBe("faltam");
  });
  test("conta única: fonte por partida, sem dobrar simples+detalhe", () => {
    const partidas = [
      { id_partida:1, gols_marcados:3, cancelada:"N" }, // detalhado
      { id_partida:2, gols_marcados:2, cancelada:"N" }, // simples
      { id_partida:3, gols_marcados:9, cancelada:"S" }, // fora
      { id_partida:4, gols_marcados:null, cancelada:"N" }, // fora
    ];
    const parts = [
      { id_partida:1, id_jogador:2, gols:5, assistencias:5 }, // residual: ignorado
      { id_partida:1, id_jogador:3, gols:1, assistencias:0 },
      { id_partida:2, id_jogador:2, gols:2, assistencias:1, gols_contra:1 },
      { id_partida:2, id_jogador:0, gols_contra:1 },
      { id_partida:3, id_jogador:2, gols:9 },
    ];
    const det = [
      { id_partida:1, id_jogador:2, gol_contra:"N", id_assistente:3 },
      { id_partida:1, id_jogador:2, gol_contra:"N", id_assistente:null },
      { id_partida:1, id_jogador:3, gol_contra:"S", id_assistente:null },
      { id_partida:1, id_jogador:0, gol_contra:"S", id_assistente:null },
    ];
    const conta = contaUnicaArtilharia(partidas, parts, det);
    // jogador 2: 2 detalhe + 2 simples = 4 (não 5+2); jogador 3: 0 gols, 1 GC, 1 assist
    expect(conta[0]).toEqual({ id_jogador:2, gols:4, assistencias:1, gols_contra:1 });
    expect(conta.find(c=>c.id_jogador===3)).toEqual({ id_jogador:3, gols:0, assistencias:1, gols_contra:1 });
    expect(conta.find(c=>c.id_jogador===0)).toBeUndefined();
  });
});

describe("erro amigavel central (v1.87)", () => {
  test("JSON cru do PostgREST vira categoria, nunca texto cru", () => {
    const cru = JSON.stringify({ code:"23505", message:'duplicate key value violates unique constraint "jogador_pkey"', details:"Key (id)=(1) already exists." });
    expect(chaveErroBanco(cru, 409)).toBe("erro_banco.duplicado");
    const e = criarErroBanco(cru, 409, (k) => k);
    expect(e.message).toBe("erro_banco.duplicado");
    expect(e.message).not.toContain("constraint");
    expect(e.code).toBe("23505");
    expect(e.detalheCru).toContain("23505");
  });
  test("categorias permissao, referencia, dados, limite, servidor, generico", () => {
    expect(chaveErroBanco('{"code":"42501","message":"permission denied"}', 403)).toBe("erro_banco.permissao");
    expect(chaveErroBanco('{"code":"23503"}', 409)).toBe("erro_banco.referencia");
    expect(chaveErroBanco('{"code":"23514"}', 400)).toBe("erro_banco.dados_invalidos");
    expect(chaveErroBanco('{"message":"avaliacao_limite_mensal"}', 400)).toBe("erro_banco.limite");
    expect(chaveErroBanco("boom", 503)).toBe("erro_banco.servidor");
    expect(chaveErroBanco("???", 418)).toBe("erro_banco.generico");
  });
});

describe("v1.89 rotas, jogos, diretorio e erro amigavel", () => {
  test("rota exata: /administrador e desconhecida sao 404, conhecidas ok", () => {
    expect(classificarRota("/")).toBe("app");
    expect(classificarRota("/admin")).toBe("admin");
    expect(classificarRota("/admin/")).toBe("admin");
    expect(classificarRota("/super")).toBe("super");
    expect(classificarRota("/conheca")).toBe("conheca");
    expect(classificarRota("/confirmar")).toBe("confirmar");
    expect(classificarRota("/craque")).toBe("craque");
    expect(classificarRota("/administrador")).toBe("404");
    expect(classificarRota("/superx")).toBe("404");
    expect(classificarRota("/rota-que-nao-existe")).toBe("404");
  });
  test("proximo so futuro sem placar; ultimo so passado com placar", () => {
    const partidas = [
      { id_partida: 1, data: "2026-12-10T20:00:00", gols_marcados: 2, gols_sofridos: 1 },
      { id_partida: 2, data: "2026-12-15T20:00:00", gols_marcados: null }, // passado sem placar
      { id_partida: 3, data: "2026-12-20T20:00:00", gols_marcados: null }, // hoje
      { id_partida: 4, data: "2026-12-28T20:00:00", gols_marcados: 5, gols_sofridos: 0 }, // futuro com placar
      { id_partida: 5, data: "2026-12-27T20:00:00", gols_marcados: null, cancelada: "S" },
    ];
    const { ultima, proxima } = ultimaEProximaPartida(partidas, "2026-12-20");
    expect(ultima.id_partida).toBe(1);
    expect(proxima.id_partida).toBe(3);
    expect(ultimaEProximaPartida([], "2026-12-20")).toEqual({ ultima: null, proxima: null });
  });
  test("diretorio: interno e inativo fora, demo so com toggle, real com Teste no nome fica", () => {
    expect(timeVisivelDiretorio({ nome: "Time Real", status: "Ativo", interno: false }, false)).toBe(true);
    expect(timeVisivelDiretorio({ nome: "Teste FC", status: "Ativo", interno: false }, false)).toBe(true);
    expect(timeVisivelDiretorio({ nome: "TESTE AUDITORIA", status: "Ativo", interno: true }, true)).toBe(false);
    expect(timeVisivelDiretorio({ nome: "Velho FC", status: "Inativo", interno: false }, false)).toBe(false);
    expect(timeVisivelDiretorio({ nome: "[DEMO] Campo 1", status: "Ativo", interno: false }, false)).toBe(false);
    expect(timeVisivelDiretorio({ nome: "[DEMO] Campo 1", status: "Ativo", interno: false }, true)).toBe(true);
  });
  test("erro de auth vira chave amigavel e senha minima e 8", () => {
    expect(chaveErroAuth('{"msg":"Invalid JWT"}', 401)).toBe("erro_auth.link_expirado");
    expect(chaveErroAuth("Password should be at least 8 characters", 422)).toBe("erro_auth.senha_fraca");
    expect(chaveErroAuth("rate limit exceeded", 429)).toBe("erro_auth.muitas_tentativas");
    expect(chaveErroAuth("boom", 500)).toBe("erro_auth.servidor");
    expect(senhaAceitavel("abcd123")).toBe(false);
    expect(senhaAceitavel("12345678")).toBe(false); // v1.90 so numeros nao passa
    expect(senhaAceitavel("abcdefgh")).toBe(false); // so letras nao passa
    expect(senhaAceitavel("abcd1234")).toBe(true);
  });
  test("procurando adversario so futuro sem placar (v1.90)", () => {
    const hoje = "2026-12-20";
    expect(procurandoAdversario({ data: "2026-12-27", gols_marcados: null }, hoje)).toBe(true);
    expect(procurandoAdversario({ data: "2026-12-20", gols_marcados: null }, hoje)).toBe(true);
    expect(procurandoAdversario({ data: "2026-12-13", gols_marcados: 2 }, hoje)).toBe(false); // jogado
    expect(procurandoAdversario({ data: "2026-12-13", gols_marcados: null }, hoje)).toBe(false); // passado
    expect(procurandoAdversario({ data: "2026-12-27", gols_marcados: null, cancelada: "S" }, hoje)).toBe(false);
    expect(procurandoAdversario({ data: "2026-12-27", gols_marcados: null, id_adversario: 9 }, hoje)).toBe(false);
    expect(procurandoAdversario(null, hoje)).toBe(false);
  });
});

describe("v1.91 erro de rede Safari + Super amigavel", () => {
  test("ehErroRede reconhece Chrome, Safari, Firefox e timeout; nao confunde servidor", () => {
    for (const m of ["Failed to fetch", "Load failed", "The network connection was lost.",
      "Network connection lost", "NetworkError when attempting to fetch resource.",
      "The Internet connection appears to be offline.", "AbortError: aborted", "timeout"])
      expect(ehErroRede(new Error(m))).toBe(true);
    expect(ehErroRede("duplicate key value")).toBe(false);
    expect(ehErroRede(null)).toBe(false);
    expect(chaveErroBanco("Load failed", 0)).toBe("erro_banco.servidor");
    expect(chaveErroAuth("The network connection was lost.", 0)).toBe("erro_auth.servidor");
  });
  test("criarErroSuper: PT amigavel preservando detalhe, sem JSON cru", () => {
    const rede = criarErroSuper(new Error("Load failed"), 0);
    expect(rede.message).toContain("Sem conexão com o servidor");
    expect(rede.message).toContain("Detalhe: Load failed");
    expect(rede.detalheCru).toBe("Load failed");
    const cru = JSON.stringify({ code: "23505", message: "duplicate key value violates unique constraint" });
    const dup = criarErroSuper(cru, 409);
    expect(dup.message).toContain("Esse registro já existe");
    expect(dup.message).toContain("duplicate key");
    expect(dup.message).toContain("código 23505");
    expect(dup.message).not.toContain("{");
    expect(dup.status).toBe(409);
  });
});
