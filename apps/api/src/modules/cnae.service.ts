import { prisma } from '../config/database.js';

export interface CnaeRegistro {
  codigo: string;
  descricao: string;
  tipo: 'PRINCIPAL' | 'SECUNDARIO';
  ativo_radar: boolean;
}

export interface ConsultaCnpjResultado {
  origem: string;
  data: {
    razao_social: string;
    nome_fantasia: string;
    cnpj: string;
    porte: 'ME' | 'EPP' | 'DEMAIS';
    regime_tributario: string;
    email_contato: string;
    telefone_contato: string;
    endereco: {
      cep: string;
      logradouro: string;
      numero: string;
      complemento: string;
      bairro: string;
      cidade: string;
      uf: string;
    };
    cnae_principal: string;
    cnaes: CnaeRegistro[];
    situacao_cadastral: string;
    data_situacao?: string;
  };
}

export function formatarCodigoCnae(raw: string | number | undefined | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 7) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 5)}/${digits.slice(5, 7)}`;
  }
  return String(raw || '').trim();
}

export function normalizarTextoPt(txt: string): string {
  return (txt || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const STOPWORDS_CNAE = new Set([
  'a', 'o', 'e', 'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas',
  'para', 'por', 'com', 'sem', 'sob', 'sobre', 'entre', 'ate', 'ou', 'ao', 'aos',
  'as', 'os', 'um', 'uma', 'uns', 'umas', 'que', 'se', 'nao', 'mais', 'menos',
  'comercio', 'varejista', 'atacadista', 'especializado', 'especializada',
  'especializados', 'especializadas', 'servicos', 'servico', 'prestacao',
  'atividades', 'atividade', 'outras', 'outros', 'outro', 'outra', 'exceto',
  'especificados', 'especificadas', 'especificado', 'especificada', 'anteriormente',
  'encomenda', 'terceiros', 'empresas', 'empresa', 'gerais', 'geral', 'suporte',
  'apoio', 'unidades', 'produtos', 'produto', 'artigos', 'artigo', 'objetos',
  'diversos', 'diversas', 'demais', 'inclusive', 'incluso', 'relacionados',
  'relacionadas', 'proprio', 'proprios', 'propria', 'proprias', 'uso',
  'pessoal', 'domestico', 'domestica', 'comercial', 'comerciais', 'venda',
  'compra', 'intermediacao', 'agenciamento', 'representacao', 'representantes',
  'partes', 'pecas', 'acessorios', 'novos', 'novas', 'usados', 'usadas',
  'combinados', 'combinadas', 'integrados', 'integradas', 'tecnicos', 'tecnicas',
  'tecnico', 'tecnica', 'profissionais', 'profissional', 'customizaveis',
  'customizavel', 'nao-customizaveis', 'nao-especificados', 'nao-especificadas',
  'pequeno', 'medio', 'grande', 'porte', 'tipos', 'tipo', 'forma', 'formas',
  'base', 'bases', 'meio', 'meios', 'area', 'areas', 'setor', 'setores',
  'preparacao', 'tratamento', 'processamento', 'fornecimento', 'operacao',
]);

/**
 * Extrai termos de busca relevantes de um conjunto de CNAEs para filtrar editais no PNCP.
 */
export function extrairPalavrasChaveDeCnaes(cnaes: CnaeRegistro[]): string[] {
  const termos = new Set<string>();

  for (const cnae of cnaes) {
    if (cnae.ativo_radar === false) continue;
    const descNorm = normalizarTextoPt(cnae.descricao || '');
    const tokens = descNorm
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .map((t) => t.replace(/^-+|-+$/g, ''))
      .filter((t) => t.length >= 4 && !STOPWORDS_CNAE.has(t));

    for (const token of tokens) {
      termos.add(token);
      // Adiciona raiz singular simples para melhorar aderência (ex: computadores -> computador)
      if (token.endsWith('oes') && token.length >= 7) {
        termos.add(token.slice(0, -3) + 'ao');
      } else if (token.endsWith('es') && token.length >= 7) {
        termos.add(token.slice(0, -2));
      } else if (token.endsWith('s') && token.length >= 6 && !token.endsWith('is')) {
        termos.add(token.slice(0, -1));
      }
    }
  }

  return Array.from(termos);
}

/**
 * Consulta CNPJ na Receita Federal (BrasilAPI com fallback ReceitaWS) retornando TODOS os CNAEs.
 */
export async function consultarCnpjReceitaFederal(cnpjInput: string): Promise<ConsultaCnpjResultado | null> {
  const cleanedCnpj = (cnpjInput || '').replace(/\D/g, '');
  if (cleanedCnpj.length !== 14) {
    return null;
  }

  const formattedCnpj = cleanedCnpj.replace(
    /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,
    '$1.$2.$3/$4-$5'
  );

  // 1ª Tentativa: BrasilAPI
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cleanedCnpj}`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'LicitaWeb-ERP/1.0' },
    });
    clearTimeout(timeoutId);

    if (response.ok) {
      const data = (await response.json()) as any;

      let porteNormalizado: 'ME' | 'EPP' | 'DEMAIS' = 'DEMAIS';
      const porteStr = String(data.porte || '').toUpperCase();
      if (porteStr.includes('ME') || porteStr === '01' || data.opcao_pelo_mei) {
        porteNormalizado = 'ME';
      } else if (porteStr.includes('EPP') || porteStr === '03') {
        porteNormalizado = 'EPP';
      }

      const regimeTributario = data.opcao_pelo_simples ? 'Simples Nacional' : 'Lucro Presumido';

      let telefone = '';
      if (data.ddd_telefone_1) {
        const t = String(data.ddd_telefone_1).trim();
        telefone = t.length >= 10 ? `(${t.slice(0, 2)}) ${t.slice(2)}` : t;
      }

      const cnaes: CnaeRegistro[] = [];
      if (data.cnae_fiscal || data.cnae_fiscal_descricao) {
        cnaes.push({
          codigo: formatarCodigoCnae(data.cnae_fiscal),
          descricao: String(data.cnae_fiscal_descricao || '').trim(),
          tipo: 'PRINCIPAL',
          ativo_radar: true,
        });
      }

      if (Array.isArray(data.cnaes_secundarios)) {
        for (const sec of data.cnaes_secundarios) {
          const cod = formatarCodigoCnae(sec.codigo);
          const desc = String(sec.descricao || '').trim();
          if (cod && desc && desc !== 'Não informada' && !cnaes.some((c) => c.codigo === cod)) {
            cnaes.push({
              codigo: cod,
              descricao: desc,
              tipo: 'SECUNDARIO',
              ativo_radar: true,
            });
          }
        }
      }

      return {
        origem: 'Receita Federal do Brasil (via BrasilAPI)',
        data: {
          razao_social: data.razao_social || data.nome_fantasia || '',
          nome_fantasia: data.nome_fantasia || '',
          cnpj: formattedCnpj,
          porte: porteNormalizado,
          regime_tributario: regimeTributario,
          email_contato: data.email || '',
          telefone_contato: telefone,
          endereco: {
            cep: data.cep || '',
            logradouro: data.logradouro || '',
            numero: data.numero || '',
            complemento: data.complemento || '',
            bairro: data.bairro || '',
            cidade: data.municipio || '',
            uf: data.uf || '',
          },
          cnae_principal: data.cnae_fiscal_descricao || '',
          cnaes,
          situacao_cadastral: data.descricao_situacao_cadastral || 'ATIVA',
          data_situacao: data.data_situacao_cadastral || '',
        },
      };
    }
  } catch {
    // Fallback para ReceitaWS
  }

  // 2ª Tentativa: ReceitaWS
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    const responseRws = await fetch(`https://receitaws.com.br/v1/cnpj/${cleanedCnpj}`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'LicitaWeb-ERP/1.0' },
    });
    clearTimeout(timeoutId);

    if (responseRws.ok) {
      const dataRws = (await responseRws.json()) as any;
      if (dataRws.status !== 'ERROR') {
        let porteNormalizado: 'ME' | 'EPP' | 'DEMAIS' = 'DEMAIS';
        const porteStr = String(dataRws.porte || '').toUpperCase();
        if (porteStr.includes('MICRO') || porteStr.includes('ME')) {
          porteNormalizado = 'ME';
        } else if (porteStr.includes('PEQUENO') || porteStr.includes('EPP')) {
          porteNormalizado = 'EPP';
        }

        const regime = dataRws.simples?.optante ? 'Simples Nacional' : 'Lucro Presumido';

        const cnaes: CnaeRegistro[] = [];
        if (Array.isArray(dataRws.atividade_principal)) {
          for (const p of dataRws.atividade_principal) {
            const cod = formatarCodigoCnae(p.code);
            const desc = String(p.text || '').trim();
            if (cod && desc && !desc.toLowerCase().includes('não informada')) {
              cnaes.push({
                codigo: cod,
                descricao: desc,
                tipo: 'PRINCIPAL',
                ativo_radar: true,
              });
            }
          }
        }
        if (Array.isArray(dataRws.atividades_secundarias)) {
          for (const s of dataRws.atividades_secundarias) {
            const cod = formatarCodigoCnae(s.code);
            const desc = String(s.text || '').trim();
            if (
              cod &&
              desc &&
              !desc.toLowerCase().includes('não informada') &&
              !cnaes.some((c) => c.codigo === cod)
            ) {
              cnaes.push({
                codigo: cod,
                descricao: desc,
                tipo: 'SECUNDARIO',
                ativo_radar: true,
              });
            }
          }
        }

        return {
          origem: 'Receita Federal do Brasil (via ReceitaWS)',
          data: {
            razao_social: dataRws.nome || '',
            nome_fantasia: dataRws.fantasia || '',
            cnpj: dataRws.cnpj || formattedCnpj,
            porte: porteNormalizado,
            regime_tributario: regime,
            email_contato: dataRws.email || '',
            telefone_contato: dataRws.telefone || '',
            endereco: {
              cep: dataRws.cep ? String(dataRws.cep).replace('.', '') : '',
              logradouro: dataRws.logradouro || '',
              numero: dataRws.numero || '',
              complemento: dataRws.complemento || '',
              bairro: dataRws.bairro || '',
              cidade: dataRws.municipio || '',
              uf: dataRws.uf || '',
            },
            cnae_principal: cnaes[0]?.descricao || '',
            cnaes,
            situacao_cadastral: dataRws.situacao || 'ATIVA',
          },
        };
      }
    }
  } catch {
    // Falha nos dois serviços externos
  }

  return null;
}

/**
 * Sincroniza automaticamente a tabela filtros_radar da empresa com os termos extraídos dos CNAEs ativos.
 */
export async function sincronizarFiltroRadarPorCnaes(empresaId: string, cnaes: CnaeRegistro[]) {
  const cnaesAtivos = (Array.isArray(cnaes) ? cnaes : []).filter((c) => c.ativo_radar !== false);
  const palavrasChave = extrairPalavrasChaveDeCnaes(cnaesAtivos);
  const nomeRegraPadrao = 'CNAEs da Empresa (Filtro Automático)';

  const existente = await prisma.filtroRadar.findFirst({
    where: {
      empresa_id: empresaId,
      nome_regra: nomeRegraPadrao,
      deleted_at: null,
    },
  });

  if (cnaesAtivos.length === 0) {
    if (existente) {
      await prisma.filtroRadar.update({
        where: { id: existente.id },
        data: { palavras_chave_inclusao: [], ativo: false, updated_at: new Date() },
      });
    }
    return null;
  }

  if (existente) {
    return prisma.filtroRadar.update({
      where: { id: existente.id },
      data: {
        palavras_chave_inclusao: palavrasChave,
        ativo: true,
        updated_at: new Date(),
      },
    });
  }

  return prisma.filtroRadar.create({
    data: {
      empresa_id: empresaId,
      nome_regra: nomeRegraPadrao,
      palavras_chave_inclusao: palavrasChave,
      palavras_chave_exclusao: [],
      estados_uf: [],
      modalidades: ['PREGAO_ELETRONICO', 'DISPENSA_ELETRONICA', 'CONCORRENCIA'],
      ativo: true,
    },
  });
}
