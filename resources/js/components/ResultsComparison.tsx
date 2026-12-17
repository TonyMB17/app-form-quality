import { ChevronDown } from 'lucide-react';
import QuestionCode, { type Question } from './QuestionCode';
import { useState, useEffect } from 'react';
import { StatusBadge } from './ResultsOverview';
import { percent, resultStatus } from './resultMetrics';
type Item = { numero: number; dimension: string; validos: number; satisfechos: number };
type ComparisonRow = { id: number | string; nombre: string; codigo: string | null; microred: string; encuestas: number; items: Item[] };
type Props = {
    mode: 'microredes' | 'establecimientos';
    filters: Record<string, number | string | undefined>;
    revision: number;
    questions: Question[];
};

export default function ResultsComparison({ mode, filters, revision, questions }: Props) {
    const params = new URLSearchParams({ modo: mode });
    Object.entries(filters).forEach(([key, value]) => {
        if (value != null && value !== '') params.set(key, String(value));
    });
    const query = params.toString();
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<{ query: string; rows: ComparisonRow[] }>();
    const [failed, setFailed] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        setLoading(true);
        setFailed(false);
        fetch('/tablero/comparacion?' + query, { signal, headers: { Accept: 'application/json' }, cache: 'no-store' })
            .then(async response => {
                if (!response.ok) throw new Error();
                const data = await response.json();
                if (!Array.isArray(data.comparacion)) throw new Error();
                if (!signal.aborted) setResult({ query, rows: data.comparacion });
            })
            .catch(() => { if (!signal.aborted) setFailed(true); })
            .finally(() => { if (!signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [query, revision, attempt]);

    if (failed) return <div className="territory-message" role="alert">
        No se pudo cargar la comparación de {mode}.
        <button className="quiet-button" type="button" onClick={() => setAttempt(n => n + 1)}>Reintentar</button>
    </div>;

    return <div aria-busy={loading}>
        {result?.query === query
            ? <ComparisonRows rows={result.rows} mode={mode} questions={questions} />
            : <p className="territory-message" role="status">Cargando estadísticas de {mode}…</p>}
    </div>;
}

function ComparisonRows({ rows, mode, questions }: Pick<Props, 'mode' | 'questions'> & { rows: ComparisonRow[] }) {
    const [detail, setDetail] = useState('dimensiones');
    const [limit, setLimit] = useState(10);
    const rowIds = rows.map(row => row.id).join(',');
    useEffect(() => setLimit(10), [rowIds, mode]);
    const columns = detail === 'dimensiones' ? [...new Set(rows[0]?.items.map(i => i.dimension) ?? [])] : (rows[0]?.items.map(i => `Ítem ${i.numero}`) ?? []);
    const totals = (items: Item[]) => items.reduce((a, i) => ({ validos: a.validos + i.validos, satisfechos: a.satisfechos + i.satisfechos }), { validos: 0, satisfechos: 0 });
    const rate = (t: ReturnType<typeof totals>) => percent(t.validos ? (t.validos - t.satisfechos) / t.validos : null);
    return <section><div className="comparison-toolbar"><div className="results-heading"><div><p className="eyebrow">Comparación territorial</p><h2>Estadísticas de {mode}</h2><p>Insatisfacción por dimensión o pregunta. Los porcentajes se ponderan por pares válidos, no se promedian entre establecimientos.</p></div></div>
        <div className="comparison-view-switch" role="group" aria-label="Detalle de la comparación"><button type="button" aria-pressed={detail === 'dimensiones'} onClick={() => setDetail('dimensiones')}>Dimensiones</button><button type="button" aria-pressed={detail === 'preguntas'} onClick={() => setDetail('preguntas')}>Preguntas</button></div></div>
        <div className="comparison-meta"><p className="comparison-key">Insatisfacción: verde &lt;40 % · ámbar 40–60 % · rojo &gt;60 %. Gris: sin pares válidos. Cada tarjeta muestra insatisfechos / válidos.</p>
        <p className="comparison-count" role="status">{rows.length} {mode} · {detail === 'dimensiones' ? 'Comparación de dimensiones' : 'Comparación de preguntas'}</p></div>
        <div className="comparison-results">{rows.slice(0, limit).map(r => { const total = totals(r.items); return <article className="territory-card territory-compact" key={r.id}>
            <header className="territory-heading"><div><h3>{r.codigo && `${r.codigo} · `}{r.nombre}</h3>{mode === 'establecimientos' && <p>Microred: {r.microred}</p>}<span className="territory-count">{r.encuestas} encuestas</span></div><div className="territory-total"><span>Insatisfacción general</span><strong>{rate(total)}</strong><StatusBadge totals={total} /><small>{total.validos - total.satisfechos} / {total.validos} pares válidos</small></div></header>
            <details className="territory-details"><summary><span>Ver {detail === 'dimensiones' ? 'las 5 dimensiones' : 'las 22 preguntas'}</span><ChevronDown size={18} aria-hidden="true" /></summary><div className="territory-grid">{columns.map((c, index) => { const selected = r.items.filter(i => detail === 'dimensiones' ? i.dimension === c : i.numero === index + 1); const t = totals(selected); const status = resultStatus(t); return <div key={c} className={`comparison-cell ${status.tone}`}><h4>{detail === 'preguntas' ? <QuestionCode question={questions.find(q => q.numero === index + 1)} /> : c}</h4><strong>{rate(t)}</strong><small>Insatisfacción · {status.label}</small><div className="comparison-meter" aria-hidden="true"><span style={{width: `${t.validos ? 100 * (t.validos - t.satisfechos) / t.validos : 0}%`}} /></div><small>{t.validos - t.satisfechos} insatisfechos / {t.validos} pares válidos</small></div>; })}</div></details>
        </article>; })}</div>
        {rows.length > limit && <div className="comparison-more"><p>Mostrando {Math.min(limit, rows.length)} de {rows.length} {mode}</p><button type="button" className="quiet-button" onClick={() => setLimit(n => n + 10)}>Mostrar 10 más</button></div>}
        {!rows.length && <p className="notice">No hay {mode} que coincidan con los filtros superiores.</p>}
        <p className="chart-footnote">Solo se muestran establecimientos autorizados. Las unidades sin encuestas permanecen visibles con estado neutral.</p>
    </section>;
}
