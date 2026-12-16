import ResultsDownload from '../components/ResultsDownload';
import QuestionCode from '../components/QuestionCode';
import SearchableFilter from '../components/SearchableFilter';
import RespondentStats, { type RespondentData } from '../components/RespondentStats';
import ResultsComparison, { type ComparisonRow } from '../components/ResultsComparison';
import ResultsOverview, { StatusBadge } from '../components/ResultsOverview';
import { AdminPageHeader, AppHeader, Pagination } from '../components/Interface';
import { Head, Link, router } from '@inertiajs/react';
import { useEffect, useState } from 'react';
type Totales = {
    validos: number; satisfechos: number; insatisfechos: number;
    satisfaccion: number | null; insatisfaccion: number | null;
    estado: 'Sin datos válidos' | 'Por mejorar' | 'En proceso' | 'Aceptable';
};
type Grupo = Totales & { preguntas: number[]; excluidos: number };
const resultados = ['resumen', 'dimensiones', 'items', 'buen_trato', 'encuestas', 'actualizado', 'comparacion', 'datos_generales'];
type Filtros = { microred?: string; eess?: string | number; digitador?: string | number };
type Props = {
    datos_generales: RespondentData;
    comparacion: ComparisonRow[];
    filtros: Filtros;
    catalogo: { id: number; nombre: string; codigo_renipress: string; microred: string }[];
    digitadores: { id: number; nombre: string; establecimiento: string }[];
    resumen: Totales & { encuestas: number; establecimientos: number; excluidos: number };
    dimensiones: (Grupo & { nombre: string })[];
    buen_trato: Grupo;
    items: (Totales & { numero: number; dimension: string; expectativa: string | null; percepcion: string | null; sin_respuesta: number; no_aplica: number; incompletos: number })[];
    encuestas: { data: { id: number; numero: number; fecha: string; establecimiento: string }[]; total: number; current_page: number; last_page: number; next_page_url: string | null; prev_page_url: string | null };
    actualizado: string; es_digitador: boolean;
};
function porcentaje(t: Totales) { return t.satisfaccion === null ? 'Sin pares válidos' : `${(100 * t.satisfaccion).toFixed(1)} %`; }
export default function Tablero(p: Props) {
    const [tab, setTab] = useState<'general' | 'microredes' | 'establecimientos' | 'usuarios'>('general');
    const tabs = ['general', 'microredes', 'establecimientos', 'usuarios'] as const;
    const [automatico, setAutomatico] = useState(true);
    const [cargando, setCargando] = useState(false);
    const [fallo, setFallo] = useState(false);
    useEffect(() => {
        const start = router.on('start', () => setCargando(true));
        const finish = router.on('finish', () => setCargando(false));
        return () => { start(); finish(); };
    }, []);
    function actualizar() {
        router.reload({ only: resultados, onSuccess: () => setFallo(false), onError: () => setFallo(true) });
    }
    useEffect(() => {
        if (!automatico || cargando) return;
        const timer = setInterval(() => { if (!document.hidden) actualizar(); }, 30000);
        return () => clearInterval(timer);
    }, [automatico, cargando]);
    function filtrar(key: keyof Filtros, value: string) {
        const next: Filtros = { ...p.filtros, [key]: value };
        if (key === 'microred') next.eess = '';
        if (key === 'microred' || key === 'eess') next.digitador = '';
        router.get('/tablero', Object.fromEntries(Object.entries(next).filter(([, v]) => v !== '' && v != null)), {
            preserveState: true, preserveScroll: true, replace: true,
            only: ['filtros', 'digitadores', ...resultados],
            onSuccess: () => setFallo(false), onError: () => setFallo(true),
        });
    }
    return <><AppHeader active="resultados" admin={!p.es_digitador} /><main className={`workspace dashboard ${!p.es_digitador ? 'admin-view' : ''}`}><Head title="Tablero de encuestas" />

        <AdminPageHeader context="Seguimiento de la atención" title="Resultados" description="Encuestas del ámbito autorizado." support={<details className="dashboard-methodology"><summary>Datos de prueba y metodología</summary><p>Incluye encuestas ficticias. Criterio provisional: satisfecho si P−E ≥ 0; No aplica, Sin respuesta y vacíos se excluyen. Los porcentajes se calculan sobre pares válidos.</p></details>} />
        <section className="auth-card filters" aria-label="Filtros del tablero">
            <SearchableFilter id="microred" label="Microred" value={p.filtros.microred ?? ''} allLabel="Todas las autorizadas" options={[...new Set(p.catalogo.map(o => o.microred))].filter(Boolean).map(m => ({ value: m, label: m }))} disabled={cargando} onChange={value => filtrar('microred', value)} />
            <SearchableFilter id="eess" label="Establecimiento" value={String(p.filtros.eess ?? '')} allLabel="Todos los autorizados" options={p.catalogo.filter(o => !p.filtros.microred || o.microred === p.filtros.microred).map(o => ({ value: String(o.id), label: `${o.codigo_renipress} · ${o.nombre}` }))} disabled={cargando} onChange={value => filtrar('eess', value)} />
            <SearchableFilter id="digitador" label="Digitador" value={String(p.filtros.digitador ?? '')} allLabel="Todos los digitadores" options={p.digitadores.map(d => ({ value: String(d.id), label: `${d.nombre} · ${d.establecimiento}` }))} disabled={cargando} onChange={value => filtrar('digitador', value)} />
            <button className={`dashboard-clear-filter ${p.filtros.microred || p.filtros.eess || p.filtros.digitador ? 'is-active' : ''}`} onClick={() => router.get('/tablero', {}, { preserveState: true, preserveScroll: true, replace: true })} disabled={cargando || (!p.filtros.microred && !p.filtros.eess && !p.filtros.digitador)}>Limpiar filtros</button>
            <p className="filter-search-hint" role="status">{cargando ? 'Actualizando resultados…' : 'Escribe para buscar y selecciona una coincidencia. Los resultados se actualizan automáticamente.'}</p>
        </section>
        {!p.es_digitador && <ResultsDownload filters={p.filtros} section={tab} disabled={cargando} />}
        <div className="actions refresh-toolbar"><label><input type="checkbox" checked={automatico} onChange={e => setAutomatico(e.target.checked)} /> Actualizar cada 30 segundos</label><button disabled={cargando} onClick={actualizar}>{cargando ? 'Actualizando…' : 'Actualizar ahora'}</button><span className="refresh-status" role="status">Última actualización: {p.actualizado} · Lima</span></div>
        {fallo && <p role="alert">No se pudo actualizar. Se conservan los últimos datos recibidos.</p>}
        <div className="results-tabs" role="tablist" aria-label="Estadísticas">{tabs.map((t, index) => <button key={t} id={`tab-${t}`} role="tab" aria-selected={tab === t} aria-controls={`panel-${t}`} tabIndex={tab === t ? 0 : -1} onClick={() => setTab(t)} onKeyDown={e => { const next = e.key === 'ArrowRight' ? (index + 1) % tabs.length : e.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1; if (next >= 0) { e.preventDefault(); setTab(tabs[next]); document.getElementById(`tab-${tabs[next]}`)?.focus(); } }}>{t === 'general' ? 'General' : t === 'microredes' ? 'Microredes' : t === 'establecimientos' ? 'Establecimientos' : 'Datos generales'}</button>)}</div>
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} tabIndex={0}>
        {tab === 'usuarios' ? <RespondentStats data={p.datos_generales} total={p.resumen.encuestas} /> : tab !== 'general' ? <ResultsComparison key={tab} rows={p.comparacion} mode={tab} questions={p.items} /> : <>
        <ResultsOverview resumen={p.resumen} dimensiones={p.dimensiones} />
        <section><h2>Resultados por pregunta</h2><p>Los conteos de No aplica, Sin respuesta e incompletos pueden coincidir en un mismo par; no deben sumarse entre sí. Pulsa una pregunta para consultar sus enunciados.</p><div className="table-wrap"><table><thead><tr><th>Pregunta</th><th>Válidos</th><th>Satisfechos</th><th>Insatisfechos</th><th>Satisfacción</th><th>Semáforo de insatisfacción</th><th>No aplica</th><th>Sin respuesta</th><th>Incompletos</th></tr></thead><tbody>{p.items.map(i => <tr key={i.numero}><th><QuestionCode question={i} /></th><td>{i.validos}</td><td>{i.satisfechos}</td><td>{i.validos - i.satisfechos}</td><td>{porcentaje(i)}</td><td><StatusBadge totals={i} /></td><td>{i.no_aplica}</td><td>{i.sin_respuesta}</td><td>{i.incompletos}</td></tr>)}</tbody></table></div></section>
        <section><h2>Encuestas del resultado ({p.encuestas.total})</h2><div className="table-wrap"><table><thead><tr><th>Número</th><th>EESS</th><th>Fecha</th><th>Detalle</th></tr></thead><tbody>{p.encuestas.data.map(e => <tr key={e.id}><td>{e.numero}</td><td>{e.establecimiento}</td><td>{e.fecha.split('-').reverse().join('/')}</td><td><Link href={`/encuestas/${e.id}`}>Ver encuesta {e.numero}</Link></td></tr>)}</tbody></table></div><Pagination currentPage={p.encuestas.current_page} lastPage={p.encuestas.last_page} previous={p.encuestas.prev_page_url} next={p.encuestas.next_page_url} /></section>
        </>}
        </div>
    </main></>;
}
