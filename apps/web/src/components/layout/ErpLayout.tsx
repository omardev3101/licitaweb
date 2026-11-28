import React from 'react';
import {
  Radar,
  FileCheck2,
  Package,
  FileSpreadsheet,
  SendHorizontal,
  Building2,
  SlidersHorizontal,
  ShieldCheck,
  ChevronDown,
  Bell,
  Cpu,
} from 'lucide-react';

interface NavItem {
  id: string;
  label: string;
  icon: React.ElementType;
  badge?: string;
  badgeColor?: string;
}

const navItems: NavItem[] = [
  { id: 'radar', label: 'Radar & Pipeline PNCP', icon: Radar, badge: '28 novos', badgeColor: 'bg-blue-600' },
  { id: 'precificacao', label: 'Revisão & Precificação', icon: FileSpreadsheet, badge: '4 pendentes', badgeColor: 'bg-amber-500' },
  { id: 'cofre', label: 'Cofre Documental & Atestados', icon: FileCheck2 },
  { id: 'catalogo', label: 'Catálogo de Produtos & Custos', icon: Package },
  { id: 'disputas', label: 'Sala de Envios & Contratos', icon: SendHorizontal },
  { id: 'empresas', label: 'Empresas & Certificados A1', icon: Building2 },
  { id: 'filtros', label: 'Filtros do Caçador IA', icon: SlidersHorizontal },
];

interface ErpLayoutProps {
  activeTab: string;
  onTabChange: (tabId: string) => void;
  children: React.ReactNode;
}

export const ErpLayout: React.FC<ErpLayoutProps> = ({ activeTab, onTabChange, children }) => {
  const empresaSelecionada = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    nome: 'Mega Tech Engenharia & Suprimentos LTDA',
    cnpj: '12.345.678/0001-90',
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F8FAFC]">
      {/* Sidebar Fixa Escura (#0F172A) */}
      <aside className="w-72 bg-[#0F172A] text-slate-300 flex flex-col flex-shrink-0 border-r border-slate-800 select-none">
        {/* Brand / Logo */}
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-600/30">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="font-display font-extrabold text-white text-base tracking-tight block">LicitaWeb</span>
              <span className="text-[10px] text-blue-400 font-mono tracking-wider uppercase block">ERP AI Enterprise</span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 bg-emerald-950/60 border border-emerald-800/50 px-2 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            Online
          </span>
        </div>

        {/* Seletor Multi-Empresa */}
        <div className="p-4 border-b border-slate-800/80 bg-slate-900/60">
          <label className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider block mb-1">
            Empresa Licitante Ativa
          </label>
          <button className="w-full text-left bg-slate-800/90 hover:bg-slate-800 border border-slate-700/80 rounded-lg p-2.5 transition flex items-center justify-between group">
            <div className="truncate pr-2">
              <p className="text-xs font-semibold text-white truncate">{empresaSelecionada.nome}</p>
              <p className="text-[11px] text-slate-400 font-mono tabular-nums">{empresaSelecionada.cnpj}</p>
            </div>
            <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-white transition flex-shrink-0" />
          </button>
        </div>

        {/* Navegação Principal */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          <div className="px-3 py-2 text-[10px] font-semibold uppercase text-slate-400 tracking-wider">
            Módulos Operacionais
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3 truncate">
                  <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </div>
                {item.badge && (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full text-white font-semibold ${item.badgeColor || 'bg-slate-700'}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Status dos Agentes Autônomos de IA */}
        <div className="p-4 border-t border-slate-800 bg-slate-900/40">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-blue-400" />
              Pipeline de Agentes
            </span>
            <span className="text-[10px] text-emerald-400 font-mono">4/4 Ativos</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <div className="bg-slate-800/60 p-1.5 rounded border border-slate-700/50 text-slate-300">
              <div className="text-slate-400">Caçador:</div>
              <div className="text-emerald-400 font-medium">Varrendo PNCP</div>
            </div>
            <div className="bg-slate-800/60 p-1.5 rounded border border-slate-700/50 text-slate-300">
              <div className="text-slate-400">Jurista:</div>
              <div className="text-blue-400 font-medium">RAG Ativo</div>
            </div>
            <div className="bg-slate-800/60 p-1.5 rounded border border-slate-700/50 text-slate-300">
              <div className="text-slate-400">Orçamentista:</div>
              <div className="text-slate-300 font-medium">Aguardando</div>
            </div>
            <div className="bg-slate-800/60 p-1.5 rounded border border-slate-700/50 text-slate-300">
              <div className="text-slate-400">Auditor RPA:</div>
              <div className="text-slate-300 font-medium">Standby A1</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Conteúdo Principal */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Topbar Executiva */}
        <header className="h-16 bg-white border-b border-slate-200 px-8 flex items-center justify-between flex-shrink-0">
          <div>
            <h1 className="text-lg font-display font-bold text-slate-900 tracking-tight">
              {navItems.find((i) => i.id === activeTab)?.label || 'Visão Geral'}
            </h1>
            <p className="text-xs text-slate-500">
              LicitaWeb Intelligence &bull; Conexão segura com base PostgreSQL 16 + pgvector na VPS
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button className="relative p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition">
              <Bell className="w-5 h-5" />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-blue-600"></span>
            </button>
            <div className="h-8 w-px bg-slate-200"></div>
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xs">
                OA
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-900">Omar Dev</p>
                <p className="text-[11px] text-slate-500">Diretor / Administrador</p>
              </div>
            </div>
          </div>
        </header>

        {/* Canvas da Página */}
        <main className="flex-1 overflow-y-auto p-8">
          {children}
        </main>
      </div>
    </div>
  );
};
