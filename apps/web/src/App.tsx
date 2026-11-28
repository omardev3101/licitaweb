import { useState } from 'react';
import { ErpLayout } from './components/layout/ErpLayout';
import { calcularPrecoVendaPublica, formatarBRL } from '@licitaweb/shared';
import {
  TrendingUp,
  FileCheck,
  Building,
  CheckCircle2,
  Clock,
  Sparkles,
  ExternalLink,
  Bot,
} from 'lucide-react';

export function App() {
  const [activeTab, setActiveTab] = useState('radar');

  // Exemplo dinâmico de simulação de cálculo de precificação compartilhada
  const calculoExemplo = calcularPrecoVendaPublica({
    custoUnitario: 1450.0,
    freteUnitario: 85.0,
    impostosPercentual: 14.25,
    margemLucroPercentual: 18.0,
    quantidade: 25,
  });

  return (
    <ErpLayout activeTab={activeTab} onTabChange={setActiveTab}>
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Banner de Boas-Vindas e Status do Sistema */}
        <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-2xl p-6 text-white shadow-xl flex items-center justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-blue-200 text-xs font-medium border border-blue-400/30">
              <Sparkles className="w-3.5 h-3.5 text-blue-300" />
              LicitaWeb AI v1.0.0 &bull; Monorepo Integrado Ativo
            </div>
            <h2 className="text-2xl font-display font-extrabold tracking-tight">
              Plataforma Autônoma de Licitações Governamentais
            </h2>
            <p className="text-slate-300 text-sm max-w-2xl leading-relaxed">
              Integração completa com o banco PostgreSQL 16 + pgvector e Redis na VPS (<span className="font-mono text-blue-300">187.45.255.59</span>).
              Rastreamento em tempo real com auditoria imutável e multi-empresa.
            </p>
          </div>
          <div className="hidden lg:flex flex-col gap-2 bg-white/10 backdrop-blur-md p-4 rounded-xl border border-white/10 text-right">
            <span className="text-xs text-blue-200 uppercase tracking-wider font-semibold">Repositório GitHub</span>
            <a
              href="https://github.com/omardev3101/licitaweb.git"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-300 hover:text-emerald-200 underline"
            >
              omardev3101/licitaweb.git
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Métricas Executivas Rápidas */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Editais no Radar</span>
              <span className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
                <TrendingUp className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl font-display font-bold text-slate-900 tabular-nums">142</div>
            <div className="text-[11px] text-emerald-600 font-medium mt-1 flex items-center gap-1">
              <span>+18 capturados hoje via PNCP</span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Aprovadas para Disputa</span>
              <span className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
                <CheckCircle2 className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl font-display font-bold text-emerald-600 tabular-nums">8</div>
            <div className="text-[11px] text-slate-500 mt-1">Total estimado: R$ 1.840.000,00</div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Certidões no Cofre</span>
              <span className="p-1.5 bg-indigo-50 text-indigo-600 rounded-lg">
                <FileCheck className="w-4 h-4" />
              </span>
            </div>
            <div className="text-2xl font-display font-bold text-slate-900 tabular-nums">24 / 24</div>
            <div className="text-[11px] text-emerald-600 font-medium mt-1">Todas válidas e vigentes</div>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
              <span>Certificado Digital A1</span>
              <span className="p-1.5 bg-amber-50 text-amber-600 rounded-lg">
                <Building className="w-4 h-4" />
              </span>
            </div>
            <div className="text-sm font-bold text-slate-900">Válido até 14/11/2027</div>
            <div className="text-[11px] text-slate-500 mt-1">Pronto para assinatura automática</div>
          </div>
        </div>

        {/* Demonstração do Módulo de Precificação e Match Semântico da Proposta */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 text-blue-700 rounded-lg">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-display font-bold text-slate-900">
                  Demonstração da Fórmula Financeira Integrada (Shared Package)
                </h3>
                <p className="text-xs text-slate-500">
                  Cálculo automático de preço público por dentro: PV = (Custo + Frete) / (1 - (Impostos + Margem))
                </p>
              </div>
            </div>
            <span className="px-3 py-1 bg-emerald-100 text-emerald-800 text-xs font-semibold rounded-full">
              Status Proposta: RASCUNHO_IA
            </span>
          </div>

          <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-200/80">
              <span className="text-xs uppercase font-bold text-slate-500 tracking-wider">Parâmetros de Entrada</span>
              <div className="text-xs space-y-1.5 text-slate-600">
                <div className="flex justify-between">
                  <span>Custo Base do Produto:</span>
                  <span className="font-mono font-semibold text-slate-900">{formatarBRL(1450.0)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Frete Unitário Estimado:</span>
                  <span className="font-mono font-semibold text-slate-900">{formatarBRL(85.0)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Alíquota de Impostos:</span>
                  <span className="font-mono font-semibold text-slate-900">14,25%</span>
                </div>
                <div className="flex justify-between">
                  <span>Margem Líquida Alvo:</span>
                  <span className="font-mono font-semibold text-emerald-600">18,00%</span>
                </div>
                <div className="flex justify-between">
                  <span>Quantidade no Lote:</span>
                  <span className="font-mono font-semibold text-slate-900">25 unidades</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 bg-blue-50/50 p-4 rounded-lg border border-blue-200/80">
              <span className="text-xs uppercase font-bold text-blue-700 tracking-wider">Formação do Preço Unitário</span>
              <div className="text-xs space-y-1.5 text-slate-600">
                <div className="flex justify-between">
                  <span>Custo Direto (Custo + Frete):</span>
                  <span className="font-mono font-semibold">{formatarBRL(calculoExemplo.custoTotalDireto)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Deduções Totais (Imp + Marg):</span>
                  <span className="font-mono font-semibold">{calculoExemplo.aliquotaTotalDeducao}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Impostos por Unidade:</span>
                  <span className="font-mono font-semibold">{formatarBRL(calculoExemplo.impostosMonetario)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Margem Líquida Unitária:</span>
                  <span className="font-mono font-semibold text-emerald-600">{formatarBRL(calculoExemplo.margemLucroMonetaria)}</span>
                </div>
                <div className="pt-2 border-t border-blue-200 flex justify-between text-sm font-bold text-blue-900">
                  <span>Preço Unitário Final:</span>
                  <span className="font-mono">{formatarBRL(calculoExemplo.valorUnitarioFinal)}</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 bg-emerald-50/50 p-4 rounded-lg border border-emerald-200/80 flex flex-col justify-between">
              <div>
                <span className="text-xs uppercase font-bold text-emerald-800 tracking-wider">Totais da Proposta</span>
                <div className="mt-3 space-y-2">
                  <div>
                    <span className="text-xs text-slate-500 block">Valor Total do Lote (25x):</span>
                    <span className="text-2xl font-display font-extrabold text-emerald-700 font-mono">
                      {formatarBRL(calculoExemplo.valorTotalFinal)}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block">Lance Mínimo de Segurança (Piso):</span>
                    <span className="text-sm font-mono font-bold text-slate-700">
                      {formatarBRL(calculoExemplo.lanceMinimoSugerido)} / un
                    </span>
                  </div>
                </div>
              </div>
              <div className="p-2.5 rounded bg-white border border-emerald-200 text-[11px] text-slate-600 flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>Auditoria imutável gerada na tabela <code className="font-mono font-semibold">audit_logs</code></span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ErpLayout>
  );
}

export default App;
