import { prisma } from '../config/database.js';

export interface RegistrarAuditLogParams {
  empresaId?: string;
  usuarioId?: string;
  agenteIaNome?: string;
  tabelaAfetada: string;
  registroId: string;
  acao: string;
  dadosAnteriores?: Record<string, any> | null;
  dadosNovos?: Record<string, any> | null;
  ipOrigem?: string;
}

export async function registrarAuditLog(params: RegistrarAuditLogParams): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        empresa_id: params.empresaId,
        usuario_id: params.usuarioId,
        agente_ia_nome: params.agenteIaNome,
        tabela_afetada: params.tabelaAfetada,
        registro_id: params.registroId,
        acao: params.acao,
        dados_anteriores_json: params.dadosAnteriores ?? undefined,
        dados_novos_json: params.dadosNovos ?? undefined,
        ip_origem: params.ipOrigem,
      },
    });
  } catch (error) {
    // Loga erro de auditoria sem bloquear a transação principal em ambiente de teste/dev
    console.warn(`[AuditLog Warning] Não foi possível gravar log na tabela ${params.tabelaAfetada}:`, error);
  }
}
