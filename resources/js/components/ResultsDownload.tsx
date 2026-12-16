import { Download, ChevronDown, LoaderCircle } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';

type Filters = { periodo?: string; microred?: string; eess?: string | number; digitador?: string | number };
export default function ResultsDownload({ filters, section, disabled, territory }: {
    filters: Filters; section: string; disabled: boolean; territory?: 'microredes' | 'establecimientos';
}) {
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState(false);
    const locked = useRef(false);
    const root = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const menu = useRef<HTMLDivElement>(null);
    const menuId = useId();
    useEffect(() => {
        if (!open) return;
        const outside = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) setOpen(false);
        };
        document.addEventListener('pointerdown', outside);
        menu.current?.querySelector('button')?.focus();
        return () => document.removeEventListener('pointerdown', outside);
    }, [open]);
    useEffect(() => { if (disabled) setOpen(false); }, [disabled]);

    async function download(scope: string) {
        if (locked.current || disabled) return;
        locked.current = true;
        setOpen(false);
        trigger.current?.focus();
        setBusy(true);
        const notification = toast.loading('Preparando el archivo Excel…');
        try {
            const params = new URLSearchParams({ seccion: scope });
            Object.entries(filters).forEach(([key, value]) => { if (value != null && value !== '') params.set(key, String(value)); });
            const response = await fetch('/tablero/excel?' + params, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
            if (response.status === 429) {
                toast.warning('Espera un momento antes de volver a descargar.', { id: notification, duration: 7000 });
                return;
            }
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
            toast.success('Archivo preparado', { id: notification, description: 'Revisa tus descargas.', duration: 5000 });
        } catch {
            toast.error('No se pudo descargar el archivo', { id: notification, description: 'Verifica tu sesión y vuelve a intentarlo.', duration: Infinity });
        } finally {
            locked.current = false;
            setBusy(false);
        }
    }
    return <div className="results-download">
        <div className="results-download-control" ref={root} onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
        }} onKeyDown={event => {
            if (event.key === 'Escape' && open) {
                event.preventDefault();
                setOpen(false);
                trigger.current?.focus();
            }
        }}>
            <button type="button" className="results-download-trigger" ref={trigger}
                aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
                aria-disabled={busy || disabled} aria-busy={busy}
                onClick={() => { if (!busy && !disabled) setOpen(value => !value); }}
                onKeyDown={event => {
                    if (event.key === 'ArrowDown' && !busy && !disabled) { event.preventDefault(); setOpen(true); }
                }}>
                {busy ? <LoaderCircle className="download-spinner" size={17} aria-hidden="true" /> : <Download size={17} aria-hidden="true" />}
                <span>{busy ? 'Preparando Excel…' : 'Descargar Excel'}</span>
                <ChevronDown size={16} aria-hidden="true" />
            </button>
            {open && <div className="results-download-options" id={menuId} ref={menu} role="menu" aria-label="Descargar resultados"
                onKeyDown={event => {
                    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
                    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                    const next = event.key === 'ArrowDown' ? (index + 1) % buttons.length : event.key === 'ArrowUp' ? (index - 1 + buttons.length) % buttons.length : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : -1;
                    if (next >= 0) { event.preventDefault(); buttons[next].focus(); }
                }}>
                <button type="button" role="menuitem" onClick={() => download('completo')}>Reporte completo</button>
                <button type="button" role="menuitem" onClick={() => download(section)}>Sección actual</button>
                {territory && <button type="button" role="menuitem" onClick={() => download(territory)}>Comparación de {territory}</button>}
                <small>Se aplicarán los filtros seleccionados.</small>
            </div>}
        </div>
    </div>;
}
