import { useState } from 'react';
import { Package, Plus, Search } from 'lucide-react';
import { formatarBRL } from '@licitaweb/shared';

interface ProdutoCatalogo {
  id: string;
  catmat: string;
  nome: string;
  marca: string;
  modelo: string;
  unidade: string;
  custoBase: number;
  impostos: number;
  margemMinima: number;
  precoSugerido: number;
}

const mockCatalogo: ProdutoCatalogo[] = [
  {
    id: 'prod-1',
    catmat: '448192',
    nome: 'Servidor Rack 2U 16 Cores 64GB ECC',
    marca: 'Dell PowerEdge',
    modelo: 'R750xs',
    unidade: 'UN',
    custoBase: 18500.0,
    impostos: 14.25,
    margemMinima: 15.0,
    precoSugerido: 26148.41,
  },
  {
    id: 'prod-2',
    catmat: '312890',
    nome: 'Switch 24 Portas Gigabit Gerenciável L2+',
    marca: 'Aruba',
    modelo: 'CX 6000 24G',
    unidade: 'UN',
    custoBase: 3200.0,
    impostos: 14.25,
    margemMinima: 18.0,
    precoSugerido: 4723.25,
  },
  {
    id: 'prod-3',
    catmat: '551209',
    nome: 'Nobreak Senoidal 3kVA Rack/Torre com Gerenciamento SNMP',
    marca: 'APC / Schneider',
    modelo: 'Smart-UPS 3000VA',
    unidade: 'UN',
    custoBase: 7800.0,
    impostos: 14.25,
    margemMinima: 16.0,
    precoSugerido: 11182.80,
  },
];

export const CatalogoPage = () => {
  const itens = mockCatalogo;
  const [busca, setBusca] = useState('');

  const itensFiltrados = itens.filter(
    (i) =>
      i.nome.toLowerCase().includes(busca.toLowerCase()) ||
      i.catmat.includes(busca) ||
      i.marca.toLowerCase().includes(busca.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center flex-shrink-0 shadow-lg shadow-blue-600/20">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-display font-bold text-slate-900">
              Catálogo de Produtos, Serviços & Custos
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Cadastro unificado de itens com códigos oficiais CATMAT/CATSER para correspondência semântica pela IA.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex items-center bg-slate-100 rounded-lg px-3 py-1.5 text-slate-600">
            <Search className="w-4 h-4 text-slate-400 mr-2" />
            <input
              type="text"
              placeholder="Buscar por nome, marca ou CATMAT..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="bg-transparent text-xs text-slate-800 placeholder-slate-400 outline-none w-52"
            />
          </div>

          <button
            onClick={() => alert('Cadastrar novo item no catálogo')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-md transition"
          >
            <Plus className="w-4 h-4" />
            + Novo Produto / Serviço
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
              <tr>
                <th className="py-3 px-4">CATMAT</th>
                <th className="py-3 px-4">Produto & Especificação</th>
                <th className="py-3 px-4">Marca / Modelo</th>
                <th className="py-3 px-4">Unidade</th>
                <th className="py-3 px-4">Custo Base</th>
                <th className="py-3 px-4">Impostos</th>
                <th className="py-3 px-4">Margem Mínima</th>
                <th className="py-3 px-4 text-right">Preço de Venda</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {itensFiltrados.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80 transition">
                  <td className="py-4 px-4 font-mono font-bold text-blue-600">{item.catmat}</td>
                  <td className="py-4 px-4 font-semibold text-slate-900">{item.nome}</td>
                  <td className="py-4 px-4 text-slate-600">
                    {item.marca} &bull; <span className="font-mono">{item.modelo}</span>
                  </td>
                  <td className="py-4 px-4 font-mono">{item.unidade}</td>
                  <td className="py-4 px-4 font-mono">{formatarBRL(item.custoBase)}</td>
                  <td className="py-4 px-4 font-mono">{item.impostos}%</td>
                  <td className="py-4 px-4 font-mono text-emerald-600 font-bold">{item.margemMinima}%</td>
                  <td className="py-4 px-4 text-right font-mono font-extrabold text-slate-900 text-sm">
                    {formatarBRL(item.precoSugerido)}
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
