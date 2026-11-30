import { Building2, KeyRound, Plus, CheckCircle } from 'lucide-react';

export const EmpresasPage = () => {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-slate-900 text-white flex items-center justify-center flex-shrink-0 shadow-lg">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-display font-bold text-slate-900">
              Empresas Licitantes & Certificados Digitais A1
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Gestão de filiais, parâmetros tributários e custódia segura de certificados digitais .pfx para assinatura automatizada.
            </p>
          </div>
        </div>

        <button
          onClick={() => alert('Cadastrar nova empresa parceira ou filial.')}
          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-md transition"
        >
          <Plus className="w-4 h-4" />
          + Nova Empresa
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Empresa Matriz */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Mega Tech Engenharia & Suprimentos LTDA</h3>
              <p className="text-xs text-slate-500 font-mono">CNPJ: 12.345.678/0001-90</p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
              Matriz Ativa
            </span>
          </div>

          <div className="text-xs space-y-2 text-slate-600">
            <div className="flex justify-between">
              <span className="text-slate-400">Porte Empresarial:</span>
              <span className="font-semibold text-slate-800">DEMAIS (Média/Grande)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Regime Tributário:</span>
              <span className="font-semibold text-slate-800">Lucro Presumido</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Inscrição Estadual:</span>
              <span className="font-mono text-slate-800">114.920.881.001</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">E-mail Operacional:</span>
              <span className="font-semibold text-blue-600">licitacoes@megatech.com.br</span>
            </div>
          </div>
        </div>

        {/* Certificado Digital A1 Custodiado */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-amber-500" />
              <h3 className="text-base font-bold text-slate-900">Certificado Digital A1 (.pfx)</h3>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 flex items-center gap-1">
              <CheckCircle className="w-3.5 h-3.5" /> Válido
            </span>
          </div>

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs space-y-2">
            <div className="flex justify-between font-semibold text-slate-900">
              <span>Identificação:</span>
              <span>Certificado A1 Matriz 2026/2027</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Emissão:</span>
              <span className="font-mono">15/11/2026</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Validade:</span>
              <span className="font-mono font-bold text-emerald-700">14/11/2027 (349 dias restantes)</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Assinatura Automática:</span>
              <span className="text-emerald-600 font-semibold">Habilitada no Auditor RPA</span>
            </div>
          </div>

          <button
            onClick={() => alert('Fazer upload de novo certificado digital A1 (.pfx) com senha.')}
            className="w-full py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold transition"
          >
            Atualizar / Renovar Arquivo .pfx
          </button>
        </div>
      </div>
    </div>
  );
};
