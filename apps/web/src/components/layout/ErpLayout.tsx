import React, { useState, useEffect } from 'react';
import { api } from '../../lib/api';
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
  Check,
  Plus,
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

const navItemsBase: NavItem[] = [
  { id: 'radar', label: 'Radar & Pipeline PNCP', icon: Radar, badgeColor: 'bg-blue-600' },
  { id: 'precificacao', label: 'Revisão & Precificação', icon: FileSpreadsheet, badgeColor: 'bg-amber-500' },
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

const STORAGE_KEY = '@licitaweb:empresas';
const ATIVA_KEY = '@licitaweb:empresa_ativa_id';

export const ErpLayout: React.FC<ErpLayoutProps> = ({ activeTab, onTabChange, children }) => {
  const [empresas, setEmpresas] = useState<any[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [
      {
        id: '123e4567-e89b-12d3-a456-426614174000',
        razao_social: 'Mega Tech Engenharia & Suprimentos LTDA',
        cnpj: '12.345.678/0001-90',
      },
    ];
  });

  const [ativaId, setAtivaId] = useState<string>(() => {
    return localStorage.getItem(ATIVA_KEY) || empresas[0]?.id || '123e4567-e89b-12d3-a456-426614174000';
  });

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [novosEditaisCount, setNovosEditaisCount] = useState<number>(0);
  const [precificacaoCount, setPrecificacaoCount] = useState<number>(0);

  useEffect(() => {
    const onLicitacoesUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail && typeof detail.novos === 'number') {
        setNovosEditaisCount(detail.novos);
      }
    };
    const onPrecificacaoUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail && typeof detail.total === 'number') {
        setPrecificacaoCount(detail.total);
      }
    };
    window.addEventListener('licitaweb:licitacoes_updated', onLicitacoesUpdated);
    window.addEventListener('licitaweb:precificacao_updated', onPrecificacaoUpdated);
    return () => {
      window.removeEventListener('licitaweb:licitacoes_updated', onLicitacoesUpdated);
      window.removeEventListener('licitaweb:precificacao_updated', onPrecificacaoUpdated);
    };
  }, []);

  const navItems = navItemsBase.map((item) => {
    if (item.id === 'radar' && novosEditaisCount > 0) {
      return { ...item, badge: `${novosEditaisCount} novos` };
    }
    if (item.id === 'precificacao' && precificacaoCount > 0) {
      return { ...item, badge: `${precificacaoCount} ${precificacaoCount === 1 ? 'edital' : 'editais'}` };
    }
    return item;
  });

  // Carrega empresas do PostgreSQL ao iniciar o ERP
  useEffect(() => {
    api
      .get('/empresas')
      .then((res) => {
        if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
          setEmpresas(res.data.data);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(res.data.data));
          } catch {}
          setAtivaId((curr) => {
            const exists = res.data.data.some((e: any) => e.id === curr);
            const nextId = exists ? curr : res.data.data[0].id;
            localStorage.setItem(ATIVA_KEY, nextId);
            return nextId;
          });
        }
      })
      .catch(() => {});
  }, []);

  // Escuta atualizações de empresas em outras páginas
  useEffect(() => {
    const handleAtualizacao = () => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setEmpresas(parsed);
            if (!parsed.some((e: any) => e.id === ativaId)) {
              setAtivaId(parsed[0].id);
              localStorage.setItem(ATIVA_KEY, parsed[0].id);
            }
          }
        }
      } catch {}
    };

    window.addEventListener('licitaweb:empresas_updated', handleAtualizacao);
    window.addEventListener('storage', handleAtualizacao);
    return () => {
      window.removeEventListener('licitaweb:empresas_updated', handleAtualizacao);
      window.removeEventListener('storage', handleAtualizacao);
    };
  }, [ativaId]);

  const empresaAtiva = empresas.find((e) => e.id === ativaId) || empresas[0] || {
    id: '123e4567-e89b-12d3-a456-426614174000',
    razao_social: 'Mega Tech Engenharia & Suprimentos LTDA',
    cnpj: '12.345.678/0001-90',
  };

  const selecionarEmpresa = (id: string) => {
    setAtivaId(id);
    localStorage.setItem(ATIVA_KEY, id);
    setIsDropdownOpen(false);
    window.dispatchEvent(new Event('licitaweb:empresa_ativa_changed'));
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

        {/* Seletor Multi-Empresa Interativo */}
        <div className="p-4 border-b border-slate-800/80 bg-slate-900/60 relative">
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider block">
              Empresa Licitante Ativa
            </label>
            <span className="text-[10px] text-blue-400 font-medium">
              {empresas.length} {empresas.length === 1 ? 'cadastrada' : 'cadastradas'}
            </span>
          </div>

          <button
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="w-full text-left bg-slate-800/90 hover:bg-slate-800 border border-slate-700/80 rounded-lg p-2.5 transition flex items-center justify-between group focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <div className="truncate pr-2">
              <p className="text-xs font-semibold text-white truncate">{empresaAtiva.razao_social || empresaAtiva.nome}</p>
              <p className="text-[11px] text-slate-400 font-mono tabular-nums">{empresaAtiva.cnpj}</p>
            </div>
            <ChevronDown className={`w-4 h-4 text-slate-400 group-hover:text-white transition flex-shrink-0 ${isDropdownOpen ? 'rotate-180 text-white' : ''}`} />
          </button>

          {/* Dropdown de Seleção de Empresa */}
          {isDropdownOpen && (
            <div className="absolute left-4 right-4 top-[84px] z-50 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl py-1.5 overflow-hidden animate-in fade-in duration-150">
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-700/50">
                {empresas.map((emp) => {
                  const isSel = emp.id === ativaId;
                  return (
                    <button
                      key={emp.id}
                      onClick={() => selecionarEmpresa(emp.id)}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition ${
                        isSel ? 'bg-blue-600/20 text-blue-300 font-semibold' : 'text-slate-300 hover:bg-slate-700/60'
                      }`}
                    >
                      <div className="truncate pr-2">
                        <p className="truncate text-white text-xs">{emp.razao_social || emp.nome}</p>
                        <p className="text-[10px] text-slate-400 font-mono">{emp.cnpj}</p>
                      </div>
                      {isSel && <Check className="w-4 h-4 text-blue-400 flex-shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="p-2 border-t border-slate-700 bg-slate-850">
                <button
                  onClick={() => {
                    setIsDropdownOpen(false);
                    onTabChange('empresas');
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 bg-blue-600/30 hover:bg-blue-600 text-blue-300 hover:text-white rounded-lg text-[11px] font-medium transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Cadastrar / Gerenciar Empresas
                </button>
              </div>
            </div>
          )}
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
