// Constantes do menu separadas das páginas (v1.71): o Admin carrega
// as páginas sob demanda (React.lazy) sem baixar acompanhar.jsx inteiro
// só para montar a barra lateral.
export const MENU_BASE = [
  { id:"inicio",      label:"Início",      icon:"🏠", grupo:"",            hint:"O vestiário do seu time. Comece por aqui." },
  { id:"time",        label:"Meu Time",    icon:"⚙️", grupo:"Configurar",  hint:"Escudo, cores, regras do jogo. A identidade do time mora aqui." },
  { id:"temporadas",  label:"Temporadas",  icon:"📆", grupo:"Configurar",  hint:"Cada ano, uma história. Organize as campanhas do time." },
  { id:"campos",      label:"Campos",      icon:"🏟️", grupo:"Cadastros",   hint:"Onde a bola vai rolar. Cadastre os campos e nunca mais responda 'é aonde mesmo?'." },
  { id:"posicoes",    label:"Posições",    icon:"🎯", grupo:"Cadastros",   hint:"Quem é zaga, quem é ataque. Monte o time dos seus sonhos." },
  { id:"adversarios", label:"Adversários", icon:"⚔️", grupo:"Cadastros",   hint:"Conheça quem vem aí. Todo rival tem seu cadastro." },
  { id:"jogadores",   label:"Jogadores",   icon:"👕", grupo:"Cadastros",   hint:"Os craques (e os pernas de pau também). Seu elenco completo." },
  { id:"premiacao",   label:"Premiação",   icon:"🏆", grupo:"Cadastros",   hint:"A Lenda do Ano e os craques de cada categoria. Você define o peso de cada uma." },
  { id:"partidas",    label:"Partidas",    icon:"📅", grupo:"Jogos",       hint:"Aqui o jogo acontece. Escale, marque o placar, registre os gols." },
  { id:"tiposmov",    label:"Tipos de Movimentação", icon:"🏷️", grupo:"Financeiro", hint:"Organize as entradas e saídas. Cada real no seu lugar." },
  { id:"mensalidades",label:"Mensalidades", icon:"💰", grupo:"Financeiro", hint:"Quem tá em dia e quem tá devendo. Você vai saber na hora." },
  { id:"caixa",       label:"Caixa",        icon:"💵", grupo:"Financeiro", hint:"O cofre do time. Bateu o olho, sabe quanto tem." },
  { id:"eventos",     label:"Eventos",      icon:"🎉", grupo:"Financeiro", hint:"Churrasco, rifa, confraternização. Organize e arrecade sem dor de cabeça." },
  { id:"relatorio",   label:"Relatório",    icon:"📊", grupo:"Financeiro", hint:"Os números não mentem. A saúde financeira do time em gráficos." },
  { id:"app",         label:"Visão App",   icon:"👁️", grupo:"Acompanhar", hint:"Espie como a torcida vê seu time no site público." },
  { id:"dicas",       label:"Dicas",       icon:"💡", grupo:"Acompanhar", hint:"Segredinhos pra tirar o máximo do sistema. Dá uma espiada." },
  { id:"indique",     label:"Indique o app", icon:"🎁", grupo:"Acompanhar", hint:"Conhece outro time na pelada? Chama pra cá!" },
  { id:"avaliar",     label:"Avaliar o app", icon:"⭐", grupo:"Acompanhar", hint:"Curtiu? Deixa sua nota. Reclamação também é bem-vinda!" },
  { id:"ajuda",       label:"Ajuda",        icon:"❓", grupo:"Acompanhar", hint:"Empacou? A gente te dá a assistência." },
];

// Rótulo de cada item do menu, por chave de tradução. O campo `label` acima
// (em português) fica como está — é usado só como fallback e em qualquer
// lugar do código que ainda compare pelo texto original. A EXIBIÇÃO na
// barra lateral usa este mapa + t(), então muda com o idioma escolhido.
export const MENU_LABEL_KEY = {
  inicio:"menu.inicio", time:"menu.meutime", temporadas:"menu.temporadas",
  campos:"menu.campos", posicoes:"menu.posicoes", adversarios:"menu.adversarios",
  jogadores:"menu.jogadores", premiacao:"menu.premiacao", partidas:"menu.partidas",
  tiposmov:"menu.tiposmov", mensalidades:"menu.mensalidades", caixa:"menu.caixa",
  eventos:"menu.eventos", relatorio:"menu.relatorio", app:"menu.visaoapp",
  dicas:"menu.dicas", indique:"menu.indique", avaliar:"menu.avaliar", ajuda:"menu.ajuda", times_internos:"menu.times_internos", contato:"contato.titulo",
};
// Grupo (português, chave interna — usada em comparação de lógica) → chave de tradução
export const MENU_GRUPO_KEY = {
  "Configurar":"menu.grupo.configurar", "Cadastros":"menu.grupo.cadastros", "Jogos":"menu.grupo.jogos",
  "Financeiro":"menu.grupo.financeiro", "Acompanhar":"menu.grupo.acompanhar",
};
