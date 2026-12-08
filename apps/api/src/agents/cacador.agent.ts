import { prisma } from '../config/database.js';
import { registrarAuditLog } from '../modules/audit-log.service.js';
import {
  CnaeRegistro,
  extrairPalavrasChaveDeCnaes,
  normalizarTextoPt,
} from '../modules/cnae.service.js';

export interface CacadorParams {
  empresaId: string;
  uf?: string;
  codigoModalidade?: number; // 6 = Pregão Eletrônico, 8 = Dispensa, 4 = Concorrência
  palavraChave?: string;
  tamanhoPagina?: number;
  usarCnaesEmpresa?: boolean;
  cnaesSelecionados?: string[];
  apenasAberturaFutura?: boolean; // true = exige dataAberturaProposta > agora (ainda nem iniciou recebimento)
  diasPublicacao?: number; // padrão 7 dias (somente recém-publicados)
}

interface PncpContratacao {
  numeroControlePNCP?: string;
  numeroCompra?: string;
  anoCompra?: number;
  sequencialCompra?: number;
  processo?: string;
  objetoCompra?: string;
  informacaoComplementar?: string | null;
  valorTotalEstimado?: number | null;
  valorTotalHomologado?: number | null;
  situacaoCompraId?: number;
  modalidadeId?: number;
  modalidadeNome?: string;
  modoDisputaNome?: string;
  srp?: boolean;
  dataPublicacaoPncp?: string | null;
  dataAberturaProposta?: string | null;
  dataEncerramentoProposta?: string | null;
  linkSistemaOrigem?: string | null;
  amparoLegal?: { nome?: string; descricao?: string } | null;
  orgaoEntidade?: {
    cnpj?: string;
    razaoSocial?: string;
    esferaId?: string;
    poderId?: string;
  } | null;
  unidadeOrgao?: {
    codigoUnidade?: string;
    nomeUnidade?: string;
    municipioNome?: string;
    ufSigla?: string;
  } | null;
}

function normalizarTexto(txt: string): string {
  return (txt || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function formatarCnpj(cnpjRaw: string): string {
  const digits = (cnpjRaw || '').replace(/\D/g, '').padStart(14, '0').slice(0, 14);
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

function formatarDataYYYYMMDD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function formatarDataBR(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return 'A definir';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  });
}

function mapearModalidade(modalidadeId?: number): {
  enumVal: 'PREGAO_ELETRONICO' | 'DISPENSA_ELETRONICA' | 'CONCORRENCIA' | 'CREDENCIAMENTO' | 'OUTRA';
  prefixo: string;
} {
  switch (modalidadeId) {
    case 6:
    case 7:
      return { enumVal: 'PREGAO_ELETRONICO', prefixo: 'PE' };
    case 8:
      return { enumVal: 'DISPENSA_ELETRONICA', prefixo: 'DE' };
    case 4:
    case 5:
      return { enumVal: 'CONCORRENCIA', prefixo: 'CC' };
    case 12:
      return { enumVal: 'CREDENCIAMENTO', prefixo: 'CR' };
    default:
      return { enumVal: 'OUTRA', prefixo: 'ED' };
  }
}

function mapearEsfera(esferaId?: string): 'FEDERAL' | 'ESTADUAL' | 'MUNICIPAL' | 'OUTRO' {
  switch ((esferaId || '').toUpperCase()) {
    case 'F':
      return 'FEDERAL';
    case 'E':
      return 'ESTADUAL';
    case 'M':
      return 'MUNICIPAL';
    default:
      return 'OUTRO';
  }
}

async function fetchJsonComTimeout(url: string, timeoutMs = 22000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'LicitaWeb-ERP/1.0 (+https://pessistemas.vps-kinghost.net/licitaweb/)',
      },
    });
    if (!res.ok) {
      throw new Error(`PNCP HTTP ${res.status} ${res.statusText}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function executarCacadorPNCP(params: CacadorParams) {
  const { empresaId } = params;
  const ufLimpa = params.uf ? params.uf.trim().toUpperCase().slice(0, 2) : '';
  const codigoModalidade = params.codigoModalidade || 6; // 6 = Pregão Eletrônico
  const palavraChave = (params.palavraChave || '').trim();
  const tamanhoPagina = Math.max(10, Math.min(params.tamanhoPagina || 20, 50));

  // 1. Garante que a empresa existe no PostgreSQL
  const empresa = await prisma.empresa.findFirst({
    where: { id: empresaId, deleted_at: null },
  });
  if (!empresa) {
    throw new Error(`Empresa ativa (${empresaId}) não encontrada no banco de dados.`);
  }

  // 2. Garante o registro oficial da Fonte de Captação PNCP
  let fonte = await prisma.fonteCaptacao.findFirst({
    where: { nome: 'PNCP - Portal Nacional de Contratações Públicas' },
  });
  if (!fonte) {
    fonte = await prisma.fonteCaptacao.create({
      data: {
        nome: 'PNCP - Portal Nacional de Contratações Públicas',
        tipo_integracao: 'API',
        url_base: 'https://pncp.gov.br/api/consulta/v1',
        ativo: true,
        ultima_execucao: new Date(),
      },
    });
  } else {
    fonte = await prisma.fonteCaptacao.update({
      where: { id: fonte.id },
      data: { ultima_execucao: new Date() },
    });
  }

  // Carrega filtros salvos, catálogo e CNAEs da empresa
  const [filtrosEmpresa, catalogoItens] = await Promise.all([
    prisma.filtroRadar.findMany({ where: { empresa_id: empresaId, ativo: true, deleted_at: null } }),
    prisma.catalogoItem.findMany({
      where: { empresa_id: empresaId, ativo: true, deleted_at: null },
      select: { nome: true, descricao_tecnica_detalhada: true },
      take: 50,
    }),
  ]);

  const todosCnaesEmpresa: CnaeRegistro[] = Array.isArray((empresa as any).cnaes_json)
    ? ((empresa as any).cnaes_json as CnaeRegistro[])
    : [];

  const usarCnaes = params.usarCnaesEmpresa !== false;
  let cnaesAplicados: CnaeRegistro[] = [];
  if (usarCnaes && todosCnaesEmpresa.length > 0) {
    if (Array.isArray(params.cnaesSelecionados) && params.cnaesSelecionados.length > 0) {
      const codsSet = new Set(params.cnaesSelecionados);
      cnaesAplicados = todosCnaesEmpresa.filter((c) => codsSet.has(c.codigo));
    } else {
      cnaesAplicados = todosCnaesEmpresa.filter((c) => c.ativo_radar !== false);
    }
  }

  const termosPorCnae = cnaesAplicados.map((c) => ({
    cnae: c,
    termos: extrairPalavrasChaveDeCnaes([c]),
  }));
  const termosCnae = extrairPalavrasChaveDeCnaes(cnaesAplicados);

  // 3. Consulta à API oficial do PNCP (paralela e resiliente para evitar timeout > 60s)
  const hoje = new Date();
  const diasPub = Math.max(1, Math.min(params.diasPublicacao || 7, 30));
  const dataLimitePublicacao = new Date(hoje.getTime() - diasPub * 24 * 60 * 60 * 1000);
  const dataFinalProposta = new Date(hoje.getTime() + 45 * 24 * 60 * 60 * 1000);
  const tresDiasAtras = new Date(hoje.getTime() - Math.min(diasPub, 3) * 24 * 60 * 60 * 1000);

  const ufQuery = ufLimpa ? `&uf=${encodeURIComponent(ufLimpa)}` : '';
  const temFiltroAtivo = Boolean(palavraChave) || termosCnae.length > 0 || Boolean(params.apenasAberturaFutura);
  const pageSize = 50;
  const paginas = temFiltroAtivo ? [1, 2, 3] : [1, 2];

  const buscarPaginasEmParalelo = async (buildUrl: (pagina: number) => string, timeoutMs: number) => {
    const results = await Promise.allSettled(
      paginas.map((pagina) => fetchJsonComTimeout(buildUrl(pagina), timeoutMs))
    );
    let total = 0;
    const itens: PncpContratacao[] = [];
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value) {
        if (Number(r.value.totalRegistros || 0) > total) {
          total = Number(r.value.totalRegistros || 0);
        }
        if (Array.isArray(r.value.data)) {
          itens.push(...r.value.data);
        }
      }
    }
    return { total, itens };
  };

  let brutos: PncpContratacao[] = [];
  let fonteUtilizada = '';
  let totalNoPncp = 0;

  // Busca sempre os mais recentes publicados nos últimos dias (evitando editais velhos de meses/anos atrás)
  if (ufLimpa) {
    fonteUtilizada = `PNCP (Novos Editais ${diasPub}d — ${ufLimpa})`;
    const resPub = await buscarPaginasEmParalelo(
      (pagina) =>
        `https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao?dataInicial=${formatarDataYYYYMMDD(dataLimitePublicacao)}&dataFinal=${formatarDataYYYYMMDD(hoje)}&codigoModalidadeContratacao=${codigoModalidade}${ufQuery}&pagina=${pagina}&tamanhoPagina=${pageSize}`,
      18000
    );
    brutos = resPub.itens;
    totalNoPncp = resPub.total;

    if (brutos.length === 0) {
      fonteUtilizada = `PNCP (Propostas Abertas — ${ufLimpa})`;
      const resProp = await buscarPaginasEmParalelo(
        (pagina) =>
          `https://pncp.gov.br/api/consulta/v1/contratacoes/proposta?dataFinal=${formatarDataYYYYMMDD(dataFinalProposta)}&codigoModalidadeContratacao=${codigoModalidade}${ufQuery}&pagina=${pagina}&tamanhoPagina=${pageSize}`,
        18000
      );
      brutos = resProp.itens;
      totalNoPncp = resProp.total;
    }
  } else {
    fonteUtilizada = `PNCP (Novos Editais Nacionais — Últimos ${Math.min(diasPub, 3)} dias)`;
    const resPub = await buscarPaginasEmParalelo(
      (pagina) =>
        `https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao?dataInicial=${formatarDataYYYYMMDD(tresDiasAtras)}&dataFinal=${formatarDataYYYYMMDD(hoje)}&codigoModalidadeContratacao=${codigoModalidade}&pagina=${pagina}&tamanhoPagina=${pageSize}`,
      18000
    );
    brutos = resPub.itens;
    totalNoPncp = resPub.total;
  }

  if (brutos.length === 0) {
    throw new Error('O portal oficial do PNCP não retornou dados dentro do tempo limite. Tente selecionar um estado (UF) específico para uma busca mais rápida.');
  }

  // Ordena pelos mais recentemente publicados primeiro
  brutos.sort((a, b) => {
    const da = a.dataPublicacaoPncp ? new Date(a.dataPublicacaoPncp).getTime() : 0;
    const db = b.dataPublicacaoPncp ? new Date(b.dataPublicacaoPncp).getTime() : 0;
    return db - da;
  });

  // 4. Filtragem rigorosa: SOMENTE editais novos, ativos, não homologados e com prazo FUTURO
  const termosBusca = palavraChave
    ? palavraChave
        .split(/[,;]+/)
        .map((t) => normalizarTexto(t.trim()))
        .filter(Boolean)
    : [];

  const cnaesCasadosPorId = new Map<string, CnaeRegistro[]>();
  const agoraMs = hoje.getTime();
  const apenasAberturaFutura = Boolean(params.apenasAberturaFutura);

  let descartadosJaAbertosOuAntigos = 0;

  let filtrados = brutos.filter((item) => {
    // a) Rejeita revogados, anulados, suspensos ou já homologados
    if (item.situacaoCompraId && item.situacaoCompraId !== 1) {
      descartadosJaAbertosOuAntigos++;
      return false;
    }
    if ((item as any).valorTotalHomologado && Number((item as any).valorTotalHomologado) > 0) {
      descartadosJaAbertosOuAntigos++;
      return false;
    }

    // b) Exige data de encerramento/sessão estritamente NO FUTURO (> agora)
    const dtEnc = item.dataEncerramentoProposta ? new Date(item.dataEncerramentoProposta) : null;
    const dtAb = item.dataAberturaProposta ? new Date(item.dataAberturaProposta) : null;
    const dtPub = item.dataPublicacaoPncp ? new Date(item.dataPublicacaoPncp) : null;

    if (!dtEnc || Number.isNaN(dtEnc.getTime()) || dtEnc.getTime() <= agoraMs) {
      descartadosJaAbertosOuAntigos++;
      return false;
    }

    // c) Modo estrito: exige que a abertura de propostas ainda NÃO tenha iniciado (> agora)
    if (apenasAberturaFutura) {
      if (!dtAb || Number.isNaN(dtAb.getTime()) || dtAb.getTime() <= agoraMs) {
        descartadosJaAbertosOuAntigos++;
        return false;
      }
    } else {
      // Modo padrão ("somente novos"): exige publicação recente (últimos diasPub dias) OU abertura futura
      const publicadoRecentemente = dtPub && !Number.isNaN(dtPub.getTime()) && dtPub.getTime() >= dataLimitePublicacao.getTime();
      const aberturaFutura = dtAb && !Number.isNaN(dtAb.getTime()) && dtAb.getTime() > agoraMs;
      if (!publicadoRecentemente && !aberturaFutura) {
        descartadosJaAbertosOuAntigos++;
        return false;
      }
      // Também rejeita editais cuja abertura iniciou há mais de diasPub dias atrás
      if (dtAb && !Number.isNaN(dtAb.getTime()) && dtAb.getTime() < dataLimitePublicacao.getTime()) {
        descartadosJaAbertosOuAntigos++;
        return false;
      }
    }

    const textoCompleto = normalizarTextoPt(
      `${item.objetoCompra || ''} ${item.informacaoComplementar || ''} ${item.orgaoEntidade?.razaoSocial || ''} ${item.unidadeOrgao?.municipioNome || ''}`
    );

    if (termosBusca.length > 0 && !termosBusca.some((termo) => textoCompleto.includes(termo))) {
      return false;
    }

    if (termosCnae.length > 0) {
      const casados: CnaeRegistro[] = [];
      for (const entry of termosPorCnae) {
        if (entry.termos.some((termo) => textoCompleto.includes(termo))) {
          casados.push(entry.cnae);
        }
      }
      if (casados.length === 0) {
        return false;
      }
      const chaveItem = item.numeroControlePNCP || `${item.orgaoEntidade?.cnpj}-${item.numeroCompra}-${item.anoCompra}`;
      cnaesCasadosPorId.set(chaveItem, casados);
    }

    return true;
  });

  // Limita a gravação por execução para manter o radar responsivo e limpo
  const selecionados = filtrados.slice(0, tamanhoPagina);

  // Palavras de afinidade da empresa (filtros + catálogo + CNAEs)
  const palavrasAfinidade = new Set<string>(termosCnae);
  for (const f of filtrosEmpresa) {
    for (const kw of f.palavras_chave_inclusao) {
      if (kw.trim().length >= 3) palavrasAfinidade.add(normalizarTexto(kw.trim()));
    }
  }
  for (const c of catalogoItens) {
    for (const token of normalizarTexto(c.nome).split(/\s+/)) {
      if (token.length >= 4) palavrasAfinidade.add(token);
    }
  }
  for (const t of termosBusca) {
    if (t.length >= 3) palavrasAfinidade.add(t);
  }

  let novosCapturados = 0;
  let jaExistentes = 0;
  const licitacoesNovas: any[] = [];

  // 5. Persistência real no PostgreSQL (orgaos_publicos + licitacoes + licitacao_analise_ia)
  for (const item of selecionados) {
    const cnpjRaw = (item.orgaoEntidade?.cnpj || '').replace(/\D/g, '');
    if (!cnpjRaw) continue;

    const cnpjFormatado = formatarCnpj(cnpjRaw);
    const nomeOrgao = (
      item.orgaoEntidade?.razaoSocial ||
      item.unidadeOrgao?.nomeUnidade ||
      'Órgão Público PNCP'
    ).slice(0, 255);
    const ufSigla = (item.unidadeOrgao?.ufSigla || ufLimpa || 'BR').toUpperCase().slice(0, 2);
    const municipio = item.unidadeOrgao?.municipioNome?.slice(0, 150) || null;
    const codigoUasg = item.unidadeOrgao?.codigoUnidade?.slice(0, 50) || null;
    const esfera = mapearEsfera(item.orgaoEntidade?.esferaId);

    // Upsert Órgão Público
    const orgao = await prisma.orgaoPublico.upsert({
      where: { cnpj: cnpjFormatado },
      update: {
        nome_orgao: nomeOrgao,
        uf: ufSigla,
        municipio: municipio || undefined,
      },
      create: {
        cnpj: cnpjFormatado,
        nome_orgao: nomeOrgao,
        esfera,
        uf: ufSigla,
        municipio,
        codigo_uasg: codigoUasg,
      },
    });

    const { enumVal: modalidadeEnum, prefixo } = mapearModalidade(item.modalidadeId || codigoModalidade);
    const ano = item.anoCompra || hoje.getFullYear();
    const numCompra = item.numeroCompra || String(item.sequencialCompra || 'S/N');
    const numeroEdital = `${prefixo} ${numCompra}/${ano}`.slice(0, 100);

    // Deduplicação por chave única (empresa_id, orgao_id, numero_edital)
    const existente = await prisma.licitacao.findFirst({
      where: {
        empresa_id: empresaId,
        orgao_id: orgao.id,
        numero_edital: numeroEdital,
        deleted_at: null,
      },
    });

    if (existente) {
      jaExistentes++;
      continue;
    }

    const dataPublicacao = item.dataPublicacaoPncp ? new Date(item.dataPublicacaoPncp) : null;
    const dataAbertura = item.dataAberturaProposta
      ? new Date(item.dataAberturaProposta)
      : item.dataEncerramentoProposta
        ? new Date(item.dataEncerramentoProposta)
        : null;
    const dataEncerramento = item.dataEncerramentoProposta ? new Date(item.dataEncerramentoProposta) : null;

    // Prazo legal de impugnação: 3 dias úteis antes da data limite/sessão (Art. 164 Lei 14.133/2021)
    const dataReferenciaSessao =
      dataEncerramento && !Number.isNaN(dataEncerramento.getTime())
        ? dataEncerramento
        : dataAbertura;
    const dataLimiteImpugnacao =
      dataReferenciaSessao && !Number.isNaN(dataReferenciaSessao.getTime())
        ? new Date(dataReferenciaSessao.getTime() - 3 * 24 * 60 * 60 * 1000)
        : null;

    const linkPncpOficial =
      item.anoCompra && item.sequencialCompra
        ? `https://pncp.gov.br/app/editais/${cnpjRaw}/${item.anoCompra}/${item.sequencialCompra}`
        : item.linkSistemaOrigem || 'https://pncp.gov.br/app/editais';

    const objetoTexto = (item.objetoCompra || 'Objeto não informado no PNCP').trim();
    const valorEstimado =
      typeof item.valorTotalEstimado === 'number' && !Number.isNaN(item.valorTotalEstimado)
        ? item.valorTotalEstimado
        : null;

    const objetoNorm = normalizarTexto(objetoTexto);
    const exclusivoMeEpp =
      objetoNorm.includes('exclusiv') && (objetoNorm.includes('me/epp') || objetoNorm.includes('microempresa'));

    const novaLicitacao = await prisma.licitacao.create({
      data: {
        empresa_id: empresaId,
        orgao_id: orgao.id,
        fonte_id: fonte.id,
        id_externo_portal: item.numeroControlePNCP?.slice(0, 150) || null,
        numero_processo: item.processo?.slice(0, 100) || null,
        numero_edital: numeroEdital,
        modalidade: modalidadeEnum,
        objeto_resumo: objetoTexto,
        valor_estimado_total: valorEstimado !== null ? valorEstimado : undefined,
        exclusivo_me_epp: exclusivoMeEpp,
        data_publicacao: dataPublicacao && !Number.isNaN(dataPublicacao.getTime()) ? dataPublicacao : null,
        data_limite_impugnacao: dataLimiteImpugnacao,
        data_abertura_propostas: dataAbertura && !Number.isNaN(dataAbertura.getTime()) ? dataAbertura : null,
        data_inicio_disputa: dataEncerramento && !Number.isNaN(dataEncerramento.getTime()) ? dataEncerramento : null,
        link_portal: linkPncpOficial,
        status_funil: 'NOVO',
      },
      include: { orgao: true },
    });

    // Calcula triagem inicial automatizada (licitacao_analise_ia)
    let score = 74;
    let matchesAfinidade = 0;
    for (const kw of palavrasAfinidade) {
      if (objetoNorm.includes(kw)) matchesAfinidade++;
    }
    if (matchesAfinidade > 0) score = Math.min(97, score + matchesAfinidade * 7);
    if (valorEstimado && valorEstimado > 0) score = Math.min(98, score + 4);
    if (item.srp) score = Math.min(98, score + 2);

    const prazosCriticos: string[] = [];
    if (dataPublicacao) {
      prazosCriticos.push(`Publicado no PNCP em: ${formatarDataBR(dataPublicacao)}`);
    }
    if (dataLimiteImpugnacao) {
      prazosCriticos.push(`Impugnação / Esclarecimento (Art. 164 Lei 14.133): até ${formatarDataBR(dataLimiteImpugnacao)}`);
    }
    if (dataEncerramento) {
      prazosCriticos.push(`Limite de Propostas / Sessão de Disputa: ${formatarDataBR(dataEncerramento)}`);
    }
    if (dataAbertura && (!dataEncerramento || dataAbertura.getTime() !== dataEncerramento.getTime())) {
      prazosCriticos.push(`Início do Recebimento de Propostas: ${formatarDataBR(dataAbertura)}`);
    }
    if (prazosCriticos.length === 0) {
      prazosCriticos.push('Consultar cronograma detalhado no edital completo no PNCP.');
    }

    const riscos: string[] = [];
    if (!valorEstimado || valorEstimado <= 0) {
      riscos.push('Orçamento sigiloso ou valor estimado não divulgado na capa do PNCP.');
    }
    if (item.srp) {
      riscos.push('Sistema de Registro de Preços (SRP) — fornecimento sob demanda, sem obrigação de compra integral.');
    }
    if (dataAbertura) {
      const diasRestantes = Math.ceil((dataAbertura.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));
      if (diasRestantes >= 0 && diasRestantes <= 5) {
        riscos.push(`Prazo curto para preparação: apenas ${diasRestantes} dia(s) até a abertura.`);
      }
    }
    if (item.modoDisputaNome) {
      riscos.push(`Modo de disputa definido no portal: ${item.modoDisputaNome}.`);
    }
    if (item.amparoLegal?.nome) {
      riscos.push(`Amparo legal: ${item.amparoLegal.nome}.`);
    }

    const chaveItem = item.numeroControlePNCP || `${item.orgaoEntidade?.cnpj}-${item.numeroCompra}-${item.anoCompra}`;
    const cnaesCasados = cnaesCasadosPorId.get(chaveItem) || [];
    if (cnaesCasados.length > 0) {
      score = Math.min(98, score + 6 + Math.min(8, cnaesCasados.length * 3));
    }

    const resumoCnae =
      cnaesCasados.length > 0
        ? ` Compatível com CNAE(s): ${cnaesCasados
            .slice(0, 3)
            .map((c) => `${c.codigo} (${c.descricao})`)
            .join('; ')}.`
        : '';

    const analise = await prisma.licitacaoAnaliseIa.create({
      data: {
        licitacao_id: novaLicitacao.id,
        score_aderencia: score,
        parecer_viabilidade: score >= 85 ? 'ALTA_ADERENCIA' : 'ANALISE_RECOMENDADA',
        resumo_executivo: `Edital capturado via API oficial do PNCP (${item.modalidadeNome || modalidadeEnum}) — ${nomeOrgao} (${municipio ? `${municipio}/` : ''}${ufSigla}).${resumoCnae}`,
        prazos_criticos_json: prazosCriticos,
        riscos_identificados_json: riscos,
        modelo_llm_utilizado: 'cacador-pncp-cnae-v2',
      },
    });

    novosCapturados++;
    licitacoesNovas.push({
      ...novaLicitacao,
      analise_ia: analise,
    });
  }

  // 6. Auditoria imutável da varredura
  await registrarAuditLog({
    empresaId,
    agenteIaNome: 'Agente Caçador PNCP',
    tabelaAfetada: 'licitacoes',
    registroId: fonte.id,
    acao: 'EXECUCAO_VARREDURA_PNCP',
    dadosNovos: {
      timestamp: new Date().toISOString(),
      fonteUtilizada,
      uf: ufLimpa || 'TODOS',
      codigoModalidade,
      palavraChave: palavraChave || null,
      totalNoPncp,
      consultadosPagina: brutos.length,
      filtrados: filtrados.length,
      novosCapturados,
      jaExistentes,
    },
  });

  return {
    fonteUtilizada,
    totalNoPncp,
    consultados: brutos.length,
    descartadosJaAbertosOuAntigos,
    novosCapturados,
    jaExistentes,
    cnaesAplicados: cnaesAplicados.map((c) => ({ codigo: c.codigo, descricao: c.descricao, tipo: c.tipo })),
    termosCnae,
    executadoEm: new Date().toISOString(),
    licitacoesNovas,
  };
}
