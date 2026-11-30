import { useState } from 'react';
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
} from 'lucide-react';
import { formatarBRL } from '@licitaweb/shared';

interface EditalCard {
  id: string;
  numero: string;
  orgao: string;
  uf: string;
  objeto: string;
  valor: number;
  scoreIa: number;
  dataAbertura: string;
  modalidade: string;
  status: 'captados' | 'analise_ia' | 'aprovados' | 'precificacao' | 'pronto_envio';
  prazosCriticos?: string[];
  riscos?: string[];
}

const mockEditais: EditalCard[] = [
  {
    id: 'lic-101',
    numero: 'PE 048/2026',
    orgao: 'Secretaria da Saúde de SP (SES/SP)',
    uf: 'SP',
    objeto: 'Registro de Preços para fornecimento de equipamentos hospitalares e switches industriais.',
    valor: 1840000.0,
    scoreIa: 94,
    dataAbertura: '05/12/2026 às 10:00',
    modalidade: 'Pregão Eletrônico',
    status: 'captados',
    prazosCriticos: ['Impugnação até 01/12/2026', 'Abertura em 05/12/2026'],
    riscos: ['Exigência de atestado de aptidão com volume mínimo de 500 portas PoE.'],
  },
  {
    id: 'lic-102',
    numero: 'PE 112/2026',
    orgao: 'Tribunal Regional Federal da 3ª Região',
    uf: 'SP',
    objeto: 'Contratação continuada de serviços técnicos de sustentação de nuvem e segurança da informação.',
    valor: 2450000.0,
    scoreIa: 91,
    dataAbertura: '08/12/2026 às 14:30',
    modalidade: 'Pregão Eletrônico',
    status: 'analise_ia',
    prazosCriticos: ['Esclarecimentos até 03/12/2026'],
    riscos: ['Garantia de proposta de 1% do valor estimado.'],
  },
  {
    id: 'lic-103',
    numero: 'DE 019/2026',
    orgao: 'Prefeitura Municipal de Santos',
    uf: 'SP',
    objeto: 'Aquisição emergencial de patch cords Cat6 e servidores 2U para central de dados.',
    valor: 78500.0,
    scoreIa: 96,
    dataAbertura: '02/12/2026 às 09:00',
    modalidade: 'Dispensa Eletrônica',
    status: 'aprovados',
    prazosCriticos: ['Envio de lances em 02/12/2026'],
    riscos: ['Prazo de entrega curto: 5 dias úteis.'],
  },
  {
    id: 'lic-104',
    numero: 'PE 087/2026',
    orgao: 'Comando da Aeronáutica — GAP-RJ',
    uf: 'RJ',
    objeto: 'Modernização de infraestrutura de rede local com fornecimento de nobreaks senoidais.',
    valor: 920000.0,
    scoreIa: 88,
    dataAbertura: '10/12/2026 às 11:00',
    modalidade: 'Pregão Eletrônico',
    status: 'precificacao',
    prazosCriticos: ['Impugnação até 06/12/2026'],
    riscos: ['Certificação ISO 9001 exigida no edital.'],
  },
];

export const RadarPipelinePage = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEdital, setSelectedEdital] = useState<EditalCard | null>(null);
  const [isHunterRunning, setIsHunterRunning] = useState(false);
  const [hunterFeedback, setHunterFeedback] = useState<string | null>(null);

  const handleRunHunter = () => {
    setIsHunterRunning(true);
    setHunterFeedback(null);
    setTimeout(() => {
      setIsHunterRunning(false);
      setHunterFeedback('Varredura concluída no PNCP: 12 novos editais compatíveis capturados!');
      setTimeout(() => setHunterFeedback(null), 5000);
    }, 2000);
  };

  const columns = [
    { id: 'captados', title: 'Captados (Radar)', color: 'border-slate-300' },
    { id: 'analise_ia', title: 'Em Análise Jurídica IA', color: 'border-blue-400' },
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
              <Radar className="w-6 h-6 animate-spin-slow" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-display font-bold text-slate-900">Radar & Pipeline de Licitações</h2>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Live PNCP Sync
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Monitoramento contínuo em portais oficiais (PNCP, Comprasnet, Licitações-e, BEC/SP)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex items-center bg-slate-100 rounded-lg px-3 py-1.5 text-slate-600">
              <Search className="w-4 h-4 text-slate-400 mr-2" />
              <input
                type="text"
                placeholder="Buscar por nº edital, órgão ou termo..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="bg-transparent text-xs text-slate-800 placeholder-slate-400 outline-none w-56"
              />
            </div>

            <button
              onClick={handleRunHunter}
              disabled={isHunterRunning}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-md shadow-blue-600/25 transition disabled:opacity-50"
            >
              <Bolt className={`w-4 h-4 ${isHunterRunning ? 'animate-bounce' : ''}`} />
              {isHunterRunning ? 'Varrendo PNCP...' : '+ Rodar Agente Caçador'}
            </button>
          </div>
        </div>

        {hunterFeedback && (
          <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs font-medium flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            {hunterFeedback}
          </div>
        )}

        {/* Live Executive Metrics Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-5 border-t border-slate-100">
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Editais Ativos</span>
            <span className="text-lg font-display font-bold text-slate-900">30 Editais</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Pipeline Sob Análise</span>
            <span className="text-lg font-mono font-bold text-slate-900">{formatarBRL(8420000)}</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Taxa Média de Match IA</span>
            <span className="text-lg font-display font-bold text-emerald-600">91% Aderente</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80">
            <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">Última Varredura</span>
            <span className="text-sm font-medium text-slate-700">Hoje às 14:15 &bull; 100% Uptime</span>
          </div>
        </div>
      </div>

      {/* Horizontal Multi-Column Kanban */}
      <div className="overflow-x-auto pb-4">
        <div className="flex gap-5 min-w-[1280px]">
          {columns.map((col) => {
            const editaisNaColuna = mockEditais.filter((e) => e.status === col.id);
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

                <div className="space-y-3 flex-1 overflow-y-auto max-h-[580px]">
                  {editaisNaColuna.map((edital) => (
                    <div
                      key={edital.id}
                      onClick={() => setSelectedEdital(edital)}
                      className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm hover:shadow-md hover:border-blue-300 transition cursor-pointer space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono font-bold text-blue-600">{edital.numero}</span>
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <Sparkles className="w-3 h-3" />
                          {edital.scoreIa}% Match
                        </span>
                      </div>

                      <h4 className="text-xs font-semibold text-slate-900 line-clamp-1">{edital.orgao}</h4>
                      <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">{edital.objeto}</p>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                        <div>
                          <span className="text-slate-400 block text-[10px]">Valor Estimado</span>
                          <span className="font-mono font-bold text-slate-800">{formatarBRL(edital.valor)}</span>
                        </div>
                        <div className="text-right">
                          <span className="text-slate-400 block text-[10px]">Abertura</span>
                          <span className="text-slate-600 font-medium">{edital.dataAbertura.split(' às')[0]}</span>
                        </div>
                      </div>
                    </div>
                  ))}

                  {editaisNaColuna.length === 0 && (
                    <div className="text-center py-8 text-xs text-slate-400 border-2 border-dashed border-slate-200 rounded-lg">
                      Nenhum edital nesta etapa
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Slide-Over Drawer de Análise Jurídica do Edital */}
      {selectedEdital && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
            <div className="p-6 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 text-blue-700 rounded-lg">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 font-display">
                    {selectedEdital.numero} &bull; {selectedEdital.modalidade}
                  </h3>
                  <p className="text-xs text-slate-500">{selectedEdital.orgao}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedEdital(null)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs text-slate-600">
              {/* Score & Viabilidade */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-emerald-800 tracking-wider">Score de Aderência RAG</span>
                  <p className="text-2xl font-bold font-display text-emerald-700">{selectedEdital.scoreIa}% Compatível</p>
                  <p className="text-[11px] text-emerald-600 mt-0.5">Atestados técnicos no cofre cobrem 100% do escopo exigido.</p>
                </div>
                <ShieldCheck className="w-10 h-10 text-emerald-600" />
              </div>

              {/* Objeto Completo */}
              <div>
                <h4 className="font-bold text-slate-900 mb-1.5 uppercase text-[11px] tracking-wider">Objeto do Edital</h4>
                <p className="bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed text-slate-700">
                  {selectedEdital.objeto}
                </p>
              </div>

              {/* Prazos Críticos */}
              <div>
                <h4 className="font-bold text-slate-900 mb-1.5 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-blue-600" />
                  Prazos Críticos Extraídos pelo Jurista IA
                </h4>
                <ul className="space-y-1.5">
                  {selectedEdital.prazosCriticos?.map((prazo, idx) => (
                    <li key={idx} className="bg-blue-50/60 border border-blue-200 text-blue-900 p-2.5 rounded-lg font-medium">
                      &bull; {prazo}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Riscos Jurídicos e Contratuais */}
              <div>
                <h4 className="font-bold text-slate-900 mb-1.5 uppercase text-[11px] tracking-wider text-rose-800">
                  Pontos de Atenção & Riscos Identificados
                </h4>
                <ul className="space-y-1.5">
                  {selectedEdital.riscos?.map((risco, idx) => (
                    <li key={idx} className="bg-rose-50 border border-rose-200 text-rose-900 p-2.5 rounded-lg">
                      &bull; {risco}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-mono font-bold text-slate-900">
                Valor Total: {formatarBRL(selectedEdital.valor)}
              </span>
              <button
                onClick={() => alert(`Avançando edital ${selectedEdital.numero} para o módulo de Precificação Comercial.`)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-md transition"
              >
                Aprovar Viabilidade & Precificar
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
