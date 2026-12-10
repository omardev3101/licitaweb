import { calcularPrecoVendaPublica } from '@licitaweb/shared';
import { prisma } from '../config/database.js';
import { registrarAuditLog } from '../modules/audit-log.service.js';
import { normalizarTextoPt } from '../modules/cnae.service.js';

export interface RequisitosExtraidos {
  produtoResumo: string;
  termosBusca: string;
  termosWeb: string;
  medidas: string[];
  pesos: string[];
  densidades: string[];
  materiais: string[];
  qtdEmbalagem: number | null; // ex: kit com 10 peças -> 10
  unidade: string;
}

export interface CotacaoEncontrada {
  id: string;
  fonte: 'CATALOGO_INTERNO' | 'WEB_ECOMMERCE' | 'PNCP_HOMOLOGADO' | 'PNCP_ESTIMADO';
  fonteLabel: string;
  titulo: string;
  fornecedor: string;
  vendedor: string;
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
  melhorOpcao: CotacaoEncontrada | null;
  top3: CotacaoEncontrada[];
  atualizadoEm: string;
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const MATERIAIS_CONHECIDOS = [
  'courvin', 'eva', 'espuma', 'espumada', 'espumado', 'aco', 'inox', 'aluminio', 'mdf', 'mdp',
  'madeira', 'polipropileno', 'polietileno', 'pvc', 'nylon', 'algodao',
  'poliester', 'borracha', 'silicone', 'vidro', 'plastico', 'couro',
  'antiderrapante', 'impermeavel', 'galvanizado', 'eps', 'aglomerado',
  'lona', 'tecido', 'ferro', 'cobre', 'papel', 'papelao', 'vinil',
  'acrilico', 'resina', 'ceramica', 'fibra', 'neoprene', 'velcro', 'inflavel',
];

const CONFLITOS_MATERIAIS: Array<{ seEditalTem: string[]; rejeitarSeOfertaTem: string[] }> = [
  {
    seEditalTem: ['espuma', 'espumada', 'espumado', 'courvin', 'eva'],
    rejeitarSeOfertaTem: ['aluminio', 'ferro', 'aco', 'inox', 'inflavel', 'metal'],
  },
  {
    seEditalTem: ['aco', 'inox', 'aluminio', 'ferro', 'madeira', 'mdf'],
    rejeitarSeOfertaTem: ['inflavel', 'papelao', 'espuma'],
  },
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

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePrecoBRL(valorStr: string): number {
  const limpo = valorStr.replace(/[^\d.,]/g, '');
  if (!limpo) return 0;
  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo;
  const n = Number(normalizado);
  return Number.isFinite(n) && n > 0 ? Number(n.toFixed(2)) : 0;
}

/**
 * Camada 1: Extrai especificações técnicas obrigatórias da descrição do edital
 * (medidas, pesos, densidades, materiais, multiplicador de kit/embalagem e termos exatos de busca).
 */
export function extrairRequisitosTecnicos(descricao: string, unidade = 'UN'): RequisitosExtraidos {
  const textoLimpo = (descricao || '').replace(/\s+/g, ' ').trim();
  const norm = normalizarTextoPt(textoLimpo);

  // 1. Medidas / dimensões
  const medidasMatches =
    norm.match(
      /\b\d+(?:[.,]\d+)?\s*(?:x\s*\d+(?:[.,]\d+)?(?:\s*x\s*\d+(?:[.,]\d+)?)?)?\s*(?:metros?|metro|cm2|cm²|cm|mm|m2|m²|polegadas?|pol|")\b/gi
    ) || [];
  const medidas = Array.from(new Set(medidasMatches.map((m) => m.replace(/\s+/g, ' ').trim()))).slice(0, 6);

  // 2. Pesos / capacidades / volumes / memória
  const pesosMatches =
    norm.match(/\b\d+(?:[.,]\d+)?\s*(?:kg|quilos?|quilogramas?|g\b|gr\b|gramas?|litros?|ml\b|gb\b|tb\b|mah\b|watts?|w\b|va\b|kva\b|volts?|v\b)\b/gi) || [];
  const pesos = Array.from(new Set(pesosMatches.map((p) => p.replace(/\s+/g, ' ').trim()))).slice(0, 6);

  // 3. Densidade / normas / graus
  const densMatches = norm.match(/\b(?:d[\s-]?\d{2,3}|ip\d{2}|cat\s?\d[a-z]?|iso\s?\d{4,5}|abnt)\b/gi) || [];
  const densidades = Array.from(new Set(densMatches.map((d) => d.toUpperCase().replace(/\s+/g, '')))).slice(0, 5);

  // 4. Materiais / acabamento
  const materiais = MATERIAIS_CONHECIDOS.filter((mat) => new RegExp(`\\b${mat}\\b`, 'i').test(norm));

  // 5. Quantidade por Kit / Embalagem / Degraus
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

  // 6. Termos limpos de busca + termos enriquecidos para Web
  const antesTraco = textoLimpo.split(/\s+-\s+|\s*:\s*/)[0] || textoLimpo;
  const produtoResumo = antesTraco.slice(0, 90).trim();

  const tokensBusca = normalizarTextoPt(antesTraco)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOPWORDS_PRODUTO.has(t));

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

  // Enriquece consulta Web com primeira medida/peso/material quando não já presente nos termos
  const webExtras: string[] = [];
  if (medidas[0]) webExtras.push(medidas[0].replace(/\s+/g, ''));
  else if (pesos[0]) webExtras.push(pesos[0].replace(/\s+/g, ''));
  for (const mat of materiais.slice(0, 2)) {
    if (!termosBusca.includes(mat)) {
      webExtras.push(mat);
      break;
    }
  }
  if (qtdEmbalagem && !termosBusca.includes(String(qtdEmbalagem))) {
    webExtras.push(`${qtdEmbalagem}`);
  }
  const termosWeb = [termosBusca, ...webExtras.slice(0, 2)].join(' ').trim();

  return {
    produtoResumo,
    termosBusca,
    termosWeb,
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
 * Compara a descrição exata exigida pelo edital contra a oferta encontrada (Web, PNCP ou Catálogo).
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

  // Sem nenhuma palavra-chave do produto, descarta imediatamente
  if (tokensEdital.length > 0 && hitsBase === 0) {
    return {
      scoreConformidade: 0,
      semaforo: 'DIVERGENTE',
      requisitosAtendidos: [],
      alertasPendencias: ['Produto sem compatibilidade com o nome base do edital'],
    };
  }

  const ratioBase = tokensEdital.length > 0 ? hitsBase / tokensEdital.length : 0;
  let score = Math.round(ratioBase * 50);

  if (ratioBase >= 0.75) {
    requisitosAtendidos.push(`Produto compatível (${hitsBase}/${tokensEdital.length} termos-chave)`);
  } else if (ratioBase >= 0.4) {
    alertasPendencias.push(`Compatibilidade parcial no nome (${hitsBase}/${tokensEdital.length} termos)`);
  } else {
    alertasPendencias.push('Divergência alta na descrição do produto base');
  }

  let divergenciaCritica = false;

  // 2. Detecção de conflito crítico de material (ex.: edital pede espumada, loja oferece alumínio)
  for (const regra of CONFLITOS_MATERIAIS) {
    const editalUsa = regra.seEditalTem.some((m) => reqEdital.materiais.includes(m));
    if (!editalUsa) continue;
    const conflito = regra.rejeitarSeOfertaTem.find(
      (bad) => !reqEdital.materiais.includes(bad) && new RegExp(`\\b${bad}\\b`, 'i').test(normCand)
    );
    if (conflito) {
      score -= 40;
      divergenciaCritica = true;
      alertasPendencias.push(`ALERTA CRÍTICO de material incompatível: oferta indica "${conflito}"`);
    }
  }

  // 3. Verificação crítica de Quantidade por Kit / Embalagem / Degraus
  if (reqEdital.qtdEmbalagem) {
    if (reqCand.qtdEmbalagem === reqEdital.qtdEmbalagem) {
      score += 15;
      requisitosAtendidos.push(`Kit/Embalagem confere (${reqEdital.qtdEmbalagem} un/peças)`);
    } else if (reqCand.qtdEmbalagem && reqCand.qtdEmbalagem !== reqEdital.qtdEmbalagem) {
      score -= 30;
      divergenciaCritica = true;
      alertasPendencias.push(
        `ALERTA CRÍTICO de embalagem: edital exige ${reqEdital.qtdEmbalagem} peças/un, oferta informa ${reqCand.qtdEmbalagem}`
      );
    } else {
      alertasPendencias.push(
        `Confirmar embalagem: edital exige ${reqEdital.qtdEmbalagem} peças/un (não explícito na oferta)`
      );
    }
  } else {
    score += 10;
  }

  // 4. Verificação de Materiais (+15)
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
      alertasPendencias.push(`Material não confirmado na oferta (edital pede: ${reqEdital.materiais.join(', ')})`);
    }
  } else {
    score += 12;
  }

  // 5. Verificação de Medidas, Pesos e Densidades (+15)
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
      alertasPendencias.push(`Conferir medidas/peso/densidade na loja: ${specsNumericas.slice(0, 3).join(', ')}`);
    }
  } else {
    score += 12;
  }

  // 6. Unidade de medida (+5)
  const uEd = normalizarTextoPt(reqEdital.unidade).slice(0, 3);
  const uCand = normalizarTextoPt(unidadeCandidato || 'UN').slice(0, 3);
  if (uEd === uCand || (uEd === 'uni' && uCand === 'un') || (uEd === 'un' && uCand === 'uni')) {
    score += 5;
    requisitosAtendidos.push(`Unidade compatível (${unidadeCandidato || 'UN'})`);
  } else if (unidadeCandidato) {
    alertasPendencias.push(`Unidade diferente: edital pede "${reqEdital.unidade}", oferta em "${unidadeCandidato}"`);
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

async function fetchTextSafe(url: string, timeoutMs = 8000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'text/html,application/json,application/xhtml+xml,*/*',
        'Accept-Language': 'pt-BR,pt;q=0.9',
        'User-Agent': BROWSER_UA,
      },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonSafe(url: string, timeoutMs = 8000): Promise<any | null> {
  const text = await fetchTextSafe(url, timeoutMs);
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function decodeBingRedirectUrl(rawUrl: string): string {
  try {
    const clean = rawUrl.replace(/&amp;/g, '&');
    const u = new URL(clean);
    if (u.hostname.includes('bing.com') && u.pathname.startsWith('/ck/a')) {
      const b64 = u.searchParams.get('u');
      if (b64 && b64.startsWith('a1')) {
        const decoded = Buffer.from(b64.slice(2).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
        if (decoded.startsWith('http')) return decoded;
      }
    }
    return clean;
  } catch {
    return rawUrl;
  }
}

/**
 * Fonte Web 1: Buscapé (__NEXT_DATA__ hits) — retorna lojas/vendedores reais (Amazon, Magalu, ML, Casas Bahia etc.)
 */
async function buscarWebBuscape(reqEdital: RequisitosExtraidos): Promise<CotacaoEncontrada[]> {
  const queries = Array.from(new Set([reqEdital.termosWeb, reqEdital.termosBusca].filter(Boolean)));
  const resultados: CotacaoEncontrada[] = [];

  for (const q of queries) {
    const html = await fetchTextSafe(
      `https://www.buscape.com.br/search?q=${encodeURIComponent(q)}&sort=price_asc`,
      7500
    );
    if (!html) continue;

    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) continue;

    try {
      const data = JSON.parse(m[1]);
      const hits: any[] = data?.props?.initialReduxState?.hits?.hits || [];
      if (!Array.isArray(hits) || hits.length === 0) continue;

      for (const h of hits.slice(0, 20)) {
        const titulo = String(h.name || h.shortName || '').trim();
        const preco = Number(h.price ?? h.lowestPrice ?? h.priceValue ?? 0);
        if (!titulo || preco <= 0) continue;

        const loja =
          String(h.merchantName || h.bestOffer?.merchantName || h.merchants?.[0]?.name || '').trim() ||
          'Loja Parceira Web';
        const rawUrl = String(h.url || '');
        const link = rawUrl.startsWith('http')
          ? rawUrl
          : rawUrl.startsWith('/')
          ? `https://www.buscape.com.br${rawUrl}`
          : null;

        const audit = auditarConformidadeTecnica(reqEdital, `${titulo} ${h.categoryName || ''}`, 'UN');
        if (audit.scoreConformidade < 45) continue;

        resultados.push({
          id: `web-buscape-${h.objectId || h.sourceId || Buffer.from(titulo).toString('base64').slice(0, 12)}`,
          fonte: 'WEB_ECOMMERCE',
          fonteLabel: `Web • ${loja}`,
          titulo: titulo.slice(0, 220),
          fornecedor: loja,
          vendedor: `${loja} (buscape.com.br)`,
          marcaSugerida: null,
          unidade: 'UN',
          quantidadeRef: 1,
          precoUnitario: Number(preco.toFixed(2)),
          dataReferencia: new Date().toISOString().slice(0, 10),
          link,
          ...audit,
        });
      }

      if (resultados.length > 0) break;
    } catch {
      continue;
    }
  }

  return resultados;
}

/**
 * Fonte Web 2: Busca Web Brasil (Bing BR) — localiza lojas especializadas, fabricantes e distribuidores
 * mostrando domínio vendedor e menor preço à vista em R$.
 */
async function buscarWebBingBrasil(reqEdital: RequisitosExtraidos): Promise<CotacaoEncontrada[]> {
  const q = `${reqEdital.termosWeb} preço comprar R$`;
  const html = await fetchTextSafe(
    `https://www.bing.com/search?q=${encodeURIComponent(q)}&cc=BR&setlang=pt-BR`,
    7500
  );
  if (!html) return [];

  const algos = [...html.matchAll(/<li class="b_algo"[\s\S]*?<\/li>/g)].map((m) => m[0]);
  const resultados: CotacaoEncontrada[] = [];

  for (const bloco of algos.slice(0, 10)) {
    const rawHref =
      bloco.match(/<h2><a[^>]*href="(https?:\/\/[^"]+)"/)?.[1] ||
      bloco.match(/class="tilk"[^>]*href="(https?:\/\/[^"]+)"/)?.[1];
    if (!rawHref) continue;

    const url = decodeBingRedirectUrl(rawHref);
    let host = '';
    try {
      host = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      continue;
    }

    if (/(wikipedia\.org|youtube\.com|gov\.br|jusbrasil\.com|bing\.com)/i.test(host)) continue;

    const rawTitle = bloco.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1] || '';
    const title = decodeHtmlEntities(rawTitle.replace(/<[^>]+>/g, ''));
    const textSnippet = decodeHtmlEntities(bloco.replace(/<[^>]+>/g, ' '));

    // Remove parcelas "10x de R$ 122,92" para capturar apenas preço real à vista
    const semParcelas = textSnippet.replace(/\b\d{1,2}\s*x\s*(?:de\s*)?R\$\s*[\d\.]+,\d{2}/gi, ' ');
    const precosEncontrados = [...semParcelas.matchAll(/R\$\s*([\d\.]+,\d{2})/g)]
      .map((m) => parsePrecoBRL(m[1]))
      .filter((p) => p >= 1 && p <= 500000);

    if (precosEncontrados.length === 0) continue;
    const menorPreco = Math.min(...precosEncontrados);

    const nomeLoja = title.split(/\s+[|\-–—]\s+/).pop()?.trim() || host;
    const textoAudit = `${title} ${textSnippet}`;
    const audit = auditarConformidadeTecnica(reqEdital, textoAudit, 'UN');
    if (audit.scoreConformidade < 45) continue;

    resultados.push({
      id: `web-bing-${Buffer.from(url).toString('base64').slice(0, 14)}`,
      fonte: 'WEB_ECOMMERCE',
      fonteLabel: `Web • ${host}`,
      titulo: (title || reqEdital.produtoResumo).slice(0, 220),
      fornecedor: nomeLoja.slice(0, 80),
      vendedor: host,
      marcaSugerida: null,
      unidade: 'UN',
      quantidadeRef: 1,
      precoUnitario: menorPreco,
      dataReferencia: new Date().toISOString().slice(0, 10),
      link: url,
      ...audit,
    });
  }

  return resultados;
}

/**
 * Fonte Web 3: Kalunga (Papelaria, Informática, Escritório e Escolar)
 */
async function buscarWebKalunga(reqEdital: RequisitosExtraidos): Promise<CotacaoEncontrada[]> {
  const html = await fetchTextSafe(
    `https://www.kalunga.com.br/busca/1?q=${encodeURIComponent(reqEdital.termosBusca)}`,
    6500
  );
  if (!html) return [];

  const matches = [
    ...html.matchAll(
      /<a[^>]+class="blocoproduto__link"[^>]+href="([^"]+)"[^>]+title="([^"]+)"[\s\S]{0,1400}?blocoproduto__price"[^>]*>([^<]+)</g
    ),
  ];

  const resultados: CotacaoEncontrada[] = [];
  for (const m of matches.slice(0, 12)) {
    const href = m[1];
    const titulo = decodeHtmlEntities(m[2]);
    const preco = parsePrecoBRL(m[3]);
    if (!titulo || preco <= 0) continue;

    const audit = auditarConformidadeTecnica(reqEdital, titulo, 'UN');
    if (audit.scoreConformidade < 50) continue;

    resultados.push({
      id: `web-kalunga-${Buffer.from(href).toString('base64').slice(0, 12)}`,
      fonte: 'WEB_ECOMMERCE',
      fonteLabel: 'Web • Kalunga',
      titulo: titulo.slice(0, 220),
      fornecedor: 'Kalunga',
      vendedor: 'Kalunga (kalunga.com.br)',
      marcaSugerida: null,
      unidade: 'UN',
      quantidadeRef: 1,
      precoUnitario: preco,
      dataReferencia: new Date().toISOString().slice(0, 10),
      link: href.startsWith('http') ? href : `https://www.kalunga.com.br${href}`,
      ...audit,
    });
  }

  return resultados;
}

/**
 * Fonte PNCP: Editais Similares + Resultados Homologados (preço real vencedor + razão social/CNPJ).
 */
async function buscarPncpSimilar(reqEdital: RequisitosExtraidos, controleProprio: string): Promise<CotacaoEncontrada[]> {
  const buildPncpUrl = (q: string) =>
    `https://pncp.gov.br/api/search/?q=${encodeURIComponent(q)}&tipos_documento=edital&ordenacao=-data&pagina=1&tam_pagina=8`;

  let searchJson = await fetchJsonSafe(buildPncpUrl(reqEdital.termosBusca), 8000);
  let pncpDocs = Array.isArray(searchJson?.items) ? searchJson.items : [];

  if (pncpDocs.length === 0) {
    const palavras = reqEdital.termosBusca.split(/\s+/).filter(Boolean);
    if (palavras.length > 2) {
      searchJson = await fetchJsonSafe(buildPncpUrl(palavras.slice(0, 2).join(' ')), 8000);
      pncpDocs = Array.isArray(searchJson?.items) ? searchJson.items : [];
    }
    if (pncpDocs.length === 0 && palavras.length > 1) {
      searchJson = await fetchJsonSafe(buildPncpUrl(palavras[0]), 8000);
      pncpDocs = Array.isArray(searchJson?.items) ? searchJson.items : [];
    }
  }

  const comprasAlvo = pncpDocs
    .filter((doc: any) => doc.item_url && doc.numero_controle_pncp !== controleProprio)
    .slice(0, 5);

  const itensPorCompra = await Promise.allSettled(
    comprasAlvo.map(async (doc: any) => {
      const m = String(doc.item_url).match(/\/compras\/(\d{14})\/(\d{4})\/(\d+)/);
      if (!m) return [];
      const [, cnpj, ano, seq] = m;
      const itensUrl = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${ano}/${seq}/itens?pagina=1&tamanhoPagina=40`;
      const itensArr = await fetchJsonSafe(itensUrl, 7000);
      if (!Array.isArray(itensArr)) return [];
      return itensArr.map((it: any) => ({ doc, cnpj, ano, seq, it }));
    })
  );

  const preFiltrados: Array<{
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
      if (audit.scoreConformidade >= 45) {
        preFiltrados.push({ ...entry, audit });
      }
    }
  }

  preFiltrados.sort((a, b) => b.audit.scoreConformidade - a.audit.scoreConformidade);
  const candidatos: CotacaoEncontrada[] = [];

  await Promise.allSettled(
    preFiltrados.slice(0, 5).map(async (entry) => {
      const { doc, cnpj, ano, seq, it, audit } = entry;
      const linkPncp = `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${seq}`;
      const desc = [it.descricao, it.informacaoComplementar].filter(Boolean).join(' — ');

      let precoFinal = Number(it.valorUnitarioEstimado || 0);
      let fornecedor = doc.orgao_nome ? `Órgão: ${doc.orgao_nome}` : 'Referência PNCP';
      let vendedor = 'PNCP • Edital Similar';
      let fonte: 'PNCP_HOMOLOGADO' | 'PNCP_ESTIMADO' = 'PNCP_ESTIMADO';
      let fonteLabel = 'PNCP (Estimado em Edital)';
      let dataRef = doc.createdAt ? String(doc.createdAt).slice(0, 10) : null;
      let qtdRef = Number(it.quantidade || 1);

      if (it.temResultado) {
        const resUrl = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${ano}/${seq}/itens/${it.numeroItem}/resultados`;
        const resultados = await fetchJsonSafe(resUrl, 5500);
        if (Array.isArray(resultados) && resultados.length > 0) {
          const vencedorObj = resultados.find((r: any) => Number(r.valorUnitarioHomologado || 0) > 0) || resultados[0];
          if (vencedorObj && Number(vencedorObj.valorUnitarioHomologado || 0) > 0) {
            precoFinal = Number(vencedorObj.valorUnitarioHomologado);
            fornecedor = vencedorObj.nomeRazaoSocialFornecedor
              ? `${vencedorObj.nomeRazaoSocialFornecedor}${vencedorObj.niFornecedor ? ` (CNPJ ${vencedorObj.niFornecedor})` : ''}`
              : fornecedor;
            vendedor = 'Fornecedor Homologado no PNCP';
            fonte = 'PNCP_HOMOLOGADO';
            fonteLabel = 'PNCP (Preço Vencedor Homologado)';
            dataRef = vencedorObj.dataResultado || dataRef;
            qtdRef = Number(vencedorObj.quantidadeHomologada || qtdRef);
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
          vendedor,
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

  return candidatos;
}

/**
 * Executa busca paralela em Web (Buscapé/Lojas + Bing Brasil + Kalunga), Catálogo Interno e PNCP,
 * ordena rigorosamente por conformidade técnica exata + menor preço unitário e salva em `cotacoes_json`.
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

  // Dispara todas as fontes em paralelo (Web Lojas + Catálogo + PNCP)
  const [itensCatalogo, resBuscape, resBing, resKalunga, resPncp] = await Promise.all([
    prisma.catalogoItem.findMany({
      where: { empresa_id: empresaId, ativo: true, deleted_at: null },
      take: 100,
    }),
    buscarWebBuscape(reqEdital),
    buscarWebBingBrasil(reqEdital),
    buscarWebKalunga(reqEdital),
    buscarPncpSimilar(reqEdital, propItem.proposta.licitacao.id_externo_portal || ''),
  ]);

  const candidatos: CotacaoEncontrada[] = [];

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
        vendedor: 'Fornecimento Interno',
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

  candidatos.push(...resBuscape, ...resBing, ...resKalunga, ...resPncp);

  // Deduplica ofertas idênticas por título normalizado + fornecedor + preço
  const vistos = new Set<string>();
  const unicos = candidatos.filter((c) => {
    const chave = `${normalizarTextoPt(c.titulo).slice(0, 45)}|${normalizarTextoPt(c.fornecedor).slice(0, 20)}|${c.precoUnitario}`;
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });

  // Ordenação orientada ao menor preço com respeito à descrição exata:
  // 1º Semáforo (CONFORME > REVISAR > DIVERGENTE)
  // 2º Diferença expressiva de aderência técnica (>= 20 pontos)
  // 3º MENOR PREÇO UNITÁRIO encontrado
  const pesoSemaforo = { CONFORME: 3, REVISAR: 2, DIVERGENTE: 1 };

  unicos.sort((a, b) => {
    if (pesoSemaforo[b.semaforo] !== pesoSemaforo[a.semaforo]) {
      return pesoSemaforo[b.semaforo] - pesoSemaforo[a.semaforo];
    }
    if (Math.abs(b.scoreConformidade - a.scoreConformidade) >= 20) {
      return b.scoreConformidade - a.scoreConformidade;
    }
    if (a.precoUnitario !== b.precoUnitario) {
      return a.precoUnitario - b.precoUnitario;
    }
    return b.scoreConformidade - a.scoreConformidade;
  });

  const top3 = unicos.slice(0, 3);
  const melhorOpcao = top3.find((c) => c.semaforo !== 'DIVERGENTE') || null;

  const resultado: ResultadoCotacaoItem = {
    itemId: propItem.id,
    numeroItem: propItem.licitacao_item.numero_item,
    requisitosEdital: reqEdital,
    totalCandidatosAnalisados: unicos.length,
    melhorOpcao,
    top3,
    atualizadoEm: new Date().toISOString(),
  };

  // Persiste o resultado no PostgreSQL para permanecer salvo entre sessões
  await prisma.propostaItem.update({
    where: { id: propItem.id },
    data: {
      cotacoes_json: resultado as any,
      updated_at: new Date(),
    },
  });

  await registrarAuditLog({
    empresaId,
    agenteIaNome: 'Agente Orçamentista (Web + PNCP)',
    tabelaAfetada: 'proposta_itens',
    registroId: propItem.id,
    acao: 'COTACAO_TECNICA_ORCAMENTISTA',
    dadosNovos: {
      numeroItem: resultado.numeroItem,
      termosWeb: reqEdital.termosWeb,
      totalCandidatos: unicos.length,
      melhorPreco: top3[0]?.precoUnitario ?? null,
      fornecedorTop1: top3[0]?.fornecedor ?? null,
      semaforoTop1: top3[0]?.semaforo ?? null,
    },
  });

  return resultado;
}

/**
 * Cota lote de itens com concorrência controlada (4 por vez) e opcionalmente aplica
 * automaticamente o menor preço compatível nos itens sem custo preenchido.
 */
export async function cotarLoteProposta(
  empresaId: string,
  propostaId: string,
  options: {
    itemIds?: string[];
    limite?: number;
    aplicarMelhorPreco?: boolean;
    sobrescreverCustos?: boolean;
  } = {}
): Promise<{
  totalCotados: number;
  custosAplicados: number;
  resultados: ResultadoCotacaoItem[];
  valorTotalProposto: number | null;
} | null> {
  const proposta = await prisma.proposta.findFirst({
    where: { id: propostaId, empresa_id: empresaId, deleted_at: null },
    include: {
      itens: {
        include: { licitacao_item: true },
        orderBy: { licitacao_item: { numero_item: 'asc' } },
      },
    },
  });

  if (!proposta) return null;

  const limite = Math.max(1, Math.min(Number(options.limite || 10), 20));
  const alvos =
    Array.isArray(options.itemIds) && options.itemIds.length > 0
      ? proposta.itens.filter((i) => options.itemIds!.includes(i.id)).slice(0, limite)
      : proposta.itens.slice(0, limite);

  const resultados: ResultadoCotacaoItem[] = [];
  const concurrency = 4;

  for (let i = 0; i < alvos.length; i += concurrency) {
    const chunk = alvos.slice(i, i + concurrency);
    const settled = await Promise.allSettled(chunk.map((it) => cotarItemProposta(empresaId, it.id)));
    for (const s of settled) {
      if (s.status === 'fulfilled' && s.value) {
        resultados.push(s.value);
      }
    }
  }

  let custosAplicados = 0;
  let valorTotalProposto: number | null = null;
  const editavel = proposta.status_aprovacao === 'RASCUNHO_IA' || proposta.status_aprovacao === 'REVISAO_HUMANA';

  if (options.aplicarMelhorPreco && editavel && resultados.length > 0) {
    const mapaAlvos = new Map(alvos.map((a) => [a.id, a]));
    for (const res of resultados) {
      const melhor = res.melhorOpcao;
      const itemAtual = mapaAlvos.get(res.itemId);
      if (!melhor || !itemAtual) continue;

      const custoAtual = Number(itemAtual.custo_unitario || 0);
      if (custoAtual > 0 && !options.sobrescreverCustos) continue;

      const calc = calcularPrecoVendaPublica({
        custoUnitario: melhor.precoUnitario,
        freteUnitario: Number(itemAtual.frete_unitario || 0),
        impostosPercentual: Number(itemAtual.impostos_percentual || 0),
        margemLucroPercentual: Number(itemAtual.margem_lucro_percentual || 15),
        quantidade: Number(itemAtual.quantidade || 1),
      });

      await prisma.propostaItem.update({
        where: { id: itemAtual.id },
        data: {
          custo_unitario: melhor.precoUnitario,
          marca_ofertada: itemAtual.marca_ofertada || melhor.marcaSugerida || melhor.fornecedor.slice(0, 90),
          valor_unitario_final: calc.valorUnitarioFinal,
          valor_total_final: calc.valorTotalFinal,
          valor_minimo_disputa: calc.lanceMinimoSugerido,
          updated_at: new Date(),
        },
      });
      custosAplicados++;
    }

    if (custosAplicados > 0) {
      const todosItens = await prisma.propostaItem.findMany({
        where: { proposta_id: proposta.id },
        select: { valor_total_final: true },
      });
      const novoTotal = todosItens.reduce((acc, it) => acc + Number(it.valor_total_final || 0), 0);
      valorTotalProposto = Number(novoTotal.toFixed(2));
      await prisma.proposta.update({
        where: { id: proposta.id },
        data: { valor_total_proposto: valorTotalProposto, updated_at: new Date() },
      });
    }
  }

  return {
    totalCotados: resultados.length,
    custosAplicados,
    resultados,
    valorTotalProposto,
  };
}
