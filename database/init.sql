CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$ LANGUAGE plpgsql;

CREATE TYPE porte_empresa_enum AS ENUM ('ME', 'EPP', 'DEMAIS');
CREATE TYPE perfil_usuario_enum AS ENUM ('ADMIN', 'ANALISTA', 'ORCAMENTISTA', 'JURIDICO', 'DIRETOR');
CREATE TYPE categoria_doc_enum AS ENUM ('HABILITACAO_JURIDICA', 'REGULARIDADE_FISCAL', 'QUALIFICACAO_ECONOMICA', 'QUALIFICACAO_TECNICA', 'DECLARACAO');
CREATE TYPE status_validade_enum AS ENUM ('VALIDO', 'VENCENDO', 'VENCIDO', 'INDETERMINADO');
CREATE TYPE origem_chunk_enum AS ENUM ('ATESTADO_EMPRESA', 'EDITAL_LICITACAO');
CREATE TYPE tipo_integracao_enum AS ENUM ('API', 'SCRAPER');
CREATE TYPE esfera_orgao_enum AS ENUM ('FEDERAL', 'ESTADUAL', 'MUNICIPAL', 'OUTRO');
CREATE TYPE modalidade_licitacao_enum AS ENUM ('PREGAO_ELETRONICO', 'DISPENSA_ELETRONICA', 'CONCORRENCIA', 'CREDENCIAMENTO', 'OUTRA');
CREATE TYPE status_funil_enum AS ENUM (
    'NOVO', 'EM_ANALISE_IA', 'VIABILIDADE_APROVADA', 'DESCARTADO',
    'EM_PRECIFICACAO', 'AGUARDANDO_APROVACAO', 'ENVIADO',
    'EM_DISPUTA', 'GANHO', 'PERDIDO', 'SUSPENSO_CANCELADO'
);
CREATE TYPE tipo_arquivo_licitacao_enum AS ENUM ('EDITAL', 'TERMO_REFERENCIA', 'ANEXO', 'MINUTA_CONTRATO', 'PLANILHA_ORCAMENTARIA', 'ESCLARECIMENTO');
CREATE TYPE status_aprovacao_proposta_enum AS ENUM ('RASCUNHO_IA', 'REVISAO_HUMANA', 'APROVADA', 'REJEITADA');
CREATE TYPE status_envio_enum AS ENUM ('PENDENTE', 'EXECUTANDO', 'SUCESSO', 'ERRO_CAPTCHA', 'ERRO_PORTAL', 'MANUAL_CONCLUIDO');
CREATE TYPE status_resultado_enum AS ENUM ('ARREMATADO', 'HABILITADO', 'INABILITADO', 'EM_RECURSO', 'HOMOLOGADO', 'FRACASSADO', 'DESERTO');
CREATE TYPE status_contrato_enum AS ENUM ('VIGENTE', 'ENCERRADO', 'ADITIVADO', 'RESCINDIDO');

-- MÓDULO 1: CORE & MULTI-EMPRESA
CREATE TABLE empresas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    razao_social VARCHAR(255) NOT NULL,
    nome_fantasia VARCHAR(255),
    cnpj VARCHAR(18) NOT NULL UNIQUE,
    inscricao_estadual VARCHAR(50),
    inscricao_municipal VARCHAR(50),
    porte porte_empresa_enum NOT NULL DEFAULT 'DEMAIS',
    regime_tributario VARCHAR(50) NOT NULL,
    email_contato VARCHAR(255),
    telefone_contato VARCHAR(50),
    endereco_json JSONB NOT NULL DEFAULT '{}',
    dados_bancarios_json JSONB NOT NULL DEFAULT '{}',
    cnaes_json JSONB NOT NULL DEFAULT '[]',
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE TABLE certificados_digitais (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    nome_identificacao VARCHAR(150) NOT NULL,
    arquivo_storage_url TEXT NOT NULL,
    senha_criptografada TEXT NOT NULL,
    data_emissao DATE,
    data_validade DATE NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE TABLE usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    senha_hash TEXT NOT NULL,
    perfil perfil_usuario_enum NOT NULL DEFAULT 'ANALISTA',
    telefone_whatsapp VARCHAR(30),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ultimo_login TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE TABLE empresa_usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(usuario_id, empresa_id)
);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID REFERENCES empresas(id) ON DELETE SET NULL,
    usuario_id UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    agente_ia_nome VARCHAR(100),
    tabela_afetada VARCHAR(100) NOT NULL,
    registro_id UUID NOT NULL,
    acao VARCHAR(50) NOT NULL,
    dados_anteriores_json JSONB,
    dados_novos_json JSONB,
    ip_origem VARCHAR(45),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- MÓDULO 2: COFRE DOCUMENTAL & RAG
CREATE TABLE documentos_empresa (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    categoria categoria_doc_enum NOT NULL,
    tipo_documento VARCHAR(150) NOT NULL,
    numero_documento VARCHAR(100),
    orgao_emissor VARCHAR(150),
    data_emissao DATE,
    data_validade DATE,
    status_validade status_validade_enum NOT NULL DEFAULT 'VALIDO',
    arquivo_url TEXT NOT NULL,
    texto_extraido TEXT,
    observacoes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE TABLE documentos_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    origem_tipo origem_chunk_enum NOT NULL,
    origem_id UUID NOT NULL,
    conteudo_texto TEXT NOT NULL,
    embedding VECTOR(1536),
    metadados_json JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_documentos_chunks_embedding ON documentos_chunks USING hnsw (embedding vector_cosine_ops);

-- MÓDULO 3: CATÁLOGO & FORNECEDORES
CREATE TABLE categorias_catalogo (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    nome VARCHAR(150) NOT NULL,
    codigo_catmat_catser VARCHAR(50),
    descricao TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE TABLE catalogo_itens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    categoria_id UUID REFERENCES categorias_catalogo(id) ON DELETE SET NULL,
    codigo_interno VARCHAR(80),
    codigo_catmat_catser VARCHAR(50),
    nome VARCHAR(255) NOT NULL,
    descricao_tecnica_detalhada TEXT NOT NULL,
    unidade_medida VARCHAR(30) NOT NULL,
    marca_padrao VARCHAR(100),
    modelo_padrao VARCHAR(100),
    custo_base NUMERIC(15, 4) NOT NULL DEFAULT 0,
    impostos_padrao_percentual NUMERIC(6, 2) NOT NULL DEFAULT 0,
    margem_minima_percentual NUMERIC(6, 2) NOT NULL DEFAULT 10.00,
    preco_venda_padrao NUMERIC(15, 4) NOT NULL DEFAULT 0,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE TABLE fornecedores_cotacao (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    razao_social VARCHAR(255) NOT NULL,
    cnpj VARCHAR(18),
    contato_nome VARCHAR(150),
    contato_email VARCHAR(255),
    contato_whatsapp VARCHAR(30),
    segmento VARCHAR(150),
    nota_avaliacao SMALLINT CHECK (nota_avaliacao BETWEEN 1 AND 5),
    observacoes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

-- MÓDULO 4: RADAR & INTELIGÊNCIA DE EDITAIS
CREATE TABLE fontes_captacao (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(150) NOT NULL,
    tipo_integracao tipo_integracao_enum NOT NULL DEFAULT 'API',
    url_base TEXT NOT NULL,
    configuracao_json JSONB NOT NULL DEFAULT '{}',
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ultima_execucao TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE filtros_radar (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    nome_regra VARCHAR(150) NOT NULL,
    palavras_chave_inclusao TEXT[] NOT NULL DEFAULT '{}',
    palavras_chave_exclusao TEXT[] NOT NULL DEFAULT '{}',
    estados_uf VARCHAR(2)[] NOT NULL DEFAULT '{}',
    modalidades modalidade_licitacao_enum[] NOT NULL DEFAULT '{}',
    valor_minimo NUMERIC(15, 2),
    valor_maximo NUMERIC(15, 2),
    apenas_exclusivo_me_epp BOOLEAN NOT NULL DEFAULT FALSE,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE TABLE orgaos_publicos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cnpj VARCHAR(18) UNIQUE,
    nome_orgao VARCHAR(255) NOT NULL,
    esfera esfera_orgao_enum NOT NULL DEFAULT 'MUNICIPAL',
    uf VARCHAR(2) NOT NULL,
    municipio VARCHAR(150),
    codigo_uasg VARCHAR(50),
    nota_risco_pagamento SMALLINT DEFAULT 3 CHECK (nota_risco_pagamento BETWEEN 1 AND 5),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE licitacoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    orgao_id UUID NOT NULL REFERENCES orgaos_publicos(id) ON DELETE RESTRICT,
    fonte_id UUID REFERENCES fontes_captacao(id) ON DELETE SET NULL,
    id_externo_portal VARCHAR(150),
    numero_processo VARCHAR(100),
    numero_edital VARCHAR(100) NOT NULL,
    modalidade modalidade_licitacao_enum NOT NULL DEFAULT 'PREGAO_ELETRONICO',
    objeto_resumo TEXT NOT NULL,
    valor_estimado_total NUMERIC(15, 2),
    exclusivo_me_epp BOOLEAN NOT NULL DEFAULT FALSE,
    data_publicacao TIMESTAMPTZ,
    data_limite_impugnacao TIMESTAMPTZ,
    data_abertura_propostas TIMESTAMPTZ,
    data_inicio_disputa TIMESTAMPTZ,
    link_portal TEXT,
    status_funil status_funil_enum NOT NULL DEFAULT 'NOVO',
    motivo_descarte TEXT,
    responsavel_id UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    UNIQUE(empresa_id, orgao_id, numero_edital)
);

CREATE TABLE licitacao_arquivos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    licitacao_id UUID NOT NULL REFERENCES licitacoes(id) ON DELETE CASCADE,
    nome_arquivo VARCHAR(255) NOT NULL,
    tipo_arquivo tipo_arquivo_licitacao_enum NOT NULL DEFAULT 'EDITAL',
    storage_url TEXT NOT NULL,
    tamanho_bytes BIGINT,
    texto_extraido_markdown TEXT,
    processado_por_ia BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE licitacao_analise_ia (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    licitacao_id UUID NOT NULL UNIQUE REFERENCES licitacoes(id) ON DELETE CASCADE,
    score_aderencia SMALLINT NOT NULL CHECK (score_aderencia BETWEEN 0 AND 100),
    parecer_viabilidade VARCHAR(50) NOT NULL,
    resumo_executivo TEXT NOT NULL,
    prazos_criticos_json JSONB NOT NULL DEFAULT '[]',
    exigencias_habilitacao_json JSONB NOT NULL DEFAULT '[]',
    qualificacao_tecnica_json JSONB NOT NULL DEFAULT '[]',
    riscos_identificados_json JSONB NOT NULL DEFAULT '[]',
    checklist_documentos_json JSONB NOT NULL DEFAULT '[]',
    modelo_llm_utilizado VARCHAR(100),
    tokens_consumidos INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE licitacao_itens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    licitacao_id UUID NOT NULL REFERENCES licitacoes(id) ON DELETE CASCADE,
    numero_lote VARCHAR(50) DEFAULT '1',
    numero_item INTEGER NOT NULL,
    codigo_catmat_catser VARCHAR(50),
    descricao_edital TEXT NOT NULL,
    unidade VARCHAR(30) NOT NULL,
    quantidade NUMERIC(15, 4) NOT NULL,
    valor_unitario_referencia NUMERIC(15, 4),
    valor_total_referencia NUMERIC(15, 4),
    catalogo_item_sugerido_id UUID REFERENCES catalogo_itens(id) ON DELETE SET NULL,
    confianca_match_ia NUMERIC(5, 2),
    participar_item BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- MÓDULO 5: PROPOSTAS & PRECIFICAÇÃO
CREATE TABLE propostas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    licitacao_id UUID NOT NULL REFERENCES licitacoes(id) ON DELETE CASCADE,
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    versao INTEGER NOT NULL DEFAULT 1,
    valor_total_proposto NUMERIC(15, 2) NOT NULL DEFAULT 0,
    validade_proposta_dias INTEGER NOT NULL DEFAULT 60,
    prazo_entrega_dias INTEGER NOT NULL DEFAULT 15,
    garantia_meses INTEGER DEFAULT 12,
    observacoes_comerciais TEXT,
    status_aprovacao status_aprovacao_proposta_enum NOT NULL DEFAULT 'RASCUNHO_IA',
    aprovado_por_id UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    data_aprovacao TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE TABLE proposta_itens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    proposta_id UUID NOT NULL REFERENCES propostas(id) ON DELETE CASCADE,
    licitacao_item_id UUID NOT NULL REFERENCES licitacao_itens(id) ON DELETE CASCADE,
    catalogo_item_id UUID REFERENCES catalogo_itens(id) ON DELETE SET NULL,
    fornecedor_cotacao_id UUID REFERENCES fornecedores_cotacao(id) ON DELETE SET NULL,
    descricao_ofertada TEXT NOT NULL,
    marca_ofertada VARCHAR(100),
    modelo_ofertado VARCHAR(100),
    quantidade NUMERIC(15, 4) NOT NULL,
    custo_unitario NUMERIC(15, 4) NOT NULL DEFAULT 0,
    impostos_percentual NUMERIC(6, 2) NOT NULL DEFAULT 0,
    frete_unitario NUMERIC(15, 4) NOT NULL DEFAULT 0,
    margem_lucro_percentual NUMERIC(6, 2) NOT NULL DEFAULT 0,
    valor_unitario_final NUMERIC(15, 4) NOT NULL DEFAULT 0,
    valor_total_final NUMERIC(15, 2) NOT NULL DEFAULT 0,
    valor_minimo_disputa NUMERIC(15, 4),
    cotacoes_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE proposta_documentos_gerados (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    proposta_id UUID NOT NULL REFERENCES propostas(id) ON DELETE CASCADE,
    tipo_documento VARCHAR(100) NOT NULL,
    nome_arquivo VARCHAR(255) NOT NULL,
    storage_url TEXT NOT NULL,
    assinado_digitalmente BOOLEAN NOT NULL DEFAULT FALSE,
    hash_sha256 VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- MÓDULO 6: ENVIOS RPA, DISPUTAS & CONTRATOS
CREATE TABLE fila_envios_portal (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    proposta_id UUID NOT NULL REFERENCES propostas(id) ON DELETE CASCADE,
    portal_destino VARCHAR(150) NOT NULL,
    tipo_execucao VARCHAR(50) NOT NULL DEFAULT 'AUTOMATICO_RPA',
    status status_envio_enum NOT NULL DEFAULT 'PENDENTE',
    tentativas INTEGER NOT NULL DEFAULT 0,
    agendado_para TIMESTAMPTZ DEFAULT NOW(),
    executado_em TIMESTAMPTZ,
    comprovante_protocolo_url TEXT,
    screenshot_evidencia_url TEXT,
    log_execucao_texto TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE resultados_licitacao (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    licitacao_id UUID NOT NULL UNIQUE REFERENCES licitacoes(id) ON DELETE CASCADE,
    empresa_vencedora_cnpj VARCHAR(18),
    empresa_vencedora_nome VARCHAR(255),
    valor_final_arrematado NUMERIC(15, 2),
    nossa_colocacao INTEGER,
    status_resultado status_resultado_enum NOT NULL,
    ata_sessao_url TEXT,
    observacoes_pos_disputa TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE contratos_empenhos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    licitacao_id UUID NOT NULL REFERENCES licitacoes(id) ON DELETE RESTRICT,
    empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    numero_contrato_ou_ata VARCHAR(100) NOT NULL,
    tipo_instrumento VARCHAR(50) NOT NULL DEFAULT 'CONTRATO',
    data_assinatura DATE,
    data_inicio_vigencia DATE NOT NULL,
    data_fim_vigencia DATE NOT NULL,
    valor_total_contratado NUMERIC(15, 2) NOT NULL,
    valor_ja_faturado NUMERIC(15, 2) NOT NULL DEFAULT 0,
    status status_contrato_enum NOT NULL DEFAULT 'VIGENTE',
    arquivo_contrato_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

-- ÍNDICES & TRIGGERS
CREATE INDEX idx_licitacoes_empresa_status ON licitacoes(empresa_id, status_funil) WHERE deleted_at IS NULL;
CREATE INDEX idx_licitacoes_data_abertura ON licitacoes(data_abertura_propostas) WHERE deleted_at IS NULL;
CREATE INDEX idx_documentos_empresa_validade ON documentos_empresa(empresa_id, data_validade, status_validade) WHERE deleted_at IS NULL;
CREATE INDEX idx_catalogo_itens_empresa ON catalogo_itens(empresa_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_propostas_licitacao ON propostas(licitacao_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_audit_logs_registro ON audit_logs(tabela_afetada, registro_id);

DO $$ DECLARE t text; BEGIN FOR t IN SELECT table_name FROM information_schema.columns WHERE column_name = 'updated_at' AND table_schema = 'public' LOOP EXECUTE format('CREATE TRIGGER trg_update_%I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();', t, t); END LOOP; END; $$ LANGUAGE plpgsql;