import { useState } from 'react';
import {
  FileSpreadsheet,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { calcularPrecoVendaPublica, formatarBRL } from '@licitaweb/shared';

interface ItemProposta {
  id: string;
  lote: string;
  item: number;
  catmat: string;
  descricaoEdital: string;
  itemCatalogoNome: string;
  quantidade: number;
  custoUnitario: number;
  freteUnitario: number;
  impostosPercentual: number;
  margemLucroPercentual: number;
  valorReferenciaEdital: number;
}

const initialItens: ItemProposta[] = [
  {
    id: 'item-1',
    lote: 'Lote 1',
    item: 1,
    catmat: '448192',
    descricaoEdital: 'Servidor de banco de dados 2U com 16 núcleos físicos, 64GB DDR4 ECC e redundância.',
    itemCatalogoNome: 'Dell PowerEdge R750xs Enterprise',
    quantidade: 4,
    custoUnitario: 18500.0,
    freteUnitario: 350.0,
    impostosPercentual: 14.25,
    margemLucroPercentual: 18.0,
    valorReferenciaEdital: 32000.0,
  },
  {
    id: 'item-2',
    lote: 'Lote 1',
    item: 2,
    catmat: '312890',
    descricaoEdital: 'Switch L2+ gerenciável 24 portas Gigabit Ethernet com 4 portas SFP+ 10G.',
    itemCatalogoNome: 'Aruba CX 6000 24G 4SFP Switch',
    quantidade: 12,
    custoUnitario: 3200.0,
    freteUnitario: 65.0,
    impostosPercentual: 14.25,
    margemLucroPercentual: 20.0,
    valorReferenciaEdital: 5800.0,
  },
];

export const PrecificacaoPage = () => {
  const [itens, setItens] = useState<ItemProposta[]>(initialItens);
  const [statusAprovacao, setStatusAprovacao] = useState<'RASCUNHO_IA' | 'APROVADA' | 'REJEITADA'>('RASCUNHO_IA');

  const calcularLinha = (item: ItemProposta) => {
    return calcularPrecoVendaPublica({
      custoUnitario: item.custoUnitario,
      freteUnitario: item.freteUnitario,
      impostosPercentual: item.impostosPercentual,
      margemLucroPercentual: item.margemLucroPercentual,
      quantidade: item.quantidade,
    });
  };

  const totalProposta = itens.reduce((acc, item) => acc + calcularLinha(item).valorTotalFinal, 0);
  const totalReferenciaEdital = itens.reduce((acc, item) => acc + (item.valorReferenciaEdital * item.quantidade), 0);
  const descontoGlobalPercentual = Number((((totalReferenciaEdital - totalProposta) / totalReferenciaEdital) * 100).toFixed(2));

  const handleUpdateMargem = (id: string, novaMargem: number) => {
    setItens((prev) =>
      prev.map((i) => (i.id === id ? { ...i, margemLucroPercentual: novaMargem } : i))
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Ações de Aprovação Human-in-the-Loop */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0 shadow-lg shadow-amber-500/20">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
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
                    ? '✓ Proposta Aprovada (Liberada para RPA)'
                    : statusAprovacao === 'REJEITADA'
                    ? '✗ Proposta Rejeitada'
                    : '⏳ Rascunho IA (Aguardando Aprovação Humana)'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                PE 048/2026 &bull; Secretaria de Estado da Saúde — SES/SP &bull; Total Referência: {formatarBRL(totalReferenciaEdital)}
              </p>
            </div>
          </div>

          {/* Botões Human-in-the-Loop */}
          <div className="flex items-center gap-3">
            {statusAprovacao === 'RASCUNHO_IA' && (
              <>
                <button
                  onClick={() => setStatusAprovacao('REJEITADA')}
                  className="px-4 py-2 border border-rose-300 text-rose-700 hover:bg-rose-50 rounded-lg text-xs font-semibold transition"
                >
                  Rejeitar Proposta
                </button>
                <button
                  onClick={() => setStatusAprovacao('APROVADA')}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-md shadow-emerald-600/20 transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Aprovar Proposta (Human-in-the-Loop)
                </button>
              </>
            )}

            {statusAprovacao === 'APROVADA' && (
              <div className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-lg text-xs font-medium">
                <Lock className="w-4 h-4 text-emerald-600" />
                Valores trancados para geração do PDF assinado com Certificado A1.
              </div>
            )}
          </div>
        </div>

        {/* Resumo da Precificação Global */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-6 pt-5 border-t border-slate-100">
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
            <span className="text-[10px] uppercase font-bold text-slate-500">Valor Referencial do Órgão</span>
            <div className="text-base font-bold font-mono text-slate-800">{formatarBRL(totalReferenciaEdital)}</div>
          </div>
          <div className="p-3 bg-blue-50/70 rounded-lg border border-blue-200">
            <span className="text-[10px] uppercase font-bold text-blue-700">Valor Total Proposto</span>
            <div className="text-xl font-bold font-mono text-blue-900">{formatarBRL(totalProposta)}</div>
          </div>
          <div className="p-3 bg-emerald-50/70 rounded-lg border border-emerald-200">
            <span className="text-[10px] uppercase font-bold text-emerald-700">Desconto em Relação ao Edital</span>
            <div className="text-base font-bold font-mono text-emerald-700">-{descontoGlobalPercentual}%</div>
          </div>
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
            <span className="text-[10px] uppercase font-bold text-slate-500">Fórmula de Cálculo</span>
            <div className="text-[11px] font-mono text-slate-600">PV = (C+F)/(1-(Imp+Marg))</div>
          </div>
        </div>
      </div>

      {/* Tabela de Itens e Formação Individual de Preço */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 font-display">
              Planilha de Custos e Formação de Preço Item a Item
            </h3>
            <p className="text-xs text-slate-500">
              Ajuste as margens de lucro individuais para recalcular o lance inicial e o piso de segurança.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
              <tr>
                <th className="py-3 px-4">Item / Lote</th>
                <th className="py-3 px-4">Descrição Edital vs. Catálogo</th>
                <th className="py-3 px-4 text-center">Qtd</th>
                <th className="py-3 px-4">Custo Direto</th>
                <th className="py-3 px-4">Impostos</th>
                <th className="py-3 px-4">Margem Alvo</th>
                <th className="py-3 px-4">Unitário Proposto</th>
                <th className="py-3 px-4">Lance Mínimo (Piso)</th>
                <th className="py-3 px-4 text-right">Total Final</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {itens.map((item) => {
                const calc = calcularLinha(item);
                return (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-4 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {item.lote} &bull; Item {item.item}
                      <span className="block text-[10px] text-slate-400 font-normal">CATMAT {item.catmat}</span>
                    </td>
                    <td className="py-4 px-4 max-w-xs">
                      <p className="font-semibold text-slate-900 truncate">{item.itemCatalogoNome}</p>
                      <p className="text-[11px] text-slate-500 line-clamp-1">{item.descricaoEdital}</p>
                    </td>
                    <td className="py-4 px-4 text-center font-mono font-bold text-slate-900">
                      {item.quantidade} un
                    </td>
                    <td className="py-4 px-4 font-mono">
                      <div>{formatarBRL(calc.custoTotalDireto)}</div>
                      <span className="text-[10px] text-slate-400">Frete: {formatarBRL(item.freteUnitario)}</span>
                    </td>
                    <td className="py-4 px-4 font-mono">
                      {item.impostosPercentual}%
                      <span className="block text-[10px] text-slate-400">{formatarBRL(calc.impostosMonetario)}</span>
                    </td>
                    <td className="py-4 px-4">
                      {statusAprovacao === 'RASCUNHO_IA' ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min="1"
                            max="60"
                            value={item.margemLucroPercentual}
                            onChange={(e) => handleUpdateMargem(item.id, Number(e.target.value))}
                            className="w-16 px-2 py-1 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-500 outline-none"
                          />
                          <span className="text-slate-500 font-semibold">%</span>
                        </div>
                      ) : (
                        <span className="font-mono font-bold text-emerald-600">{item.margemLucroPercentual}%</span>
                      )}
                    </td>
                    <td className="py-4 px-4 font-mono font-bold text-blue-900">
                      {formatarBRL(calc.valorUnitarioFinal)}
                    </td>
                    <td className="py-4 px-4 font-mono text-amber-700 font-semibold">
                      {formatarBRL(calc.lanceMinimoSugerido)}
                    </td>
                    <td className="py-4 px-4 text-right font-mono font-extrabold text-slate-900 text-sm whitespace-nowrap">
                      {formatarBRL(calc.valorTotalFinal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
