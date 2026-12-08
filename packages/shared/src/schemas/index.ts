import { z } from 'zod';

// Validação do cabeçalho de Multi-Empresa
export const MultiEmpresaHeaderSchema = z.object({
  'x-empresa-id': z.string().uuid({ message: 'x-empresa-id deve ser um UUID válido' }),
});

export const CnaeItemSchema = z.object({
  codigo: z.string().min(4),
  descricao: z.string().min(2),
  tipo: z.enum(['PRINCIPAL', 'SECUNDARIO']).default('SECUNDARIO'),
  ativo_radar: z.boolean().default(true),
});

// Schemas Zod para CRUDs e Operações
export const EmpresaSchema = z.object({
  razao_social: z.string().min(2, 'Razão social obrigatória'),
  nome_fantasia: z.string().optional().nullable(),
  cnpj: z.string().min(14).max(18),
  inscricao_estadual: z.string().optional().nullable(),
  inscricao_municipal: z.string().optional().nullable(),
  porte: z.enum(['ME', 'EPP', 'DEMAIS']).default('DEMAIS'),
  regime_tributario: z.string().min(2),
  email_contato: z.string().email().optional().nullable(),
  telefone_contato: z.string().optional().nullable(),
  endereco_json: z.record(z.any()).default({}),
  dados_bancarios_json: z.record(z.any()).default({}),
  cnaes_json: z.array(CnaeItemSchema).default([]),
  ativo: z.boolean().default(true),
});

export const CatalogoItemSchema = z.object({
  categoria_id: z.string().uuid().optional().nullable(),
  codigo_interno: z.string().optional().nullable(),
  codigo_catmat_catser: z.string().optional().nullable(),
  nome: z.string().min(2, 'Nome do item é obrigatório'),
  descricao_tecnica_detalhada: z.string().min(5, 'Descrição detalhada é obrigatória'),
  unidade_medida: z.string().min(1, 'Unidade de medida obrigatória'),
  marca_padrao: z.string().optional().nullable(),
  modelo_padrao: z.string().optional().nullable(),
  custo_base: z.number().nonnegative(),
  impostos_padrao_percentual: z.number().min(0).max(100).default(0),
  margem_minima_percentual: z.number().min(0).max(1000).default(10),
  preco_venda_padrao: z.number().nonnegative().default(0),
  ativo: z.boolean().default(true),
});

export const CalculoItemPropostaSchema = z.object({
  custo_unitario: z.number().min(0),
  frete_unitario: z.number().min(0).default(0),
  impostos_percentual: z.number().min(0).max(99.99),
  margem_lucro_percentual: z.number().min(0),
  quantidade: z.number().positive(),
});

export const AprovacaoPropostaSchema = z.object({
  proposta_id: z.string().uuid(),
  status: z.enum(['APROVADA', 'REJEITADA']),
  observacoes: z.string().optional(),
});
