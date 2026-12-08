import { useState, useEffect } from 'react';
import { Building2, KeyRound, Plus, CheckCircle, Pencil, Trash2, Tags, RefreshCw, AlertCircle } from 'lucide-react';
import { NovaEmpresaModal, CnaeFormItem } from '../components/modals/NovaEmpresaModal';
import { api } from '../lib/api';

interface EmpresaItem {
  id: string;
  razao_social: string;
  nome_fantasia?: string | null;
  cnpj: string;
  porte: string;
  regime_tributario: string;
  inscricao_estadual?: string | null;
  email_contato?: string | null;
  telefone_contato?: string | null;
  endereco_json?: {
    cep?: string;
    logradouro?: string;
    numero?: string;
    complemento?: string;
    bairro?: string;
    cidade?: string;
    uf?: string;
  };
  dados_bancarios_json?: {
    banco?: string;
    agencia?: string;
    conta?: string;
    chave_pix?: string;
  };
  cnaes_json?: CnaeFormItem[];
  certificados?: Array<{
    id: string;
    nome_identificacao: string;
    data_validade: string;
    ativo: boolean;
  }>;
}

const empresasIniciais: EmpresaItem[] = [
  {
    id: '123e4567-e89b-12d3-a456-426614174000',
    razao_social: 'Mega Tech Engenharia & Suprimentos LTDA',
    nome_fantasia: 'Mega Tech Soluções Públicas',
    cnpj: '12.345.678/0001-90',
    porte: 'DEMAIS',
    regime_tributario: 'Lucro Presumido',
    inscricao_estadual: '114.920.881.001',
    email_contato: 'licitacoes@megatech.com.br',
    telefone_contato: '(11) 3214-5500',
    endereco_json: {
      cep: '01310-100',
      logradouro: 'Av. Paulista',
      numero: '1000',
      complemento: 'Conj. 42',
      bairro: 'Bela Vista',
      cidade: 'São Paulo',
      uf: 'SP',
    },
    dados_bancarios_json: {
      banco: '001 — Banco do Brasil',
      agencia: '1234-5',
      conta: '98765-4',
      chave_pix: '12.345.678/0001-90',
    },
    certificados: [
      {
        id: 'cert-001',
        nome_identificacao: 'Certificado A1 Matriz 2026/2027',
        data_validade: '14/11/2027',
        ativo: true,
      },
    ],
  },
];

const STORAGE_KEY = '@licitaweb:empresas';

export const EmpresasPage = () => {
  const [empresas, setEmpresas] = useState<EmpresaItem[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignora erro de parse
    }
    return empresasIniciais;
  });

  // Carrega empresas diretamente do PostgreSQL na VPS ao inicializar
  useEffect(() => {
    async function carregarEmpresas() {
      try {
        const res = await api.get('/empresas');
        if (res.data?.success && Array.isArray(res.data.data)) {
          setEmpresas(res.data.data);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(res.data.data));
            window.dispatchEvent(new Event('licitaweb:empresas_updated'));
          } catch {}
        }
      } catch (err) {
        console.error('Erro ao buscar empresas do PostgreSQL da VPS:', err);
      }
    }
    carregarEmpresas();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(empresas));
      window.dispatchEvent(new Event('licitaweb:empresas_updated'));
    } catch {
      // Ignora erro de storage
    }
  }, [empresas]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [empresaEmEdicao, setEmpresaEmEdicao] = useState<EmpresaItem | null>(null);
  const [modalSection, setModalSection] = useState<'geral' | 'certificado' | 'cnaes'>('geral');
  const [sucessoMsg, setSucessoMsg] = useState<string | null>(null);
  const [erroMsg, setErroMsg] = useState<string | null>(null);
  const [syncingCnaeId, setSyncingCnaeId] = useState<string | null>(null);
  const [expandedCnaes, setExpandedCnaes] = useState<Record<string, boolean>>({});

  const handleAbrirCriacao = () => {
    setEmpresaEmEdicao(null);
    setModalSection('geral');
    setIsModalOpen(true);
  };

  const handleAbrirEdicao = (empresa: EmpresaItem, section: 'geral' | 'certificado' | 'cnaes' = 'geral') => {
    setEmpresaEmEdicao(empresa);
    setModalSection(section);
    setIsModalOpen(true);
  };

  const handleSincronizarCnaes = async (empresa: EmpresaItem) => {
    setSyncingCnaeId(empresa.id);
    setErroMsg(null);
    setSucessoMsg(null);
    try {
      const res = await api.post(`/empresas/${empresa.id}/sincronizar-cnaes`);
      if (res.data?.success && res.data.data) {
        const atualizada: EmpresaItem = res.data.data;
        setEmpresas((prev) => {
          const novas = prev.map((e) => (e.id === atualizada.id ? atualizada : e));
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(novas));
            window.dispatchEvent(new Event('licitaweb:empresas_updated'));
          } catch {}
          return novas;
        });
        setSucessoMsg(
          `${res.data.total_cnaes} CNAE(s) de "${empresa.razao_social}" sincronizados da Receita Federal e ativados como filtro no Radar!`
        );
        setTimeout(() => setSucessoMsg(null), 6000);
      } else {
        setErroMsg(res.data?.error || 'Não foi possível sincronizar os CNAEs desta empresa.');
      }
    } catch (err: any) {
      setErroMsg(
        err?.response?.data?.error ||
          'Não foi possível buscar os CNAEs na Receita Federal para este CNPJ. Você pode adicioná-los manualmente em "Gerenciar CNAEs".'
      );
    } finally {
      setSyncingCnaeId(null);
    }
  };

  const handleSalvarEmpresa = (empresaSalva: any) => {
    setEmpresas((prev) => {
      let novas: EmpresaItem[];
      if (empresaEmEdicao) {
        novas = prev.map((e) => (e.id === empresaSalva.id ? { ...e, ...empresaSalva } : e));
      } else {
        novas = [empresaSalva, ...prev.filter((e) => e.id !== empresaSalva.id)];
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(novas));
        window.dispatchEvent(new Event('licitaweb:empresas_updated'));
      } catch {}
      return novas;
    });

    if (empresaEmEdicao) {
      setSucessoMsg(`Empresa "${empresaSalva.razao_social}" atualizada com sucesso no banco de dados da VPS!`);
    } else {
      setSucessoMsg(`Empresa "${empresaSalva.razao_social}" gravada com sucesso no PostgreSQL da VPS!`);
    }
    setTimeout(() => setSucessoMsg(null), 5000);
  };

  const handleRemoverEmpresa = async (id: string, razao: string) => {
    if (confirm(`Deseja inativar a empresa "${razao}" no banco de dados da VPS?`)) {
      try {
        await api.delete(`/empresas/${id}`);
        setEmpresas((prev) => {
          const novas = prev.filter((e) => e.id !== id);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(novas));
            window.dispatchEvent(new Event('licitaweb:empresas_updated'));
          } catch {}
          return novas;
        });
        setSucessoMsg(`Empresa "${razao}" inativada com sucesso no PostgreSQL.`);
        setTimeout(() => setSucessoMsg(null), 4000);
      } catch {
        alert('Falha ao inativar empresa no banco de dados da VPS.');
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner de Contexto */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-slate-900 text-white flex items-center justify-center flex-shrink-0 shadow-lg">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-display font-bold text-slate-900">
                Empresas Licitantes & Certificados Digitais A1
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                {empresas.length} {empresas.length === 1 ? 'Empresa Habilitada' : 'Empresas Habilitadas'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Gestão de filiais, consórcios, parâmetros tributários e custódia segura de certificados .pfx para assinatura automatizada.
            </p>
          </div>
        </div>

        <button
          onClick={handleAbrirCriacao}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-md shadow-blue-600/20 transition"
        >
          <Plus className="w-4 h-4" />
          + Nova Empresa (CNPJ)
        </button>
      </div>

      {sucessoMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-medium flex items-center gap-2 animate-in fade-in duration-200">
          <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>{sucessoMsg}</span>
        </div>
      )}

      {erroMsg && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs font-medium flex items-center justify-between gap-2 animate-in fade-in duration-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>{erroMsg}</span>
          </div>
          <button onClick={() => setErroMsg(null)} className="text-amber-700 hover:underline font-bold">
            Fechar
          </button>
        </div>
      )}

      {/* Grid de Empresas Cadastradas */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {empresas.map((empresa, idx) => {
          const cert = empresa.certificados?.[0];
          return (
            <div
              key={empresa.id || idx}
              className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4 hover:shadow-md transition relative group"
            >
              <div className="flex items-start justify-between pb-3 border-b border-slate-200 gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{empresa.razao_social}</h3>
                    {idx === 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        Matriz Ativa
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">CNPJ: {empresa.cnpj}</p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded text-xs font-bold bg-slate-100 text-slate-700 font-mono">
                    {empresa.porte}
                  </span>
                  <button
                    onClick={() => handleAbrirEdicao(empresa)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition border border-slate-200"
                    title="Editar Empresa"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  {idx > 0 && (
                    <button
                      onClick={() => handleRemoverEmpresa(empresa.id, empresa.razao_social)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition border border-slate-200"
                      title="Inativar Empresa"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="text-xs space-y-2 text-slate-600">
                <div className="flex justify-between">
                  <span className="text-slate-400">Regime Tributário:</span>
                  <span className="font-semibold text-slate-800">{empresa.regime_tributario}</span>
                </div>
                {empresa.inscricao_estadual && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Inscrição Estadual:</span>
                    <span className="font-mono text-slate-800">{empresa.inscricao_estadual}</span>
                  </div>
                )}
                {empresa.email_contato && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">E-mail Operacional:</span>
                    <span className="font-semibold text-blue-600">{empresa.email_contato}</span>
                  </div>
                )}
                {empresa.endereco_json?.cidade && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Localidade:</span>
                    <span>
                      {empresa.endereco_json.cidade} / {empresa.endereco_json.uf}
                    </span>
                  </div>
                )}
              </div>

              {/* Bloco de CNAEs (Filtro Automático de Editais) */}
              {(() => {
                const cnaesList = Array.isArray(empresa.cnaes_json) ? empresa.cnaes_json : [];
                const ativosCount = cnaesList.filter((c) => c.ativo_radar !== false).length;
                const isExpanded = Boolean(expandedCnaes[empresa.id]);
                const visiveis = isExpanded ? cnaesList : cnaesList.slice(0, 3);
                const isSyncing = syncingCnaeId === empresa.id;

                return (
                  <div className="pt-2 border-t border-slate-100">
                    <div className="p-3 bg-blue-50/50 rounded-lg border border-blue-200/70 text-xs space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                          <Tags className="w-4 h-4 text-blue-600" />
                          <span>CNAEs (Filtro de Editais PNCP)</span>
                        </div>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                            ativosCount > 0
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {ativosCount} / {cnaesList.length} ativos no Radar
                        </span>
                      </div>

                      {cnaesList.length === 0 ? (
                        <p className="text-[11px] text-slate-500">
                          Nenhum CNAE carregado. Sincronize com a Receita Federal ou cadastre manualmente para filtrar editais por ramo de atividade.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {visiveis.map((cnae) => (
                            <div
                              key={cnae.codigo}
                              className={`flex items-start gap-2 text-[11px] p-1.5 rounded border ${
                                cnae.ativo_radar !== false
                                  ? 'bg-white border-blue-100 text-slate-700'
                                  : 'bg-slate-100/70 border-slate-200 text-slate-400 line-through'
                              }`}
                            >
                              <span className="font-mono font-bold text-blue-700 flex-shrink-0">{cnae.codigo}</span>
                              <span className="flex-1 line-clamp-1">{cnae.descricao}</span>
                              {cnae.tipo === 'PRINCIPAL' && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-600 text-white flex-shrink-0">
                                  Principal
                                </span>
                              )}
                            </div>
                          ))}
                          {cnaesList.length > 3 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCnaes((prev) => ({ ...prev, [empresa.id]: !isExpanded }))
                              }
                              className="text-[11px] font-semibold text-blue-600 hover:underline"
                            >
                              {isExpanded
                                ? 'Mostrar menos CNAEs'
                                : `+ Ver todos os ${cnaesList.length} CNAEs desta empresa`}
                            </button>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleSincronizarCnaes(empresa)}
                          disabled={isSyncing}
                          className="flex-1 py-1.5 px-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-semibold transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                          {isSyncing ? 'Buscando na Receita...' : 'Sincronizar CNAEs (Receita)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAbrirEdicao(empresa, 'cnaes')}
                          className="py-1.5 px-3 border border-blue-300 bg-white hover:bg-blue-50 text-blue-700 rounded-lg text-[11px] font-semibold transition"
                        >
                          Gerenciar CNAEs
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Bloco de Certificado A1 */}
              <div className="pt-2 border-t border-slate-100">
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                      <KeyRound className="w-4 h-4 text-amber-500" />
                      <span>{cert?.nome_identificacao || 'Certificado Digital A1 (.pfx)'}</span>
                    </div>
                    {cert ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" /> Válido
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                        Pendente Upload
                      </span>
                    )}
                  </div>
                  <div className="flex justify-between text-slate-600 text-[11px]">
                    <span>Validade do Certificado:</span>
                    <span className="font-mono font-bold text-slate-800">
                      {cert?.data_validade || 'Aguardando importação de arquivo'}
                    </span>
                  </div>
                  <button
                    onClick={() => handleAbrirEdicao(empresa, 'certificado')}
                    className="w-full mt-2 py-2 border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                    Buscar / Atualizar Arquivo .pfx
                  </button>
                </div>
              </div>

              {/* Botão de Edição Rápida */}
              <div className="pt-1 flex justify-end">
                <button
                  onClick={() => handleAbrirEdicao(empresa, 'geral')}
                  className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-800 font-semibold transition"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Editar Dados da Empresa
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal de Cadastro e Edição de Empresa */}
      <NovaEmpresaModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={handleSalvarEmpresa}
        empresaParaEditar={empresaEmEdicao}
        initialSection={modalSection}
      />
    </div>
  );
};
