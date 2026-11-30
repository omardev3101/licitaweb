import { SendHorizontal, CheckCircle2 } from 'lucide-react';
import { formatarBRL } from '@licitaweb/shared';

export const SalaDisputasPage = () => {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0 shadow-lg shadow-emerald-600/20">
            <SendHorizontal className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-display font-bold text-slate-900">
              Sala de Envios, Disputas & Gestão de Contratos
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Fila automatizada de protocolo RPA com Certificado Digital A1, monitoramento de pregões e saldo contratual.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Fila de Protocolo RPA */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 font-display">Fila de Envios no Portal (RPA)</h3>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
              1 Concluído hoje
            </span>
          </div>

          <div className="space-y-3">
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between text-xs">
              <div>
                <span className="font-mono font-bold text-blue-600 block">PE 048/2026 &bull; Comprasnet</span>
                <span className="text-slate-500">Hash SHA-256: e8b9...f412 &bull; Assinado A1</span>
              </div>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-100 px-2.5 py-1 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5" /> Protocolado
              </span>
            </div>
          </div>
        </div>

        {/* Contratos Ativos e Saldo Faturado */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900 font-display">Contratos Vigentes & Empenhos</h3>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold">
              1 Ativo
            </span>
          </div>

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs space-y-2">
            <div className="flex justify-between font-bold text-slate-900">
              <span>Contrato nº 104/2025 — TRF 3ª Região</span>
              <span className="font-mono text-emerald-600">{formatarBRL(1250000)}</span>
            </div>
            <p className="text-slate-500 text-[11px]">Vigência: 01/01/2026 até 31/12/2026</p>
            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
              <div className="bg-emerald-500 h-full w-[45%]"></div>
            </div>
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>Faturado: {formatarBRL(562500)} (45%)</span>
              <span>Saldo a Faturar: {formatarBRL(687500)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
