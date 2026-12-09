import { useState, useEffect, useCallback } from 'react';
import {
  FileSpreadsheet,
  CheckCircle2,
  Lock,
  RefreshCw,
  Save,
  ExternalLink,
  AlertCircle,
  Unlock,
  CheckCircle,
  X,
  Building2,
  Copy,
  Check,
  Search,
} from 'lucide-react';
import { calcularPrecoVendaPublica, formatarBRL } from '@licitaweb/shared';
import { api } from '../lib/api';

interface LicitacaoResumoDTO {
  id: string;
  numero_edital: string;
  objeto_resumo: string;
  valor_estimado_total?: string | number | null;
  status_funil: string;
  data_inicio_disputa?: string | null;
  data_abertura_propostas?: string | null;
  link_portal?: string | null;
  orgao?: {
    nome_orgao: string;
    uf: string;
    municipio?: string | null;
  };
  propostas?: Array<{
    id: string;
    status_aprovacao: 'RASCUNHO_IA' | 'REVISAO_HUMANA' | 'APROVADA' | 'REJEITADA';
    valor_total_proposto: string | number;
  }>;
  _count?: { itens: number };
}

interface ItemPropostaEditavel {
  id: string;
  licitacao_item_id: string;
  lote: string;
  numero_item: number;
  catmat: string;
  unidade: string;
  descricao_edital: string;
  marca_ofertada: string;
  modelo_ofertado: string;
  quantidade: number;
  custo_unitario: number;
  frete_unitario: number;
  impostos_percentual: number;
  margem_lucro_percentual: number;
  valor_referencia_unitario: number;
}

function labelStatusFunil(status: string): string {
  switch (status) {
    case 'VIABILIDADE_APROVADA':
      return 'Viabilidade Aprovada';
    case 'EM_PRECIFICACAO':
      return 'Em Precificação';
    case 'AGUARDANDO_APROVACAO':
      return 'Pronto p/ Envio';
    case 'ENVIADO':
      return 'Enviado ao Portal';
    case 'EM_DISPUTA':
      return 'Em Disputa';
    default:
      return status;
  }
}

export const PrecificacaoPage = () => {
  const [licitacoes, setLicitacoes] = useState<LicitacaoResumoDTO[]>([]);
  const [selectedLicitacaoId, setSelectedLicitacaoId] = useState<string | null>(null);
  const [licitacaoAtiva, setLicitacaoAtiva] = useState<LicitacaoResumoDTO | null>(null);
  const [propostaId, setPropostaId] = useState<string | null>(null);
  const [itens, setItens] = useState<ItemPropostaEditavel[]>([]);
  const [statusAprovacao, setStatusAprovacao] = useState<'RASCUNHO_IA' | 'REVISAO_HUMANA' | 'APROVADA' | 'REJEITADA'>('RASCUNHO_IA');
  const [origemItens, setOrigemItens] = useState<string>('');

  const [loadingLista, setLoadingLista] = useState(true);
  const [loadingProposta, setLoadingProposta] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'success' | 'error'; texto: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedDesc, setExpandedDesc] = useState<Record<string, boolean>>({});

  const copiarTexto = async (chave: string, texto: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(texto);
      } else {
        const ta = document.createElement('textarea');
        ta.value = texto;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedId(chave);
      setTimeout(() => {
        setCopiedId((curr) => (curr === chave ? null : curr));
      }, 2000);
    } catch {
      setFeedback({ tipo: 'error', texto: 'Não foi possível copiar automaticamente para a área de transferência.' });
    }
  };

  const gerarUrlBuscaWeb = (descricao: string) => {
    // Usa os primeiros 140 caracteres (nome/especificação principal) para resultados precisos no Google
    const limpo = (descricao || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    return `https://www.google.com/search?q=${encodeURIComponent(limpo)}`;
  };

  const garantirEmpresaAtiva = useCallback(async (): Promise<string | null> => {
    const existing = localStorage.getItem('@licitaweb:empresa_ativa_id');
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (existing && uuidRegex.test(existing)) return existing;
    try {
      const res = await api.get('/empresas');
      if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
        const firstId = res.data.data[0].id;
        localStorage.setItem('@licitaweb:empresa_ativa_id', firstId);
        return firstId;
      }
    } catch {}
    return null;
  }, []);

  const carregarListaLicitacoes = useCallback(async () => {
    setLoadingLista(true);
    try {
      const empresaId = await garantirEmpresaAtiva();
      if (!empresaId) {
        setLicitacoes([]);
        return;
      }
      const res = await api.get('/precificacao/licitacoes', {
        headers: { 'x-empresa-id': empresaId },
      });
      if (res.data?.success && Array.isArray(res.data.data)) {
        const lista: LicitacaoResumoDTO[] = res.data.data;
        setLicitacoes(lista);
        window.dispatchEvent(
          new CustomEvent('licitaweb:precificacao_updated', {
            detail: { total: lista.length },
          })
        );

        setSelectedLicitacaoId((curr) => {
          if (curr && lista.some((l) => l.id === curr)) return curr;
          return lista[0]?.id || null;
        });
      }
    } catch (err: any) {
      setFeedback({
        tipo: 'error',
        texto: err?.response?.data?.error || 'Erro ao carregar editais em precificação.',
      });
    } finally {
      setLoadingLista(false);
    }
  }, [garantirEmpresaAtiva]);

  const carregarPropostaDaLicitacao = useCallback(
    async (licitacaoId: string, forcarSync = false) => {
      setLoadingProposta(true);
      setFeedback(null);
      try {
        const empresaId = await garantirEmpresaAtiva();
        if (!empresaId) return;
        const res = await api.get(`/precificacao/licitacoes/${licitacaoId}/proposta${forcarSync ? '?sync=true' : ''}`, {
          headers: { 'x-empresa-id': empresaId },
          timeout: 30000,
        });

        if (res.data?.success) {
          setLicitacaoAtiva(res.data.licitacao);
          setOrigemItens(res.data.origemItens || '');
          const prop = res.data.proposta;
          if (prop) {
            setPropostaId(prop.id);
            setStatusAprovacao(prop.status_aprovacao || 'RASCUNHO_IA');
            const mapeados: ItemPropostaEditavel[] = (prop.itens || []).map((pi: any) => ({
              id: pi.id,
              licitacao_item_id: pi.licitacao_item_id,
              lote: pi.licitacao_item?.numero_lote ? `Lote ${pi.licitacao_item.numero_lote}` : 'Lote 1',
              numero_item: Number(pi.licitacao_item?.numero_item || 1),
              catmat: pi.licitacao_item?.codigo_catmat_catser || '—',
              unidade: pi.licitacao_item?.unidade || 'UN',
              descricao_edital: pi.descricao_ofertada || pi.licitacao_item?.descricao_edital || '',
              marca_ofertada: pi.marca_ofertada || '',
              modelo_ofertado: pi.modelo_ofertado || '',
              quantidade: Number(pi.quantidade || 1),
              custo_unitario: Number(pi.custo_unitario || 0),
              frete_unitario: Number(pi.frete_unitario || 0),
              impostos_percentual: Number(pi.impostos_percentual || 0),
              margem_lucro_percentual: Number(pi.margem_lucro_percentual || 15),
              valor_referencia_unitario: Number(pi.licitacao_item?.valor_unitario_referencia || 0),
            }));
            setItens(mapeados);
          }
          if (forcarSync) {
            setFeedback({
              tipo: 'success',
              texto: `Itens sincronizados diretamente da API oficial do PNCP (${res.data.origemItens}).`,
            });
          }
        }
      } catch (err: any) {
        setFeedback({
          tipo: 'error',
          texto: err?.response?.data?.error || 'Erro ao carregar itens da proposta no banco.',
        });
      } finally {
        setLoadingProposta(false);
      }
    },
    [garantirEmpresaAtiva]
  );

  useEffect(() => {
    carregarListaLicitacoes();
    const onEmpresaChanged = () => carregarListaLicitacoes();
    window.addEventListener('licitaweb:empresa_ativa_changed', onEmpresaChanged);
    return () => window.removeEventListener('licitaweb:empresa_ativa_changed', onEmpresaChanged);
  }, [carregarListaLicitacoes]);

  useEffect(() => {
    if (selectedLicitacaoId) {
      carregarPropostaDaLicitacao(selectedLicitacaoId);
    } else {
      setLicitacaoAtiva(null);
      setPropostaId(null);
      setItens([]);
    }
  }, [selectedLicitacaoId, carregarPropostaDaLicitacao]);

  const calcularLinha = (item: ItemPropostaEditavel) => {
    const somaPct = Number(item.impostos_percentual || 0) + Number(item.margem_lucro_percentual || 0);
    if (somaPct >= 99) {
      return {
        custoTotalDireto: item.custo_unitario + item.frete_unitario,
        valorUnitarioFinal: 0,
        valorTotalFinal: 0,
        impostosMonetario: 0,
        margemLucroMonetario: 0,
        lanceMinimoSugerido: 0,
      };
    }
    return calcularPrecoVendaPublica({
      custoUnitario: Math.max(0, Number(item.custo_unitario || 0)),
      freteUnitario: Math.max(0, Number(item.frete_unitario || 0)),
      impostosPercentual: Math.max(0, Number(item.impostos_percentual || 0)),
      margemLucroPercentual: Math.max(0, Number(item.margem_lucro_percentual || 0)),
      quantidade: Math.max(0.0001, Number(item.quantidade || 1)),
    });
  };

  const totalProposta = itens.reduce((acc, item) => acc + calcularLinha(item).valorTotalFinal, 0);
  const totalReferenciaItens = itens.reduce((acc, item) => acc + item.valor_referencia_unitario * item.quantidade, 0);
  const totalReferenciaEdital =
    totalReferenciaItens > 0 ? totalReferenciaItens : Number(licitacaoAtiva?.valor_estimado_total || 0);
  const descontoGlobalPercentual =
    totalReferenciaEdital > 0
      ? Number((((totalReferenciaEdital - totalProposta) / totalReferenciaEdital) * 100).toFixed(2))
      : 0;

  const handleUpdateCampo = (id: string, campo: keyof ItemPropostaEditavel, valor: string | number) => {
    setItens((prev) => prev.map((i) => (i.id === id ? { ...i, [campo]: valor } : i)));
  };

  const handleSalvarPlanilha = async (silencioso = false): Promise<boolean> => {
    if (!propostaId) return false;
    setSaving(true);
    try {
      const empresaId = await garantirEmpresaAtiva();
      const res = await api.put(
        `/precificacao/propostas/${propostaId}`,
        {
          itens: itens.map((it) => ({
            id: it.id,
            marca_ofertada: it.marca_ofertada || null,
            modelo_ofertado: it.modelo_ofertado || null,
            custo_unitario: Number(it.custo_unitario || 0),
            frete_unitario: Number(it.frete_unitario || 0),
            impostos_percentual: Number(it.impostos_percentual || 0),
            margem_lucro_percentual: Number(it.margem_lucro_percentual || 0),
            quantidade: Number(it.quantidade || 1),
          })),
        },
        { headers: empresaId ? { 'x-empresa-id': empresaId } : undefined }
      );
      if (res.data?.success) {
        if (!silencioso) {
          setFeedback({
            tipo: 'success',
            texto: `Planilha de precificação (${itens.length} itens) salva com sucesso no PostgreSQL!`,
          });
        }
        return true;
      }
      return false;
    } catch (err: any) {
      setFeedback({
        tipo: 'error',
        texto: err?.response?.data?.error || 'Erro ao salvar planilha no PostgreSQL.',
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleDecisaoAprovacao = async (novoStatus: 'APROVADA' | 'REJEITADA' | 'RASCUNHO_IA') => {
    if (!propostaId) return;
    if (novoStatus === 'APROVADA') {
      const ok = await handleSalvarPlanilha(true);
      if (!ok) return;
    }
    setSaving(true);
    try {
      const empresaId = await garantirEmpresaAtiva();
      const res = await api.post(
        `/precificacao/propostas/${propostaId}/decisao`,
        { status: novoStatus },
        { headers: empresaId ? { 'x-empresa-id': empresaId } : undefined }
      );
      if (res.data?.success) {
        setStatusAprovacao(novoStatus);
        setFeedback({
          tipo: 'success',
          texto:
            novoStatus === 'APROVADA'
              ? 'Proposta aprovada e valores trancados no PostgreSQL! Liberada para geração de PDF e envio.'
              : novoStatus === 'REJEITADA'
              ? 'Proposta marcada como rejeitada no banco de dados.'
              : 'Proposta reaberta para edição de custos e margens.',
        });
        await carregarListaLicitacoes();
      }
    } catch (err: any) {
      setFeedback({
        tipo: 'error',
        texto: err?.response?.data?.error || 'Erro ao registrar decisão no PostgreSQL.',
      });
    } finally {
      setSaving(false);
    }
  };

  const editavel = statusAprovacao === 'RASCUNHO_IA' || statusAprovacao === 'REVISAO_HUMANA';

  return (
    <div className="space-y-6">
      {/* Seletor de Editais em Revisão / Precificação / Pronto p/ Envio */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-amber-600" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Editais na Fila de Revisão & Precificação ({licitacoes.length})
            </h3>
          </div>
          <button
            onClick={carregarListaLicitacoes}
            disabled={loadingLista}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-semibold transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingLista ? 'animate-spin' : ''}`} />
            Atualizar Fila
          </button>
        </div>

        {loadingLista ? (
          <div className="text-xs text-slate-400 py-3">Carregando editais do PostgreSQL...</div>
        ) : licitacoes.length === 0 ? (
          <div className="p-4 bg-slate-50 border border-dashed border-slate-300 rounded-lg text-xs text-slate-500">
            Nenhum edital está nas etapas <strong>Viabilidade Aprovada</strong>, <strong>Em Precificação</strong> ou{' '}
            <strong>Pronto p/ Envio</strong> para a empresa ativa. Avance um edital no módulo <strong>Radar & Pipeline PNCP</strong> para precificá-lo aqui.
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {licitacoes.map((lic) => {
              const isSelected = lic.id === selectedLicitacaoId;
              const propStatus = lic.propostas?.[0]?.status_aprovacao;
              return (
                <button
                  key={lic.id}
                  onClick={() => setSelectedLicitacaoId(lic.id)}
                  className={`text-left px-3.5 py-2 rounded-lg border transition text-xs flex flex-col gap-0.5 max-w-xs ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20'
                      : 'bg-slate-50 hover:bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 justify-between w-full">
                    <span className="font-mono font-bold">{lic.numero_edital}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : propStatus === 'APROVADA'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {propStatus === 'APROVADA' ? '✓ Aprovada' : labelStatusFunil(lic.status_funil)}
                    </span>
                  </div>
                  <span className={`text-[11px] truncate ${isSelected ? 'text-blue-100' : 'text-slate-500'}`}>
                    {lic.orgao?.nome_orgao || 'Órgão Público'} ({lic.orgao?.uf || 'BR'})
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs font-medium flex items-center justify-between gap-2 border ${
            feedback.tipo === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.tipo === 'success' ? (
              <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
            )}
            <span>{feedback.texto}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {licitacaoAtiva && (
        <>
          {/* Top Banner & Ações de Aprovação Human-in-the-Loop */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0 shadow-lg shadow-amber-500/20">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl font-display font-bold text-slate-900">
                      Revisão & Precificação Comercial
                    </h2>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                        statusAprovacao === 'APROVADA'
                          ? 'bg-emerald-100 text-emerald-800'
                          : statusAprovacao === 'REJEITADA'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {statusAprovacao === 'APROVADA'
                        ? '✓ Proposta Aprovada (Liberada para Envio)'
                        : statusAprovacao === 'REJEITADA'
                        ? '✗ Proposta Rejeitada'
                        : '⏳ Em Revisão / Aguardando Aprovação Humana'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    <strong>{licitacaoAtiva.numero_edital}</strong> &bull; {licitacaoAtiva.orgao?.nome_orgao}{' '}
                    {licitacaoAtiva.orgao?.uf ? `(${licitacaoAtiva.orgao.municipio ? `${licitacaoAtiva.orgao.municipio}/` : ''}${licitacaoAtiva.orgao.uf})` : ''}{' '}
                    &bull; Referência: <strong>{formatarBRL(totalReferenciaEdital)}</strong>
                  </p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <p className="text-[11px] text-slate-400 line-clamp-1">{licitacaoAtiva.objeto_resumo}</p>
                    <button
                      type="button"
                      onClick={() => copiarTexto('objeto-edital', licitacaoAtiva.objeto_resumo)}
                      title="Copiar objeto completo do edital"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition flex-shrink-0"
                    >
                      {copiedId === 'objeto-edital' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span className="text-emerald-600">Copiado</span>
                        </>
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Botões Human-in-the-Loop */}
              <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
                {licitacaoAtiva.link_portal && (
                  <a
                    href={licitacaoAtiva.link_portal}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    PNCP
                  </a>
                )}

                {editavel && (
                  <>
                    <button
                      onClick={() => handleSalvarPlanilha(false)}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Salvando...' : 'Salvar Planilha'}
                    </button>
                    <button
                      onClick={() => handleDecisaoAprovacao('REJEITADA')}
                      disabled={saving}
                      className="px-3.5 py-2 border border-rose-300 text-rose-700 hover:bg-rose-50 rounded-lg text-xs font-semibold transition disabled:opacity-50"
                    >
                      Rejeitar
                    </button>
                    <button
                      onClick={() => handleDecisaoAprovacao('APROVADA')}
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-md shadow-emerald-600/20 transition disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Aprovar Proposta
                    </button>
                  </>
                )}

                {!editavel && (
                  <div className="flex items-center gap-2">
                    <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-lg text-xs font-medium">
                      <Lock className="w-3.5 h-3.5 text-emerald-600" />
                      Valores trancados no PostgreSQL
                    </div>
                    <button
                      onClick={() => handleDecisaoAprovacao('RASCUNHO_IA')}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold transition"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      Reabrir Edição
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Resumo da Precificação Global */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-5 border-t border-slate-100">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-[10px] uppercase font-bold text-slate-500">Valor Referencial do Órgão</span>
                <div className="text-base font-bold font-mono text-slate-800">{formatarBRL(totalReferenciaEdital)}</div>
              </div>
              <div className="p-3 bg-blue-50/70 rounded-lg border border-blue-200">
                <span className="text-[10px] uppercase font-bold text-blue-700">Valor Total Proposto</span>
                <div className="text-xl font-bold font-mono text-blue-900">{formatarBRL(totalProposta)}</div>
              </div>
              <div
                className={`p-3 rounded-lg border ${
                  descontoGlobalPercentual >= 0
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-rose-50/70 border-rose-200'
                }`}
              >
                <span
                  className={`text-[10px] uppercase font-bold ${
                    descontoGlobalPercentual >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {descontoGlobalPercentual >= 0 ? 'Desconto s/ Referência' : 'Acima da Referência!'}
                </span>
                <div
                  className={`text-base font-bold font-mono ${
                    descontoGlobalPercentual >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {descontoGlobalPercentual >= 0 ? `-${descontoGlobalPercentual}%` : `+${Math.abs(descontoGlobalPercentual)}%`}
                </div>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-[10px] uppercase font-bold text-slate-500">Itens / Origem</span>
                <div className="text-xs font-semibold text-slate-700 mt-0.5">
                  {itens.length} {itens.length === 1 ? 'item' : 'itens'} &bull; {origemItens || 'PostgreSQL'}
                </div>
              </div>
            </div>
          </div>

          {/* Tabela de Itens e Formação Individual de Preço */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 font-display">
                  Planilha de Custos e Formação de Preço Item a Item ({itens.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Fórmula por dentro: <code>PV = (Custo + Frete) / (1 - (Impostos + Margem))</code>. Ajuste custo, frete, impostos e margem e clique em Salvar.
                </p>
              </div>
              <button
                onClick={() => selectedLicitacaoId && carregarPropostaDaLicitacao(selectedLicitacaoId, true)}
                disabled={loadingProposta}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold transition disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingProposta ? 'animate-spin' : ''}`} />
                Sincronizar Itens do PNCP
              </button>
            </div>

            {loadingProposta ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Importando itens oficiais do edital no PNCP e carregando planilha...
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                    <tr>
                      <th className="py-3 px-3">Item</th>
                      <th className="py-3 px-3 min-w-[260px]">Descrição do Edital / Marca</th>
                      <th className="py-3 px-3 text-center">Qtd</th>
                      <th className="py-3 px-3">Ref. Órgão</th>
                      <th className="py-3 px-3">Custo Unit. (R$)</th>
                      <th className="py-3 px-3">Frete (R$)</th>
                      <th className="py-3 px-3">Imp. (%)</th>
                      <th className="py-3 px-3">Margem (%)</th>
                      <th className="py-3 px-3">Unit. Proposto</th>
                      <th className="py-3 px-3">Lance Piso</th>
                      <th className="py-3 px-3 text-right">Total Final</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {itens.map((item) => {
                      const calc = calcularLinha(item);
                      const acimaRef =
                        item.valor_referencia_unitario > 0 && calc.valorUnitarioFinal > item.valor_referencia_unitario;
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-3 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                            #{item.numero_item}
                            <span className="block text-[10px] text-slate-400 font-normal">{item.unidade}</span>
                          </td>
                          <td className="py-3 px-3 max-w-sm">
                            <div className="flex items-start gap-2">
                              <div className="flex-1 min-w-0">
                                <p
                                  className={`text-[11px] text-slate-800 leading-snug ${
                                    expandedDesc[item.id] ? 'whitespace-pre-wrap' : 'line-clamp-2'
                                  }`}
                                  title={item.descricao_edital}
                                >
                                  {item.descricao_edital}
                                </p>
                                {item.descricao_edital.length > 110 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedDesc((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                                    }
                                    className="text-[10px] text-blue-600 hover:underline font-semibold mt-0.5"
                                  >
                                    {expandedDesc[item.id] ? 'Recolher descrição' : 'Ver descrição completa'}
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                <button
                                  type="button"
                                  onClick={() => copiarTexto(item.id, item.descricao_edital)}
                                  title="Copiar descrição completa para buscar na web"
                                  className={`p-1.5 rounded-lg border transition ${
                                    copiedId === item.id
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                      : 'bg-white border-slate-200 text-slate-500 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50'
                                  }`}
                                >
                                  {copiedId === item.id ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <a
                                  href={gerarUrlBuscaWeb(item.descricao_edital)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Buscar item diretamente no Google"
                                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50 transition"
                                >
                                  <Search className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            </div>
                            {editavel ? (
                              <input
                                type="text"
                                placeholder="Marca / Modelo ofertado..."
                                value={item.marca_ofertada}
                                onChange={(e) => handleUpdateCampo(item.id, 'marca_ofertada', e.target.value)}
                                className="mt-1.5 w-full px-2 py-1 border border-slate-200 rounded text-[11px] bg-white focus:border-blue-500 outline-none"
                              />
                            ) : (
                              item.marca_ofertada && (
                                <span className="block text-[10px] text-blue-700 font-semibold mt-1">
                                  Marca: {item.marca_ofertada}
                                </span>
                              )
                            )}
                          </td>
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-900 whitespace-nowrap">
                            {item.quantidade}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-500 whitespace-nowrap">
                            {item.valor_referencia_unitario > 0 ? formatarBRL(item.valor_referencia_unitario) : 'Sigiloso'}
                          </td>
                          <td className="py-3 px-3">
                            {editavel ? (
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={item.custo_unitario}
                                onChange={(e) => handleUpdateCampo(item.id, 'custo_unitario', Number(e.target.value))}
                                className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 outline-none"
                              />
                            ) : (
                              <span className="font-mono">{formatarBRL(item.custo_unitario)}</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {editavel ? (
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={item.frete_unitario}
                                onChange={(e) => handleUpdateCampo(item.id, 'frete_unitario', Number(e.target.value))}
                                className="w-20 px-2 py-1 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 outline-none"
                              />
                            ) : (
                              <span className="font-mono">{formatarBRL(item.frete_unitario)}</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {editavel ? (
                              <input
                                type="number"
                                step="0.25"
                                min="0"
                                max="50"
                                value={item.impostos_percentual}
                                onChange={(e) => handleUpdateCampo(item.id, 'impostos_percentual', Number(e.target.value))}
                                className="w-16 px-2 py-1 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 outline-none"
                              />
                            ) : (
                              <span className="font-mono">{item.impostos_percentual}%</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {editavel ? (
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                max="70"
                                value={item.margem_lucro_percentual}
                                onChange={(e) =>
                                  handleUpdateCampo(item.id, 'margem_lucro_percentual', Number(e.target.value))
                                }
                                className="w-16 px-2 py-1 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 outline-none"
                              />
                            ) : (
                              <span className="font-mono font-bold text-emerald-600">{item.margem_lucro_percentual}%</span>
                            )}
                          </td>
                          <td
                            className={`py-3 px-3 font-mono font-bold whitespace-nowrap ${
                              acimaRef ? 'text-rose-700' : 'text-blue-900'
                            }`}
                          >
                            {formatarBRL(calc.valorUnitarioFinal)}
                            {acimaRef && <span className="block text-[9px] text-rose-600">Acima ref.</span>}
                          </td>
                          <td className="py-3 px-3 font-mono text-amber-700 font-semibold whitespace-nowrap">
                            {formatarBRL(calc.lanceMinimoSugerido)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-extrabold text-slate-900 whitespace-nowrap">
                            {formatarBRL(calc.valorTotalFinal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
