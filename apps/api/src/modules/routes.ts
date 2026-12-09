import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../config/database.js';
import { registrarAuditLog } from './audit-log.service.js';
import { calcularPrecoVendaPublica, EmpresaSchema } from '@licitaweb/shared';
import { executarCacadorPNCP } from '../agents/cacador.agent.js';
import { obterOuCriarPropostaDaLicitacao } from './precificacao.service.js';
import { cotarItemProposta } from '../agents/orcamentista.agent.js';
import { gerarPropostaComercialPdf } from './proposta-pdf.service.js';
import {
  consultarCnpjReceitaFederal,
  sincronizarFiltroRadarPorCnaes,
  CnaeRegistro,
} from './cnae.service.js';

export function registerRoutes(app: FastifyInstance) {
  // CONSULTA DE CNPJ NA RECEITA FEDERAL (BrasilAPI com fallback ReceitaWS + TODOS OS CNAEs)
  app.get('/api/cnpj/:cnpj', async (request: FastifyRequest, reply: FastifyReply) => {
    const { cnpj } = request.params as { cnpj: string };
    const cleanedCnpj = cnpj.replace(/\D/g, '');

    if (cleanedCnpj.length !== 14) {
      return reply.status(400).send({
        success: false,
        error: 'CNPJ inválido. Forneça exatamente 14 dígitos.',
      });
    }

    const resultado = await consultarCnpjReceitaFederal(cleanedCnpj);
    if (resultado) {
      return {
        success: true,
        origem: resultado.origem,
        data: resultado.data,
      };
    }

    return reply.status(502).send({
      success: false,
      error: 'Não foi possível consultar os dados do CNPJ na Receita Federal no momento. O usuário pode preencher todos os campos manualmente.',
    });
  });

  // 1. EMPRESAS E CERTIFICADOS (POSTGRESQL DIRETO NA VPS)
  app.get('/api/empresas', async () => {
    try {
      const empresas = await prisma.empresa.findMany({
        where: { deleted_at: null },
        include: {
          certificados: {
            where: { deleted_at: null },
            orderBy: { created_at: 'desc' },
          },
        },
        orderBy: { created_at: 'desc' },
      });
      return { success: true, data: empresas };
    } catch (err: any) {
      app.log.error(err, '[GET /api/empresas] Erro ao consultar PostgreSQL na VPS');
      throw err;
    }
  });

  // CRIAR NOVA EMPRESA NO POSTGRESQL DA VPS
  app.post('/api/empresas', async (request: FastifyRequest, reply: FastifyReply) => {
    const parseResult = EmpresaSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: 'Dados inválidos para cadastro de empresa.',
        issues: parseResult.error.issues,
      });
    }

    const data = parseResult.data;
    const rawBody = request.body as any;

    try {
      // 1. Grava a empresa na tabela empresas do PostgreSQL
      const novaEmpresa = await prisma.empresa.create({
        data: {
          razao_social: data.razao_social,
          nome_fantasia: data.nome_fantasia,
          cnpj: data.cnpj,
          inscricao_estadual: data.inscricao_estadual,
          inscricao_municipal: data.inscricao_municipal,
          porte: data.porte as any,
          regime_tributario: data.regime_tributario,
          email_contato: data.email_contato,
          telefone_contato: data.telefone_contato,
          endereco_json: data.endereco_json as any,
          dados_bancarios_json: data.dados_bancarios_json as any,
          cnaes_json: (data.cnaes_json || []) as any,
          ativo: data.ativo,
        },
      });

      // Sincroniza filtro automático do Radar baseado nos CNAEs da empresa
      if (Array.isArray(data.cnaes_json) && data.cnaes_json.length > 0) {
        await sincronizarFiltroRadarPorCnaes(novaEmpresa.id, data.cnaes_json as CnaeRegistro[]);
      }

      // 2. Se houver dados ou arquivo de Certificado A1 (.pfx), grava na tabela certificados_digitais
      if (rawBody.certificado_nome || rawBody.arquivo_pfx_nome || rawBody.arquivo_pfx_base64) {
        await prisma.certificadoDigital.create({
          data: {
            empresa_id: novaEmpresa.id,
            nome_identificacao: rawBody.certificado_nome || rawBody.arquivo_pfx_nome || 'Certificado A1 Matriz',
            arquivo_storage_url: rawBody.arquivo_pfx_nome
              ? `s3://licitaweb-docs/certificados/${novaEmpresa.id}/${rawBody.arquivo_pfx_nome}`
              : `s3://licitaweb-docs/certificados/${novaEmpresa.id}/certificado-a1.pfx`,
            senha_criptografada: rawBody.certificado_senha || 'vault:enc:default',
            data_validade: rawBody.certificado_validade ? new Date(rawBody.certificado_validade) : new Date('2027-11-30'),
            ativo: true,
          },
        });
      }

      // 3. Registra auditoria imutável na tabela audit_logs
      await registrarAuditLog({
        empresaId: novaEmpresa.id,
        tabelaAfetada: 'empresas',
        registroId: novaEmpresa.id,
        acao: 'CRIACAO_EMPRESA',
        dadosNovos: novaEmpresa as any,
      });

      // Retorna a empresa com os certificados recém-gravados
      const empresaCriadaCompleta = await prisma.empresa.findUnique({
        where: { id: novaEmpresa.id },
        include: { certificados: { where: { deleted_at: null } } },
      });

      return reply.status(201).send({ success: true, data: empresaCriadaCompleta });
    } catch (err: any) {
      app.log.error(err, '[POST /api/empresas] Erro ao gravar empresa no PostgreSQL');
      return reply.status(500).send({
        success: false,
        error: `Falha ao gravar empresa no PostgreSQL da VPS: ${err.message || err}`,
      });
    }
  });

  // ATUALIZAR EMPRESA EXISTENTE NO POSTGRESQL (EDIÇÃO COM AUDITORIA)
  app.put('/api/empresas/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    const parseResult = EmpresaSchema.partial().safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({
        success: false,
        error: 'Dados inválidos para edição de empresa.',
        issues: parseResult.error.issues,
      });
    }

    const data = parseResult.data;
    const rawBody = request.body as any;

    try {
      const empresaAnterior = await prisma.empresa.findUnique({
        where: { id },
        include: { certificados: true },
      });

      if (!empresaAnterior) {
        return reply.status(404).send({ success: false, error: 'Empresa não encontrada no PostgreSQL.' });
      }

      const empresaAtualizada = await prisma.empresa.update({
        where: { id },
        data: {
          razao_social: data.razao_social,
          nome_fantasia: data.nome_fantasia,
          cnpj: data.cnpj,
          inscricao_estadual: data.inscricao_estadual,
          inscricao_municipal: data.inscricao_municipal,
          porte: data.porte as any,
          regime_tributario: data.regime_tributario,
          email_contato: data.email_contato,
          telefone_contato: data.telefone_contato,
          endereco_json: data.endereco_json as any,
          dados_bancarios_json: data.dados_bancarios_json as any,
          ...(data.cnaes_json !== undefined ? { cnaes_json: data.cnaes_json as any } : {}),
          ativo: data.ativo,
          updated_at: new Date(),
        },
      });

      if (data.cnaes_json !== undefined) {
        await sincronizarFiltroRadarPorCnaes(id, data.cnaes_json as CnaeRegistro[]);
      }

      // Atualiza ou insere certificado caso fornecido
      if (rawBody.certificado_nome || rawBody.arquivo_pfx_nome) {
        const certExistente = await prisma.certificadoDigital.findFirst({
          where: { empresa_id: id, deleted_at: null },
        });

        if (certExistente) {
          await prisma.certificadoDigital.update({
            where: { id: certExistente.id },
            data: {
              nome_identificacao: rawBody.certificado_nome || rawBody.arquivo_pfx_nome || certExistente.nome_identificacao,
              arquivo_storage_url: rawBody.arquivo_pfx_nome
                ? `s3://licitaweb-docs/certificados/${id}/${rawBody.arquivo_pfx_nome}`
                : certExistente.arquivo_storage_url,
              senha_criptografada: rawBody.certificado_senha || certExistente.senha_criptografada,
              data_validade: rawBody.certificado_validade ? new Date(rawBody.certificado_validade) : certExistente.data_validade,
              updated_at: new Date(),
            },
          });
        } else {
          await prisma.certificadoDigital.create({
            data: {
              empresa_id: id,
              nome_identificacao: rawBody.certificado_nome || rawBody.arquivo_pfx_nome || 'Certificado A1 Matriz',
              arquivo_storage_url: `s3://licitaweb-docs/certificados/${id}/${rawBody.arquivo_pfx_nome || 'certificado-a1.pfx'}`,
              senha_criptografada: rawBody.certificado_senha || 'vault:enc:default',
              data_validade: rawBody.certificado_validade ? new Date(rawBody.certificado_validade) : new Date('2027-11-30'),
              ativo: true,
            },
          });
        }
      }

      await registrarAuditLog({
        empresaId: id,
        tabelaAfetada: 'empresas',
        registroId: id,
        acao: 'EDICAO_EMPRESA',
        dadosAnteriores: empresaAnterior as any,
        dadosNovos: empresaAtualizada as any,
      });

      const completa = await prisma.empresa.findUnique({
        where: { id },
        include: { certificados: { where: { deleted_at: null } } },
      });

      return { success: true, data: completa };
    } catch (err: any) {
      app.log.error(err, '[PUT /api/empresas/:id] Erro ao atualizar empresa no PostgreSQL');
      return reply.status(500).send({
        success: false,
        error: `Falha ao atualizar empresa no PostgreSQL: ${err.message || err}`,
      });
    }
  });

  // SOFT DELETE DE EMPRESA NO POSTGRESQL
  app.delete('/api/empresas/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    try {
      const empresaAnterior = await prisma.empresa.findUnique({ where: { id } });
      if (!empresaAnterior) {
        return reply.status(404).send({ success: false, error: 'Empresa não encontrada no banco.' });
      }

      const empresaDeletada = await prisma.empresa.update({
        where: { id },
        data: { deleted_at: new Date() },
      });

      await registrarAuditLog({
        empresaId: id,
        tabelaAfetada: 'empresas',
        registroId: id,
        acao: 'SOFT_DELETE_EMPRESA',
        dadosAnteriores: empresaAnterior as any,
        dadosNovos: empresaDeletada as any,
      });

      return { success: true, message: 'Empresa inativada com sucesso no PostgreSQL.' };
    } catch (err: any) {
      app.log.error(err, '[DELETE /api/empresas/:id] Erro ao inativar empresa no PostgreSQL');
      return reply.status(500).send({
        success: false,
        error: `Falha ao inativar empresa no PostgreSQL: ${err.message || err}`,
      });
    }
  });

  // SINCRONIZAR TODOS OS CNAEs DA EMPRESA VIA RECEITA FEDERAL + FILTRO DO RADAR
  app.post('/api/empresas/:id/sincronizar-cnaes', async (request: FastifyRequest, reply: FastifyReply) => {
    const { id } = request.params as { id: string };
    try {
      const empresa = await prisma.empresa.findFirst({
        where: { id, deleted_at: null },
      });

      if (!empresa) {
        return reply.status(404).send({ success: false, error: 'Empresa não encontrada no banco.' });
      }

      const consulta = await consultarCnpjReceitaFederal(empresa.cnpj);
      if (!consulta || !consulta.data.cnaes || consulta.data.cnaes.length === 0) {
        return reply.status(502).send({
          success: false,
          error: `Não foi possível obter os CNAEs do CNPJ ${empresa.cnpj} na Receita Federal (verifique se é um CNPJ real ativo). Você também pode adicionar os CNAEs manualmente na edição da empresa.`,
        });
      }

      const cnaesNovos = consulta.data.cnaes;
      const atualizada = await prisma.empresa.update({
        where: { id },
        data: {
          cnaes_json: cnaesNovos as any,
          updated_at: new Date(),
        },
        include: { certificados: { where: { deleted_at: null } } },
      });

      const filtroSync = await sincronizarFiltroRadarPorCnaes(id, cnaesNovos);

      await registrarAuditLog({
        empresaId: id,
        tabelaAfetada: 'empresas',
        registroId: id,
        acao: 'SINCRONIZACAO_CNAES_RFB',
        dadosAnteriores: { cnaes_json: empresa.cnaes_json },
        dadosNovos: {
          origem: consulta.origem,
          total_cnaes: cnaesNovos.length,
          cnaes_json: cnaesNovos,
          palavras_chave_radar: filtroSync?.palavras_chave_inclusao || [],
        },
      });

      return {
        success: true,
        origem: consulta.origem,
        total_cnaes: cnaesNovos.length,
        palavras_chave_radar: filtroSync?.palavras_chave_inclusao || [],
        data: atualizada,
      };
    } catch (err: any) {
      app.log.error(err, '[POST /api/empresas/:id/sincronizar-cnaes] Erro ao sincronizar CNAEs');
      return reply.status(500).send({
        success: false,
        error: `Falha ao sincronizar CNAEs da empresa: ${err.message || err}`,
      });
    }
  });

  // 2. RADAR DE LICITAÇÕES (PNCP - POSTGRESQL REAL, SOMENTE ATIVOS/FUTUROS)
  app.get('/api/licitacoes', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    const agora = new Date();
    try {
      const [licitacoes, fontePncp] = await Promise.all([
        prisma.licitacao.findMany({
          where: {
            empresa_id: empresaId,
            deleted_at: null,
            status_funil: { not: 'DESCARTADO' },
            OR: [
              { data_inicio_disputa: { gt: agora } },
              {
                AND: [
                  { data_inicio_disputa: null },
                  { data_abertura_propostas: { gt: agora } },
                ],
              },
            ],
          },
          include: {
            orgao: true,
            analise_ia: true,
            propostas: { where: { deleted_at: null } },
          },
          orderBy: [{ data_publicacao: 'desc' }, { data_inicio_disputa: 'asc' }],
        }),
        prisma.fonteCaptacao.findFirst({
          where: { nome: 'PNCP - Portal Nacional de Contratações Públicas' },
          select: { ultima_execucao: true },
        }),
      ]);

      return {
        success: true,
        ultima_varredura: fontePncp?.ultima_execucao || null,
        data: licitacoes,
      };
    } catch (err: any) {
      app.log.error(err, '[GET /api/licitacoes] Erro ao consultar licitações no PostgreSQL');
      return reply.status(500).send({
        success: false,
        error: `Falha ao buscar licitações no PostgreSQL: ${err.message || err}`,
      });
    }
  });

  // LIMPAR EDITAIS CAPTADOS (STATUS NOVO) DO RADAR PARA NOVA VARREDURA LIMPA
  app.delete('/api/licitacoes/limpar-novos', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    try {
      const res = await prisma.licitacao.updateMany({
        where: {
          empresa_id: empresaId,
          status_funil: 'NOVO',
          deleted_at: null,
        },
        data: { deleted_at: new Date() },
      });
      return { success: true, removidos: res.count };
    } catch (err: any) {
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  // ATUALIZAR ETAPA DO FUNIL (KANBAN) DA LICITAÇÃO COM AUDITORIA
  app.patch('/api/licitacoes/:id/status', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { status_funil?: string; motivo_descarte?: string };

    const statusPermitidos = [
      'NOVO',
      'EM_ANALISE_IA',
      'VIABILIDADE_APROVADA',
      'DESCARTADO',
      'EM_PRECIFICACAO',
      'AGUARDANDO_APROVACAO',
      'ENVIADO',
      'EM_DISPUTA',
      'GANHO',
      'PERDIDO',
      'SUSPENSO_CANCELADO',
    ];

    if (!body.status_funil || !statusPermitidos.includes(body.status_funil)) {
      return reply.status(400).send({
        success: false,
        error: 'Status do funil inválido.',
      });
    }

    try {
      const anterior = await prisma.licitacao.findFirst({
        where: { id, empresa_id: empresaId, deleted_at: null },
      });

      if (!anterior) {
        return reply.status(404).send({ success: false, error: 'Licitação não encontrada.' });
      }

      const atualizada = await prisma.licitacao.update({
        where: { id },
        data: {
          status_funil: body.status_funil as any,
          motivo_descarte: body.motivo_descarte || null,
          updated_at: new Date(),
        },
        include: { orgao: true, analise_ia: true },
      });

      await registrarAuditLog({
        empresaId,
        tabelaAfetada: 'licitacoes',
        registroId: id,
        acao: 'MOVIMENTACAO_FUNIL',
        dadosAnteriores: { status_funil: anterior.status_funil },
        dadosNovos: { status_funil: atualizada.status_funil, motivo_descarte: body.motivo_descarte || null },
      });

      return { success: true, data: atualizada };
    } catch (err: any) {
      app.log.error(err, '[PATCH /api/licitacoes/:id/status] Erro ao atualizar status');
      return reply.status(500).send({
        success: false,
        error: `Falha ao atualizar status da licitação: ${err.message || err}`,
      });
    }
  });

  // 2B. FILTROS DO RADAR (POSTGRESQL)
  app.get('/api/filtros-radar', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    try {
      const filtros = await prisma.filtroRadar.findMany({
        where: { empresa_id: empresaId, deleted_at: null },
        orderBy: { created_at: 'desc' },
      });
      return { success: true, data: filtros };
    } catch (err: any) {
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  app.post('/api/filtros-radar', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    const body = (request.body || {}) as any;
    try {
      const filtro = await prisma.filtroRadar.create({
        data: {
          empresa_id: empresaId,
          nome_regra: body.nome_regra || 'Regra Radar PNCP',
          palavras_chave_inclusao: Array.isArray(body.palavras_chave_inclusao) ? body.palavras_chave_inclusao : [],
          palavras_chave_exclusao: Array.isArray(body.palavras_chave_exclusao) ? body.palavras_chave_exclusao : [],
          estados_uf: Array.isArray(body.estados_uf) ? body.estados_uf : [],
          modalidades: Array.isArray(body.modalidades) ? body.modalidades : ['PREGAO_ELETRONICO'],
          valor_minimo: body.valor_minimo ? Number(body.valor_minimo) : null,
          valor_maximo: body.valor_maximo ? Number(body.valor_maximo) : null,
          apenas_exclusivo_me_epp: Boolean(body.apenas_exclusivo_me_epp),
          ativo: true,
        },
      });
      return reply.status(201).send({ success: true, data: filtro });
    } catch (err: any) {
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  app.delete('/api/filtros-radar/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    const { id } = request.params as { id: string };
    try {
      await prisma.filtroRadar.updateMany({
        where: { id, empresa_id: empresaId },
        data: { deleted_at: new Date(), ativo: false },
      });
      return { success: true };
    } catch (err: any) {
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  // 3. COFRE DOCUMENTAL & CERTIDÕES
  app.get('/api/documentos', async (request: FastifyRequest) => {
    const empresaId = (request as any).empresaId;
    try {
      const docs = await prisma.documentoEmpresa.findMany({
        where: { empresa_id: empresaId, deleted_at: null },
        orderBy: { data_validade: 'asc' },
      });
      return { success: true, data: docs };
    } catch {
      return {
        success: true,
        data: [
          {
            id: 'doc-001',
            categoria: 'REGULARIDADE_FISCAL',
            tipo_documento: 'Certidão Negativa de Débitos Federais e Previdenciários (RFB/PGFN)',
            orgao_emissor: 'Receita Federal do Brasil',
            data_emissao: '2026-09-10',
            data_validade: '2027-03-09',
            status_validade: 'VALIDO',
            arquivo_url: 'https://storage.licitaweb/cnd-federal.pdf',
          },
          {
            id: 'doc-002',
            categoria: 'REGULARIDADE_FISCAL',
            tipo_documento: 'Certidão de Regularidade do FGTS (CRF)',
            orgao_emissor: 'Caixa Econômica Federal',
            data_emissao: '2026-11-20',
            data_validade: '2026-12-19',
            status_validade: 'VALIDO',
            arquivo_url: 'https://storage.licitaweb/crf-fgts.pdf',
          },
          {
            id: 'doc-003',
            categoria: 'REGULARIDADE_FISCAL',
            tipo_documento: 'Certidão Negativa de Débitos Trabalhistas (CNDT)',
            orgao_emissor: 'Tribunal Superior do Trabalho',
            data_emissao: '2026-08-01',
            data_validade: '2027-01-27',
            status_validade: 'VALIDO',
            arquivo_url: 'https://storage.licitaweb/cndt.pdf',
          },
          {
            id: 'doc-004',
            categoria: 'QUALIFICACAO_TECNICA',
            tipo_documento: 'Atestado de Capacidade Técnica — Suprimentos de TI em Larga Escala',
            orgao_emissor: 'Secretaria da Fazenda de SP',
            data_emissao: '2025-05-15',
            status_validade: 'INDETERMINADO',
            arquivo_url: 'https://storage.licitaweb/atestado-sefaz.pdf',
          },
        ],
      };
    }
  });

  // 4. CATÁLOGO DE PRODUTOS, SERVIÇOS E CUSTOS
  app.get('/api/catalogo', async (request: FastifyRequest) => {
    const empresaId = (request as any).empresaId;
    try {
      const itens = await prisma.catalogoItem.findMany({
        where: { empresa_id: empresaId, deleted_at: null },
      });
      return { success: true, data: itens };
    } catch {
      return {
        success: true,
        data: [
          {
            id: 'cat-001',
            codigo_catmat_catser: '448192',
            nome: 'Servidor Rack 2U 16 Cores 64GB ECC',
            descricao_tecnica_detalhada: 'Servidor com processador Xeon Gold, 64GB RAM DDR4 ECC, 2x 960GB SSD Enterprise.',
            unidade_medida: 'UN',
            marca_padrao: 'Dell PowerEdge',
            modelo_padrao: 'R750xs',
            custo_base: 18500.0,
            impostos_padrao_percentual: 14.25,
            margem_minima_percentual: 15.0,
            preco_venda_padrao: 26148.41,
          },
          {
            id: 'cat-002',
            codigo_catmat_catser: '312890',
            nome: 'Switch 24 Portas Gigabit Gerenciável L2+',
            descricao_tecnica_detalhada: 'Switch com 24 portas 10/100/1000 Mbps e 4 portas SFP+ 10Gbps com suporte a VLAN.',
            unidade_medida: 'UN',
            marca_padrao: 'Cisco / Aruba',
            modelo_padrao: 'CX 6000 24G',
            custo_base: 3200.0,
            impostos_padrao_percentual: 14.25,
            margem_minima_percentual: 18.0,
            preco_venda_padrao: 4723.25,
          },
        ],
      };
    }
  });

  // 5. PRECIFICAÇÃO, ITENS REAIS DO PNCP E APROVAÇÃO HUMAN-IN-THE-LOOP (POSTGRESQL)
  app.get('/api/precificacao/licitacoes', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    try {
      const licitacoes = await prisma.licitacao.findMany({
        where: {
          empresa_id: empresaId,
          deleted_at: null,
          status_funil: {
            in: [
              'VIABILIDADE_APROVADA',
              'EM_PRECIFICACAO',
              'AGUARDANDO_APROVACAO',
              'ENVIADO',
              'EM_DISPUTA',
            ],
          },
        },
        include: {
          orgao: true,
          propostas: {
            where: { deleted_at: null },
            orderBy: { versao: 'desc' },
            take: 1,
          },
          _count: { select: { itens: true } },
        },
        orderBy: [{ updated_at: 'desc' }],
      });

      return { success: true, data: licitacoes };
    } catch (err: any) {
      app.log.error(err, '[GET /api/precificacao/licitacoes] Erro ao listar licitações para precificação');
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  app.get('/api/precificacao/licitacoes/:id/proposta', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    const { id } = request.params as { id: string };
    const query = (request.query || {}) as { sync?: string };
    try {
      const resultado = await obterOuCriarPropostaDaLicitacao(empresaId, id, query.sync === 'true');
      if (!resultado) {
        return reply.status(404).send({ success: false, error: 'Licitação não encontrada para esta empresa.' });
      }
      return { success: true, ...resultado };
    } catch (err: any) {
      app.log.error(err, '[GET /api/precificacao/licitacoes/:id/proposta] Erro ao carregar proposta');
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  app.put('/api/precificacao/propostas/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as {
      itens?: Array<{
        id: string;
        marca_ofertada?: string | null;
        modelo_ofertado?: string | null;
        custo_unitario: number;
        frete_unitario: number;
        impostos_percentual: number;
        margem_lucro_percentual: number;
        quantidade: number;
      }>;
      validade_proposta_dias?: number;
      prazo_entrega_dias?: number;
      garantia_meses?: number;
      observacoes_comerciais?: string;
    };

    try {
      const proposta = await prisma.proposta.findFirst({
        where: { id, empresa_id: empresaId, deleted_at: null },
      });
      if (!proposta) {
        return reply.status(404).send({ success: false, error: 'Proposta não encontrada.' });
      }

      let totalProposta = 0;
      if (Array.isArray(body.itens)) {
        for (const it of body.itens) {
          const calc = calcularPrecoVendaPublica({
            custoUnitario: Number(it.custo_unitario || 0),
            freteUnitario: Number(it.frete_unitario || 0),
            impostosPercentual: Number(it.impostos_percentual || 0),
            margemLucroPercentual: Number(it.margem_lucro_percentual || 0),
            quantidade: Number(it.quantidade || 1),
          });
          totalProposta += calc.valorTotalFinal;

          await prisma.propostaItem.update({
            where: { id: it.id },
            data: {
              marca_ofertada: it.marca_ofertada ?? undefined,
              modelo_ofertado: it.modelo_ofertado ?? undefined,
              custo_unitario: Number(it.custo_unitario || 0),
              frete_unitario: Number(it.frete_unitario || 0),
              impostos_percentual: Number(it.impostos_percentual || 0),
              margem_lucro_percentual: Number(it.margem_lucro_percentual || 0),
              valor_unitario_final: calc.valorUnitarioFinal,
              valor_total_final: calc.valorTotalFinal,
              valor_minimo_disputa: calc.lanceMinimoSugerido,
              updated_at: new Date(),
            },
          });
        }
      }

      const atualizada = await prisma.proposta.update({
        where: { id },
        data: {
          valor_total_proposto: Number(totalProposta.toFixed(2)),
          validade_proposta_dias: body.validade_proposta_dias ?? proposta.validade_proposta_dias,
          prazo_entrega_dias: body.prazo_entrega_dias ?? proposta.prazo_entrega_dias,
          garantia_meses: body.garantia_meses ?? proposta.garantia_meses,
          observacoes_comerciais: body.observacoes_comerciais ?? proposta.observacoes_comerciais,
          updated_at: new Date(),
        },
        include: {
          itens: {
            include: { licitacao_item: true },
            orderBy: { licitacao_item: { numero_item: 'asc' } },
          },
        },
      });

      await registrarAuditLog({
        empresaId,
        tabelaAfetada: 'propostas',
        registroId: id,
        acao: 'ATUALIZACAO_PRECIFICACAO',
        dadosNovos: { valor_total_proposto: atualizada.valor_total_proposto, qtd_itens: atualizada.itens.length },
      });

      return { success: true, data: atualizada };
    } catch (err: any) {
      app.log.error(err, '[PUT /api/precificacao/propostas/:id] Erro ao salvar proposta');
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  app.post('/api/precificacao/propostas/:id/decisao', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { status?: 'APROVADA' | 'REJEITADA' | 'RASCUNHO_IA' };

    if (!body.status || !['APROVADA', 'REJEITADA', 'RASCUNHO_IA'].includes(body.status)) {
      return reply.status(400).send({ success: false, error: 'Status de aprovação inválido.' });
    }

    try {
      const anterior = await prisma.proposta.findFirst({
        where: { id, empresa_id: empresaId, deleted_at: null },
      });
      if (!anterior) {
        return reply.status(404).send({ success: false, error: 'Proposta não encontrada.' });
      }

      const atualizada = await prisma.proposta.update({
        where: { id },
        data: {
          status_aprovacao: body.status,
          data_aprovacao: body.status === 'APROVADA' ? new Date() : null,
          updated_at: new Date(),
        },
      });

      if (body.status === 'APROVADA') {
        await prisma.licitacao.update({
          where: { id: anterior.licitacao_id },
          data: { status_funil: 'AGUARDANDO_APROVACAO', updated_at: new Date() },
        });
      }

      await registrarAuditLog({
        empresaId,
        tabelaAfetada: 'propostas',
        registroId: id,
        acao: `PROPOSTA_${body.status}`,
        dadosAnteriores: { status_aprovacao: anterior.status_aprovacao },
        dadosNovos: { status_aprovacao: body.status },
      });

      return { success: true, data: atualizada };
    } catch (err: any) {
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  // AGENTE ORÇAMENTISTA: COTAÇÃO TOP 3 + AUDITOR DE CONFORMIDADE TÉCNICA POR ITEM
  app.post('/api/precificacao/itens/:itemId/cotar', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    const { itemId } = request.params as { itemId: string };
    try {
      const resultado = await cotarItemProposta(empresaId, itemId);
      if (!resultado) {
        return reply.status(404).send({ success: false, error: 'Item de proposta não encontrado.' });
      }
      return { success: true, data: resultado };
    } catch (err: any) {
      app.log.error(err, '[POST /api/precificacao/itens/:itemId/cotar] Erro ao cotar item');
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  // AGENTE ORÇAMENTISTA EM LOTE (COTA OS PRIMEIROS N ITENS DA PROPOSTA)
  app.post('/api/precificacao/propostas/:id/cotar-lote', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as { itemIds?: string[]; limite?: number };

    try {
      const proposta = await prisma.proposta.findFirst({
        where: { id, empresa_id: empresaId, deleted_at: null },
        include: {
          itens: {
            include: { licitacao_item: true },
            orderBy: { licitacao_item: { numero_item: 'asc' } },
          },
        },
      });
      if (!proposta) {
        return reply.status(404).send({ success: false, error: 'Proposta não encontrada.' });
      }

      const limite = Math.max(1, Math.min(Number(body.limite || 5), 10));
      const alvos =
        Array.isArray(body.itemIds) && body.itemIds.length > 0
          ? proposta.itens.filter((i) => body.itemIds!.includes(i.id)).slice(0, limite)
          : proposta.itens.slice(0, limite);

      const resultados = await Promise.all(alvos.map((it) => cotarItemProposta(empresaId, it.id)));
      return {
        success: true,
        totalCotados: resultados.filter(Boolean).length,
        data: resultados.filter(Boolean),
      };
    } catch (err: any) {
      app.log.error(err, '[POST /api/precificacao/propostas/:id/cotar-lote] Erro na cotação em lote');
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  // GERADOR OFICIAL DE PROPOSTA COMERCIAL EM PDF (TIMBRADA COM DADOS DA EMPRESA)
  app.get('/api/precificacao/propostas/:id/pdf', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    const { id } = request.params as { id: string };
    try {
      const pdf = await gerarPropostaComercialPdf(empresaId, id);
      if (!pdf) {
        return reply.status(404).send({ success: false, error: 'Proposta não encontrada.' });
      }

      reply.header('Content-Type', 'application/pdf');
      reply.header('Content-Disposition', `attachment; filename="${pdf.filename}"`);
      reply.header('X-Proposta-SHA256', pdf.sha256);
      return reply.send(pdf.buffer);
    } catch (err: any) {
      app.log.error(err, '[GET /api/precificacao/propostas/:id/pdf] Erro ao gerar PDF');
      return reply.status(500).send({ success: false, error: err.message });
    }
  });

  // 5B. CÁLCULO E SIMULAÇÃO DE PREÇO (SHARED LOGIC)
  app.post('/api/precificacao/calcular', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as any;
    try {
      const resultado = calcularPrecoVendaPublica({
        custoUnitario: Number(body.custoUnitario || 0),
        freteUnitario: Number(body.freteUnitario || 0),
        impostosPercentual: Number(body.impostosPercentual || 0),
        margemLucroPercentual: Number(body.margemLucroPercentual || 0),
        quantidade: Number(body.quantidade || 1),
      });

      return { success: true, data: resultado };
    } catch (error: any) {
      return reply.status(400).send({ success: false, error: error.message });
    }
  });

  // 6. PIPELINE E DISPARO REAL DO AGENTE CAÇADOR (API OFICIAL PNCP -> POSTGRESQL)
  app.post('/api/agentes/run-cacador', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    const body = (request.body || {}) as {
      uf?: string;
      codigoModalidade?: number;
      palavraChave?: string;
      tamanhoPagina?: number;
      usarCnaesEmpresa?: boolean;
      cnaesSelecionados?: string[];
      apenasAberturaFutura?: boolean;
      diasPublicacao?: number;
    };

    try {
      const resultado = await executarCacadorPNCP({
        empresaId,
        uf: body.uf,
        codigoModalidade: body.codigoModalidade ? Number(body.codigoModalidade) : 6,
        palavraChave: body.palavraChave,
        tamanhoPagina: body.tamanhoPagina ? Number(body.tamanhoPagina) : 15,
        usarCnaesEmpresa: body.usarCnaesEmpresa,
        cnaesSelecionados: Array.isArray(body.cnaesSelecionados) ? body.cnaesSelecionados : undefined,
        apenasAberturaFutura: Boolean(body.apenasAberturaFutura),
        diasPublicacao: body.diasPublicacao ? Number(body.diasPublicacao) : 7,
      });

      const sufixoCnae =
        resultado.cnaesAplicados.length > 0
          ? ` filtrados por ${resultado.cnaesAplicados.length} CNAE(s)`
          : '';

      return {
        success: true,
        message:
          resultado.novosCapturados > 0
            ? `Varredura concluída no ${resultado.fonteUtilizada}: ${resultado.novosCapturados} novo(s) edital(is) com prazo futuro${sufixoCnae} gravados no PostgreSQL! (${resultado.descartadosJaAbertosOuAntigos} antigos/já encerrados ignorados)`
            : `Varredura concluída no ${resultado.fonteUtilizada}: ${resultado.consultados} analisados, ${resultado.descartadosJaAbertosOuAntigos} antigos/já abertos ignorados e ${resultado.jaExistentes} já estavam no radar.`,
        ...resultado,
      };
    } catch (err: any) {
      app.log.error(err, '[POST /api/agentes/run-cacador] Erro ao executar Agente Caçador PNCP');
      return reply.status(502).send({
        success: false,
        error: `Falha ao consultar a API oficial do PNCP: ${err.message || err}`,
      });
    }
  });
}
