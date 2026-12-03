import React from 'react';
import { createRoot } from 'react-dom/client';
import ResultsDownload from '../../resources/js/components/ResultsDownload';
import Notifications from '../../resources/js/components/Notifications';
import '../../resources/css/app.css';

createRoot(document.getElementById('root')!).render(<>
    <main className="workspace dashboard admin-view">
        <h1>Resultados</h1>
        <ResultsDownload filters={{ microred: 'CURAHUASI', digitador: 67 }} section="usuarios" disabled={false} />
        <button type="button">Control externo</button>
    </main>
    <Notifications />
</>);
