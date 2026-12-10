import { useState, useEffect, useCallback, useRef } from 'react';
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
  Sparkles,
  FileDown,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  Loader2,
  Store,
  Square,
  Wand2,
} from 'lucide-react';
import { calcularPrecoVendaPublica, formatarBRL } from '@licitaweb/shared';
import { api } from '../lib/api';

interface RequisitosExtraidosDTO {
  produtoResumo: string;
  termosBusca: string;
  termosWeb?: string;
  medidas: string[];
  pesos: string[];
  densidades: string[];
  materiais: string[];
  qtdEmbalagem: number | null;
  unidade: string;
}

interface CotacaoItemDTO {
  id: string;
  fonte: 'CATALOGO_INTERNO' | 'WEB_ECOMMERCE' | 'PNCP_HOMOLOGADO' | 'PNCP_ESTIMADO';
  fonteLabel: string;
  titulo: string;
  fornecedor: string;
  vendedor?: string;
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

interface ResultadoCotacaoDTO {
  itemId: string;
  numeroItem: number;
  requisitosEdital: RequisitosExtraidosDTO;
  totalCandidatosAnalisados: number;
  melhorOpcao?: CotacaoItemDTO | null;
  top3: CotacaoItemDTO[];
  atualizadoEm?: string;
}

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

  // Agente Orçamentista (Web + PNCP, Top 3 Cotações por Item + PDF)
  const [cotacoesPorItem, setCotacoesPorItem] = useState<Record<string, ResultadoCotacaoDTO>>({});
  const [cotandoItemId, setCotandoItemId] = useState<string | null>(null);
  const [cotandoLote, setCotandoLote] = useState(false);
  const [progressoLote, setProgressoLote] = useState<{
    atual: number;
    total: number;
    cotados: number;
    aplicados: number;
  } | null>(null);
  const [autoAplicarMenorPreco, setAutoAplicarMenorPreco] = useState(true);
  const cancelarLoteRef = useRef(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [painelCotacaoAberto, setPainelCotacaoAberto] = useState<Record<string, boolean>>({});

  const handleCotarItem = async (itemId: string) => {
    setCotandoItemId(itemId);
    setFeedback(null);
    try {
      const empresaId = await garantirEmpresaAtiva();
      const res = await api.post(
        `/precificacao/itens/${itemId}/cotar`,
        {},
        {
          headers: empresaId ? { 'x-empresa-id': empresaId } : undefined,
          timeout: 45000,
        }
      );
      if (res.data?.success && res.data.data) {
        const resultado: ResultadoCotacaoDTO = res.data.data;
        setCotacoesPorItem((prev) => ({ ...prev, [itemId]: resultado }));
        setPainelCotacaoAberto((prev) => ({ ...prev, [itemId]: true }));
      }
    } catch (err: any) {
      setFeedback({
        tipo: 'error',
        texto: err?.response?.data?.error || 'Falha ao executar o Agente Orçamentista para este item.',
      });
    } finally {
      setCotandoItemId(null);
    }
  };

  const handleCotarTodosItens = async (somentePendentes = true) => {
    if (!propostaId || itens.length === 0) return;

    const pendentes = somentePendentes ? itens.filter((i) => !cotacoesPorItem[i.id]) : itens;
    const alvos = pendentes.length > 0 ? pendentes : itens;

    cancelarLoteRef.current = false;
    setCotandoLote(true);
    setFeedback(null);
    setProgressoLote({ atual: 0, total: alvos.length, cotados: 0, aplicados: 0 });

    const chunkSize = 5;
    let acumCotados = 0;
    let acumAplicados = 0;

    try {
      const empresaId = await garantirEmpresaAtiva();

      for (let i = 0; i < alvos.length; i += chunkSize) {
        if (cancelarLoteRef.current) break;
        const chunk = alvos.slice(i, i + chunkSize);

        const res = await api.post(
          `/precificacao/propostas/${propostaId}/cotar-lote`,
          {
            itemIds: chunk.map((c) => c.id),
            limite: chunk.length,
            aplicarMelhorPreco: autoAplicarMenorPreco,
          },
          {
            headers: empresaId ? { 'x-empresa-id': empresaId } : undefined,
            timeout: 110000,
          }
        );

        if (res.data?.success && Array.isArray(res.data.data)) {
          const resultadosChunk = res.data.data as ResultadoCotacaoDTO[];
          const novosMap: Record<string, ResultadoCotacaoDTO> = {};
          for (const r of resultadosChunk) {
            novosMap[r.itemId] = r;
          }
          setCotacoesPorItem((prev) => ({ ...prev, ...novosMap }));

          if (autoAplicarMenorPreco && editavel) {
            setItens((prev) =>
              prev.map((it) => {
                const cot = novosMap[it.id];
                const melhor = cot?.melhorOpcao || cot?.top3?.find((t) => t.semaforo !== 'DIVERGENTE');
                if (!melhor || it.custo_unitario > 0) return it;
                return {
                  ...it,
                  custo_unitario: melhor.precoUnitario,
                  marca_ofertada: it.marca_ofertada || melhor.marcaSugerida || melhor.fornecedor.slice(0, 90),
                };
              })
            );
          }

          acumCotados += Number(res.data.totalCotados || resultadosChunk.length);
          acumAplicados += Number(res.data.custosAplicados || 0);
        }

        setProgressoLote({
          atual: Math.min(i + chunk.length, alvos.length),
          total: alvos.length,
          cotados: acumCotados,
          aplicados: acumAplicados,
        });
      }

      setFeedback({
        tipo: 'success',
        texto: cancelarLoteRef.current
          ? `Cotação interrompida pelo usuário: ${acumCotados} de ${alvos.length} itens pesquisados e salvos no banco.`
          : `Agente Orçamentista concluiu a pesquisa Web + PNCP de todos os ${acumCotados} itens! ${
              acumAplicados > 0
                ? `${acumAplicados} custos de menor preço compatível já aplicados e salvos no PostgreSQL.`
                : 'Revise os fornecedores/vendedores encontrados e aplique os custos desejados.'
            }`,
      });
    } catch (err: any) {
      setFeedback({
        tipo: 'error',
        texto: err?.response?.data?.error || 'Erro ao executar cotação completa dos itens.',
      });
    } finally {
      setCotandoLote(false);
    }
  };

  const handleAplicarTodosMenoresPrecos = () => {
    if (!editavel) {
      setFeedback({
        tipo: 'error',
        texto: 'A proposta está trancada. Clique em "Reabrir Edição" para alterar custos.',
      });
      return;
    }

    let aplicados = 0;
    setItens((prev) =>
      prev.map((it) => {
        const res = cotacoesPorItem[it.id];
        if (!res) return it;
        const melhor = res.melhorOpcao || res.top3.find((t) => t.semaforo !== 'DIVERGENTE');
        if (!melhor) return it;
        aplicados++;
        return {
          ...it,
          custo_unitario: melhor.precoUnitario,
          marca_ofertada: it.marca_ofertada || melhor.marcaSugerida || melhor.fornecedor.slice(0, 90),
        };
      })
    );

    setFeedback({
      tipo: aplicados > 0 ? 'success' : 'error',
      texto:
        aplicados > 0
          ? `Menor preço compatível aplicado em ${aplicados} item(ns)! Clique em "Salvar Planilha" para gravar os totais no PostgreSQL.`
          : 'Nenhum item possui oferta compatível carregada para aplicar.',
    });
  };

  const handleAplicarCotacao = (itemId: string, cot: CotacaoItemDTO) => {
    if (!editavel) {
      setFeedback({
        tipo: 'error',
        texto: 'A proposta está trancada. Clique em "Reabrir Edição" para alterar custos.',
      });
      return;
    }
    setItens((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              custo_unitario: cot.precoUnitario,
              marca_ofertada: cot.marcaSugerida || it.marca_ofertada,
            }
          : it
      )
    );
    setFeedback({
      tipo: 'success',
      texto: `Custo de ${formatarBRL(cot.precoUnitario)} aplicado ao item! Lembre-se de clicar em "Salvar Planilha" para gravar no PostgreSQL.`,
    });
  };

  const handleBaixarPropostaPdf = async () => {
    if (!propostaId) return;
    if (editavel) {
      await handleSalvarPlanilha(true);
    }
    setGerandoPdf(true);
    try {
      const empresaId = await garantirEmpresaAtiva();
      const res = await api.get(`/precificacao/propostas/${propostaId}/pdf`, {
        headers: empresaId ? { 'x-empresa-id': empresaId } : undefined,
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeNum = (licitacaoAtiva?.numero_edital || 'Proposta').replace(/[^a-zA-Z0-9_-]/g, '_');
      a.download = `Proposta_${safeNum}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setFeedback({
        tipo: 'success',
        texto: 'Proposta Comercial em PDF gerada e baixada com sucesso (pronta para assinatura A1)!',
      });
    } catch (err: any) {
      setFeedback({
        tipo: 'error',
        texto: err?.response?.data?.error || 'Erro ao gerar o PDF da proposta comercial.',
      });
    } finally {
      setGerandoPdf(false);
    }
  };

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
            const cotacoesSalvas: Record<string, ResultadoCotacaoDTO> = {};
            const mapeados: ItemPropostaEditavel[] = (prop.itens || []).map((pi: any) => {
              if (pi.cotacoes_json && Array.isArray(pi.cotacoes_json.top3)) {
                cotacoesSalvas[pi.id] = pi.cotacoes_json as ResultadoCotacaoDTO;
              }
              return {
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
              };
            });
            setItens(mapeados);
            setCotacoesPorItem(cotacoesSalvas);
            setPainelCotacaoAberto({});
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

                {propostaId && (
                  <button
                    type="button"
                    onClick={handleBaixarPropostaPdf}
                    disabled={gerandoPdf}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition disabled:opacity-50"
                  >
                    {gerandoPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                    {gerandoPdf ? 'Gerando PDF...' : 'Baixar Proposta PDF'}
                  </button>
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
              <div className="flex flex-wrap items-center gap-2">
                {editavel && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoAplicarMenorPreco}
                      onChange={(e) => setAutoAplicarMenorPreco(e.target.checked)}
                      disabled={cotandoLote}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Auto-preencher menor custo
                  </label>
                )}

                {!cotandoLote ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCotarTodosItens(true)}
                      disabled={loadingProposta || itens.length === 0}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-sm transition disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {(() => {
                        const pend = itens.filter((i) => !cotacoesPorItem[i.id]).length;
                        return pend > 0 && pend < itens.length
                          ? `Cotar Pendentes (${pend} de ${itens.length})`
                          : `Cotar Todos os Itens (${itens.length})`;
                      })()}
                    </button>

                    {Object.keys(cotacoesPorItem).length > 0 && editavel && (
                      <button
                        type="button"
                        onClick={handleAplicarTodosMenoresPrecos}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        Aplicar Menores Preços
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      cancelarLoteRef.current = true;
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    Parar ({progressoLote?.atual || 0}/{progressoLote?.total || itens.length})
                  </button>
                )}

                <button
                  onClick={() => selectedLicitacaoId && carregarPropostaDaLicitacao(selectedLicitacaoId, true)}
                  disabled={loadingProposta || cotandoLote}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold transition disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingProposta ? 'animate-spin' : ''}`} />
                  Sincronizar Itens do PNCP
                </button>
              </div>
            </div>

            {/* Barra de Progresso em Tempo Real para Cotação Completa do Edital */}
            {progressoLote && cotandoLote && (
              <div className="px-5 py-3 bg-indigo-50 border-b border-indigo-200 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-indigo-900">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                    Pesquisando preços Web (lojas/vendedores) + PNCP para todos os itens: {progressoLote.atual} / {progressoLote.total}
                  </span>
                  <span className="font-mono">
                    {Math.round((progressoLote.atual / Math.max(1, progressoLote.total)) * 100)}%
                  </span>
                </div>
                <div className="w-full h-2 bg-indigo-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((progressoLote.atual / Math.max(1, progressoLote.total)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}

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
                      const cotacaoItem = cotacoesPorItem[item.id];
                      const isCotando = cotandoItemId === item.id;
                      const painelAberto = Boolean(painelCotacaoAberto[item.id]);

                      return (
                        <>
                          <tr key={item.id} className="hover:bg-slate-50/80 transition">
                            <td className="py-3 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                              #{item.numero_item}
                              <span className="block text-[10px] text-slate-400 font-normal">{item.unidade}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  cotacaoItem
                                    ? setPainelCotacaoAberto((prev) => ({ ...prev, [item.id]: !painelAberto }))
                                    : handleCotarItem(item.id)
                                }
                                disabled={isCotando}
                                title="Buscar Top 3 cotações com auditor de especificação"
                                className={`mt-1.5 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold border transition ${
                                  cotacaoItem
                                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700 hover:bg-indigo-100'
                                    : 'bg-white border-slate-300 text-slate-700 hover:border-indigo-400 hover:text-indigo-700 hover:bg-indigo-50'
                                } disabled:opacity-50`}
                              >
                                {isCotando ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Sparkles className="w-3 h-3" />
                                )}
                                {isCotando ? 'Cotando...' : cotacaoItem ? `Top ${cotacaoItem.top3.length}` : 'Cotar IA'}
                              </button>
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
                              {cotacaoItem && (cotacaoItem.melhorOpcao || cotacaoItem.top3[0]) && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                                  {(() => {
                                    const melhor = cotacaoItem.melhorOpcao || cotacaoItem.top3[0];
                                    return (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPainelCotacaoAberto((prev) => ({ ...prev, [item.id]: !painelAberto }))
                                        }
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-medium transition ${
                                          melhor.semaforo === 'CONFORME'
                                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                                            : melhor.semaforo === 'REVISAR'
                                            ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                            : 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'
                                        }`}
                                      >
                                        <Store className="w-3 h-3 flex-shrink-0" />
                                        <span className="truncate max-w-[140px]" title={`${melhor.fornecedor} (${melhor.vendedor || melhor.fonteLabel})`}>
                                          {melhor.fornecedor}
                                        </span>
                                        <span className="font-mono font-bold">&bull; {formatarBRL(melhor.precoUnitario)}</span>
                                      </button>
                                    );
                                  })()}
                                </div>
                              )}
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

                          {/* Painel Expansível do Agente Orçamentista (Top 3 Cotações + Auditor Técnico) */}
                          {cotacaoItem && painelAberto && (
                            <tr key={`${item.id}-cotacoes`} className="bg-indigo-50/40">
                              <td colSpan={11} className="p-4 border-t border-indigo-200/70">
                                <div className="space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                                        <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                        Agente Orçamentista — Item #{item.numero_item} ({cotacaoItem.totalCandidatosAnalisados} ofertas auditadas)
                                      </span>
                                      <span className="text-[10px] font-mono bg-white px-2 py-0.5 rounded border border-indigo-200 text-indigo-700">
                                        Busca: "{cotacaoItem.requisitosEdital.termosBusca}"
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => handleCotarItem(item.id)}
                                        disabled={isCotando}
                                        className="text-[11px] font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1"
                                      >
                                        <RefreshCw className={`w-3 h-3 ${isCotando ? 'animate-spin' : ''}`} />
                                        Reexecutar busca
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPainelCotacaoAberto((prev) => ({ ...prev, [item.id]: false }))
                                        }
                                        className="text-slate-400 hover:text-slate-700 p-1"
                                      >
                                        <X className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Requisitos Técnicos Extraídos do Edital */}
                                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                    <span className="font-bold text-slate-600 uppercase">Requisitos do Edital:</span>
                                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-mono">
                                      UN: {cotacaoItem.requisitosEdital.unidade}
                                    </span>
                                    {cotacaoItem.requisitosEdital.qtdEmbalagem && (
                                      <span className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 font-bold">
                                        Kit/Emb.: {cotacaoItem.requisitosEdital.qtdEmbalagem} un/peças
                                      </span>
                                    )}
                                    {cotacaoItem.requisitosEdital.medidas.map((m, i) => (
                                      <span key={`m-${i}`} className="px-2 py-0.5 rounded bg-blue-100 text-blue-900 font-semibold">
                                        Medida: {m}
                                      </span>
                                    ))}
                                    {cotacaoItem.requisitosEdital.pesos.map((p, i) => (
                                      <span key={`p-${i}`} className="px-2 py-0.5 rounded bg-purple-100 text-purple-900 font-semibold">
                                        Peso/Cap.: {p}
                                      </span>
                                    ))}
                                    {cotacaoItem.requisitosEdital.densidades.map((d, i) => (
                                      <span key={`d-${i}`} className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 font-semibold">
                                        Spec: {d}
                                      </span>
                                    ))}
                                    {cotacaoItem.requisitosEdital.materiais.map((mat, i) => (
                                      <span key={`mat-${i}`} className="px-2 py-0.5 rounded bg-slate-200 text-slate-800 font-semibold">
                                        Material: {mat}
                                      </span>
                                    ))}
                                  </div>

                                  {/* Cards Top 3 Cotações */}
                                  {cotacaoItem.top3.length === 0 ? (
                                    <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs text-slate-500 flex items-center justify-between gap-3">
                                      <span>
                                        Nenhuma cotação com aderência mínima encontrada no PNCP/Catálogo para "{cotacaoItem.requisitosEdital.termosBusca}". Use a lupa para cotar direto no Google.
                                      </span>
                                      <a
                                        href={gerarUrlBuscaWeb(item.descricao_edital)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-[11px] font-semibold flex-shrink-0"
                                      >
                                        <Search className="w-3.5 h-3.5" />
                                        Buscar no Google
                                      </a>
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                                      {cotacaoItem.top3.map((cot, idx) => {
                                        const isConforme = cot.semaforo === 'CONFORME';
                                        const isRevisar = cot.semaforo === 'REVISAR';
                                        return (
                                          <div
                                            key={cot.id}
                                            className={`bg-white rounded-xl border p-3.5 space-y-2.5 flex flex-col justify-between shadow-sm ${
                                              isConforme
                                                ? 'border-emerald-300'
                                                : isRevisar
                                                ? 'border-amber-300'
                                                : 'border-rose-300'
                                            }`}
                                          >
                                            <div className="space-y-2">
                                              <div className="flex items-center justify-between gap-2">
                                                <span className="text-[10px] font-bold text-slate-400">
                                                  #{idx + 1} &bull; {cot.fonteLabel}
                                                </span>
                                                <span
                                                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                                    isConforme
                                                      ? 'bg-emerald-100 text-emerald-800'
                                                      : isRevisar
                                                      ? 'bg-amber-100 text-amber-800'
                                                      : 'bg-rose-100 text-rose-800'
                                                  }`}
                                                >
                                                  {isConforme ? (
                                                    <ShieldCheck className="w-3 h-3" />
                                                  ) : isRevisar ? (
                                                    <AlertTriangle className="w-3 h-3" />
                                                  ) : (
                                                    <XCircle className="w-3 h-3" />
                                                  )}
                                                  {cot.semaforo} ({cot.scoreConformidade}%)
                                                </span>
                                              </div>

                                              <p className="text-[11px] font-medium text-slate-800 line-clamp-2" title={cot.titulo}>
                                                {cot.titulo}
                                              </p>

                                              <div className="flex items-baseline justify-between pt-1 border-t border-slate-100">
                                                <div>
                                                  <span className="text-[10px] text-slate-400 block">Preço Encontrado</span>
                                                  <span className="text-base font-mono font-extrabold text-slate-900">
                                                    {formatarBRL(cot.precoUnitario)}
                                                  </span>
                                                  <span className="text-[10px] text-slate-400 ml-1">/ {cot.unidade}</span>
                                                </div>
                                                {cot.dataReferencia && (
                                                  <span className="text-[10px] text-slate-400 font-mono">
                                                    {cot.dataReferencia}
                                                  </span>
                                                )}
                                              </div>

                                              <div className="space-y-0.5 text-[10px] text-slate-600 bg-slate-50 px-2 py-1.5 rounded-lg border border-slate-100">
                                                <p className="truncate" title={cot.fornecedor}>
                                                  <strong>Fornecedor:</strong> {cot.fornecedor}
                                                </p>
                                                <p className="truncate text-slate-500" title={cot.vendedor || cot.fonteLabel}>
                                                  <strong>Vendedor / Canal:</strong> {cot.vendedor || cot.fonteLabel}
                                                </p>
                                              </div>

                                              {/* Checklist de Conformidade */}
                                              <div className="space-y-1 text-[10px]">
                                                {cot.requisitosAtendidos.map((ok, i) => (
                                                  <div key={`ok-${i}`} className="text-emerald-700 flex items-start gap-1">
                                                    <Check className="w-3 h-3 mt-0.5 flex-shrink-0" />
                                                    <span>{ok}</span>
                                                  </div>
                                                ))}
                                                {cot.alertasPendencias.map((al, i) => (
                                                  <div
                                                    key={`al-${i}`}
                                                    className={`flex items-start gap-1 ${
                                                      al.includes('ALERTA CRÍTICO') ? 'text-rose-700 font-bold' : 'text-amber-700'
                                                    }`}
                                                  >
                                                    <AlertTriangle className="w-3 h-3 mt-0.5 flex-shrink-0" />
                                                    <span>{al}</span>
                                                  </div>
                                                ))}
                                              </div>
                                            </div>

                                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                                              {cot.link ? (
                                                <a
                                                  href={cot.link}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                                                >
                                                  <ExternalLink className="w-3 h-3" />
                                                  {cot.fonte === 'WEB_ECOMMERCE' ? 'Abrir Loja / Oferta' : 'Ver Prova PNCP'}
                                                </a>
                                              ) : (
                                                <span className="text-[10px] text-slate-400">Catálogo interno</span>
                                              )}

                                              <button
                                                type="button"
                                                onClick={() => handleAplicarCotacao(item.id, cot)}
                                                disabled={!editavel}
                                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-semibold transition disabled:opacity-40"
                                              >
                                                <CheckCircle2 className="w-3 h-3" />
                                                Aplicar Custo
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </>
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
