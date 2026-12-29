import { SUPABASE_URL, SUPABASE_KEY } from "./supabaseConfig";

import { useState, useEffect } from "react";
import { IdiomaProvider, useIdioma, SeletorIdioma, localeSalvo, manualDoIdioma, traduzirSalvo } from "./i18n";
import { precoZeroPartes, fetchComTimeoutECorpo, criarErroBanco } from "./regras";
const localeNerd = localeSalvo; // idioma DESTA aba (não vaza entre abas)

// ── Supabase (leitura pública: avaliações aprovadas) ──
async function sb(path) {
  // v1.108: teto cobrindo o corpo da resposta.
  let pacote;
  try {
    pacote = await fetchComTimeoutECorpo(`${SUPABASE_URL}/rest/v1/${path}`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
    }, async (res) => ({ ok: res.ok, status: res.status, txt: await res.text() }));
  } catch (e) { throw criarErroBanco(String(e?.message || e), 0, traduzirSalvo); } // v1.92 rede nunca cru
  if (!pacote.ok) throw criarErroBanco(pacote.txt, pacote.status, traduzirSalvo);
  return pacote.txt ? JSON.parse(pacote.txt) : null;
}

// Conta pública de demonstração — divulgada no login, no /conheca e no app público.

// Bloco da conta de demonstração (usado no /conheca e no app público)
function BlocoDemo({ titulo, texto, rodape }) {
  const { t } = useIdioma();
  return (
    <div style={{ border:`1px dashed ${C.gold}`, background:`${C.gold}12`, borderRadius:12, padding:"14px 16px", margin:"18px auto", maxWidth:520, textAlign:"left" }}>
      <div style={{ fontSize:14, fontWeight:800, color:C.gold, marginBottom:5 }}>{titulo}</div>
      <div style={{ fontSize:12.5, color:C.cream, lineHeight:1.5, marginBottom:10 }}>{texto}</div>
      <div style={{ background:C.bg, border:`1px solid ${C.border}`, borderRadius:8, padding:"7px 11px", marginBottom:10 }}>
        <div style={{fontSize:13,color:C.dim,lineHeight:1.5}}>{t("publico.demo_aviso")}</div>
      </div>
      <a href="/admin" style={{ display:"block", background:C.gold, color:"#0B3D2E", borderRadius:7, padding:"10px 8px", fontSize:12.5, fontWeight:700, textAlign:"center", textDecoration:"none" }}>
        {t("publico.demo_abrir")}
      </a>
      {rodape && <div style={{ fontSize:12, color:C.dim, marginTop:8, fontStyle:"italic", lineHeight:1.4 }}>{rodape}</div>}
    </div>
  );
}

const C = {
  bg: "#0B3D2E", surface: "#103D2A", surf2: "#14422E",
  border: "#1F5C3E", borderCampo: "#4A9A6B", gold: "#E8A020", cream: "#F0E8D0",
  dim: "#A8C3B2", win: "#81C784", loss: "#FF9E94", draw: "#E8A020",
};

// Famílias de recursos — no tom casual do Anderson
const SECOES_POR_IDIOMA = {
  pt: [
    {
      titulo: "Antes, durante e depois do jogo",
      itens: [
        ["📅", "Calendário completo de partidas", "Monte a agenda da temporada e ainda procure adversários pelo próprio app, na sua região."],
        ["📋", "Ficha completa da partida", "Registre o esquema tático do jogo, mande o link de confirmação pré-jogo, e depois compartilhe placar, artilheiros e estatísticas. Tudo num lugar só."],
        ["🙋", "Confirmação de presença sem cadastro", "Manda um link no grupo e cada jogador toca no próprio nome: Vou, Talvez ou Não vou. Sem login, sem app pra instalar. Você já sabe quem vem antes de sair de casa."],
        ["📲", "Cards prontos pra mandar no grupo", "Resultado, convocação, escalação sorteada — o sistema gera a imagem com a marca do seu time, prontinha pra jogar no WhatsApp. Seu time com cara de profissional."],
        ["💸", "Gastos jogo a jogo", "Lançou o juiz, o transporte, a água? Cada partida tem seu controle de gastos, que já cai no caixa do time."],
      ],
    },
    {
      titulo: "O dinheiro do time, sem dor de cabeça",
      itens: [
        ["💰", "Módulo financeiro robusto", "Junta as mensalidades, os gastos das partidas e as receitas e despesas da temporada. O controle total do fluxo de caixa, sem planilha paralela."],
        ["🧾", "Mensalidades integradas", "O módulo de mensalidade completo já entra no fluxo de caixa automaticamente. Quem pagou, quem deve, tudo à mão."],
        ["🎟️", "Eventos e venda de cartões", "Aquele churras que precisa só da lista de presença? Tem. Aquele evento pra arrecadar fundos, com venda de cartões controlada por atleta E por convidado? Também tem."],
      ],
    },
    {
      titulo: "Feito pra qualquer time",
      itens: [
        ["🔒", "Seus dados, suas regras", "Está tendo uma temporada de altos e baixos e não quer compartilhar aqui? Deixe os dados privados. A escolha é sua."],
        ["🌐", "A vitrine pública do seu time", "Escudo, uniformes, elenco, artilheiros e resultados numa página que qualquer torcedor acessa. Seu time no mapa, com a cara que ele merece."],
        ["🔁", "É turma fechada? Tem também", "Times internos, rodízio, controle por total — o sistema entende quem joga entre amigos toda semana."],
        ["🎲", "Sorteio de times que acaba com a treta", "Cansou de ouvir que você montou o time pra ganhar? Deixe o sistema sortear, equilibrando posição e nível dos jogadores. Foi o sistema, não você. 😎"],
        ["👥", "Vários times, um login só", "Quer controlar mais de um time com o mesmo acesso? Sem problemas. Troque de time num clique."],
        ["👤", "Ficha cadastral completa dos jogadores", "Apelidos, contatos, aniversários — acompanhe tudo do elenco, e nunca mais esqueça o niver de ninguém."],
      ],
    },
    {
      titulo: "Pensado pra facilitar a sua vida",
      itens: [
        ["🔑", "Controle de acesso por usuário", "Você pode ser o nerd das estatísticas, e deixar outra pessoa cuidar da parte chata das finanças. Cada um vê só o que precisa."],
        ["📊", "Importe e exporte por planilha", "Já tem tudo no Excel? Importe de uma vez. Quer levar os dados pra fora? Exporte. Os cadastros ficam fáceis."],
        ["✅", "Barra de progresso do setup", "O sistema te mostra o quanto já está pronto pra usar, passo a passo, pra você não se perder no começo."],
        ["📖", "Manual e dicas dentro do app", "Um espaço só de ajuda, com o manual do usuário e dicas — sem precisar procurar em lugar nenhum."],
        ["🧩", "Sistema dinâmico", "Tudo funciona a partir dos cadastros que você mesmo faz nos dados do time. Quanto mais você preenche, mais o sistema trabalha por você."],
        ["📱", "Vira app no seu celular", "Não precisa baixar nada da loja: adicione à tela de início e o Nerd do Campo abre como um app, em tela cheia. Leve, rápido e sempre à mão."],
      ],
    },
  ],
  en: [
    {
      titulo: "Before, during, and after the match",
      itens: [
        ["📅", "Full match calendar", "Build your season's schedule and even find opponents right in the app, in your area."],
        ["📋", "Full match sheet", "Set the lineup, send the pre-match confirmation link, then share the score, top scorers, and stats. All in one place."],
        ["🙋", "No-signup attendance confirmation", "Send a link in the group chat and each player taps their own name: Going, Maybe, or Not going. No login, no app to install. You know who's coming before you leave home."],
        ["📲", "Ready-to-share cards for the group chat", "Results, call-ups, drawn lineups — the system generates the image with your team's branding, ready to post on WhatsApp. Your team looking pro."],
        ["💸", "Match-by-match expenses", "Paid the ref, the ride, the water? Every match has its own expense tracker, feeding straight into the team's cash box."],
      ],
    },
    {
      titulo: "The team's money, without the headache",
      itens: [
        ["💰", "Solid finance module", "Combines dues, match expenses, and the season's income and spending. Full cash-flow control, no side spreadsheet."],
        ["🧾", "Integrated dues", "The full dues module feeds the cash flow automatically. Who paid, who owes — all at hand."],
        ["🎟️", "Events and ticket sales", "Just need an attendance list for the cookout? Got it. Need a fundraiser with ticket sales tracked per player AND per guest? Also got it."],
      ],
    },
    {
      titulo: "Built for any team",
      itens: [
        ["🔒", "Your data, your rules", "Having an up-and-down season and don't want to share it here? Keep the data private. Your call."],
        ["🌐", "Your team's public showcase", "Crest, kits, roster, top scorers, and results on a page any fan can visit. Your team on the map, looking the way it deserves."],
        ["🔁", "Closed group? Covered too", "Internal teams, rotation, overall standings — the system gets how friends who play together every week actually work."],
        ["🎲", "Team draws that end the arguments", "Tired of hearing you stacked the teams to win? Let the system draw them, balancing position and skill level. It was the system, not you. 😎"],
        ["👥", "Several teams, one login", "Need to manage more than one team with the same account? No problem. Switch teams in one click."],
        ["👤", "Full player records", "Nicknames, contacts, birthdays — track the whole roster, and never miss anyone's birthday again."],
      ],
    },
    {
      titulo: "Built to make your life easier",
      itens: [
        ["🔑", "Per-user access control", "You can be the stats nerd and let someone else handle the boring finance stuff. Everyone sees only what they need."],
        ["📊", "Import and export via spreadsheet", "Already have everything in Excel? Import it all at once. Want to take your data elsewhere? Export it. Setup made easy."],
        ["✅", "Setup progress bar", "The system shows you how ready it is to use, step by step, so you don't get lost at the start."],
        ["📖", "Manual and tips built in", "A dedicated help space, with the user manual and tips — no need to look anywhere else."],
        ["🧩", "A system that grows with you", "Everything runs off the records you fill in for your team's data. The more you fill in, the more the system works for you."],
        ["📱", "Becomes an app on your phone", "No app store download needed: add it to your home screen and Nerd do Campo opens full-screen, like an app. Light, fast, and always at hand."],
      ],
    },
  ],
  es: [
    {
      titulo: "Antes, durante y después del partido",
      itens: [
        ["📅", "Calendario completo de partidos", "Armá la agenda de la temporada y hasta buscá rivales desde la misma app, en tu zona."],
        ["📋", "Ficha completa del partido", "Definí el esquema táctico, mandá el link de confirmación antes del partido, y después compartí el resultado, los goleadores y las estadísticas. Todo en un solo lugar."],
        ["🙋", "Confirmación de asistencia sin registro", "Mandá un link al grupo y cada jugador toca su propio nombre: Voy, Tal vez o No voy. Sin login, sin instalar nada. Ya sabés quién viene antes de salir de casa."],
        ["📲", "Tarjetas listas para el grupo", "Resultado, convocatoria, equipos sorteados — el sistema genera la imagen con la marca de tu equipo, lista para postear en WhatsApp. Tu equipo con cara de profesional."],
        ["💸", "Gastos partido por partido", "¿Pagaste el árbitro, el traslado, el agua? Cada partido tiene su propio control de gastos, que ya se suma a la caja del equipo."],
      ],
    },
    {
      titulo: "La plata del equipo, sin dolores de cabeza",
      itens: [
        ["💰", "Módulo financiero completo", "Junta las cuotas, los gastos de los partidos y los ingresos y egresos de la temporada. Control total del flujo de caja, sin planilla aparte."],
        ["🧾", "Cuotas integradas", "El módulo de cuotas completo ya se suma al flujo de caja automáticamente. Quién pagó, quién debe, todo a mano."],
        ["🎟️", "Eventos y venta de rifas", "¿Ese asado que solo necesita lista de presentes? Está. ¿Ese evento para recaudar fondos, con venta controlada por jugador Y por invitado? También está."],
      ],
    },
    {
      titulo: "Hecho para cualquier equipo",
      itens: [
        ["🔒", "Tus datos, tus reglas", "¿Estás en una temporada de altibajos y no querés compartirla acá? Dejá los datos privados. La decisión es tuya."],
        ["🌐", "La vidriera pública de tu equipo", "Escudo, camisetas, plantel, goleadores y resultados en una página que cualquier hincha puede ver. Tu equipo en el mapa, con la cara que se merece."],
        ["🔁", "¿Grupo cerrado? También lo tenemos", "Equipos internos, rotación, control por total — el sistema entiende a los que juegan entre amigos todas las semanas."],
        ["🎲", "Sorteo de equipos que termina con la polémica", "¿Cansado de que digan que armaste el equipo para ganar? Dejá que el sistema sortee, equilibrando posición y nivel de los jugadores. Fue el sistema, no vos. 😎"],
        ["👥", "Varios equipos, un solo login", "¿Necesitás manejar más de un equipo con el mismo acceso? Sin problema. Cambiá de equipo con un clic."],
        ["👤", "Ficha completa de los jugadores", "Apodos, contactos, cumpleaños — seguí todo el plantel, y no te olvides más del cumple de nadie."],
      ],
    },
    {
      titulo: "Pensado para facilitarte la vida",
      itens: [
        ["🔑", "Control de acceso por usuario", "Podés ser el nerd de las estadísticas y dejar que otra persona se encargue de la parte aburrida de las finanzas. Cada uno ve solo lo que necesita."],
        ["📊", "Importá y exportá por planilla", "¿Ya tenés todo en Excel? Importalo de una. ¿Querés llevarte los datos? Exportalos. Los registros se hacen fáciles."],
        ["✅", "Barra de progreso de la configuración", "El sistema te muestra cuánto falta para estar listo, paso a paso, para que no te pierdas al principio."],
        ["📖", "Manual y consejos dentro de la app", "Un espacio de ayuda con el manual del usuario y consejos — sin tener que buscar en ningún otro lado."],
        ["🧩", "Sistema dinámico", "Todo funciona a partir de los datos que vos mismo cargás del equipo. Cuanto más completás, más trabaja el sistema para vos."],
        ["📱", "Se convierte en app en tu celular", "No hace falta descargar nada de ninguna tienda: agregalo a la pantalla de inicio y Nerd do Campo se abre como una app, a pantalla completa. Liviano, rápido y siempre a mano."],
      ],
    },
  ],
};

// Perguntas que todo gestor faz antes de começar
const FAQ_POR_IDIOMA = {
  pt: [
    ["É de graça mesmo?", "É. O Nerd do Campo é gratuito pra usar. Sem mensalidade escondida, sem pegadinha — é só cadastrar o time e começar."],
    ["Preciso instalar algum aplicativo?", "Não. Funciona direto no navegador do celular ou do computador. Se quiser, dá pra adicionar à tela de início e usar como um app, mas é opcional."],
    ["Meus dados ficam seguros?", "Ficam. Cada time só enxerga os próprios dados, e você decide o que é público e o que é privado — inclusive temporada por temporada. Tudo salvo na nuvem, acessível de qualquer aparelho."],
    ["Serve pra turma fechada (a pelada dos amigos)?", "Serve! O sistema se adapta: times internos, rodízio, sorteio equilibrado e controle por total. Não precisa ter adversário de fora pra usar."],
  ],
  en: [
    ["Is it really free?", "It is. Nerd do Campo is free to use. No hidden fees, no catch — just sign up your team and get started."],
    ["Do I need to install an app?", "No. It runs right in your phone's or computer's browser. If you want, you can add it to your home screen and use it like an app, but that's optional."],
    ["Is my data safe?", "Yes. Each team only sees its own data, and you decide what's public and what's private — even season by season. Everything's saved in the cloud, accessible from any device."],
    ["Does it work for a closed pickup group (just friends playing)?", "It does! The system adapts: internal teams, rotation, balanced draws, and overall standings. You don't need an outside opponent to use it."],
  ],
  es: [
    ["¿Es gratis de verdad?", "Sí. Nerd do Campo es gratis para usar. Sin cuota escondida, sin trampa — solo tenés que registrar tu equipo y empezar."],
    ["¿Necesito instalar alguna aplicación?", "No. Funciona directo desde el navegador del celular o de la computadora. Si querés, podés agregarlo a la pantalla de inicio y usarlo como una app, pero es opcional."],
    ["¿Mis datos están seguros?", "Sí. Cada equipo ve solo sus propios datos, y vos decidís qué es público y qué es privado — hasta temporada por temporada. Todo guardado en la nube, accesible desde cualquier dispositivo."],
    ["¿Sirve para un grupo cerrado (la pelada de los amigos)?", "¡Sirve! El sistema se adapta: equipos internos, rotación, sorteo equilibrado y control por total. No hace falta tener rival de afuera para usarlo."],
  ],
};

// Depoimentos reais — avaliações aprovadas (só aparece com 3+, mesma regra do site)
function BlocoDepoimentos() {
  const { t } = useIdioma();
  const [lista, setLista] = useState(null);
  const [erroAval, setErroAval] = useState(false);
  const [verTodas, setVerTodas] = useState(false);
  const carregarAval = () => {
    setErroAval(false);
    sb(`avaliacao_publica?select=id,nota,texto,publicar_identidade,nome_exibicao,nome_time,escudo_url,criado_em&order=criado_em.desc,id.desc`)
      .then(setLista).catch(() => { setLista([]); setErroAval(true); });
  };
  useEffect(carregarAval, []);
  if (erroAval && (!lista || lista.length < 3)) return (
    <div role="alert" style={{ marginBottom:40, textAlign:"center", color:C.dim, fontSize:13 }}>
      {t("aval.erro_carregar")}{" "}
      <button onClick={carregarAval} style={{ background:"none", border:"none", color:C.gold, fontFamily:"inherit", fontWeight:800, cursor:"pointer", textDecoration:"underline" }}>{t("shell.tentar_de_novo")}</button>
    </div>
  );
  if (!lista || lista.length < 3) return null;

  // v1.128 (Md2): numero p/ estrela/aria, texto localizado p/ exibir
  // (toFixed mostrava "4.5" em pt/es).
  const mediaNum = lista.reduce((s, a) => s + a.nota, 0) / lista.length;
  const media = new Intl.NumberFormat(localeNerd(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(mediaNum);
  const mostrar = verTodas ? lista.slice(0, 30) : lista.slice(0, 3);
  const estrelas = (n) => "★".repeat(n) + "☆".repeat(5 - n);
  const tempoRel = (iso) => {
    const dias = Math.floor((new Date() - new Date(iso)) / 86400000);
    if (dias <= 0) return t("aval.hoje");
    if (dias === 1) return t("aval.ha_1_dia");
    if (dias < 30) return t("aval.ha_dias", { n: dias });
    return new Date(iso).toLocaleDateString(localeNerd(), { month: "short", year: "numeric" });
  };

  return (
    <div style={{ marginBottom:40 }}>
      <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:800, marginBottom:18, borderBottom:`1px solid ${C.border}`, paddingBottom:10 }}>{t("aval.titulo")}</div>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:16, marginBottom:20 }}>
        <div style={{ fontSize:52, fontWeight:900, color:C.gold, lineHeight:1 }}>{media}</div>
        <div>
          <div role="img" aria-label={t("avaliar.nota_aria", { n: Math.round(mediaNum) })} style={{ fontSize:24, color:C.gold, letterSpacing:2 }}>{estrelas(Math.min(5, Math.max(0, Math.round(mediaNum))))}</div>
          <div style={{ fontSize:14, color:C.dim, marginTop:3 }}>{lista.length} {t("aval.count_gestores")}</div>
        </div>
      </div>
      {mostrar.map(av => {
        const escudo = av.escudo_url;
        return (
          <div key={av.id} style={{ background:C.bg, border:`1px solid ${C.border}`, borderRadius:12, padding:"16px 18px", marginBottom:12 }}>
            <div role="img" aria-label={t("avaliar.nota_aria", { n: av.nota })} style={{ fontSize:16, color:C.gold, letterSpacing:1, marginBottom:9 }}>{estrelas(av.nota)}</div>
            <div style={{ fontSize:14, color:C.cream, lineHeight:1.55, marginBottom:12 }}>"{av.texto}"</div>
            <div style={{ display:"flex", alignItems:"center", gap:11 }}>
              {av.publicar_identidade && escudo
                ? <img loading="lazy" decoding="async" src={escudo} alt="" style={{ width:40, height:40, borderRadius:"50%", objectFit:"cover", border:`2px solid ${C.gold}`, flexShrink:0 }} onError={e=>{e.currentTarget.style.display="none";}}/>
                : <div style={{ width:40, height:40, borderRadius:"50%", background:C.surf2, border:`2px solid ${C.dim}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, fontWeight:900, color:C.cream, flexShrink:0 }}>{av.publicar_identidade ? (av.nome_time?.[0]||"?").toUpperCase() : "?"}</div>}
              <div style={{ flex:1 }}>
                <div style={{ fontSize:14, fontWeight:800, color:C.cream }}>{av.publicar_identidade ? (av.nome_exibicao || t("aval.gestor")) : t("aval.gestor_amador")}</div>
                <div style={{ fontSize:13, color:C.dim }}>{av.publicar_identidade ? (av.nome_time || "") : t("aval.identidade_oculta")}</div>
              </div>
              <div style={{ fontSize:13, color:C.dim, whiteSpace:"nowrap" }}>{tempoRel(av.criado_em)}</div>
            </div>
          </div>
        );
      })}
      {lista.length > 3 && !verTodas && (
        <div style={{ textAlign:"center", marginTop:8 }}>
          <button onClick={() => setVerTodas(true)}
            style={{ background:"none", border:`1px solid ${C.gold}`, color:C.gold, borderRadius:10, fontFamily:"inherit", fontWeight:800, fontSize:14, padding:"11px 26px", cursor:"pointer" }}>
            {t("aval.ver_todas")} {lista.length} {t("aval.count")}
          </button>
        </div>
      )}
    </div>
  );
}

export default function Conheca() {
  return (
    <IdiomaProvider>
      <ConhecaConteudo/>
    </IdiomaProvider>
  );
}

function ConhecaConteudo() {
  const { t, idioma } = useIdioma();
  const precoZero = precoZeroPartes(idioma);

  const BtnQuero = ({ grande }) => (
    <a href="/?cadastro=1"
      style={{ background:C.gold, border:"none", borderRadius:10, color:"#0B3D2E", fontFamily:"inherit", fontWeight:800,
        fontSize: grande?16:14, padding: grande?"15px 38px":"12px 28px", cursor:"pointer", textTransform:"uppercase",
        letterSpacing:"0.06em", boxShadow:`0 6px 20px ${C.gold}44`, textDecoration:"none", display:"inline-block" }}>
      {t("conheca.cta.criar")}
    </a>
  );

  return (
    <div style={{ minHeight:"100dvh", background:C.bg, color:C.cream, fontFamily:"-apple-system, Segoe UI, Roboto, sans-serif" }}>
      <style>{`
        /* ── v1.47.1 mobile opção A: sem rolagem lateral, toque ≥44px, tabelas → cards ── */
        html, body { overflow-x:clip; max-width:100vw; }
        @media(max-width:768px){
          button{min-height:44px;}
          input:not([type=checkbox]):not([type=radio]), select, textarea{min-height:44px; max-width:100%; box-sizing:border-box;}
          input[type=checkbox], input[type=radio]{width:22px; height:22px; flex-shrink:0;}
          img{max-width:100%;}
          .tabela-cards{display:block; width:100%;}
          .tabela-cards caption{display:block;}
          .tabela-cards thead{display:none;}
          .tabela-cards tbody{display:block; padding:10px;}
          .tabela-cards tr{display:block; background:${C.surface} !important; border:1px solid ${C.border};
            border-radius:12px; padding:10px 14px; margin-bottom:10px;}
          .tabela-cards tr:last-child{margin-bottom:0;}
          .tabela-cards td{display:flex !important; align-items:center; justify-content:space-between;
            gap:12px; padding:6px 0 !important; border:none !important; text-align:right;
            white-space:normal !important; max-width:none !important; overflow-wrap:anywhere;}
          .tabela-cards td::before{content:attr(data-label); font-size:12px; color:${C.dim};
            text-transform:uppercase; letter-spacing:0.06em; font-weight:700; text-align:left; flex-shrink:0;}
          .tabela-cards td:not([data-label])::before, .tabela-cards td[data-label=""]::before{content:none;}
          .tabela-cards td.td-titulo{font-size:16px; justify-content:flex-start;}
          .tabela-cards td.td-titulo::before{content:none;}
          .tabela-cards td.td-acoes{justify-content:flex-start; gap:8px; padding-top:10px !important; flex-wrap:wrap;}
          .tabela-cards td.td-acoes::before{content:none;}
          .tabela-cards td.td-acoes button{flex:1 1 auto; min-height:48px;}
          .tabela-cards td.td-vazio{justify-content:center; text-align:center;}
          .tabela-cards td.col-ocultar-mobile{display:none !important;}
        }
        @media(max-width:560px){
          .form-grid-2, .form-grid-3, .form-grid-auto{grid-template-columns:1fr !important;}
        }
        /* v1.79: botao fixo de cadastro so no celular */
        .conheca-sticky{display:none;}
        @media(max-width:768px){
          .conheca-sticky{display:block; position:fixed; left:0; right:0; bottom:0; z-index:50;
            background:rgba(9,31,21,.96); border-top:1px solid ${C.border};
            padding:12px 20px calc(12px + env(safe-area-inset-bottom));}
          .conheca-main{padding-bottom:110px !important;}
        }
      `}</style>
      <main id="conteudo" className="conheca-main" style={{ maxWidth:880, margin:"0 auto", padding:"32px 20px 60px" }}>

        {/* topo */}
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:24 }}>
          <a href="/" style={{ color:C.dim, fontSize:13, textDecoration:"none" }}>{t("nav.voltar_inicio")}</a>
          <SeletorIdioma C={C}/>
        </div>

        {/* v1.79 opcao A: dor primeiro, demo clicavel no topo, gratis explicado */}
        <div style={{ textAlign:"center", marginBottom:36 }}>
          <img src="/logo.webp" alt="Nerd do Campo" style={{ width:84, height:84, borderRadius:"50%", objectFit:"cover", margin:"0 auto 18px", display:"block" }}/>
          <h1 style={{ fontSize:30, fontWeight:800, color:C.cream, margin:"0 0 10px", lineHeight:1.25 }}>
            {t("conheca.titulo")}<span style={{ color:C.gold }}>{t("conheca.titulo_destaque")}</span>.
          </h1>
          <div style={{ fontSize:15, color:C.dim, maxWidth:560, margin:"0 auto", lineHeight:1.6 }}>
            {t("conheca.subtitulo")}
          </div>
          <div style={{ marginTop:24, display:"flex", flexDirection:"column", alignItems:"center", gap:12 }}>
            <BtnQuero grande />
            <a href="/admin" style={{ border:`1px dashed ${C.gold}`, background:`${C.gold}12`, color:C.gold, borderRadius:10, padding:"13px 28px", fontSize:14, fontWeight:700, textAlign:"center", textDecoration:"none", display:"inline-block" }}>
              {t("conheca.demo.ver")}
            </a>
          </div>
          <div style={{ fontSize:13, color:C.dim, maxWidth:480, margin:"16px auto 0", lineHeight:1.55 }}>
            <strong style={{ color:C.cream }}>{t("conheca.gratis.negrito")}</strong>{t("conheca.gratis.texto")}
          </div>
        </div>

        {/* v1.79: provas visuais com telas reais do sistema */}
        <div style={{ marginBottom:40 }}>
          <div style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:800, marginBottom:18, borderBottom:`1px solid ${C.border}`, paddingBottom:10 }}>{t("conheca.prova.titulo")}</div>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(240px, 1fr))", gap:16 }}>
            {[
              ["/recurso-financeiro.webp", t("conheca.prova1.titulo"), t("conheca.prova1.legenda")],
              ["/recurso-presenca.webp", t("conheca.prova2.titulo"), t("conheca.prova2.legenda")],
              ["/recurso-estatisticas.webp", t("conheca.prova3.titulo"), t("conheca.prova3.legenda")],
            ].map(([img, tit, leg]) => (
              <figure key={tit} style={{ margin:0, background:C.surface, border:`1px solid ${C.border}`, borderRadius:12, overflow:"hidden" }}>
                <img src={img} alt={tit} loading="lazy" decoding="async" style={{ width:"100%", height:180, objectFit:"cover", objectPosition:"top", display:"block" }}/>
                <figcaption style={{ padding:"14px 16px" }}>
                  <div style={{ fontSize:15, fontWeight:800, color:C.gold, marginBottom:5 }}>{tit}</div>
                  <div style={{ fontSize:13, color:C.dim, lineHeight:1.55 }}>{leg}</div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>

        {/* aviso: a lista é grande, mas ninguém precisa usar tudo de uma vez */}
        <div style={{ background:`linear-gradient(135deg, ${C.surf2}, ${C.surface})`, border:`1px solid ${C.gold}`, borderRadius:12, padding:"16px 18px", margin:"0 0 36px", display:"flex", gap:12, alignItems:"flex-start" }}>
          <span style={{ fontSize:26, flexShrink:0 }} aria-hidden="true">🧩</span>
          <div>
            <div style={{ fontSize:14, fontWeight:800, color:C.gold, marginBottom:3 }}>{t("conheca.aviso.titulo")}</div>
            <div style={{ fontSize:13, color:C.cream, lineHeight:1.5 }}>{t("conheca.aviso.texto")}</div>
          </div>
        </div>

        {/* seções de recursos */}
        {SECOES_POR_IDIOMA[idioma].map(sec => (
          <div key={sec.titulo} style={{ marginBottom:40 }}>
            <h2 style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:800, margin:"0 0 18px", borderBottom:`1px solid ${C.border}`, paddingBottom:10 }}>{sec.titulo}</h2>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(240px, 1fr))", gap:16 }}>
              {sec.itens.map(([ic, tit, desc]) => (
                <div key={tit} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:12, padding:"18px 18px" }}>
                  <div style={{ fontSize:28, marginBottom:10 }}>{ic}</div>
                  <h3 style={{ fontSize:15, fontWeight:800, color:C.gold, margin:"0 0 7px" }}>{tit}</h3>
                  <div style={{ fontSize:13, color:C.dim, lineHeight:1.55 }}>{desc}</div>
                </div>
              ))}
            </div>
          </div>
        ))}

        {/* depoimentos reais (só aparece com 3+ avaliações aprovadas) */}
        <BlocoDepoimentos/>

        {/* destaque do preço */}
        <div style={{ background:`linear-gradient(135deg, ${C.surf2}, ${C.surface})`, border:`2px solid ${C.gold}`, borderRadius:18, padding:"40px 28px", textAlign:"center", margin:"48px 0" }}>
          <div style={{ fontSize:15, color:C.dim, textTransform:"uppercase", letterSpacing:"0.12em", fontWeight:700, marginBottom:14 }}>{t("conheca.preco.pergunta")}</div>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:6, marginBottom:10, flexWrap:"wrap" }}>
            <span style={{ fontSize:44, fontWeight:900, color:C.cream }}>{precoZero.simbolo}</span>
            <span style={{ fontSize:58, lineHeight:1 }} role="img" aria-label={t("login.zero")}>⚽</span>
            <span style={{ fontSize:44, fontWeight:900, color:C.cream }}>{precoZero.separador}</span>
          </div>
          <div style={{ fontSize:20, fontWeight:800, color:C.gold, marginBottom:8 }}>{t("conheca.preco.zero_reais")}</div>
          <div style={{ fontSize:14, color:C.dim, maxWidth:440, margin:"0 auto", lineHeight:1.6 }}>
            {t("conheca.preco.legenda")}
          </div>
          <div style={{ background:"rgba(232,160,32,.1)", border:`1px dashed ${C.gold}`, borderRadius:10, padding:"13px 15px", marginTop:20, textAlign:"left", display:"flex", gap:10, alignItems:"flex-start" }}>
            <span style={{ fontSize:20, flexShrink:0 }} aria-hidden="true">🧩</span>
            <div>
              <div style={{ fontSize:13, fontWeight:800, color:C.gold, marginBottom:2 }}>{t("conheca.selo.titulo")}</div>
              <div style={{ fontSize:12.5, color:C.cream, lineHeight:1.5 }}>{t("conheca.selo.texto")}</div>
            </div>
          </div>
        </div>

        {/* Manual do usuário — disponível para quem quer se aprofundar antes */}
        <div style={{ textAlign:"center", marginBottom:40 }}>
          <a href={manualDoIdioma(idioma)} target="_blank" rel="noopener noreferrer"
            style={{ display:"inline-flex", alignItems:"center", gap:10, background:C.surface, border:`1px solid ${C.border}`, borderRadius:12, padding:"16px 24px", color:C.cream, textDecoration:"none", fontSize:14, fontWeight:700 }}>
            <span style={{ fontSize:24 }}>📖</span>
            <span style={{ textAlign:"left" }}>
              <span style={{ display:"block", color:C.gold }}>{t("conheca.manual.titulo")}</span>
              <span style={{ display:"block", fontSize:13, color:C.dim, fontWeight:400 }}>{t("conheca.manual.sub")} · {t("ajuda.manual_idioma")}</span>
            </span>
          </a>
        </div>

        {/* FAQ — dúvidas que travam a decisão */}
        <div style={{ marginBottom:44 }}>
          <h2 style={{ fontSize:13, color:C.gold, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:800, margin:"0 0 18px", borderBottom:`1px solid ${C.border}`, paddingBottom:10 }}>{t("conheca.faq.titulo")}</h2>
          {FAQ_POR_IDIOMA[idioma].map(([q, a]) => (
            <div key={q} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:12, padding:"16px 18px", marginBottom:12 }}>
              <h3 style={{ fontSize:15, fontWeight:800, color:C.cream, margin:"0 0 6px" }}>{q}</h3>
              <div style={{ fontSize:14, color:C.dim, lineHeight:1.6 }}>{a}</div>
            </div>
          ))}
        </div>

        {/* CTA final */}
        <div style={{ textAlign:"center", padding:"20px 0 10px" }}>
          <h2 style={{ fontSize:18, fontWeight:800, color:C.cream, margin:"0 0 8px" }}>{t("conheca.cta.titulo")}</h2>
          <div style={{ fontSize:14, color:C.dim, marginBottom:22 }}>{t("conheca.cta.sub")}</div>
          <BtnQuero grande />
        </div>

        {/* Conta de demonstração */}
        <BlocoDemo
          titulo={t("conheca.demo.titulo")}
          texto={<>{t("conheca.demo.texto_antes")}<strong>{t("home.demo.texto_negrito")}</strong>{t("conheca.demo.texto_depois")}</>}
          rodape={t("conheca.demo.rodape")}
        />

        {/* contato */}
        <div style={{ textAlign:"center", marginTop:44, paddingTop:24, borderTop:`1px solid ${C.border}`, fontSize:13, color:C.dim }}>
          {t("home.footer.duvidas")}{" "}
          <a href="mailto:nerddocampo10@gmail.com" style={{ color:C.gold, textDecoration:"none", fontWeight:700 }}>nerddocampo10@gmail.com</a>{" "}{t("home.footer.ou_whatsapp")}{" "}<a href="https://wa.me/5551994418950" target="_blank" rel="noopener noreferrer" style={{ color:"#81C784", textDecoration:"none", fontWeight:700 }}>(51) 99441-8950</a>
        </div>

      </main>
      {/* v1.79: cadastro sempre a um toque no celular */}
      <div className="conheca-sticky">
        <a href="/?cadastro=1" style={{ display:"block", background:C.gold, color:"#0B3D2E", fontWeight:800, textAlign:"center", borderRadius:12, padding:"15px 12px", textDecoration:"none", textTransform:"uppercase", letterSpacing:"0.04em", fontSize:14 }}>
          {t("conheca.cta.criar")}
        </a>
      </div>
    </div>
  );
}
