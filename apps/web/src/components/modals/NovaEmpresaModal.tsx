import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Building2,
  MapPin,
  Landmark,
  KeyRound,
  Mail,
  Phone,
  CheckCircle2,
  AlertCircle,
  Search,
  Loader2,
  Sparkles,
  RotateCcw,
  UploadCloud,
  FileKey,
  Check,
  Trash2,
  Eye,
  EyeOff,
  Tags,
  Plus,
} from 'lucide-react';
import { api } from '../../lib/api';

export interface CnaeFormItem {
  codigo: string;
  descricao: string;
  tipo: 'PRINCIPAL' | 'SECUNDARIO';
  ativo_radar: boolean;
}

type ModalSection = 'geral' | 'endereco' | 'banco' | 'certificado' | 'cnaes';

interface NovaEmpresaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (empresa: any) => void;
  empresaParaEditar?: any | null;
  initialSection?: ModalSection;
}

export const NovaEmpresaModal: React.FC<NovaEmpresaModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  empresaParaEditar,
  initialSection = 'geral',
}) => {
  const [activeSection, setActiveSection] = useState<ModalSection>(initialSection);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSearchingCnpj, setIsSearchingCnpj] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // File Upload State para o arquivo .pfx
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [arquivoPfxNome, setArquivoPfxNome] = useState<string | null>(null);
  const [arquivoPfxTamanho, setArquivoPfxTamanho] = useState<string | null>(null);
  const [arquivoPfxBase64, setArquivoPfxBase64] = useState<string | null>(null);

  // CNAEs (Principal + Secundários) usados como filtro no Radar de Editais
  const [cnaes, setCnaes] = useState<CnaeFormItem[]>([]);
  const [novoCnaeCodigo, setNovoCnaeCodigo] = useState('');
  const [novoCnaeDescricao, setNovoCnaeDescricao] = useState('');
  const [novoCnaeTipo, setNovoCnaeTipo] = useState<'PRINCIPAL' | 'SECUNDARIO'>('SECUNDARIO');

  const [cnpjFeedback, setCnpjFeedback] = useState<{
    tipo: 'success' | 'warning' | 'error';
    mensagem: string;
    situacao?: string;
  } | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    razao_social: '',
    nome_fantasia: '',
    cnpj: '',
    inscricao_estadual: '',
    inscricao_municipal: '',
    porte: 'EPP', // 'ME' | 'EPP' | 'DEMAIS'
    regime_tributario: 'Simples Nacional',
    email_contato: '',
    telefone_contato: '',
    // Endereço
    cep: '',
    logradouro: '',
    numero: '',
    complemento: '',
    bairro: '',
    cidade: 'São Paulo',
    uf: 'SP',
    // Dados Bancários
    banco: '',
    agencia: '',
    conta: '',
    chave_pix: '',
    // Certificado A1
    certificado_nome: '',
    certificado_senha: '',
    certificado_validade: '',
  });

  useEffect(() => {
    if (isOpen) {
      setActiveSection(initialSection);
    }
  }, [isOpen, initialSection]);

  useEffect(() => {
    if (empresaParaEditar && isOpen) {
      setFormData({
        razao_social: empresaParaEditar.razao_social || '',
        nome_fantasia: empresaParaEditar.nome_fantasia || '',
        cnpj: empresaParaEditar.cnpj || '',
        inscricao_estadual: empresaParaEditar.inscricao_estadual || '',
        inscricao_municipal: empresaParaEditar.inscricao_municipal || '',
        porte: empresaParaEditar.porte || 'EPP',
        regime_tributario: empresaParaEditar.regime_tributario || 'Simples Nacional',
        email_contato: empresaParaEditar.email_contato || '',
        telefone_contato: empresaParaEditar.telefone_contato || '',
        cep: empresaParaEditar.endereco_json?.cep || '',
        logradouro: empresaParaEditar.endereco_json?.logradouro || '',
        numero: empresaParaEditar.endereco_json?.numero || '',
        complemento: empresaParaEditar.endereco_json?.complemento || '',
        bairro: empresaParaEditar.endereco_json?.bairro || '',
        cidade: empresaParaEditar.endereco_json?.cidade || 'São Paulo',
        uf: empresaParaEditar.endereco_json?.uf || 'SP',
        banco: empresaParaEditar.dados_bancarios_json?.banco || '',
        agencia: empresaParaEditar.dados_bancarios_json?.agencia || '',
        conta: empresaParaEditar.dados_bancarios_json?.conta || '',
        chave_pix: empresaParaEditar.dados_bancarios_json?.chave_pix || '',
        certificado_nome: empresaParaEditar.certificados?.[0]?.nome_identificacao || '',
        certificado_senha: '',
        certificado_validade: empresaParaEditar.certificados?.[0]?.data_validade || '',
      });

      const certExistente = empresaParaEditar.certificados?.[0];
      if (certExistente) {
        setArquivoPfxNome(certExistente.nome_identificacao ? `${certExistente.nome_identificacao}.pfx` : 'certificado.pfx');
        setArquivoPfxTamanho('Armazenado na VPS');
      } else {
        setArquivoPfxNome(null);
        setArquivoPfxTamanho(null);
        setArquivoPfxBase64(null);
      }

      setCnaes(Array.isArray(empresaParaEditar.cnaes_json) ? empresaParaEditar.cnaes_json : []);
      setNovoCnaeCodigo('');
      setNovoCnaeDescricao('');

      setCnpjFeedback(null);
      setErrorMessage(null);
    } else if (!empresaParaEditar && isOpen) {
      handleLimparFormulario();
    }
  }, [empresaParaEditar, isOpen]);

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleFileSelect = (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'pfx' && ext !== 'p12') {
      setErrorMessage('Por favor, selecione um arquivo válido com extensão .pfx ou .p12 (Padrão ICP-Brasil).');
      return;
    }

    setArquivoPfxNome(file.name);
    setArquivoPfxTamanho(`${(file.size / 1024).toFixed(1)} KB`);
    setErrorMessage(null);

    // Sugere o nome do certificado se estiver vazio
    if (!formData.certificado_nome) {
      const nomeBase = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
      setFormData((prev) => ({
        ...prev,
        certificado_nome: `Certificado A1 — ${nomeBase.toUpperCase()}`,
      }));
    }

    // Lê como DataURL / Base64 para envio seguro
    const reader = new FileReader();
    reader.onload = () => {
      setArquivoPfxBase64(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const formatCNPJ = (value: string) => {
    const cleaned = value.replace(/\D/g, '');
    return cleaned
      .replace(/^(\d{2})(\d)/, '$1.$2')
      .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1/$2')
      .replace(/(\d{4})(\d)/, '$1-$2')
      .slice(0, 18);
  };

  const handleCnpjChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatCNPJ(e.target.value);
    setFormData((prev) => ({ ...prev, cnpj: formatted }));

    const cleaned = formatted.replace(/\D/g, '');
    if (cleaned.length === 14 && !isSearchingCnpj) {
      consultarReceitaFederal(cleaned);
    }
  };

  const consultarReceitaFederal = async (cnpjAlvo?: string) => {
    const cnpjLimpo = (cnpjAlvo || formData.cnpj).replace(/\D/g, '');

    if (cnpjLimpo.length !== 14) {
      setCnpjFeedback({
        tipo: 'warning',
        mensagem: 'Digite os 14 dígitos do CNPJ para consultar a Receita Federal.',
      });
      return;
    }

    setIsSearchingCnpj(true);
    setCnpjFeedback(null);
    setErrorMessage(null);

    try {
      const res = await api.get(`/cnpj/${cnpjLimpo}`);
      if (res.data?.success && res.data.data) {
        preencherDadosReceita(res.data.data);
        return;
      }
      throw new Error('Fallback para consulta direta');
    } catch {
      try {
        const directRes = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpjLimpo}`);
        if (directRes.ok) {
          const directData = await directRes.json();
          let porteNormalizado = 'DEMAIS';
          const p = String(directData.porte || '').toUpperCase();
          if (p.includes('ME') || p === '01' || directData.opcao_pelo_mei) {
            porteNormalizado = 'ME';
          } else if (p.includes('EPP') || p === '03') {
            porteNormalizado = 'EPP';
          }

          let tel = '';
          if (directData.ddd_telefone_1) {
            const rawTel = directData.ddd_telefone_1.trim();
            tel = rawTel.length >= 10 ? `(${rawTel.slice(0, 2)}) ${rawTel.slice(2)}` : rawTel;
          }

          const formatCnaeCode = (raw: any) => {
            const d = String(raw || '').replace(/\D/g, '');
            return d.length === 7 ? `${d.slice(0, 4)}-${d.slice(4, 5)}/${d.slice(5, 7)}` : String(raw || '').trim();
          };
          const cnaesDirect: CnaeFormItem[] = [];
          if (directData.cnae_fiscal || directData.cnae_fiscal_descricao) {
            cnaesDirect.push({
              codigo: formatCnaeCode(directData.cnae_fiscal),
              descricao: String(directData.cnae_fiscal_descricao || '').trim(),
              tipo: 'PRINCIPAL',
              ativo_radar: true,
            });
          }
          if (Array.isArray(directData.cnaes_secundarios)) {
            for (const s of directData.cnaes_secundarios) {
              const cod = formatCnaeCode(s.codigo);
              const desc = String(s.descricao || '').trim();
              if (cod && desc && desc !== 'Não informada' && !cnaesDirect.some((c) => c.codigo === cod)) {
                cnaesDirect.push({ codigo: cod, descricao: desc, tipo: 'SECUNDARIO', ativo_radar: true });
              }
            }
          }

          preencherDadosReceita({
            razao_social: directData.razao_social || directData.nome_fantasia || '',
            nome_fantasia: directData.nome_fantasia || '',
            cnpj: formatCNPJ(cnpjLimpo),
            porte: porteNormalizado,
            regime_tributario: directData.opcao_pelo_simples ? 'Simples Nacional' : 'Lucro Presumido',
            email_contato: directData.email || '',
            telefone_contato: tel,
            endereco: {
              cep: directData.cep || '',
              logradouro: directData.logradouro || '',
              numero: directData.numero || '',
              complemento: directData.complemento || '',
              bairro: directData.bairro || '',
              cidade: directData.municipio || '',
              uf: directData.uf || '',
            },
            cnaes: cnaesDirect,
            situacao_cadastral: directData.descricao_situacao_cadastral || 'ATIVA',
          });
          return;
        }
      } catch {
        // Fallback final
      }

      setCnpjFeedback({
        tipo: 'warning',
        mensagem:
          'Não foi possível obter os dados automáticos da Receita Federal agora. Você pode preencher todos os dados manualmente abaixo.',
      });
    } finally {
      setIsSearchingCnpj(false);
    }
  };

  const preencherDadosReceita = (dados: any) => {
    setFormData((prev) => ({
      ...prev,
      razao_social: dados.razao_social || prev.razao_social,
      nome_fantasia: dados.nome_fantasia || prev.nome_fantasia,
      porte: dados.porte || prev.porte,
      regime_tributario: dados.regime_tributario || prev.regime_tributario,
      email_contato: dados.email_contato || prev.email_contato,
      telefone_contato: dados.telefone_contato || prev.telefone_contato,
      cep: dados.endereco?.cep || prev.cep,
      logradouro: dados.endereco?.logradouro || prev.logradouro,
      numero: dados.endereco?.numero || prev.numero,
      complemento: dados.endereco?.complemento || prev.complemento,
      bairro: dados.endereco?.bairro || prev.bairro,
      cidade: dados.endereco?.cidade || prev.cidade,
      uf: dados.endereco?.uf || prev.uf,
    }));

    if (Array.isArray(dados.cnaes) && dados.cnaes.length > 0) {
      setCnaes(dados.cnaes);
    }

    const qtdCnaes = Array.isArray(dados.cnaes) ? dados.cnaes.length : 0;
    setCnpjFeedback({
      tipo: 'success',
      mensagem: `Dados carregados com sucesso da Receita Federal! Razão Social, Endereço, Porte${qtdCnaes > 0 ? ` e ${qtdCnaes} CNAE(s)` : ''} foram preenchidos e ativados para o Radar.`,
      situacao: dados.situacao_cadastral,
    });
  };

  const handleAdicionarCnaeManual = () => {
    const cod = novoCnaeCodigo.trim();
    const desc = novoCnaeDescricao.trim();
    if (!cod || !desc) return;
    setCnaes((prev) => [
      ...prev.filter((c) => c.codigo !== cod),
      { codigo: cod, descricao: desc, tipo: novoCnaeTipo, ativo_radar: true },
    ]);
    setNovoCnaeCodigo('');
    setNovoCnaeDescricao('');
  };

  const handleToggleCnaeRadar = (codigo: string) => {
    setCnaes((prev) =>
      prev.map((c) => (c.codigo === codigo ? { ...c, ativo_radar: !c.ativo_radar } : c))
    );
  };

  const handleRemoverCnae = (codigo: string) => {
    setCnaes((prev) => prev.filter((c) => c.codigo !== codigo));
  };

  const handleLimparFormulario = () => {
    setFormData({
      razao_social: '',
      nome_fantasia: '',
      cnpj: '',
      inscricao_estadual: '',
      inscricao_municipal: '',
      porte: 'EPP',
      regime_tributario: 'Simples Nacional',
      email_contato: '',
      telefone_contato: '',
      cep: '',
      logradouro: '',
      numero: '',
      complemento: '',
      bairro: '',
      cidade: '',
      uf: '',
      banco: '',
      agencia: '',
      conta: '',
      chave_pix: '',
      certificado_nome: '',
      certificado_senha: '',
      certificado_validade: '',
    });
    setArquivoPfxNome(null);
    setArquivoPfxTamanho(null);
    setArquivoPfxBase64(null);
    setCnaes([]);
    setNovoCnaeCodigo('');
    setNovoCnaeDescricao('');
    setCnpjFeedback(null);
    setErrorMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!formData.razao_social || !formData.cnpj) {
      setErrorMessage('Por favor, preencha a Razão Social e o CNPJ.');
      setActiveSection('geral');
      return;
    }

    setIsSubmitting(true);

    const payload = {
      razao_social: formData.razao_social,
      nome_fantasia: formData.nome_fantasia || null,
      cnpj: formData.cnpj,
      inscricao_estadual: formData.inscricao_estadual || null,
      inscricao_municipal: formData.inscricao_municipal || null,
      porte: formData.porte,
      regime_tributario: formData.regime_tributario,
      email_contato: formData.email_contato || null,
      telefone_contato: formData.telefone_contato || null,
      endereco_json: {
        cep: formData.cep,
        logradouro: formData.logradouro,
        numero: formData.numero,
        complemento: formData.complemento,
        bairro: formData.bairro,
        cidade: formData.cidade,
        uf: formData.uf,
      },
      dados_bancarios_json: {
        banco: formData.banco,
        agencia: formData.agencia,
        conta: formData.conta,
        chave_pix: formData.chave_pix,
      },
      cnaes_json: cnaes,
      certificado_nome: formData.certificado_nome || null,
      certificado_senha: formData.certificado_senha || null,
      certificado_validade: formData.certificado_validade || null,
      arquivo_pfx_nome: arquivoPfxNome || null,
      arquivo_pfx_base64: arquivoPfxBase64 || null,
      ativo: true,
    };

    if (empresaParaEditar?.id) {
      const id = empresaParaEditar.id;
      try {
        const response = await api.put(`/empresas/${id}`, payload);
        if (response.data?.success) {
          onSuccess(response.data.data);
          onClose();
        } else {
          setErrorMessage(response.data?.error || 'Erro ao atualizar empresa no PostgreSQL.');
        }
      } catch (err: any) {
        console.error('Erro ao atualizar empresa no banco:', err);
        const msg = err.response?.data?.error || 'Falha ao atualizar empresa no banco PostgreSQL da VPS.';
        setErrorMessage(msg);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    try {
      const response = await api.post('/empresas', payload);
      if (response.data?.success) {
        onSuccess(response.data.data);
        onClose();
      } else {
        setErrorMessage(response.data?.error || 'Erro ao cadastrar empresa no PostgreSQL.');
      }
    } catch (err: any) {
      console.error('Erro ao cadastrar empresa no banco:', err);
      const msg = err.response?.data?.error || 'Falha ao salvar empresa no banco PostgreSQL da VPS.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col my-8 animate-in fade-in zoom-in-95 duration-150">
        {/* Header do Modal */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-display font-bold">
                  {empresaParaEditar ? 'Editar Empresa Licitante' : 'Cadastrar Empresa Licitante'}
                </h2>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  <Sparkles className="w-3 h-3 text-emerald-400" />
                  Receita Federal Sync
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {empresaParaEditar
                  ? 'Atualize os dados societários, regime tributário, endereço ou certificado digital'
                  : 'Digite o CNPJ para busca instantânea oficial ou preencha todos os campos manualmente'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Abas / Segmentos de Navegação do Formulário */}
        <div className="flex border-b border-slate-200 bg-slate-50 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveSection('geral')}
            className={`flex-1 py-3 px-4 text-center border-b-2 transition flex items-center justify-center gap-2 ${
              activeSection === 'geral'
                ? 'border-blue-600 text-blue-600 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Building2 className="w-4 h-4" />
            1. Dados Fiscais & Porte
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('endereco')}
            className={`flex-1 py-3 px-4 text-center border-b-2 transition flex items-center justify-center gap-2 ${
              activeSection === 'endereco'
                ? 'border-blue-600 text-blue-600 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <MapPin className="w-4 h-4" />
            2. Endereço & Contato
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('banco')}
            className={`flex-1 py-3 px-4 text-center border-b-2 transition flex items-center justify-center gap-2 ${
              activeSection === 'banco'
                ? 'border-blue-600 text-blue-600 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Landmark className="w-4 h-4" />
            3. Dados Bancários / Pix
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('certificado')}
            className={`flex-1 py-3 px-3 text-center border-b-2 transition flex items-center justify-center gap-1.5 ${
              activeSection === 'certificado'
                ? 'border-blue-600 text-blue-600 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            4. Certificado A1
            {arquivoPfxNome && (
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('cnaes')}
            className={`flex-1 py-3 px-3 text-center border-b-2 transition flex items-center justify-center gap-1.5 ${
              activeSection === 'cnaes'
                ? 'border-blue-600 text-blue-600 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Tags className="w-4 h-4" />
            5. CNAEs ({cnaes.length})
          </button>
        </div>

        {/* Corpo do Formulário */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 flex-1 overflow-y-auto max-h-[60vh]">
          {cnpjFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                cnpjFeedback.tipo === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : cnpjFeedback.tipo === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {cnpjFeedback.tipo === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              )}
              <div className="flex-1">
                <div className="font-semibold">{cnpjFeedback.mensagem}</div>
                {cnpjFeedback.situacao && (
                  <div className="text-[11px] text-emerald-700 mt-1 font-mono font-medium">
                    Situação Cadastral RFB: {cnpjFeedback.situacao}
                  </div>
                )}
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* SEÇÃO 1: DADOS FISCAIS */}
          {activeSection === 'geral' && (
            <div className="space-y-4 text-xs">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/90 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-blue-600" />
                    CNPJ da Empresa (Busca Automática ou Manual) *
                  </label>
                  <button
                    type="button"
                    onClick={handleLimparFormulario}
                    className="text-[11px] text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 font-medium"
                  >
                    <RotateCcw className="w-3 h-3" /> Limpar / Digitar Tudo Manualmente
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    name="cnpj"
                    placeholder="00.000.000/0000-00"
                    required
                    value={formData.cnpj}
                    onChange={handleCnpjChange}
                    className="flex-1 px-3.5 py-2.5 border border-slate-300 rounded-lg font-mono text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white font-bold text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => consultarReceitaFederal()}
                    disabled={isSearchingCnpj || formData.cnpj.replace(/\D/g, '').length < 14}
                    className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-sm transition disabled:opacity-50 inline-flex items-center gap-2 flex-shrink-0"
                  >
                    {isSearchingCnpj ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Consultando RFB...
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4" />
                        Buscar na Receita
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Dica: Ao digitar os 14 dígitos, o sistema consulta a Receita Federal e preenche automaticamente Razão Social, Porte, Regime Tributário, Endereço e Contato.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Razão Social *</label>
                  <input
                    type="text"
                    name="razao_social"
                    placeholder="Ex: TechGov Soluções em TI LTDA"
                    required
                    value={formData.razao_social}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Nome Fantasia</label>
                  <input
                    type="text"
                    name="nome_fantasia"
                    placeholder="Ex: TechGov Brasil"
                    value={formData.nome_fantasia}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Inscrição Estadual</label>
                  <input
                    type="text"
                    name="inscricao_estadual"
                    placeholder="114.938.201.110"
                    value={formData.inscricao_estadual}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Inscrição Municipal</label>
                  <input
                    type="text"
                    name="inscricao_municipal"
                    placeholder="4.819.201-9"
                    value={formData.inscricao_municipal}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Porte Empresarial (LC 123/2006)</label>
                  <select
                    name="porte"
                    value={formData.porte}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    <option value="ME">ME — Microempresa (Faturamento até R$ 360k)</option>
                    <option value="EPP">EPP — Empresa de Pequeno Porte (Até R$ 4.8M - Benefício Ficto)</option>
                    <option value="DEMAIS">DEMAIS — Média / Grande Porte</option>
                  </select>
                  <span className="text-[11px] text-slate-400">Garante prioridade de desempate ficto em pregões.</span>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Regime Tributário</label>
                  <select
                    name="regime_tributario"
                    value={formData.regime_tributario}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    <option value="Simples Nacional">Simples Nacional (Anexo I a V)</option>
                    <option value="Lucro Presumido">Lucro Presumido (PIS/COFINS Cumulativo)</option>
                    <option value="Lucro Real">Lucro Real (Não-cumulativo)</option>
                  </select>
                  <span className="text-[11px] text-slate-400">Usado pelo Orçamentista IA para retenção de tributos.</span>
                </div>
              </div>
            </div>
          )}

          {/* SEÇÃO 2: ENDEREÇO E CONTATOS */}
          {activeSection === 'endereco' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-blue-600" /> E-mail Operacional de Licitações
                  </label>
                  <input
                    type="email"
                    name="email_contato"
                    placeholder="licitacoes@suaempresa.com.br"
                    value={formData.email_contato}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" /> Telefone / WhatsApp do Pregoeiro
                  </label>
                  <input
                    type="text"
                    name="telefone_contato"
                    placeholder="(11) 98765-4321"
                    value={formData.telefone_contato}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3">
                <span className="font-bold text-slate-800 uppercase tracking-wider text-[11px] block mb-3">
                  Endereço da Sede / Filial
                </span>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">CEP</label>
                    <input
                      type="text"
                      name="cep"
                      placeholder="01310-100"
                      value={formData.cep}
                      onChange={handleChange}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono outline-none"
                    />
                  </div>
                  <div className="md:col-span-2 space-y-1">
                    <label className="font-semibold text-slate-700">Logradouro</label>
                    <input
                      type="text"
                      name="logradouro"
                      placeholder="Av. Paulista"
                      value={formData.logradouro}
                      onChange={handleChange}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Número</label>
                    <input
                      type="text"
                      name="numero"
                      placeholder="1000"
                      value={formData.numero}
                      onChange={handleChange}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Complemento</label>
                    <input
                      type="text"
                      name="complemento"
                      placeholder="Conjunto 42"
                      value={formData.complemento}
                      onChange={handleChange}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">Bairro</label>
                    <input
                      type="text"
                      name="bairro"
                      placeholder="Bela Vista"
                      value={formData.bairro}
                      onChange={handleChange}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-700">UF</label>
                    <input
                      type="text"
                      name="uf"
                      placeholder="SP"
                      maxLength={2}
                      value={formData.uf}
                      onChange={handleChange}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase font-mono outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SEÇÃO 3: DADOS BANCÁRIOS */}
          {activeSection === 'banco' && (
            <div className="space-y-4 text-xs">
              <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg text-blue-900">
                Os dados bancários são inseridos automaticamente nos modelos de propostas comerciais e contratos públicos para pagamento de empenhos e liquidações.
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Banco</label>
                  <input
                    type="text"
                    name="banco"
                    placeholder="001 — Banco do Brasil"
                    value={formData.banco}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Agência</label>
                  <input
                    type="text"
                    name="agencia"
                    placeholder="1234-5"
                    value={formData.agencia}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Conta Corrente</label>
                  <input
                    type="text"
                    name="conta"
                    placeholder="98765-4"
                    value={formData.conta}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1 pt-2">
                <label className="font-semibold text-slate-700">Chave Pix Institucional</label>
                <input
                  type="text"
                  name="chave_pix"
                  placeholder="CNPJ ou chave aleatória"
                  value={formData.chave_pix}
                  onChange={handleChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono outline-none"
                />
              </div>
            </div>
          )}

          {/* SEÇÃO 4: CERTIFICADO A1 COM DROPZONE REAL */}
          {activeSection === 'certificado' && (
            <div className="space-y-4 text-xs">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 flex items-start gap-2">
                <KeyRound className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Assinatura Automatizada pelo Auditor RPA</span>
                  O certificado digital e-CNPJ A1 (.pfx ou .p12) é armazenado com senha criptografada na VPS para assinatura de propostas em PDF e autenticação em portais de compras.
                </div>
              </div>

              {/* DROPZONE E BUSCADOR DE ARQUIVO REAL */}
              <div className="space-y-2">
                <label className="font-semibold text-slate-700 flex items-center justify-between">
                  <span>Arquivo do Certificado Digital (.pfx ou .p12)</span>
                  {arquivoPfxNome && (
                    <span className="text-[11px] text-emerald-600 font-medium font-mono">
                      {arquivoPfxTamanho}
                    </span>
                  )}
                </label>

                {/* Input de arquivo real oculto */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pfx,.p12,application/x-pkcs12"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileSelect(file);
                  }}
                  className="hidden"
                />

                {!arquivoPfxNome ? (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) handleFileSelect(file);
                    }}
                    className={`p-6 border-2 border-dashed rounded-xl text-center cursor-pointer transition flex flex-col items-center justify-center gap-2 ${
                      isDragging
                        ? 'border-blue-500 bg-blue-50/80 scale-[1.01]'
                        : 'border-slate-300 bg-slate-50 hover:bg-slate-100/80 hover:border-blue-400'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shadow-sm">
                      <UploadCloud className="w-6 h-6 text-blue-600" />
                    </div>
                    <div>
                      <span className="font-bold text-slate-800 text-sm block">
                        Clique aqui para buscar o arquivo .pfx
                      </span>
                      <span className="text-slate-500 text-xs mt-0.5 block">
                        ou arraste e solte o arquivo do certificado neste espaço
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-200 text-slate-600 font-mono text-[10px] font-semibold mt-1 shadow-sm">
                      <FileKey className="w-3.5 h-3.5 text-amber-500" />
                      Formatos aceitos: .PFX ou .P12 (ICP-Brasil)
                    </span>
                  </div>
                ) : (
                  <div className="p-4 bg-emerald-50/80 border border-emerald-300 rounded-xl flex items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                        <Check className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 text-xs">
                            {arquivoPfxNome}
                          </span>
                          <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-200 text-emerald-800 font-bold font-mono">
                            {arquivoPfxTamanho}
                          </span>
                        </div>
                        <span className="text-[11px] text-emerald-700 block mt-0.5">
                          ✓ Arquivo .pfx carregado com sucesso para custódia segura na VPS
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 transition"
                      >
                        Substituir
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setArquivoPfxNome(null);
                          setArquivoPfxBase64(null);
                          setArquivoPfxTamanho(null);
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                        title="Remover arquivo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1 pt-1">
                <label className="font-semibold text-slate-700">Nome de Identificação do Certificado</label>
                <input
                  type="text"
                  name="certificado_nome"
                  placeholder="Ex: Certificado A1 Matriz 2026/2027"
                  value={formData.certificado_nome}
                  onChange={handleChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Senha do Certificado (.pfx) *</label>
                  <div className="relative flex items-center">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="certificado_senha"
                      placeholder="Senha do arquivo .pfx"
                      value={formData.certificado_senha}
                      onChange={handleChange}
                      className="w-full px-3 py-2 pr-9 border border-slate-300 rounded-lg outline-none font-mono focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 text-slate-400 hover:text-slate-600 p-1"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    A senha é gravada criptografada para assinatura automática no pregão.
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Data de Validade</label>
                  <input
                    type="date"
                    name="certificado_validade"
                    value={formData.certificado_validade}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none font-mono"
                  />
                  <span className="text-[10px] text-slate-400">
                    Gera alertas visuais automáticos 30 dias antes de expirar.
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* ABA 5: CNAEs & ATIVIDADES (FILTRO DO RADAR PNCP) */}
          {activeSection === 'cnaes' && (
            <div className="space-y-4 text-xs animate-in fade-in duration-150">
              <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h4 className="font-bold text-blue-900 flex items-center gap-1.5">
                    <Tags className="w-4 h-4 text-blue-600" />
                    CNAEs da Empresa como Filtro de Editais (PNCP)
                  </h4>
                  <p className="text-[11px] text-blue-700 mt-0.5">
                    Todos os CNAEs marcados abaixo são usados automaticamente pelo Agente Caçador para encontrar licitações compatíveis com o ramo da empresa.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => consultarReceitaFederal()}
                  disabled={isSearchingCnpj}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-semibold flex-shrink-0 transition disabled:opacity-50"
                >
                  {isSearchingCnpj ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  Buscar CNAEs na Receita
                </button>
              </div>

              {/* Adicionar CNAE manualmente */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <span className="text-[11px] font-bold text-slate-700 block">Adicionar CNAE manualmente</span>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    placeholder="Código (ex: 6201-5/01)"
                    value={novoCnaeCodigo}
                    onChange={(e) => setNovoCnaeCodigo(e.target.value)}
                    className="sm:col-span-3 px-2.5 py-2 border border-slate-300 rounded-lg outline-none font-mono bg-white"
                  />
                  <input
                    type="text"
                    placeholder="Descrição da atividade econômica..."
                    value={novoCnaeDescricao}
                    onChange={(e) => setNovoCnaeDescricao(e.target.value)}
                    className="sm:col-span-5 px-2.5 py-2 border border-slate-300 rounded-lg outline-none bg-white"
                  />
                  <select
                    value={novoCnaeTipo}
                    onChange={(e) => setNovoCnaeTipo(e.target.value as 'PRINCIPAL' | 'SECUNDARIO')}
                    className="sm:col-span-2 px-2 py-2 border border-slate-300 rounded-lg outline-none bg-white"
                  >
                    <option value="PRINCIPAL">Principal</option>
                    <option value="SECUNDARIO">Secundário</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAdicionarCnaeManual}
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Incluir
                  </button>
                </div>
              </div>

              {/* Lista de CNAEs */}
              {cnaes.length === 0 ? (
                <div className="p-6 text-center border-2 border-dashed border-slate-200 rounded-xl text-slate-400">
                  Nenhum CNAE carregado ainda. Clique em <strong>"Buscar CNAEs na Receita"</strong> acima ou adicione manualmente.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      <strong>{cnaes.filter((c) => c.ativo_radar !== false).length}</strong> de{' '}
                      <strong>{cnaes.length}</strong> CNAE(s) ativos para filtro no Radar
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setCnaes((prev) => prev.map((c) => ({ ...c, ativo_radar: true })))}
                        className="text-blue-600 hover:underline font-semibold"
                      >
                        Marcar todos
                      </button>
                      <span>&bull;</span>
                      <button
                        type="button"
                        onClick={() => setCnaes((prev) => prev.map((c) => ({ ...c, ativo_radar: false })))}
                        className="text-slate-500 hover:underline"
                      >
                        Desmarcar todos
                      </button>
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
                    {cnaes.map((cnae) => (
                      <div key={cnae.codigo} className="p-2.5 flex items-center justify-between gap-3 hover:bg-slate-50">
                        <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={cnae.ativo_radar !== false}
                            onChange={() => handleToggleCnaeRadar(cnae.codigo)}
                            className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-bold text-slate-800">{cnae.codigo}</span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  cnae.tipo === 'PRINCIPAL'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {cnae.tipo === 'PRINCIPAL' ? 'Principal' : 'Secundário'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 mt-0.5">{cnae.descricao}</p>
                          </div>
                        </label>
                        <button
                          type="button"
                          onClick={() => handleRemoverCnae(cnae.codigo)}
                          title="Remover CNAE"
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Footer de Ações do Modal */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold transition"
            >
              Cancelar
            </button>

            <div className="flex items-center gap-2">
              {activeSection !== 'geral' && (
                <button
                  type="button"
                  onClick={() => {
                    const sections: ModalSection[] = ['geral', 'endereco', 'banco', 'certificado', 'cnaes'];
                    const idx = sections.indexOf(activeSection);
                    if (idx > 0) setActiveSection(sections[idx - 1]);
                  }}
                  className="px-3 py-2 text-slate-600 hover:text-slate-900 text-xs font-semibold"
                >
                  Voltar
                </button>
              )}

              {activeSection !== 'cnaes' && (
                <button
                  type="button"
                  onClick={() => {
                    const sections: ModalSection[] = ['geral', 'endereco', 'banco', 'certificado', 'cnaes'];
                    const idx = sections.indexOf(activeSection);
                    if (idx < sections.length - 1) setActiveSection(sections[idx + 1]);
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-md transition"
                >
                  Próximo Passo &rarr;
                </button>
              )}

              {(activeSection === 'cnaes' || Boolean(empresaParaEditar)) && (
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-md shadow-emerald-600/20 transition disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {isSubmitting
                    ? 'Salvando...'
                    : empresaParaEditar
                    ? 'Salvar Alterações'
                    : 'Salvar e Habilitar Empresa'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
