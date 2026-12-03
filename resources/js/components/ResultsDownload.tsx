import { Download, ChevronDown } from 'lucide-react';
import { useState } from 'react';

type Filters = { microred?: string; eess?: string | number; digitador?: string | number };
export default function ResultsDownload({ filters, section, disabled }: { filters: Filters; section: string; disabled: boolean }) {
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    async function download(scope: string) {
        setBusy(true);
        setMessage('Preparando el archivo Excel…');
        try {
            const params = new URLSearchParams({ seccion: scope });
            Object.entries(filters).forEach(([key, value]) => { if (value != null && value !== '') params.set(key, String(value)); });
            const response = await fetch('/tablero/excel?' + params, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
            if (!response.ok || !response.headers.get('content-type')?.includes('spreadsheetml')) throw new Error('download');
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'resultados-' + scope + '.xlsx';
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
            setMessage('Archivo preparado. Revisa tus descargas.');
        } catch {
            setMessage('No se pudo descargar. Verifica tu sesión y vuelve a intentarlo.');
        } finally {
            setBusy(false);
        }
    }
    return <div className="results-download">
        <details><summary><Download size={17} aria-hidden="true" /> Descargar Excel <ChevronDown size={16} aria-hidden="true" /></summary>
            <div className="results-download-options">
                <button type="button" disabled={busy || disabled} onClick={() => download('completo')}>Reporte completo</button>
                <button type="button" disabled={busy || disabled} onClick={() => download(section)}>Sección actual</button>
                <small>Se aplicarán los filtros seleccionados.</small>
            </div>
        </details>
        <span role="status">{message}</span>
    </div>;
}
