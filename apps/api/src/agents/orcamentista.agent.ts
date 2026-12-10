import { prisma } from '../config/database.js';
import { registrarAuditLog } from '../modules/audit-log.service.js';
import { normalizarTextoPt } from '../modules/cnae.service.js';

export interface RequisitosExtraidos {
  produtoResumo: string;
  termosBusca: string;
  medidas: string[];
  pesos: string[];
  densidades: string[];
  materiais: string[];
  qtdEmbalagem: number | null; // ex: kit com 10 peças -> 10
  unidade: string;
}

export interface CotacaoEncontrada {
  id: string;
  fonte: 'CATALOGO_INTERNO' | 'PNCP_HOMOLOGADO' | 'PNCP_ESTIMADO';
  fonteLabel: string;
  titulo: string;
  fornecedor: string;
  marcaSugerida: string | null;
  unidade: string;
  quantidadeRef: number;
  precoUnitario: number;
  dataReferencia: string | null;
  link: string | null;
  scoreConformidade: number;
  semaforo: 'CONFORME' | 'REVISAR' | 'DIVERGENTE';
  requisitosAtendidos: string[];
  alertasPendencias: string[];
}

export interface ResultadoCotacaoItem {
  itemId: string;
  numeroItem: number;
  requisitosEdital: RequisitosExtraidos;
  totalCandidatosAnalisados: number;
  top3: CotacaoEncontrada[];
}

const MATERIAIS_CONHECIDOS = [
  'courvin', 'eva', 'espuma', 'aco', 'inox', 'aluminio', 'mdf', 'mdp',
  'madeira', 'polipropileno', 'polietileno', 'pvc', 'nylon', 'algodao',
  'poliester', 'borracha', 'silicone', 'vidro', 'plastico', 'couro',
  'antiderrapante', 'impermeavel', 'galvanizado', 'eps', 'aglomerado',
  'lona', 'tecido', 'ferro', 'cobre', 'papel', 'papelao', 'vinil',
  'acrilico', 'resina', 'ceramica', 'fibra', 'neoprene', 'velcro',
];

const STOPWORDS_PRODUTO = new Set([
  'para', 'com', 'sem', 'tipo', 'modelo', 'material', 'utilizado', 'medidas',
  'aproximadas', 'aproximado', 'peso', 'tamanho', 'unico', 'cores', 'variadas',
  'alta', 'densidade', 'revestido', 'revestidos', 'acabamento', 'original',
  'disponivel', 'feito', 'feita', 'diversas', 'diversos', 'uso', 'adequado',
  'cada', 'peca', 'pecas', 'unidades', 'unidade', 'mais', 'menos', 'sobre',
  'entre', 'conforme', 'edital', 'especificacao', 'especificacoes', 'tecnicas',
  'tecnica', 'minimo', 'maximo', 'aprox', 'cm', 'mm', 'kg', 'un', 'de', 'da',
  'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'por', 'que', 'uma',
]);

/**
 * Camada 1: Extrai especificações técnicas obrigatórias da descrição do edital
 * (medidas, pesos, densidades, materiais, multiplicador de kit/embalagem e termo limpo de busca).
 */
export function extrairRequisitosTecnicos(descricao: string, unidade = 'UN'): RequisitosExtraidos {
  const textoLimpo = (descricao || '').replace(/\s+/g, ' ').trim();
  const norm = normalizarTextoPt(textoLimpo);

  // 1. Medidas / dimensões (ex: 2 metros, 100x50cm, 13 cm, 200mm, 2m x 1m)
  const medidasMatches =
    norm.match(
      /\b\d+(?:[.,]\d+)?\s*(?:x\s*\d+(?:[.,]\d+)?(?:\s*x\s*\d+(?:[.,]\d+)?)?)?\s*(?:metros?|metro|cm2|cm²|cm|mm|m2|m²|polegadas?|pol|")\b/gi
    ) || [];
  const medidas = Array.from(new Set(medidasMatches.map((m) => m.replace(/\s+/g, ' ').trim()))).slice(0, 6);

  // 2. Pesos / capacidades / volumes / memória
  const pesosMatches =
    norm.match(/\b\d+(?:[.,]\d+)?\s*(?:kg|quilos?|quilogramas?|g\b|gr\b|gramas?|litros?|ml\b|gb\b|tb\b|mah\b|watts?|w\b|va\b|kva\b|volts?|v\b)\b/gi) || [];
  const pesos = Array.from(new Set(pesosMatches.map((p) => p.replace(/\s+/g, ' ').trim()))).slice(0, 6);

  // 3. Densidade / normas / graus (ex: D100, D-33, D 28, IP65, Cat6, ABNT)
  const densMatches = norm.match(/\b(?:d[\s-]?\d{2,3}|ip\d{2}|cat\s?\d[a-z]?|iso\s?\d{4,5}|abnt)\b/gi) || [];
  const densidades = Array.from(new Set(densMatches.map((d) => d.toUpperCase().replace(/\s+/g, '')))).slice(0, 5);

  // 4. Materiais / acabamento
  const materiais = MATERIAIS_CONHECIDOS.filter((mat) => new RegExp(`\\b${mat}\\b`, 'i').test(norm));

  // 5. Quantidade por Kit / Embalagem (ex: "kit com 10 peças", "kit 12 cubos", "caixa com 50", "04 degraus")
  let qtdEmbalagem: number | null = null;
  const kitRegexes = [
    /\b(?:kit|conjunto|caixa|pacote|fardo|jogo|embalagem)\s*(?:com|de|c\/)?\s*(\d{1,4})\s*(?:pecas?|unid(?:ades?)?|itens?|placas?|cubos?|pares?|rolos?|folhas?|unidades?)?\b/i,
    /\b(\d{1,3})\s*(?:pecas?|placas?|cubos?|degraus?)\b/i,
  ];
  for (const rgx of kitRegexes) {
    const m = norm.match(rgx);
    if (m && m[1]) {
      const n = Number(m[1]);
      if (n >= 2 && n <= 1000) {
        qtdEmbalagem = n;
        break;
      }
    }
  }

  // 6. Nome curto / termos limpos de busca (antes do primeiro " - " ou primeiras palavras fortes)
  const antesTraco = textoLimpo.split(/\s+-\s+|\s*:\s*/)[0] || textoLimpo;
  const produtoResumo = antesTraco.slice(0, 80).trim();

  const tokensBusca = normalizarTextoPt(antesTraco)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOPWORDS_PRODUTO.has(t));

  // Se ficou muito curto, complementa com tokens da descrição geral
  if (tokensBusca.length < 2) {
    const extra = norm
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !STOPWORDS_PRODUTO.has(t));
    for (const e of extra) {
      if (!tokensBusca.includes(e)) tokensBusca.push(e);
      if (tokensBusca.length >= 4) break;
    }
  }

  const termosBusca = tokensBusca.slice(0, 4).join(' ').trim() || produtoResumo.slice(0, 40);

  return {
    produtoResumo,
    termosBusca,
    medidas,
    pesos,
    densidades,
    materiais,
    qtdEmbalagem,
    unidade: (unidade || 'UN').trim().toUpperCase(),
  };
}

/**
 * Camada 3: Auditor de Conformidade Técnica rigoroso.
 * Compara os requisitos obrigatórios do edital contra o anúncio/registro encontrado.
 */
export function auditarConformidadeTecnica(
  reqEdital: RequisitosExtraidos,
  descricaoCandidato: string,
  unidadeCandidato: string
): {
  scoreConformidade: number;
  semaforo: 'CONFORME' | 'REVISAR' | 'DIVERGENTE';
  requisitosAtendidos: string[];
  alertasPendencias: string[];
} {
  const reqCand = extrairRequisitosTecnicos(descricaoCandidato, unidadeCandidato);
  const normCand = normalizarTextoPt(descricaoCandidato);
  const requisitosAtendidos: string[] = [];
  const alertasPendencias: string[] = [];

  // 1. Aderência lexical do produto base (0 a 50 pontos)
  const tokensEdital = reqEdital.termosBusca.split(/\s+/).filter((t) => t.length >= 3);
  let hitsBase = 0;
  for (const t of tokensEdital) {
    const raiz = t.length >= 6 ? t.slice(0, -1) : t;
    if (normCand.includes(t) || normCand.includes(raiz)) {
      hitsBase++;
    }
  }
  const ratioBase = tokensEdital.length > 0 ? hitsBase / tokensEdital.length : 0;
  let score = Math.round(ratioBase * 50);

  if (ratioBase >= 0.75) {
    requisitosAtendidos.push(`Produto compatível (${hitsBase}/${tokensEdital.length} termos-chave)`);
  } else if (ratioBase >= 0.4) {
    alertasPendencias.push(`Compatibilidade parcial no nome do item (${hitsBase}/${tokensEdital.length} termos)`);
  } else {
    alertasPendencias.push('Divergência alta na descrição do produto base');
  }

  let divergenciaCritica = false;

  // 2. Verificação crítica de Quantidade por Kit / Embalagem (+15 ou penalidade crítica -25)
  if (reqEdital.qtdEmbalagem) {
    if (reqCand.qtdEmbalagem === reqEdital.qtdEmbalagem) {
      score += 15;
      requisitosAtendidos.push(`Kit/Embalagem confere (${reqEdital.qtdEmbalagem} un/peças)`);
    } else if (reqCand.qtdEmbalagem && reqCand.qtdEmbalagem !== reqEdital.qtdEmbalagem) {
      score -= 25;
      divergenciaCritica = true;
      alertasPendencias.push(
        `ALERTA CRÍTICO de embalagem: edital exige ${reqEdital.qtdEmbalagem} peças/un, cotação informa ${reqCand.qtdEmbalagem}`
      );
    } else {
      alertasPendencias.push(
        `Confirmar embalagem: edital exige ${reqEdital.qtdEmbalagem} peças/un (não explícito na cotação)`
      );
    }
  } else {
    score += 10;
  }

  // 3. Verificação de Materiais (+15)
  if (reqEdital.materiais.length > 0) {
    const matOk = reqEdital.materiais.filter((m) => reqCand.materiais.includes(m) || normCand.includes(m));
    if (matOk.length === reqEdital.materiais.length) {
      score += 15;
      requisitosAtendidos.push(`Material confere: ${matOk.join(', ')}`);
    } else if (matOk.length > 0) {
      score += 8;
      requisitosAtendidos.push(`Material parcial: ${matOk.join(', ')}`);
      const faltantes = reqEdital.materiais.filter((m) => !matOk.includes(m));
      alertasPendencias.push(`Confirmar material exigido: ${faltantes.join(', ')}`);
    } else {
      alertasPendencias.push(`Material não confirmado na cotação (edital pede: ${reqEdital.materiais.join(', ')})`);
    }
  } else {
    score += 12;
  }

  // 4. Verificação de Medidas, Pesos e Densidades (+15)
  const specsNumericas = [...reqEdital.medidas, ...reqEdital.pesos, ...reqEdital.densidades];
  if (specsNumericas.length > 0) {
    let specsOk = 0;
    for (const sp of specsNumericas) {
      const spNorm = normalizarTextoPt(sp).replace(/\s+/g, '');
      const candCompact = normCand.replace(/\s+/g, '');
      if (candCompact.includes(spNorm)) {
        specsOk++;
      }
    }
    if (specsOk === specsNumericas.length) {
      score += 15;
      requisitosAtendidos.push(`Medidas/Peso/Densidade conferem (${specsNumericas.join(', ')})`);
    } else if (specsOk > 0) {
      score += 8;
      requisitosAtendidos.push(`${specsOk}/${specsNumericas.length} especificações numéricas confirmadas`);
      alertasPendencias.push(`Conferir demais medidas/peso/densidade: ${specsNumericas.slice(0, 3).join(', ')}`);
    } else {
      alertasPendencias.push(`Conferir medidas/peso/densidade no fornecedor: ${specsNumericas.slice(0, 3).join(', ')}`);
    }
  } else {
    score += 12;
  }

  // 5. Unidade de medida (+5)
  const uEd = normalizarTextoPt(reqEdital.unidade).slice(0, 3);
  const uCand = normalizarTextoPt(unidadeCandidato || 'UN').slice(0, 3);
  if (uEd === uCand || (uEd === 'uni' && uCand === 'un') || (uEd === 'un' && uCand === 'uni')) {
    score += 5;
    requisitosAtendidos.push(`Unidade compatível (${unidadeCandidato || 'UN'})`);
  } else if (unidadeCandidato) {
    alertasPendencias.push(`Unidade diferente: edital pede "${reqEdital.unidade}", cotação em "${unidadeCandidato}"`);
  }

  score = Math.max(0, Math.min(100, score));

  let semaforo: 'CONFORME' | 'REVISAR' | 'DIVERGENTE' = 'REVISAR';
  if (divergenciaCritica || score < 55 || ratioBase < 0.35) {
    semaforo = 'DIVERGENTE';
  } else if (score >= 85 && alertasPendencias.length === 0) {
    semaforo = 'CONFORME';
  } else {
    semaforo = 'REVISAR';
  }

  return { scoreConformidade: score, semaforo, requisitosAtendidos, alertasPendencias };
}

async function fetchJsonSafe(url: string, timeoutMs = 10000): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'pt-BR,pt;q=0.9',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Executa a busca de menor preço + auditoria de conformidade técnica para 1 item de proposta.
 * Fontes abertas (sem chaves pagas):
 * 1) Catálogo Interno da Empresa (PostgreSQL)
 * 2) PNCP Search + Itens + Resultados Homologados (preço real vencedor + fornecedor oficial)
 */
export async function cotarItemProposta(empresaId: string, propostaItemId: string): Promise<ResultadoCotacaoItem | null> {
  const propItem = await prisma.propostaItem.findFirst({
    where: {
      id: propostaItemId,
      proposta: { empresa_id: empresaId, deleted_at: null },
    },
    include: {
      licitacao_item: true,
      proposta: { include: { licitacao: true } },
    },
  });

  if (!propItem) return null;

  const descricaoEdital = propItem.descricao_ofertada || propItem.licitacao_item.descricao_edital;
  const unidadeEdital = propItem.licitacao_item.unidade || 'UN';
  const reqEdital = extrairRequisitosTecnicos(descricaoEdital, unidadeEdital);

  const candidatos: CotacaoEncontrada[] = [];

  // FONTE 1: Catálogo Interno da Empresa (custo real próprio)
  const itensCatalogo = await prisma.catalogoItem.findMany({
    where: { empresa_id: empresaId, ativo: true, deleted_at: null },
    take: 100,
  });

  for (const cat of itensCatalogo) {
    const descCat = `${cat.nome} — ${cat.descricao_tecnica_detalhada}`;
    const audit = auditarConformidadeTecnica(reqEdital, descCat, cat.unidade_medida);
    if (audit.scoreConformidade >= 45 && Number(cat.custo_base) > 0) {
      candidatos.push({
        id: `cat-${cat.id}`,
        fonte: 'CATALOGO_INTERNO',
        fonteLabel: 'Catálogo Interno da Empresa',
        titulo: cat.nome,
        fornecedor: 'Estoque / Catálogo Próprio',
        marcaSugerida: [cat.marca_padrao, cat.modelo_padrao].filter(Boolean).join(' ') || null,
        unidade: cat.unidade_medida,
        quantidadeRef: 1,
        precoUnitario: Number(cat.custo_base),
        dataReferencia: cat.updated_at.toISOString().slice(0, 10),
        link: null,
        ...audit,
      });
    }
  }

  // FONTE 2: Busca Oficial no PNCP (Editais similares + Resultados Homologados com fornecedor vencedor)
  const buildPncpUrl = (q: string) =>
    `https://pncp.gov.br/api/search/?q=${encodeURIComponent(q)}&tipos_documento=edital&ordenacao=-data&pagina=1&tam_pagina=8`;

  let searchJson = await fetchJsonSafe(buildPncpUrl(reqEdital.termosBusca), 10000);
  let pncpDocs = Array.isArray(searchJson?.items) ? searchJson.items : [];

  // Fallback progressivo: se a busca exata com todas as palavras retornar vazio, tenta com os 2 primeiros termos principais
  if (pncpDocs.length === 0) {
    const palavras = reqEdital.termosBusca.split(/\s+/).filter(Boolean);
    if (palavras.length > 2) {
      searchJson = await fetchJsonSafe(buildPncpUrl(palavras.slice(0, 2).join(' ')), 10000);
      pncpDocs = Array.isArray(searchJson?.items) ? searchJson.items : [];
    }
    if (pncpDocs.length === 0 && palavras.length > 1) {
      searchJson = await fetchJsonSafe(buildPncpUrl(palavras[0]), 10000);
      pncpDocs = Array.isArray(searchJson?.items) ? searchJson.items : [];
    }
  }

  // Evita trazer o próprio edital que estamos cotando
  const controleProprio = propItem.proposta.licitacao.id_externo_portal || '';

  const comprasAlvo = pncpDocs
    .filter((doc: any) => doc.item_url && doc.numero_controle_pncp !== controleProprio)
    .slice(0, 6);

  // Busca os itens dessas compras similares em paralelo (rápido: ~2-4s total)
  const itensPorCompra = await Promise.allSettled(
    comprasAlvo.map(async (doc: any) => {
      const m = String(doc.item_url).match(/\/compras\/(\d{14})\/(\d{4})\/(\d+)/);
      if (!m) return [];
      const [, cnpj, ano, seq] = m;
      const itensUrl = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${ano}/${seq}/itens?pagina=1&tamanhoPagina=40`;
      const itensArr = await fetchJsonSafe(itensUrl, 8000);
      if (!Array.isArray(itensArr)) return [];
      return itensArr.map((it: any) => ({ doc, cnpj, ano, seq, it }));
    })
  );

  // Seleciona os melhores itens candidatos nas compras similares
  const itensPreFiltrados: Array<{
    doc: any;
    cnpj: string;
    ano: string;
    seq: string;
    it: any;
    audit: ReturnType<typeof auditarConformidadeTecnica>;
  }> = [];

  for (const res of itensPorCompra) {
    if (res.status !== 'fulfilled') continue;
    for (const entry of res.value) {
      const desc = [entry.it.descricao, entry.it.informacaoComplementar].filter(Boolean).join(' — ');
      if (!desc) continue;
      const valEst = Number(entry.it.valorUnitarioEstimado || 0);
      if (valEst <= 0 && !entry.it.temResultado) continue;

      const audit = auditarConformidadeTecnica(reqEdital, desc, entry.it.unidadeMedida || 'UN');
      if (audit.scoreConformidade >= 40) {
        itensPreFiltrados.push({ ...entry, audit });
      }
    }
  }

  // Ordena para buscar resultados homologados (preço real vencedor + fornecedor!) dos top 6 candidatos
  itensPreFiltrados.sort((a, b) => b.audit.scoreConformidade - a.audit.scoreConformidade);
  const topParaResultado = itensPreFiltrados.slice(0, 6);

  await Promise.allSettled(
    topParaResultado.map(async (entry) => {
      const { doc, cnpj, ano, seq, it, audit } = entry;
      const linkPncp = `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${seq}`;
      const desc = [it.descricao, it.informacaoComplementar].filter(Boolean).join(' — ');

      let precoFinal = Number(it.valorUnitarioEstimado || 0);
      let fornecedor = doc.orgao_nome ? `Referência: ${doc.orgao_nome}` : 'Referência PNCP';
      let fonte: 'PNCP_HOMOLOGADO' | 'PNCP_ESTIMADO' = 'PNCP_ESTIMADO';
      let fonteLabel = 'PNCP (Preço Estimado em Edital Similar)';
      let dataRef = doc.createdAt ? String(doc.createdAt).slice(0, 10) : null;
      let qtdRef = Number(it.quantidade || 1);

      if (it.temResultado) {
        const resUrl = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${ano}/${seq}/itens/${it.numeroItem}/resultados`;
        const resultados = await fetchJsonSafe(resUrl, 6000);
        if (Array.isArray(resultados) && resultados.length > 0) {
          const vencedor = resultados.find((r: any) => Number(r.valorUnitarioHomologado || 0) > 0) || resultados[0];
          if (vencedor && Number(vencedor.valorUnitarioHomologado || 0) > 0) {
            precoFinal = Number(vencedor.valorUnitarioHomologado);
            fornecedor = vencedor.nomeRazaoSocialFornecedor
              ? `${vencedor.nomeRazaoSocialFornecedor}${vencedor.niFornecedor ? ` (CNPJ ${vencedor.niFornecedor})` : ''}`
              : fornecedor;
            fonte = 'PNCP_HOMOLOGADO';
            fonteLabel = 'PNCP (Preço Real Homologado/Vencedor)';
            dataRef = vencedor.dataResultado || dataRef;
            qtdRef = Number(vencedor.quantidadeHomologada || qtdRef);
          }
        }
      }

      if (precoFinal > 0) {
        candidatos.push({
          id: `pncp-${cnpj}-${ano}-${seq}-${it.numeroItem}`,
          fonte,
          fonteLabel,
          titulo: desc.slice(0, 220),
          fornecedor,
          marcaSugerida: null,
          unidade: it.unidadeMedida || 'UN',
          quantidadeRef: qtdRef,
          precoUnitario: Number(precoFinal.toFixed(2)),
          dataReferencia: dataRef,
          link: linkPncp,
          ...audit,
        });
      }
    })
  );

  // Ordenação final: 1º Semáforo (CONFORME > REVISAR > DIVERGENTE), 2º Homologado/Catálogo, 3º Menor Preço Unitário
  const pesoSemaforo = { CONFORME: 3, REVISAR: 2, DIVERGENTE: 1 };
  const pesoFonte = { CATALOGO_INTERNO: 3, PNCP_HOMOLOGADO: 2, PNCP_ESTIMADO: 1 };

  candidatos.sort((a, b) => {
    if (pesoSemaforo[b.semaforo] !== pesoSemaforo[a.semaforo]) {
      return pesoSemaforo[b.semaforo] - pesoSemaforo[a.semaforo];
    }
    if (Math.abs(b.scoreConformidade - a.scoreConformidade) >= 15) {
      return b.scoreConformidade - a.scoreConformidade;
    }
    if (pesoFonte[b.fonte] !== pesoFonte[a.fonte]) {
      return pesoFonte[b.fonte] - pesoFonte[a.fonte];
    }
    return a.precoUnitario - b.precoUnitario;
  });

  const top3 = candidatos.slice(0, 3);

  await registrarAuditLog({
    empresaId,
    agenteIaNome: 'Agente Orçamentista (Auditor Técnico)',
    tabelaAfetada: 'proposta_itens',
    registroId: propItem.id,
    acao: 'COTACAO_MENOR_PRECO_ITEM',
    dadosNovos: {
      numero_item: propItem.licitacao_item.numero_item,
      termos_busca: reqEdital.termosBusca,
      candidatos_analisados: candidatos.length,
      top3_precos: top3.map((c) => ({ fonte: c.fonte, preco: c.precoUnitario, semaforo: c.semaforo, score: c.scoreConformidade })),
    },
  });

  return {
    itemId: propItem.id,
    numeroItem: propItem.licitacao_item.numero_item,
    requisitosEdital: reqEdital,
    totalCandidatosAnalisados: candidatos.length,
    top3,
  };
}
