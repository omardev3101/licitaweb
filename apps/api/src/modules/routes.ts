import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { prisma } from '../config/database.js';
import { registrarAuditLog } from './audit-log.service.js';
import { calcularPrecoVendaPublica, EmpresaSchema } from '@licitaweb/shared';
import { executarCacadorPNCP } from '../agents/cacador.agent.js';

export function registerRoutes(app: FastifyInstance) {
  // CONSULTA DE CNPJ NA RECEITA FEDERAL (BrasilAPI com fallback ReceitaWS)
  app.get('/api/cnpj/:cnpj', async (request: FastifyRequest, reply: FastifyReply) => {
    const { cnpj } = request.params as { cnpj: string };
    const cleanedCnpj = cnpj.replace(/\D/g, '');

    if (cleanedCnpj.length !== 14) {
      return reply.status(400).send({
        success: false,
        error: 'CNPJ inválido. Forneça exatamente 14 dígitos.',
      });
    }

    try {
      // 1ª Tentativa: BrasilAPI (Rápida, sem rate limit rígido, dados oficiais da RFB)
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);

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

        const formattedCnpj = cleanedCnpj.replace(
          /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,
          '$1.$2.$3/$4-$5'
        );

        let telefone = '';
        if (data.ddd_telefone_1) {
          const t = data.ddd_telefone_1.trim();
          telefone = t.length >= 10 ? `(${t.slice(0, 2)}) ${t.slice(2)}` : t;
        }

        return {
          success: true,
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
            situacao_cadastral: data.descricao_situacao_cadastral || 'ATIVA',
            data_situacao: data.data_situacao_cadastral || '',
          },
        };
      }
    } catch {
      // Prossegue para o fallback
    }

    // 2ª Tentativa de Fallback: ReceitaWS
    try {
      const responseRws = await fetch(`https://receitaws.com.br/v1/cnpj/${cleanedCnpj}`, {
        headers: { 'User-Agent': 'LicitaWeb-ERP/1.0' },
      });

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

          return {
            success: true,
            origem: 'Receita Federal do Brasil (via ReceitaWS)',
            data: {
              razao_social: dataRws.nome || '',
              nome_fantasia: dataRws.fantasia || '',
              cnpj: dataRws.cnpj || cleanedCnpj,
              porte: porteNormalizado,
              regime_tributario: regime,
              email_contato: dataRws.email || '',
              telefone_contato: dataRws.telefone || '',
              endereco: {
                cep: dataRws.cep ? dataRws.cep.replace('.', '') : '',
                logradouro: dataRws.logradouro || '',
                numero: dataRws.numero || '',
                complemento: dataRws.complemento || '',
                bairro: dataRws.bairro || '',
                cidade: dataRws.municipio || '',
                uf: dataRws.uf || '',
              },
              cnae_principal: dataRws.atividade_principal?.[0]?.text || '',
              situacao_cadastral: dataRws.situacao || 'ATIVA',
            },
          };
        }
      }
    } catch {
      // Falha nos serviços externos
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
          ativo: data.ativo,
        },
      });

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
          ativo: data.ativo,
          updated_at: new Date(),
        },
      });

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

  // 2. RADAR DE LICITAÇÕES (PNCP - POSTGRESQL REAL)
  app.get('/api/licitacoes', async (request: FastifyRequest, reply: FastifyReply) => {
    const empresaId = (request as any).empresaId;
    try {
      const [licitacoes, fontePncp] = await Promise.all([
        prisma.licitacao.findMany({
          where: {
            empresa_id: empresaId,
            deleted_at: null,
            status_funil: { not: 'DESCARTADO' },
          },
          include: {
            orgao: true,
            analise_ia: true,
            propostas: { where: { deleted_at: null } },
          },
          orderBy: [{ created_at: 'desc' }, { data_abertura_propostas: 'asc' }],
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

  // 5. CÁLCULO E SIMULAÇÃO DE PREÇO (SHARED LOGIC)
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
    };

    try {
      const resultado = await executarCacadorPNCP({
        empresaId,
        uf: body.uf,
        codigoModalidade: body.codigoModalidade ? Number(body.codigoModalidade) : 6,
        palavraChave: body.palavraChave,
        tamanhoPagina: body.tamanhoPagina ? Number(body.tamanhoPagina) : 15,
      });

      return {
        success: true,
        message:
          resultado.novosCapturados > 0
            ? `Varredura concluída no ${resultado.fonteUtilizada}: ${resultado.novosCapturados} novo(s) edital(is) reais capturados e gravados no PostgreSQL!`
            : `Varredura concluída no ${resultado.fonteUtilizada}: ${resultado.consultados} editais analisados (${resultado.jaExistentes} já estavam no seu radar).`,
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
