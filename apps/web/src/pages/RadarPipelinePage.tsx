import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Radar,
  Bolt,
  Search,
  ArrowRight,
  Sparkles,
  X,
  FileText,
  Clock,
  ShieldCheck,
  CheckCircle,
  ExternalLink,
  AlertCircle,
  RefreshCw,
  Trash2,
  MapPin,
  Filter,
  Tags,
} from 'lucide-react';
import { formatarBRL } from '@licitaweb/shared';
import { api } from '../lib/api';

interface CnaeEmpresaItem {
  codigo: string;
  descricao: string;
  tipo: 'PRINCIPAL' | 'SECUNDARIO';
  ativo_radar?: boolean;
}

interface OrgaoPublicoDTO {
  id: string;
  cnpj?: string | null;
  nome_orgao: string;
  esfera: string;
  uf: string;
  municipio?: string | null;
}

interface AnaliseIaDTO {
  score_aderencia: number;
  parecer_viabilidade: string;
  resumo_executivo: string;
  prazos_criticos_json?: string[];
  riscos_identificados_json?: string[];
}

interface LicitacaoDTO {
  id: string;
  empresa_id: string;
  id_externo_portal?: string | null;
  numero_processo?: string | null;
  numero_edital: string;
  modalidade: string;
  objeto_resumo: string;
  valor_estimado_total?: string | number | null;
  exclusivo_me_epp: boolean;
  data_publicacao?: string | null;
  data_limite_impugnacao?: string | null;
  data_abertura_propostas?: string | null;
  data_inicio_disputa?: string | null;
  link_portal?: string | null;
  status_funil: string;
  created_at: string;
  orgao?: OrgaoPublicoDTO;
  analise_ia?: AnaliseIaDTO | null;
}

type ColumnId = 'captados' | 'analise_ia' | 'aprovados' | 'precificacao' | 'pronto_envio';

const UFS_BRASIL = [
  '',
  'SP', 'RJ', 'MG', 'PR', 'SC', 'RS', 'BA', 'DF', 'GO', 'PE', 'CE',
  'ES', 'MT', 'MS', 'PA', 'PB', 'RN', 'AL', 'SE', 'MA', 'PI', 'AM',
  'RO', 'TO', 'AC', 'AP', 'RR',
];

const MODALIDADES_PNCP = [
  { codigo: 6, label: 'Pregão Eletrônico' },
  { codigo: 8, label: 'Dispensa Eletrônica' },
  { codigo: 4, label: 'Concorrência Eletrônica' },
];

function mapStatusParaColuna(statusFunil: string): ColumnId {
  switch (statusFunil) {
    case 'NOVO':
      return 'captados';
    case 'EM_ANALISE_IA':
      return 'analise_ia';
    case 'VIABILIDADE_APROVADA':
      return 'aprovados';
    case 'EM_PRECIFICACAO':
      return 'precificacao';
    case 'AGUARDANDO_APROVACAO':
    case 'ENVIADO':
    case 'EM_DISPUTA':
      return 'pronto_envio';
    default:
      return 'captados';
  }
}

function proximaEtapa(statusFunil: string): { status: string; label: string } | null {
  switch (statusFunil) {
    case 'NOVO':
      return { status: 'EM_ANALISE_IA', label: 'Enviar p/ Análise IA' };
    case 'EM_ANALISE_IA':
      return { status: 'VIABILIDADE_APROVADA', label: 'Aprovar Viabilidade' };
    case 'VIABILIDADE_APROVADA':
      return { status: 'EM_PRECIFICACAO', label: 'Enviar p/ Precificação' };
    case 'EM_PRECIFICACAO':
      return { status: 'AGUARDANDO_APROVACAO', label: 'Marcar Pronto p/ Envio' };
    default:
      return null;
  }
}

function labelModalidade(mod: string): string {
  switch (mod) {
    case 'PREGAO_ELETRONICO':
      return 'Pregão Eletrônico';
    case 'DISPENSA_ELETRONICA':
      return 'Dispensa Eletrônica';
    case 'CONCORRENCIA':
      return 'Concorrência';
    case 'CREDENCIAMENTO':
      return 'Credenciamento';
    default:
      return mod || 'Licitação';
  }
}

function formatarDataCurta(iso?: string | null): string {
  if (!iso) return 'A definir';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'A definir';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatarDataHora(iso?: string | null): string {
  if (!iso) return 'Nenhuma varredura ainda';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Nenhuma varredura ainda';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function calcularDiasRestantes(iso?: string | null): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return Math.ceil((d.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

export const RadarPipelinePage = () => {
  const [licitacoes, setLicitacoes] = useState<LicitacaoDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEdital, setSelectedEdital] = useState<LicitacaoDTO | null>(null);
  const [isHunterRunning, setIsHunterRunning] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [hunterFeedback, setHunterFeedback] = useState<{ tipo: 'success' | 'error'; texto: string } | null>(null);
  const [ultimaVarredura, setUltimaVarredura] = useState<string | null>(null);

  // Filtros de varredura PNCP
  const [filtroUf, setFiltroUf] = useState<string>('');
  const [filtroModalidade, setFiltroModalidade] = useState<number>(6);
  const [filtroPalavraChave, setFiltroPalavraChave] = useState<string>('');
  const [apenasAberturaFutura, setApenasAberturaFutura] = useState<boolean>(false);
  const [diasPublicacao, setDiasPublicacao] = useState<number>(7);

  // Filtro por CNAEs da empresa ativa
  const [cnaesEmpresa, setCnaesEmpresa] = useState<CnaeEmpresaItem[]>([]);
  const [usarCnaesEmpresa, setUsarCnaesEmpresa] = useState<boolean>(true);
  const [cnaesSelecionados, setCnaesSelecionados] = useState<string[]>([]);

  const carregarCnaesEmpresaAtiva = useCallback(async (empresaId: string) => {
    try {
      const res = await api.get('/empresas');
      if (res.data?.success && Array.isArray(res.data.data)) {
        const emp = res.data.data.find((e: any) => e.id === empresaId) || res.data.data[0];
        const lista: CnaeEmpresaItem[] = Array.isArray(emp?.cnaes_json) ? emp.cnaes_json : [];
        setCnaesEmpresa(lista);
        const ativos = lista.filter((c) => c.ativo_radar !== false).map((c) => c.codigo);
        setCnaesSelecionados(ativos);
        setUsarCnaesEmpresa(ativos.length > 0);
      }
    } catch {
      // ignora
    }
  }, []);

  const garantirEmpresaAtiva = useCallback(async (): Promise<string | null> => {
    const existing = localStorage.getItem('@licitaweb:empresa_ativa_id');
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (existing && uuidRegex.test(existing)) {
      return existing;
    }

    try {
      const res = await api.get('/empresas');
      if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
        const firstId = res.data.data[0].id;
        localStorage.setItem('@licitaweb:empresa_ativa_id', firstId);
        localStorage.setItem('@licitaweb:empresas', JSON.stringify(res.data.data));
        window.dispatchEvent(new Event('licitaweb:empresas_updated'));
        return firstId;
      }
    } catch {
      // ignora
    }
    return null;
  }, []);

  const carregarLicitacoes = useCallback(async () => {
    setLoading(true);
    try {
      const empresaId = await garantirEmpresaAtiva();
      if (!empresaId) {
        setLicitacoes([]);
        return;
      }
      carregarCnaesEmpresaAtiva(empresaId);
      const res = await api.get('/licitacoes', {
        headers: { 'x-empresa-id': empresaId },
      });
      if (res.data?.success && Array.isArray(res.data.data)) {
        setLicitacoes(res.data.data);
        setUltimaVarredura(res.data.ultima_varredura || null);
        const novosCount = res.data.data.filter((l: LicitacaoDTO) => l.status_funil === 'NOVO').length;
        window.dispatchEvent(new CustomEvent('licitaweb:licitacoes_updated', { detail: { novos: novosCount, total: res.data.data.length } }));
      }
    } catch (err: any) {
      setHunterFeedback({
        tipo: 'error',
        texto: err?.response?.data?.error || 'Erro ao carregar licitações do PostgreSQL.',
      });
    } finally {
      setLoading(false);
    }
  }, [garantirEmpresaAtiva]);

  useEffect(() => {
    carregarLicitacoes();
    const onEmpresaChanged = () => carregarLicitacoes();
    window.addEventListener('licitaweb:empresa_ativa_changed', onEmpresaChanged);
    window.addEventListener('licitaweb:empresas_updated', onEmpresaChanged);
    return () => {
      window.removeEventListener('licitaweb:empresa_ativa_changed', onEmpresaChanged);
      window.removeEventListener('licitaweb:empresas_updated', onEmpresaChanged);
    };
  }, [carregarLicitacoes]);

  const handleRunHunter = async () => {
    setIsHunterRunning(true);
    setHunterFeedback(null);

    try {
      const empresaId = await garantirEmpresaAtiva();
      if (!empresaId) {
        setHunterFeedback({
          tipo: 'error',
          texto: 'Cadastre ou selecione uma empresa licitante antes de rodar o Agente Caçador.',
        });
        return;
      }

      const res = await api.post(
        '/agentes/run-cacador',
        {
          uf: filtroUf || undefined,
          codigoModalidade: filtroModalidade,
          palavraChave: filtroPalavraChave.trim() || undefined,
          tamanhoPagina: 15,
          usarCnaesEmpresa: usarCnaesEmpresa && cnaesSelecionados.length > 0,
          cnaesSelecionados: usarCnaesEmpresa ? cnaesSelecionados : [],
          apenasAberturaFutura,
          diasPublicacao,
        },
        {
          headers: { 'x-empresa-id': empresaId },
          timeout: 90000,
        }
      );

      if (res.data?.success) {
        setHunterFeedback({
          tipo: 'success',
          texto: res.data.message || `Varredura concluída: ${res.data.novosCapturados || 0} novos editais capturados!`,
        });
        if (res.data.executadoEm) {
          setUltimaVarredura(res.data.executadoEm);
        }
        await carregarLicitacoes();
      } else {
        setHunterFeedback({
          tipo: 'error',
          texto: res.data?.error || 'Não foi possível concluir a varredura no PNCP.',
        });
      }
    } catch (err: any) {
      setHunterFeedback({
        tipo: 'error',
        texto:
          err?.response?.data?.error ||
          'Erro ao consultar a API oficial do PNCP. Tente novamente em instantes ou refine o estado (UF).',
      });
    } finally {
      setIsHunterRunning(false);
    }
  };

  const handleLimparCaptados = async () => {
    if (!confirm('Deseja limpar os editais na coluna "Captados (Radar)" para fazer uma nova varredura limpa?')) {
      return;
    }
    try {
      const empresaId = await garantirEmpresaAtiva();
      if (!empresaId) return;
      const res = await api.delete('/licitacoes/limpar-novos', {
        headers: { 'x-empresa-id': empresaId },
      });
      if (res.data?.success) {
        setHunterFeedback({
          tipo: 'success',
          texto: `${res.data.removidos || 0} edital(is) da coluna Captados removidos. Clique em "+ Rodar Agente Caçador" para uma nova busca.`,
        });
        await carregarLicitacoes();
      }
    } catch {
      setHunterFeedback({ tipo: 'error', texto: 'Erro ao limpar editais captados.' });
    }
  };

  const handleMoverStatus = async (edital: LicitacaoDTO, novoStatus: string) => {
    setIsUpdatingStatus(true);
    try {
      const empresaId = await garantirEmpresaAtiva();
      const res = await api.patch(
        `/licitacoes/${edital.id}/status`,
        { status_funil: novoStatus },
        { headers: empresaId ? { 'x-empresa-id': empresaId } : undefined }
      );
      if (res.data?.success) {
        if (novoStatus === 'DESCARTADO') {
          setLicitacoes((prev) => prev.filter((item) => item.id !== edital.id));
          setSelectedEdital(null);
          setHunterFeedback({ tipo: 'success', texto: `Edital ${edital.numero_edital} descartado do pipeline.` });
        } else {
          const atualizado: LicitacaoDTO = res.data.data;
          setLicitacoes((prev) => prev.map((item) => (item.id === edital.id ? atualizado : item)));
          setSelectedEdital(atualizado);
          setHunterFeedback({
            tipo: 'success',
            texto: `Edital ${edital.numero_edital} movido com sucesso no funil!`,
          });
        }
      }
    } catch (err: any) {
      setHunterFeedback({
        tipo: 'error',
        texto: err?.response?.data?.error || 'Falha ao atualizar etapa do edital no banco.',
      });
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const editaisFiltrados = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return licitacoes;
    return licitacoes.filter((e) => {
      const texto = [
        e.numero_edital,
        e.numero_processo,
        e.id_externo_portal,
        e.objeto_resumo,
        e.orgao?.nome_orgao,
        e.orgao?.uf,
        e.orgao?.municipio,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return texto.includes(q);
    });
  }, [licitacoes, searchTerm]);

  const metricas = useMemo(() => {
    const totalValor = editaisFiltrados.reduce((acc, item) => {
      const v = Number(item.valor_estimado_total || 0);
      return acc + (Number.isNaN(v) ? 0 : v);
    }, 0);

    const scores = editaisFiltrados
      .map((item) => item.analise_ia?.score_aderencia)
      .filter((s): s is number => typeof s === 'number');
    const mediaScore = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;

    return { totalValor, mediaScore };
  }, [editaisFiltrados]);

  const columns: { id: ColumnId; title: string; color: string }[] = [
    { id: 'captados', title: 'Captados (Radar)', color: 'border-slate-400' },
    { id: 'analise_ia', title: 'Em Análise Jurídica IA', color: 'border-blue-500' },
    { id: 'aprovados', title: 'Viabilidade Aprovada', color: 'border-emerald-500' },
    { id: 'precificacao', title: 'Em Precificação', color: 'border-amber-400' },
    { id: 'pronto_envio', title: 'Pronto p/ Envio', color: 'border-indigo-500' },
  ];

  return (
    <div className="space-y-6">
      {/* Top Banner & Context Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center flex-shrink-0 shadow-lg shadow-blue-600/20">
              <Radar className={`w-6 h-6 ${isHunterRunning ? 'animate-spin' : ''}`} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-display font-bold text-slate-900">Radar & Pipeline de Licitações</h2>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Live PNCP API
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Captação oficial em tempo real via API do PNCP (gov.br) com persistência no PostgreSQL
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex items-center bg-slate-100 rounded-lg px-3 py-1.5 text-slate-600">
              <Search className="w-4 h-4 text-slate-400 mr-2" />
              <input
                type="text"
                placeholder="Filtrar cards por nº, órgão, UF..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-transparent text-xs text-slate-800 placeholder-slate-400 outline-none w-52"
              />
            </div>

            <button
              onClick={carregarLicitacoes}
              disabled={loading}
              title="Recarregar editais do banco"
              className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={handleLimparCaptados}
              disabled={loading || isHunterRunning}
              title="Limpar editais na coluna Captados para nova busca"
              className="p-2 bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 rounded-lg transition disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            <button
              onClick={handleRunHunter}
              disabled={isHunterRunning}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-md shadow-blue-600/25 transition disabled:opacity-50"
            >
              <Bolt className={`w-4 h-4 ${isHunterRunning ? 'animate-bounce' : ''}`} />
              {isHunterRunning ? 'Varrendo PNCP oficial...' : '+ Rodar Agente Caçador'}
            </button>
          </div>
        </div>

        {/* Barra de Parâmetros da Varredura PNCP */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            <Filter className="w-3.5 h-3.5 text-blue-600" />
            Filtros do Caçador:
          </div>

          <select
            value={filtroUf}
            onChange={(e) => setFiltroUf(e.target.value)}
            className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 outline-none focus:border-blue-500"
          >
            <option value="">Todos os Estados (Brasil)</option>
            {UFS_BRASIL.filter(Boolean).map((uf) => (
              <option key={uf} value={uf}>
                Estado: {uf}
              </option>
            ))}
          </select>

          <select
            value={filtroModalidade}
            onChange={(e) => setFiltroModalidade(Number(e.target.value))}
            className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 outline-none focus:border-blue-500"
          >
            {MODALIDADES_PNCP.map((m) => (
              <option key={m.codigo} value={m.codigo}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            value={diasPublicacao}
            onChange={(e) => setDiasPublicacao(Number(e.target.value))}
            className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 outline-none focus:border-blue-500"
          >
            <option value={2}>Publicados: Últimos 2 dias</option>
            <option value={7}>Publicados: Últimos 7 dias (Novos)</option>
            <option value={15}>Publicados: Últimos 15 dias</option>
          </select>

          <input
            type="text"
            placeholder="Palavra-chave extra no PNCP (ex: informática, saúde, obra...)"
            value={filtroPalavraChave}
            onChange={(e) => setFiltroPalavraChave(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isHunterRunning) handleRunHunter();
            }}
            className="flex-1 min-w-[200px] text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-slate-800 placeholder-slate-400 outline-none focus:border-blue-500"
          />

          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg">
            <input
              type="checkbox"
              checked={apenasAberturaFutura}
              onChange={(e) => setApenasAberturaFutura(e.target.checked)}
              className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
            />
            Somente abertura futura (ainda não iniciados)
          </label>
        </div>

        {/* Barra de Filtro por CNAEs da Empresa Ativa */}
        <div className="mt-3 p-3 bg-blue-50/60 border border-blue-200/80 rounded-xl space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={usarCnaesEmpresa && cnaesEmpresa.length > 0}
                disabled={cnaesEmpresa.length === 0}
                onChange={(e) => setUsarCnaesEmpresa(e.target.checked)}
                className="rounded border-blue-300 text-blue-600 focus:ring-blue-500"
              />
              <Tags className="w-3.5 h-3.5 text-blue-600" />
              <span>
                Filtrar busca pelos CNAEs da empresa ativa{' '}
                {cnaesEmpresa.length > 0 && (
                  <span className="text-blue-700 font-mono">
                    ({usarCnaesEmpresa ? cnaesSelecionados.length : 0}/{cnaesEmpresa.length} selecionados)
                  </span>
                )}
              </span>
            </label>

            {cnaesEmpresa.length > 0 && (
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setUsarCnaesEmpresa(true);
                    setCnaesSelecionados(cnaesEmpresa.map((c) => c.codigo));
                  }}
                  className="text-blue-700 hover:underline font-semibold"
                >
                  Selecionar todos
                </button>
                <span className="text-slate-400">&bull;</span>
                <button
                  type="button"
                  onClick={() => setUsarCnaesEmpresa(false)}
                  className="text-slate-500 hover:underline"
                >
                  Ignorar CNAEs nesta busca
                </button>
              </div>
            )}
          </div>

          {cnaesEmpresa.length === 0 ? (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              Esta empresa ainda não possui CNAEs sincronizados. Acesse <strong>Empresas & Certificados A1</strong> e clique em{' '}
              <strong>"Sincronizar CNAEs (Receita)"</strong> para ativar o filtro automático por ramo de atividade.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-0.5">
              {cnaesEmpresa.map((cnae) => {
                const selecionado = usarCnaesEmpresa && cnaesSelecionados.includes(cnae.codigo);
                return (
                  <button
                    key={cnae.codigo}
                    type="button"
                    onClick={() => {
                      if (!usarCnaesEmpresa) {
                        setUsarCnaesEmpresa(true);
                        setCnaesSelecionados([cnae.codigo]);
                        return;
                      }
                      setCnaesSelecionados((prev) =>
                        prev.includes(cnae.codigo)
                          ? prev.filter((cod) => cod !== cnae.codigo)
                          : [...prev, cnae.codigo]
                      );
                    }}
                    title={`${cnae.codigo} — ${cnae.descricao}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] border transition max-w-xs ${
                      selecionado
                        ? 'bg-blue-600 text-white border-blue-600 font-semibold shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
                    }`}
                  >
                    <span className="font-mono text-[10px] opacity-90">{cnae.codigo}</span>
                    <span className="truncate max-w-[180px]">{cnae.descricao}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {hunterFeedback && (
          <div
            className={`mt-4 p-3 rounded-lg text-xs font-medium flex items-center justify-between gap-2 border ${
              hunterFeedback.tipo === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {hunterFeedback.tipo === 'success' ? (
                <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              )}
              <span>{hunterFeedback.texto}</span>
            </div>
            <button onClick={() => setHunterFeedback(null)} className="text-slate-400 hover:text-slate-600">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Live Executive Metrics Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-5 pt-5 border-t border-slate-100">
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Editais Ativos</span>
            <span className="text-lg font-display font-bold text-slate-900">
              {editaisFiltrados.length} {editaisFiltrados.length === 1 ? 'Edital' : 'Editais'}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Pipeline Sob Análise</span>
            <span className="text-lg font-mono font-bold text-slate-900">{formatarBRL(metricas.totalValor)}</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Taxa Média de Match IA</span>
            <span className="text-lg font-display font-bold text-emerald-600">
              {metricas.mediaScore > 0 ? `${metricas.mediaScore}% Aderente` : '—'}
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Última Varredura PNCP</span>
            <span className="text-sm font-medium text-slate-700">{formatarDataHora(ultimaVarredura)}</span>
          </div>
        </div>
      </div>

      {/* Horizontal Multi-Column Kanban */}
      <div className="overflow-x-auto pb-4">
        <div className="flex gap-5 min-w-[1280px]">
          {columns.map((col) => {
            const editaisNaColuna = editaisFiltrados.filter((e) => mapStatusParaColuna(e.status_funil) === col.id);
            return (
              <div key={col.id} className="flex-1 bg-slate-100/80 rounded-xl p-3 border border-slate-200 flex flex-col">
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${col.color.replace('border-', 'bg-')}`}></span>
                    <h3 className="text-xs font-bold text-slate-800">{col.title}</h3>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 bg-white rounded-full border border-slate-200 text-slate-600 font-semibold">
                    {editaisNaColuna.length}
                  </span>
                </div>

                <div className="space-y-3 flex-1 overflow-y-auto max-h-[600px]">
                  {loading && editaisNaColuna.length === 0 ? (
                    <div className="text-center py-8 text-xs text-slate-400">Carregando editais...</div>
                  ) : (
                    editaisNaColuna.map((edital) => {
                      const valorNum = Number(edital.valor_estimado_total || 0);
                      const score = edital.analise_ia?.score_aderencia ?? 75;
                      return (
                        <div
                          key={edital.id}
                          onClick={() => setSelectedEdital(edital)}
                          className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm hover:shadow-md hover:border-blue-300 transition cursor-pointer space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono font-bold text-blue-600 truncate">
                              {edital.numero_edital}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex-shrink-0">
                              <Sparkles className="w-3 h-3" />
                              {score}% Match
                            </span>
                          </div>

                          <div>
                            <h4 className="text-xs font-semibold text-slate-900 line-clamp-1">
                              {edital.orgao?.nome_orgao || 'Órgão Público PNCP'}
                            </h4>
                            {edital.orgao && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 mt-0.5">
                                <MapPin className="w-2.5 h-2.5" />
                                {edital.orgao.municipio ? `${edital.orgao.municipio} / ` : ''}
                                {edital.orgao.uf}
                              </span>
                            )}
                          </div>

                          <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                            {edital.objeto_resumo}
                          </p>

                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                            <div>
                              <span className="text-slate-400 block text-[10px]">Valor Estimado</span>
                              <span className="font-mono font-bold text-slate-800">
                                {valorNum > 0 ? formatarBRL(valorNum) : 'Sigiloso / N/D'}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-slate-400 block text-[10px]">
                                Sessão / Limite
                              </span>
                              <span className="text-emerald-700 font-semibold">
                                {formatarDataCurta(edital.data_inicio_disputa || edital.data_abertura_propostas)}
                              </span>
                              {(() => {
                                const dias = calcularDiasRestantes(edital.data_inicio_disputa || edital.data_abertura_propostas);
                                if (dias !== null && dias >= 0) {
                                  return (
                                    <span className="block text-[10px] text-blue-600 font-medium">
                                      {dias === 0 ? 'Hoje' : `Em ${dias} dia${dias > 1 ? 's' : ''}`}
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                            </div>
                          </div>
                          {edital.data_publicacao && (
                            <div className="text-[10px] text-slate-400 flex items-center justify-between">
                              <span>Publicado: {formatarDataCurta(edital.data_publicacao)}</span>
                              <span className="text-emerald-600 font-semibold">Aberto p/ Propostas</span>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}

                  {!loading && editaisNaColuna.length === 0 && (
                    <div className="text-center py-8 px-3 text-xs text-slate-400 border-2 border-dashed border-slate-200 rounded-lg">
                      {col.id === 'captados'
                        ? 'Clique em "+ Rodar Agente Caçador" para capturar editais reais do PNCP'
                        : 'Nenhum edital nesta etapa'}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Slide-Over Drawer de Análise do Edital */}
      {selectedEdital && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
            <div className="p-6 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 bg-blue-100 text-blue-700 rounded-lg flex-shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 font-display truncate">
                    {selectedEdital.numero_edital} &bull; {labelModalidade(selectedEdital.modalidade)}
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    {selectedEdital.orgao?.nome_orgao || 'Órgão Público'}
                    {selectedEdital.orgao?.uf ? ` (${selectedEdital.orgao.municipio ? `${selectedEdital.orgao.municipio}/` : ''}${selectedEdital.orgao.uf})` : ''}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedEdital(null)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs text-slate-600">
              {/* Score & Viabilidade */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-emerald-800 tracking-wider">Score de Aderência IA</span>
                  <p className="text-2xl font-bold font-display text-emerald-700">
                    {selectedEdital.analise_ia?.score_aderencia ?? 75}% Compatível
                  </p>
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    {selectedEdital.analise_ia?.resumo_executivo || 'Edital capturado via API oficial do PNCP.'}
                  </p>
                </div>
                <ShieldCheck className="w-10 h-10 text-emerald-600 flex-shrink-0" />
              </div>

              {/* Metadados PNCP + Link Oficial */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block">Processo</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {selectedEdital.numero_processo || 'Não informado'}
                  </span>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block">Controle PNCP</span>
                  <span className="font-mono font-semibold text-slate-800 break-all">
                    {selectedEdital.id_externo_portal || '—'}
                  </span>
                </div>
              </div>

              {selectedEdital.link_portal && (
                <a
                  href={selectedEdital.link_portal}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold text-xs transition"
                >
                  <ExternalLink className="w-4 h-4" />
                  Abrir Edital Oficial no Portal PNCP (gov.br)
                </a>
              )}

              {/* Objeto Completo */}
              <div>
                <h4 className="font-bold text-slate-900 mb-1.5 uppercase text-[11px] tracking-wider">Objeto do Edital</h4>
                <p className="bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed text-slate-700">
                  {selectedEdital.objeto_resumo}
                </p>
              </div>

              {/* Prazos Críticos */}
              <div>
                <h4 className="font-bold text-slate-900 mb-1.5 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-blue-600" />
                  Prazos Críticos Extraídos
                </h4>
                <ul className="space-y-1.5">
                  {(Array.isArray(selectedEdital.analise_ia?.prazos_criticos_json) &&
                  selectedEdital.analise_ia!.prazos_criticos_json!.length > 0
                    ? selectedEdital.analise_ia!.prazos_criticos_json!
                    : [`Abertura de Propostas: ${formatarDataCurta(selectedEdital.data_abertura_propostas)}`]
                  ).map((prazo, idx) => (
                    <li key={idx} className="bg-blue-50/60 border border-blue-200 text-blue-900 p-2.5 rounded-lg font-medium">
                      &bull; {prazo}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Pontos de Atenção & Riscos */}
              <div>
                <h4 className="font-bold text-slate-900 mb-1.5 uppercase text-[11px] tracking-wider text-rose-800">
                  Pontos de Atenção & Riscos Identificados
                </h4>
                <ul className="space-y-1.5">
                  {(Array.isArray(selectedEdital.analise_ia?.riscos_identificados_json) &&
                  selectedEdital.analise_ia!.riscos_identificados_json!.length > 0
                    ? selectedEdital.analise_ia!.riscos_identificados_json!
                    : ['Baixar o edital completo no PNCP para validar atestados técnicos exigidos.']
                  ).map((risco, idx) => (
                    <li key={idx} className="bg-rose-50 border border-rose-200 text-rose-900 p-2.5 rounded-lg">
                      &bull; {risco}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] text-slate-400 uppercase block">Valor Estimado</span>
                <span className="text-xs font-mono font-bold text-slate-900">
                  {Number(selectedEdital.valor_estimado_total || 0) > 0
                    ? formatarBRL(Number(selectedEdital.valor_estimado_total))
                    : 'Sigiloso / N/D'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleMoverStatus(selectedEdital, 'DESCARTADO')}
                  disabled={isUpdatingStatus}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold transition disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Descartar
                </button>

                {proximaEtapa(selectedEdital.status_funil) && (
                  <button
                    onClick={() => {
                      const next = proximaEtapa(selectedEdital.status_funil);
                      if (next) handleMoverStatus(selectedEdital, next.status);
                    }}
                    disabled={isUpdatingStatus}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-md transition disabled:opacity-50"
                  >
                    {proximaEtapa(selectedEdital.status_funil)!.label}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
