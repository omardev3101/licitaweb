// Enums do banco de dados (conforme init.sql)
export type PorteEmpresa = 'ME' | 'EPP' | 'DEMAIS';
export type PerfilUsuario = 'ADMIN' | 'ANALISTA' | 'ORCAMENTISTA' | 'JURIDICO' | 'DIRETOR';
export type CategoriaDocumento = 'HABILITACAO_JURIDICA' | 'REGULARIDADE_FISCAL' | 'QUALIFICACAO_ECONOMICA' | 'QUALIFICACAO_TECNICA' | 'DECLARACAO';
export type StatusValidade = 'VALIDO' | 'VENCENDO' | 'VENCIDO' | 'INDETERMINADO';
export type OrigemChunk = 'ATESTADO_EMPRESA' | 'EDITAL_LICITACAO';
export type TipoIntegracao = 'API' | 'SCRAPER';
export type EsferaOrgao = 'FEDERAL' | 'ESTADUAL' | 'MUNICIPAL' | 'OUTRO';
export type ModalidadeLicitacao = 'PREGAO_ELETRONICO' | 'DISPENSA_ELETRONICA' | 'CONCORRENCIA' | 'CREDENCIAMENTO' | 'OUTRA';
export type StatusFunil = 
  | 'NOVO' 
  | 'EM_ANALISE_IA' 
  | 'VIABILIDADE_APROVADA' 
  | 'DESCARTADO'
  | 'EM_PRECIFICACAO' 
  | 'AGUARDANDO_APROVACAO' 
  | 'ENVIADO'
  | 'EM_DISPUTA' 
  | 'GANHO' 
  | 'PERDIDO' 
  | 'SUSPENSO_CANCELADO';
export type TipoArquivoLicitacao = 'EDITAL' | 'TERMO_REFERENCIA' | 'ANEXO' | 'MINUTA_CONTRATO' | 'PLANILHA_ORCAMENTARIA' | 'ESCLARECIMENTO';
export type StatusAprovacaoProposta = 'RASCUNHO_IA' | 'REVISAO_HUMANA' | 'APROVADA' | 'REJEITADA';
export type StatusEnvio = 'PENDENTE' | 'EXECUTANDO' | 'SUCESSO' | 'ERRO_CAPTCHA' | 'ERRO_PORTAL' | 'MANUAL_CONCLUIDO';
export type StatusResultado = 'ARREMATADO' | 'HABILITADO' | 'INABILITADO' | 'EM_RECURSO' | 'HOMOLOGADO' | 'FRACASSADO' | 'DESERTO';
export type StatusContrato = 'VIGENTE' | 'ENCERRADO' | 'ADITIVADO' | 'RESCINDIDO';

// Entidades Principais
export interface Empresa {
  id: string;
  razao_social: string;
  nome_fantasia?: string | null;
  cnpj: string;
  inscricao_estadual?: string | null;
  inscricao_municipal?: string | null;
  porte: PorteEmpresa;
  regime_tributario: string;
  email_contato?: string | null;
  telefone_contato?: string | null;
  endereco_json: Record<string, any>;
  dados_bancarios_json: Record<string, any>;
  ativo: boolean;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface CertificadoDigital {
  id: string;
  empresa_id: string;
  nome_identificacao: string;
  arquivo_storage_url: string;
  senha_criptografada: string;
  data_emissao?: string | null;
  data_validade: string;
  ativo: boolean;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  perfil: PerfilUsuario;
  telefone_whatsapp?: string | null;
  ativo: boolean;
  ultimo_login?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface DocumentoEmpresa {
  id: string;
  empresa_id: string;
  categoria: CategoriaDocumento;
  tipo_documento: string;
  numero_documento?: string | null;
  orgao_emissor?: string | null;
  data_emissao?: string | null;
  data_validade?: string | null;
  status_validade: StatusValidade;
  arquivo_url: string;
  texto_extraido?: string | null;
  observacoes?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface CatalogoItem {
  id: string;
  empresa_id: string;
  categoria_id?: string | null;
  codigo_interno?: string | null;
  codigo_catmat_catser?: string | null;
  nome: string;
  descricao_tecnica_detalhada: string;
  unidade_medida: string;
  marca_padrao?: string | null;
  modelo_padrao?: string | null;
  custo_base: number;
  impostos_padrao_percentual: number;
  margem_minima_percentual: number;
  preco_venda_padrao: number;
  ativo: boolean;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface Licitacao {
  id: string;
  empresa_id: string;
  orgao_id: string;
  fonte_id?: string | null;
  id_externo_portal?: string | null;
  numero_processo?: string | null;
  numero_edital: string;
  modalidade: ModalidadeLicitacao;
  objeto_resumo: string;
  valor_estimado_total?: number | null;
  exclusivo_me_epp: boolean;
  data_publicacao?: string | null;
  data_limite_impugnacao?: string | null;
  data_abertura_propostas?: string | null;
  data_inicio_disputa?: string | null;
  link_portal?: string | null;
  status_funil: StatusFunil;
  motivo_descarte?: string | null;
  responsavel_id?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface LicitacaoAnaliseIA {
  id: string;
  licitacao_id: string;
  score_aderencia: number;
  parecer_viabilidade: 'ALTA' | 'MEDIA' | 'BAIXA' | 'INVIÁVEL' | string;
  resumo_executivo: string;
  prazos_criticos_json: any[];
  exigencias_habilitacao_json: any[];
  qualificacao_tecnica_json: any[];
  riscos_identificados_json: any[];
  checklist_documentos_json: any[];
  modelo_llm_utilizado?: string | null;
  tokens_consumidos?: number;
  created_at: string;
  updated_at: string;
}

export interface Proposta {
  id: string;
  licitacao_id: string;
  empresa_id: string;
  versao: number;
  valor_total_proposto: number;
  validade_proposta_dias: number;
  prazo_entrega_dias: number;
  garantia_meses?: number;
  observacoes_comerciais?: string | null;
  status_aprovacao: StatusAprovacaoProposta;
  aprovado_por_id?: string | null;
  data_aprovacao?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export interface PropostaItem {
  id: string;
  proposta_id: string;
  licitacao_item_id: string;
  catalogo_item_id?: string | null;
  fornecedor_cotacao_id?: string | null;
  descricao_ofertada: string;
  marca_ofertada?: string | null;
  modelo_ofertado?: string | null;
  quantidade: number;
  custo_unitario: number;
  impostos_percentual: number;
  frete_unitario: number;
  margem_lucro_percentual: number;
  valor_unitario_final: number;
  valor_total_final: number;
  valor_minimo_disputa?: number | null;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  empresa_id?: string | null;
  usuario_id?: string | null;
  agente_ia_nome?: string | null;
  tabela_afetada: string;
  registro_id: string;
  acao: string;
  dados_anteriores_json?: Record<string, any> | null;
  dados_novos_json?: Record<string, any> | null;
  ip_origem?: string | null;
  created_at: string;
}
