/** A equipe de robôs: quem é, o que faz, quando trabalha. Fonte única para as páginas Início e Equipe. */
export type Membro = {
  cargo: string;            // nome interno (o sistema registra as atividades por ele)
  nome: string;             // nome escolhido pelo diretor
  sigla: string;
  resumo: string;
  faz: string[];
  quando: string;
  usa: string;
  situacao: "ativo" | "aguardando" | "voce";
  obs?: string;
};

export const EQUIPE: Membro[] = [
  {
    cargo: "Garimpeiro", nome: "Garro", sigla: "GA", situacao: "ativo",
    resumo: "Procura as ofertas.",
    faz: [
      "Busca promoções na Shopee pelas palavras dos nichos ativos",
      "Traz as maiores baixas de preço da Nike (Awin)",
      "Atualiza a lista dos mais vendidos do Mercado Livre",
    ],
    quando: "Todo dia, das 07h07 às 07h15", usa: "Shopee, Awin (Nike), Mercado Livre",
  },
  {
    cargo: "Curador", nome: "Seedorf", sigla: "SE", situacao: "ativo",
    resumo: "Escolhe as melhores.",
    faz: [
      "Dá uma nota de 0 a 100 para cada oferta e explica o motivo",
      "Pesa desconto, comissão, vendas e avaliação",
      "Aprende com as suas escolhas",
    ],
    quando: "De hora em hora, das 07h20 às 22h20", usa: "Ofertas novas do painel",
  },
  {
    cargo: "Redator", nome: "Doutor Sócrates", sigla: "DS", situacao: "ativo",
    resumo: "Escreve os textos.",
    faz: [
      "Monta o texto de cada oferta para o WhatsApp, com preço e link",
      "Segue o modelo de texto das Configurações",
      "Nunca inventa preço, cupom ou característica",
    ],
    quando: "Logo depois do Seedorf", usa: "Modelo de texto",
  },
  {
    cargo: "Homem de confiança", nome: "Renato Augusto", sigla: "RA", situacao: "ativo",
    resumo: "Escolhe as 5 do dia.",
    faz: [
      "Seleciona sozinho as melhores ofertas do dia (padrão: 5)",
      "Só escolhe com nota e desconto acima das regras, com link e texto prontos",
      "Varia nicho e loja para o grupo não ficar repetitivo",
      "Trata como um só o mesmo produto em outra cor ou versão (masculina/feminina)",
      "Espalha as escolhidas pelo dia: 9h, 12h, 15h, 18h e 21h",
    ],
    quando: "Às 07h20 (completa nas rodadas seguintes se faltar)", usa: "Notas do Seedorf e regras da Equipe",
  },
  {
    cargo: "Revisor", nome: "Fábio Carille", sigla: "FC", situacao: "ativo",
    resumo: "Confere antes de sair.",
    faz: [
      "Barra produto repetido no mesmo grupo dentro do prazo configurado (padrão 7 dias)",
      "Barra o mesmo produto em outra cor ou versão (masculina/feminina)",
      "Barra oferta da Shopee ou Nike que o Garro não encontra na loja há mais de 3 dias",
      "Barra oferta sem foto do produto",
    ],
    quando: "A cada envio", usa: "Histórico de envios",
  },
  {
    cargo: "Publicador", nome: "Memphis Depay", sigla: "MD", situacao: "ativo",
    resumo: "Envia para o WhatsApp.",
    faz: [
      "Envia as ofertas da fila (foto + texto) para os grupos e canais ativos",
      "Tenta 3 vezes se der erro; o “Enviar agora” fura a fila",
      "Respeita o horário, o intervalo e o limite diário",
    ],
    quando: "A cada minuto, das 8h às 22h", usa: "WhatsApp (robô no computador do diretor)",
  },
  {
    cargo: "Social media", nome: "Carlitos Tevez", sigla: "CT", situacao: "ativo",
    resumo: "Cuida do Instagram.",
    faz: [
      "Registra seguidores, alcance e cliques da @top.ofertas2k",
      "Monta a arte e a legenda dos posts de oferta",
      "Publica quando o senhor manda",
    ],
    quando: "Métricas às 23h50 · publicação sob comando", usa: "Instagram (API oficial da Meta)",
  },
  {
    cargo: "Gerente", nome: "Gabriel Henrique", sigla: "GH", situacao: "voce",
    resumo: "O diretor: o senhor.",
    faz: [
      "Aprova as ofertas e decide o que vai ao ar",
      "Recebe o relatório que fecha o dia",
      "Define nichos, regras e o modo de trabalho",
    ],
    quando: "Relatório todo dia às 21h30", usa: "Este painel",
  },
];

export const APELIDOS: Record<string, string> = { ...Object.fromEntries(EQUIPE.map((m) => [m.cargo, m.nome])), "Piloto automático": "Renato Augusto" };
