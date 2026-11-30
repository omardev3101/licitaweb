import { useState } from 'react';
import { ErpLayout } from './components/layout/ErpLayout';
import { RadarPipelinePage } from './pages/RadarPipelinePage';
import { PrecificacaoPage } from './pages/PrecificacaoPage';
import { CofreDocumentalPage } from './pages/CofreDocumentalPage';
import { CatalogoPage } from './pages/CatalogoPage';
import { SalaDisputasPage } from './pages/SalaDisputasPage';
import { EmpresasPage } from './pages/EmpresasPage';

export function App() {
  const [activeTab, setActiveTab] = useState('radar');

  const renderActivePage = () => {
    switch (activeTab) {
      case 'radar':
      case 'filtros':
        return <RadarPipelinePage />;
      case 'precificacao':
        return <PrecificacaoPage />;
      case 'cofre':
        return <CofreDocumentalPage />;
      case 'catalogo':
        return <CatalogoPage />;
      case 'disputas':
        return <SalaDisputasPage />;
      case 'empresas':
        return <EmpresasPage />;
      default:
        return <RadarPipelinePage />;
    }
  };

  return (
    <ErpLayout activeTab={activeTab} onTabChange={setActiveTab}>
      <div className="max-w-7xl mx-auto">
        {renderActivePage()}
      </div>
    </ErpLayout>
  );
}

export default App;
