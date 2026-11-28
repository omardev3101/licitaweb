/**
 * Utilitários de cálculo para formação de preço de venda e margens em licitações públicas.
 *
 * Fórmula de formação de preço de venda por dentro:
 * PV = (Custo + Frete) / (1 - ((Impostos% + Margem%) / 100))
 */

export interface ParametrosFormacaoPreco {
  custoUnitario: number;
  freteUnitario?: number;
  impostosPercentual: number;
  margemLucroPercentual: number;
  quantidade?: number;
}

export interface ResultadoFormacaoPreco {
  custoTotalDireto: number;
  aliquotaTotalDeducao: number; // (Impostos + Margem)
  valorUnitarioFinal: number;
  valorTotalFinal: number;
  margemLucroMonetaria: number;
  impostosMonetario: number;
  lanceMinimoSugerido: number; // Preço no limite de margem mínima
}

export function calcularPrecoVendaPublica(params: ParametrosFormacaoPreco): ResultadoFormacaoPreco {
  const custo = Math.max(0, params.custoUnitario);
  const frete = Math.max(0, params.freteUnitario ?? 0);
  const custoDireto = custo + frete;
  const quantidade = params.quantidade && params.quantidade > 0 ? params.quantidade : 1;

  const impostos = Math.max(0, params.impostosPercentual);
  const margem = Math.max(0, params.margemLucroPercentual);
  const aliquotaTotal = (impostos + margem) / 100;

  if (aliquotaTotal >= 1) {
    throw new Error('A soma dos percentuais de impostos e margem de lucro não pode ser igual ou superior a 100%.');
  }

  // Divisão por dentro
  const divisor = 1 - aliquotaTotal;
  const valorUnitarioFinal = Number((custoDireto / divisor).toFixed(4));
  const valorTotalFinal = Number((valorUnitarioFinal * quantidade).toFixed(2));

  const impostosMonetario = Number(((valorUnitarioFinal * impostos) / 100).toFixed(4));
  const margemLucroMonetaria = Number(((valorUnitarioFinal * margem) / 100).toFixed(4));

  // Lance mínimo de segurança (ex: com 2% de margem líquida de piso)
  const divisorMinimo = 1 - ((impostos + 2) / 100);
  const lanceMinimoSugerido = divisorMinimo > 0 ? Number((custoDireto / divisorMinimo).toFixed(4)) : custoDireto;

  return {
    custoTotalDireto: Number(custoDireto.toFixed(4)),
    aliquotaTotalDeducao: Number((aliquotaTotal * 100).toFixed(2)),
    valorUnitarioFinal,
    valorTotalFinal,
    margemLucroMonetaria,
    impostosMonetario,
    lanceMinimoSugerido,
  };
}

/**
 * Formatação de moeda BRL para exibição padronizada
 */
export function formatarBRL(valor: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(valor);
}
