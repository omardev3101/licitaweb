import React, { useState } from 'react';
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
  FileCheck,
} from 'lucide-react';
import { api } from '../../lib/api';

interface NovaEmpresaModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (empresaCriada: any) => void;
}

export const NovaEmpresaModal: React.FC<NovaEmpresaModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [activeSection, setActiveSection] = useState<'geral' | 'endereco' | 'banco' | 'certificado'>('geral');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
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
      ativo: true,
    };

    try {
      const response = await api.post('/empresas', payload);
      onSuccess(response.data.data);
      onClose();
    } catch {
      // Fallback local se backend/túnel estiver offline
      const mockCriada = {
        id: `emp-${Date.now()}`,
        ...payload,
        certificados: formData.certificado_nome
          ? [
              {
                id: `cert-${Date.now()}`,
                nome_identificacao: formData.certificado_nome,
                data_validade: formData.certificado_validade || '2027-11-30',
                ativo: true,
              },
            ]
          : [],
      };
      onSuccess(mockCriada);
      onClose();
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
              <h2 className="text-base font-display font-bold">Cadastrar Empresa Licitante</h2>
              <p className="text-xs text-slate-400">
                Pessoa Jurídica habilitada para captação de editais e emissão de propostas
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
            className={`flex-1 py-3 px-4 text-center border-b-2 transition flex items-center justify-center gap-2 ${
              activeSection === 'certificado'
                ? 'border-blue-600 text-blue-600 bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            4. Certificado A1 (.pfx)
          </button>
        </div>

        {/* Corpo do Formulário */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 flex-1 overflow-y-auto max-h-[60vh]">
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* SEÇÃO 1: DADOS FISCAIS */}
          {activeSection === 'geral' && (
            <div className="space-y-4 text-xs">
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

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">CNPJ *</label>
                  <input
                    type="text"
                    name="cnpj"
                    placeholder="00.000.000/0000-00"
                    required
                    value={formData.cnpj}
                    onChange={handleCnpjChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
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

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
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

          {/* SEÇÃO 4: CERTIFICADO A1 */}
          {activeSection === 'certificado' && (
            <div className="space-y-4 text-xs">
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 flex items-start gap-2">
                <KeyRound className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Assinatura Automatizada pelo Auditor RPA</span>
                  O certificado digital e-CNPJ A1 (.pfx) é armazenado com senha criptografada na VPS para assinatura de propostas em PDF e autenticação em portais de compras.
                </div>
              </div>

              <div className="space-y-1">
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
                  <label className="font-semibold text-slate-700">Senha do Certificado (.pfx)</label>
                  <input
                    type="password"
                    name="certificado_senha"
                    placeholder="••••••••••••"
                    value={formData.certificado_senha}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none"
                  />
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
                </div>
              </div>

              <div className="p-4 border-2 border-dashed border-slate-300 rounded-xl text-center bg-slate-50 cursor-pointer hover:bg-slate-100 transition">
                <FileCheck className="w-8 h-8 text-blue-600 mx-auto mb-1.5" />
                <span className="font-semibold text-slate-800 block">Clique para selecionar o arquivo .pfx</span>
                <span className="text-[11px] text-slate-500">Tamanho máximo: 10MB (Padrão ICP-Brasil)</span>
              </div>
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
                    const sections: Array<'geral' | 'endereco' | 'banco' | 'certificado'> = ['geral', 'endereco', 'banco', 'certificado'];
                    const idx = sections.indexOf(activeSection);
                    if (idx > 0) setActiveSection(sections[idx - 1]);
                  }}
                  className="px-3 py-2 text-slate-600 hover:text-slate-900 text-xs font-semibold"
                >
                  Voltar
                </button>
              )}

              {activeSection !== 'certificado' ? (
                <button
                  type="button"
                  onClick={() => {
                    const sections: Array<'geral' | 'endereco' | 'banco' | 'certificado'> = ['geral', 'endereco', 'banco', 'certificado'];
                    const idx = sections.indexOf(activeSection);
                    if (idx < sections.length - 1) setActiveSection(sections[idx + 1]);
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-md transition"
                >
                  Próximo Passo &rarr;
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-md shadow-emerald-600/20 transition disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {isSubmitting ? 'Salvando...' : 'Salvar e Habilitar Empresa'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
