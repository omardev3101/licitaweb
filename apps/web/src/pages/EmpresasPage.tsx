import { useState, useEffect } from 'react';
import { Building2, KeyRound, Plus, CheckCircle, Pencil, Trash2 } from 'lucide-react';
import { NovaEmpresaModal } from '../components/modals/NovaEmpresaModal';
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

  // Sincroniza com o backend API ao carregar a página
  useEffect(() => {
    async function carregarEmpresas() {
      try {
        const res = await api.get('/empresas');
        if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
          setEmpresas((prev) => {
            const backendList: EmpresaItem[] = res.data.data;
            const backendCnpjs = new Set(backendList.map((e) => e.cnpj.replace(/\D/g, '')));
            
            // Preserva empresas locais que ainda não estejam no backend
            const mescladas = [...backendList];
            for (const p of prev) {
              const limpo = p.cnpj.replace(/\D/g, '');
              if (!backendCnpjs.has(limpo)) {
                mescladas.push(p);
              }
            }
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(mescladas));
              window.dispatchEvent(new Event('licitaweb:empresas_updated'));
            } catch {}
            return mescladas;
          });
        }
      } catch {
        // Modo offline: usa localStorage existente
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
  const [modalSection, setModalSection] = useState<'geral' | 'certificado'>('geral');
  const [sucessoMsg, setSucessoMsg] = useState<string | null>(null);

  const handleAbrirCriacao = () => {
    setEmpresaEmEdicao(null);
    setModalSection('geral');
    setIsModalOpen(true);
  };

  const handleAbrirEdicao = (empresa: EmpresaItem, section: 'geral' | 'certificado' = 'geral') => {
    setEmpresaEmEdicao(empresa);
    setModalSection(section);
    setIsModalOpen(true);
  };

  const handleSalvarEmpresa = (empresaSalva: any) => {
    setEmpresas((prev) => {
      let novas: EmpresaItem[];
      if (empresaEmEdicao) {
        novas = prev.map((e) => (e.id === empresaSalva.id ? { ...e, ...empresaSalva } : e));
      } else {
        novas = [empresaSalva, ...prev.filter((e) => e.cnpj !== empresaSalva.cnpj)];
      }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(novas));
        window.dispatchEvent(new Event('licitaweb:empresas_updated'));
      } catch {}
      return novas;
    });

    if (empresaEmEdicao) {
      setSucessoMsg(`Empresa "${empresaSalva.razao_social}" atualizada com sucesso!`);
    } else {
      setSucessoMsg(`Empresa "${empresaSalva.razao_social}" cadastrada com sucesso!`);
    }
    setTimeout(() => setSucessoMsg(null), 5000);
  };

  const handleRemoverEmpresa = async (id: string, razao: string) => {
    if (confirm(`Deseja inativar a empresa "${razao}"?`)) {
      setEmpresas((prev) => {
        const novas = prev.filter((e) => e.id !== id);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(novas));
          window.dispatchEvent(new Event('licitaweb:empresas_updated'));
        } catch {}
        return novas;
      });

      try {
        await api.delete(`/empresas/${id}`);
      } catch {}

      setSucessoMsg(`Empresa "${razao}" inativada com sucesso.`);
      setTimeout(() => setSucessoMsg(null), 4000);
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
