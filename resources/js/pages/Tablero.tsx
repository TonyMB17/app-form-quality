import { ChartColumn, ListChecks, HeartHandshake, Target, Users, ChevronDown, Map, RotateCcw } from 'lucide-react';
import ResultsDownload from '../components/ResultsDownload';
import QuestionCode from '../components/QuestionCode';
import SearchableFilter from '../components/SearchableFilter';
import RespondentStats, { GoalProgress, type RespondentData } from '../components/RespondentStats';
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
const resultados = ['periodos', 'periodo_seleccionado', 'filtros', 'digitadores', 'catalogo', 'resumen', 'dimensiones', 'items', 'buen_trato', 'encuestas', 'actualizado', 'comparacion', 'datos_generales'];
type Filtros = { periodo: string; microred?: string; eess?: string | number; digitador?: string | number };
type Props = {
    datos_generales: RespondentData;
    comparacion: ComparisonRow[];
    filtros: Filtros;
    periodos: { id: number; nombre: string; oficial: boolean }[];
    periodo_seleccionado: string | null;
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
const tabs = [
    { key: 'general', label: 'Reportes', icon: ChartColumn },
    { key: 'variables', label: 'Variables de control', icon: Users },
    { key: 'matriz', label: 'Matriz de mejora', icon: ListChecks },
    { key: 'buen_trato', label: 'Buen trato', icon: HeartHandshake },
    { key: 'metas', label: 'Avance de metas', icon: Target },
] as const;
type Tab = typeof tabs[number]['key'];

export default function Tablero(p: Props) {
    const [tab, setTab] = useState<Tab>('general');
    const [territory, setTerritory] = useState<'microredes' | 'establecimientos'>('microredes');
    const [expanded, setExpanded] = useState(false);
    const active = p.filtros.periodo !== 'todos' || Boolean(p.filtros.microred || p.filtros.eess || p.filtros.digitador);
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
        applyFilters(next);
    }
    function applyFilters(next: Filtros) {
        router.get('/tablero', Object.fromEntries(Object.entries(next).filter(([, v]) => v !== '' && v != null)), {
            preserveState: true, preserveScroll: true, replace: true,
            only: resultados,
            onSuccess: () => setFallo(false), onError: () => setFallo(true),
        });
    }
    return <><AppHeader active="resultados" admin={!p.es_digitador} /><main className={`workspace dashboard ${!p.es_digitador ? 'admin-view' : ''}`}><Head title="Tablero de encuestas" />

        <AdminPageHeader context="Seguimiento de la atención" title="Resultados"
            description={p.periodo_seleccionado ?? 'Todos los periodos'}
            actions={!p.es_digitador && <ResultsDownload filters={p.filtros} section={tab} disabled={cargando}
                territory={tab === 'general' && expanded ? territory : undefined} />}
            support={<details className="dashboard-methodology"><summary>Cómo se calculan los resultados</summary>
                <p>Se considera satisfacción cuando la percepción iguala o supera la expectativa. Solo cuentan los pares con dos valores del 1 al 7.</p>
            </details>} />
        <section className="auth-card filters global-filters" aria-label="Filtros del tablero">
            <SearchableFilter id="periodo" label="Periodo" value={p.filtros.periodo === 'todos' ? '' : p.filtros.periodo}
                options={p.periodos.map(o => ({ value: String(o.id), label: o.nombre + (o.oficial ? ' · Oficial' : '') }))}
                allLabel="Todos los periodos" disabled={cargando} onChange={value => filtrar('periodo', value || 'todos')} />
            <SearchableFilter id="microred" label="Microred" value={p.filtros.microred ?? ''} allLabel="Todas las autorizadas" options={[...new Set(p.catalogo.map(o => o.microred))].filter(Boolean).map(m => ({ value: m, label: m }))} disabled={cargando} onChange={value => filtrar('microred', value)} />
            <SearchableFilter id="eess" label="Establecimiento" value={String(p.filtros.eess ?? '')} allLabel="Todos los autorizados" options={p.catalogo.filter(o => !p.filtros.microred || o.microred === p.filtros.microred).map(o => ({ value: String(o.id), label: `${o.codigo_renipress} · ${o.nombre}` }))} disabled={cargando} onChange={value => filtrar('eess', value)} />
            <SearchableFilter id="digitador" label="Digitador" value={String(p.filtros.digitador ?? '')} allLabel="Todos los digitadores" options={p.digitadores.map(d => ({ value: String(d.id), label: `${d.nombre} · ${d.establecimiento}` }))} disabled={cargando} onChange={value => filtrar('digitador', value)} />
            <div className="global-filter-footer">
                <p className="filter-search-hint" role="status">{cargando ? 'Actualizando resultados…' : 'Los filtros se aplican a las cinco pestañas y al archivo Excel.'}</p>
                <button type="button" className={`dashboard-clear-filter ${active ? 'is-active' : ''}`}
                    onClick={() => applyFilters({ periodo: 'todos' })} disabled={cargando || !active}>
                    <RotateCcw size={15} aria-hidden="true" /> Limpiar filtros
                </button>
            </div>
        </section>
        <div className="actions refresh-toolbar"><label><input type="checkbox" checked={automatico} onChange={e => setAutomatico(e.target.checked)} /> Actualizar cada 30 segundos</label><button disabled={cargando} onClick={actualizar}>{cargando ? 'Actualizando…' : 'Actualizar ahora'}</button><span className="refresh-status" role="status">Última actualización: {p.actualizado} · Lima</span></div>
        {fallo && <p role="alert">No se pudo actualizar. Se conservan los últimos datos recibidos.</p>}
        <div className="results-tabs dashboard-sections" role="tablist" aria-label="Estadísticas">
            {tabs.map(({ key, label, icon: Icon }, index) => <button type="button" key={key}
                id={`tab-${key}`} role="tab" aria-selected={tab === key} aria-controls={`panel-${key}`}
                tabIndex={tab === key ? 0 : -1} onClick={() => setTab(key)} onKeyDown={event => {
                    const keys: Record<string, number> = {
                        ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length,
                        Home: 0, End: tabs.length - 1,
                    };
                    const target = tabs[keys[event.key]];
                    if (!target) return;
                    event.preventDefault();
                    setTab(target.key);
                    document.getElementById('tab-' + target.key)?.focus();
                }}>
                <Icon size={17} aria-hidden="true" />{label}
            </button>)}
        </div>
        {tabs.map(({ key }) => <div key={key} role="tabpanel" id={`panel-${key}`} aria-labelledby={`tab-${key}`}
            hidden={tab !== key} tabIndex={0}>
            {tab === key && key === 'variables' && <RespondentStats data={p.datos_generales} total={p.resumen.encuestas} />}
            {tab === key && key === 'metas' && <GoalProgress data={p.datos_generales} />}
            {tab === key && (key === 'matriz' || key === 'buen_trato') &&
                <QuestionGroups data={p} goodCare={key === 'buen_trato'} />}
            {tab === key && key === 'general' && <>
        <ResultsOverview resumen={p.resumen} dimensiones={p.dimensiones} />
        <section><h2>Resultados por pregunta</h2><p>Los conteos de No aplica, Sin respuesta e incompletos pueden coincidir en un mismo par; no deben sumarse entre sí. Pulsa una pregunta para consultar sus enunciados.</p><div className="table-wrap"><table><thead><tr><th>Pregunta</th><th>Válidos</th><th>Satisfechos</th><th>Insatisfechos</th><th>Satisfacción</th><th>Semáforo de insatisfacción</th><th>No aplica</th><th>Sin respuesta</th><th>Incompletos</th></tr></thead><tbody>{p.items.map(i => <tr key={i.numero}><th><QuestionCode question={i} /></th><td>{i.validos}</td><td>{i.satisfechos}</td><td>{i.validos - i.satisfechos}</td><td>{porcentaje(i)}</td><td><StatusBadge totals={i} /></td><td>{i.no_aplica}</td><td>{i.sin_respuesta}</td><td>{i.incompletos}</td></tr>)}</tbody></table></div></section>
        <details className="territory-disclosure" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
            <summary><Map size={18} aria-hidden="true" /> Comparación territorial <ChevronDown size={18} aria-hidden="true" /></summary>
            {expanded && <>
                <div className="comparison-view-switch" role="group" aria-label="Agrupar por">
                    <button type="button" aria-pressed={territory === 'microredes'} onClick={() => setTerritory('microredes')}>Microredes</button>
                    <button type="button" aria-pressed={territory === 'establecimientos'} onClick={() => setTerritory('establecimientos')}>Establecimientos</button>
                </div>
                <ResultsComparison rows={p.comparacion} mode={territory} questions={p.items} />
            </>}
        </details>
        <section><h2>Encuestas del resultado ({p.encuestas.total})</h2><div className="table-wrap"><table><thead><tr><th>Número</th><th>EESS</th><th>Fecha</th><th>Detalle</th></tr></thead><tbody>{p.encuestas.data.map(e => <tr key={e.id}><td>{e.numero}</td><td>{e.establecimiento}</td><td>{e.fecha.split('-').reverse().join('/')}</td><td><Link href={`/encuestas/${e.id}`}>Ver encuesta {e.numero}</Link></td></tr>)}</tbody></table></div><Pagination currentPage={p.encuestas.current_page} lastPage={p.encuestas.last_page} previous={p.encuestas.prev_page_url} next={p.encuestas.next_page_url} /></section>
        </>}
        </div>)}
    </main></>;
}

function QuestionGroups({ data, goodCare }: { data: Props; goodCare: boolean }) {
    const groups = goodCare ? [{ ...data.buen_trato, nombre: 'Buen trato' }] : data.dimensiones;
    return <section className="question-groups">
        <div className="results-heading"><div>
            <h2>{goodCare ? 'Buen trato' : 'Matriz de mejora'}</h2>
            <p>{goodCare ? 'Resultado conjunto de seis preguntas de las cinco dimensiones.' :
                'Insatisfacción por dimensión y pregunta. Menos del 40 % es aceptable, del 40 al 60 % está en proceso y más del 60 % requiere mejora.'}</p>
        </div></div>
        {groups.map(group => <article key={group.nombre}>
            <header><h3>{goodCare ? 'Satisfacción general' : group.nombre}</h3>
                <strong>{goodCare ? porcentaje(group) : dissatisfaction(group)}</strong>
                <span>{group.validos} pares válidos</span>
                <StatusBadge totals={group} />
            </header>
            {data.items.filter(item => group.preguntas.includes(item.numero)).map(item =>
                <div className="question-group-row" key={item.numero}>
                    <QuestionCode question={item} />
                    <div>{goodCare && <small>{item.dimension}</small>}{item.percepcion}</div>
                    <strong>{goodCare ? porcentaje(item) : dissatisfaction(item)}</strong>
                    <StatusBadge totals={item} />
                </div>)}
        </article>)}
        {goodCare && <p className="chart-footnote">Los porcentajes muestran satisfacción. El semáforo clasifica la insatisfacción.</p>}
    </section>;
}

function dissatisfaction(item: Totales) {
    return item.insatisfaccion === null ? '—' : (item.insatisfaccion * 100).toFixed(1) + ' %';
}
