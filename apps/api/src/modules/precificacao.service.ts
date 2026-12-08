import { prisma } from '../config/database.js';
import { calcularPrecoVendaPublica } from '@licitaweb/shared';

interface PncpItemRaw {
  numeroItem?: number;
  descricao?: string;
  unidadeMedida?: string;
  quantidade?: number;
  valorUnitarioEstimado?: number | null;
  valorTotal?: number | null;
  catalogoCodigoItem?: string | number | null;
  ncmNbsCodigo?: string | null;
  informacaoComplementar?: string | null;
}

function extrairChavePncp(licitacao: {
  link_portal?: string | null;
  id_externo_portal?: string | null;
}): { cnpj: string; ano: string; sequencial: string } | null {
  // 1. Tenta pelo link oficial: https://pncp.gov.br/app/editais/{cnpj}/{ano}/{seq}
  if (licitacao.link_portal) {
    const matchLink = licitacao.link_portal.match(/\/editais\/(\d{14})\/(\d{4})\/(\d+)/);
    if (matchLink) {
      return {
        cnpj: matchLink[1],
        ano: matchLink[2],
        sequencial: String(Number(matchLink[3])),
      };
    }
  }

  // 2. Tenta pelo numeroControlePNCP: {cnpj}-1-{seq}/{ano}
  if (licitacao.id_externo_portal) {
    const matchCtrl = licitacao.id_externo_portal.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
    if (matchCtrl) {
      return {
        cnpj: matchCtrl[1],
        ano: matchCtrl[3],
        sequencial: String(Number(matchCtrl[2])),
      };
    }
  }

  return null;
}

function impostoPadraoPorRegime(regime?: string | null): number {
  const r = (regime || '').toLowerCase();
  if (r.includes('simples')) return 6.0;
  if (r.includes('real')) return 16.5;
  return 14.25; // Lucro Presumido padrão
}

async function buscarItensNoPncp(cnpj: string, ano: string, sequencial: string): Promise<PncpItemRaw[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const url = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${ano}/${sequencial}/itens?pagina=1&tamanhoPagina=100`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'LicitaWeb-ERP/1.0',
      },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Garante que a licitação tenha seus itens reais importados do PNCP e uma proposta inicial editável no PostgreSQL.
 */
export async function obterOuCriarPropostaDaLicitacao(empresaId: string, licitacaoId: string, forcarSyncPncp = false) {
  const [empresa, licitacao] = await Promise.all([
    prisma.empresa.findFirst({ where: { id: empresaId, deleted_at: null } }),
    prisma.licitacao.findFirst({
      where: { id: licitacaoId, empresa_id: empresaId, deleted_at: null },
      include: {
        orgao: true,
        analise_ia: true,
        itens: { orderBy: { numero_item: 'asc' } },
        propostas: {
          where: { deleted_at: null },
          orderBy: { versao: 'desc' },
          include: {
            itens: {
              include: { licitacao_item: true },
              orderBy: { licitacao_item: { numero_item: 'asc' } },
            },
          },
        },
      },
    }),
  ]);

  if (!licitacao) {
    return null;
  }

  let itensLicitacao = licitacao.itens;
  let origemItens = itensLicitacao.length > 0 ? 'PostgreSQL' : 'Nenhum';

  // 1. Se ainda não importamos os itens ou se o usuário pediu sincronização forçada do PNCP
  if (itensLicitacao.length === 0 || forcarSyncPncp) {
    const chave = extrairChavePncp(licitacao);
    let itensPncp: PncpItemRaw[] = [];
    if (chave) {
      itensPncp = await buscarItensNoPncp(chave.cnpj, chave.ano, chave.sequencial);
    }

    if (itensPncp.length > 0) {
      origemItens = `API Oficial PNCP (${itensPncp.length} itens)`;
      const numerosExistentes = new Set(itensLicitacao.map((i) => i.numero_item));

      for (const raw of itensPncp) {
        const num = Number(raw.numeroItem || 1);
        if (numerosExistentes.has(num)) continue;

        const qtd = Math.max(0.0001, Number(raw.quantidade || 1));
        const valUnitRef =
          typeof raw.valorUnitarioEstimado === 'number' && !Number.isNaN(raw.valorUnitarioEstimado)
            ? raw.valorUnitarioEstimado
            : 0;
        const valTotRef =
          typeof raw.valorTotal === 'number' && !Number.isNaN(raw.valorTotal)
            ? raw.valorTotal
            : valUnitRef * qtd;

        const descFull = [raw.descricao, raw.informacaoComplementar].filter(Boolean).join(' — ').trim();

        const criado = await prisma.licitacaoItem.create({
          data: {
            licitacao_id: licitacao.id,
            numero_lote: '1',
            numero_item: num,
            codigo_catmat_catser: raw.catalogoCodigoItem
              ? String(raw.catalogoCodigoItem).slice(0, 50)
              : raw.ncmNbsCodigo
                ? String(raw.ncmNbsCodigo).slice(0, 50)
                : null,
            descricao_edital: descFull || `Item ${num} — ${licitacao.numero_edital}`,
            unidade: String(raw.unidadeMedida || 'UN').slice(0, 30),
            quantidade: qtd,
            valor_unitario_referencia: valUnitRef,
            valor_total_referencia: valTotRef,
            participar_item: true,
          },
        });
        itensLicitacao.push(criado);
        numerosExistentes.add(num);
      }
    } else if (itensLicitacao.length === 0) {
      // Fallback: cria 1 item global com o objeto e valor estimado do edital para permitir precificação imediata
      origemItens = 'Item Global do Edital';
      const valEstimado = Number(licitacao.valor_estimado_total || 0);
      const itemGlobal = await prisma.licitacaoItem.create({
        data: {
          licitacao_id: licitacao.id,
          numero_lote: '1',
          numero_item: 1,
          descricao_edital: licitacao.objeto_resumo,
          unidade: 'SERV/UN',
          quantidade: 1,
          valor_unitario_referencia: valEstimado,
          valor_total_referencia: valEstimado,
          participar_item: true,
        },
      });
      itensLicitacao = [itemGlobal];
    }
  }

  // 2. Garante existência de uma Proposta com todos os itens vinculados
  let proposta = licitacao.propostas[0];
  const impostoPadrao = impostoPadraoPorRegime(empresa?.regime_tributario);
  const margemPadrao = 15.0;

  if (!proposta) {
    proposta = await prisma.proposta.create({
      data: {
        licitacao_id: licitacao.id,
        empresa_id: empresaId,
        versao: 1,
        valor_total_proposto: 0,
        status_aprovacao: 'RASCUNHO_IA',
      },
      include: {
        itens: {
          include: { licitacao_item: true },
          orderBy: { licitacao_item: { numero_item: 'asc' } },
        },
      },
    });
  }

  // Cria proposta_itens para quaisquer licitacao_itens que ainda não estejam na proposta
  const licItensNaProposta = new Set(proposta.itens.map((pi) => pi.licitacao_item_id));
  let adicionouAlgum = false;

  for (const li of itensLicitacao) {
    if (licItensNaProposta.has(li.id)) continue;

    const qtd = Number(li.quantidade || 1);
    const valRef = Number(li.valor_unitario_referencia || 0);
    // Estimativa inicial segura de custo (~65% do valor referencial) para o usuário ajustar na planilha
    const custoEstimado = valRef > 0 ? Number((valRef * 0.65).toFixed(4)) : 0;
    const calc = calcularPrecoVendaPublica({
      custoUnitario: custoEstimado,
      freteUnitario: 0,
      impostosPercentual: impostoPadrao,
      margemLucroPercentual: margemPadrao,
      quantidade: qtd,
    });

    await prisma.propostaItem.create({
      data: {
        proposta_id: proposta.id,
        licitacao_item_id: li.id,
        descricao_ofertada: li.descricao_edital,
        quantidade: qtd,
        custo_unitario: custoEstimado,
        impostos_percentual: impostoPadrao,
        frete_unitario: 0,
        margem_lucro_percentual: margemPadrao,
        valor_unitario_final: calc.valorUnitarioFinal,
        valor_total_final: calc.valorTotalFinal,
        valor_minimo_disputa: calc.lanceMinimoSugerido,
      },
    });
    adicionouAlgum = true;
  }

  // Recarrega a proposta atualizada e recalcula total
  const propostaFinal = await prisma.proposta.findUnique({
    where: { id: proposta.id },
    include: {
      itens: {
        include: { licitacao_item: true },
        orderBy: { licitacao_item: { numero_item: 'asc' } },
      },
    },
  });

  if (propostaFinal && adicionouAlgum) {
    const somaTotal = propostaFinal.itens.reduce((acc, it) => acc + Number(it.valor_total_final || 0), 0);
    await prisma.proposta.update({
      where: { id: propostaFinal.id },
      data: { valor_total_proposto: Number(somaTotal.toFixed(2)) },
    });
    (propostaFinal as any).valor_total_proposto = Number(somaTotal.toFixed(2));
  }

  return {
    origemItens,
    licitacao: {
      id: licitacao.id,
      numero_edital: licitacao.numero_edital,
      numero_processo: licitacao.numero_processo,
      id_externo_portal: licitacao.id_externo_portal,
      modalidade: licitacao.modalidade,
      objeto_resumo: licitacao.objeto_resumo,
      valor_estimado_total: licitacao.valor_estimado_total,
      status_funil: licitacao.status_funil,
      data_inicio_disputa: licitacao.data_inicio_disputa,
      data_abertura_propostas: licitacao.data_abertura_propostas,
      link_portal: licitacao.link_portal,
      orgao: licitacao.orgao,
    },
    proposta: propostaFinal,
  };
}
