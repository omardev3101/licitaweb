import { useState } from 'react';
import {
  FileCheck2,
  Upload,
  AlertTriangle,
  CheckCircle,
  Clock,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';

interface Documento {
  id: string;
  categoria: string;
  tipo: string;
  orgaoEmissor: string;
  numero: string;
  dataEmissao: string;
  dataValidade: string;
  status: 'VALIDO' | 'VENCENDO' | 'VENCIDO' | 'INDETERMINADO';
  arquivoUrl: string;
}

const mockDocumentos: Documento[] = [
  {
    id: 'doc-1',
    categoria: 'Regularidade Fiscal',
    tipo: 'Certidão Negativa de Débitos Federais e Previdenciários (RFB/PGFN)',
    orgaoEmissor: 'Receita Federal do Brasil',
    numero: 'CND-8841920/2026',
    dataEmissao: '10/09/2026',
    dataValidade: '09/03/2027',
    status: 'VALIDO',
    arquivoUrl: '#',
  },
  {
    id: 'doc-2',
    categoria: 'Regularidade Fiscal',
    tipo: 'Certificado de Regularidade do FGTS (CRF)',
    orgaoEmissor: 'Caixa Econômica Federal',
    numero: 'CRF-20261120001',
    dataEmissao: '20/11/2026',
    dataValidade: '19/12/2026',
    status: 'VENCENDO',
    arquivoUrl: '#',
  },
  {
    id: 'doc-3',
    categoria: 'Regularidade Fiscal',
    tipo: 'Certidão Negativa de Débitos Trabalhistas (CNDT)',
    orgaoEmissor: 'Tribunal Superior do Trabalho',
    numero: 'CNDT-44321/2026',
    dataEmissao: '01/08/2026',
    dataValidade: '27/01/2027',
    status: 'VALIDO',
    arquivoUrl: '#',
  },
  {
    id: 'doc-4',
    categoria: 'Qualificação Técnica',
    tipo: 'Atestado de Capacidade Técnica — Suprimentos de TI e Redes',
    orgaoEmissor: 'Secretaria da Fazenda de São Paulo',
    numero: 'AT-SEFAZ-1092',
    dataEmissao: '15/05/2025',
    dataValidade: 'Indeterminado',
    status: 'INDETERMINADO',
    arquivoUrl: '#',
  },
  {
    id: 'doc-5',
    categoria: 'Qualificação Econômica',
    tipo: 'Certidão Negativa de Falência e Concordata',
    orgaoEmissor: 'Tribunal de Justiça de SP — 1º Grau',
    numero: 'FAL-99201/2026',
    dataEmissao: '01/06/2026',
    dataValidade: '28/11/2026',
    status: 'VENCIDO',
    arquivoUrl: '#',
  },
];

export const CofreDocumentalPage = () => {
  const docs = mockDocumentos;
  const [filtroCategoria, setFiltroCategoria] = useState<string>('TODAS');

  const docsFiltrados = filtroCategoria === 'TODAS'
    ? docs
    : docs.filter((d) => d.categoria === filtroCategoria);

  const getStatusBadge = (status: Documento['status']) => {
    switch (status) {
      case 'VALIDO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
            <CheckCircle className="w-3.5 h-3.5" /> Válido
          </span>
        );
      case 'VENCENDO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
            <Clock className="w-3.5 h-3.5" /> Vence em breve
          </span>
        );
      case 'VENCIDO':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
            <AlertTriangle className="w-3.5 h-3.5" /> Vencido
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
            Vitalício / Sem Vencimento
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Context Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center flex-shrink-0 shadow-lg shadow-indigo-600/20">
              <FileCheck2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-display font-bold text-slate-900">
                Cofre Documental & Atestados Técnicos
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Repositório criptografado de certidões CNDs, balanços, declarações e busca vetorial de atestados.
              </p>
            </div>
          </div>

          <button
            onClick={() => alert('Abrir modal de upload de certidão/atestado para armazenamento na VPS.')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-md transition"
          >
            <Upload className="w-4 h-4" />
            + Novo Documento / Atestado
          </button>
        </div>

        {/* Alerta de Documentos Vencidos ou Vencendo */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6 pt-5 border-t border-slate-100">
          <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-emerald-800">Certidões Válidas</span>
              <div className="text-xl font-bold font-mono text-emerald-700">22 Documentos</div>
            </div>
            <CheckCircle className="w-8 h-8 text-emerald-600" />
          </div>

          <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-amber-800">A Vencer em 30 Dias</span>
              <div className="text-xl font-bold font-mono text-amber-700">1 Documento (CRF)</div>
            </div>
            <Clock className="w-8 h-8 text-amber-600" />
          </div>

          <div className="p-3 bg-rose-50 rounded-lg border border-rose-200 flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase font-bold text-rose-800">Documentos Vencidos</span>
              <div className="text-xl font-bold font-mono text-rose-700">1 Certidão</div>
            </div>
            <ShieldAlert className="w-8 h-8 text-rose-600" />
          </div>
        </div>
      </div>

      {/* Tabela de Documentos */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2">
            {['TODAS', 'Regularidade Fiscal', 'Qualificação Técnica', 'Qualificação Econômica'].map((cat) => (
              <button
                key={cat}
                onClick={() => setFiltroCategoria(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  filtroCategoria === cat
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
              <tr>
                <th className="py-3 px-4">Documento</th>
                <th className="py-3 px-4">Órgão Emissor</th>
                <th className="py-3 px-4">Emissão</th>
                <th className="py-3 px-4">Validade</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {docsFiltrados.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-50/80 transition">
                  <td className="py-4 px-4 font-semibold text-slate-900 max-w-sm">
                    {doc.tipo}
                    <span className="block text-[10px] text-slate-400 font-mono mt-0.5">{doc.numero}</span>
                  </td>
                  <td className="py-4 px-4 text-slate-600">{doc.orgaoEmissor}</td>
                  <td className="py-4 px-4 font-mono">{doc.dataEmissao}</td>
                  <td className="py-4 px-4 font-mono font-bold text-slate-900">{doc.dataValidade}</td>
                  <td className="py-4 px-4">{getStatusBadge(doc.status)}</td>
                  <td className="py-4 px-4 text-right">
                    <button
                      onClick={() => alert(`Visualizando documento: ${doc.tipo}`)}
                      className="p-1.5 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded transition"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
