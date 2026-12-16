import { Building2, ChevronDown, ClipboardCheck, ThumbsDown, ThumbsUp } from 'lucide-react';
import QuestionCode, { type Question } from './QuestionCode';

type Totals = { validos: number; satisfechos: number };
export type Totales = Totals & {
    insatisfechos: number;
    satisfaccion: number | null;
    insatisfaccion: number | null;
    estado: typeof resultLabels[keyof typeof resultLabels];
};
export type Grupo = Totales & { preguntas: number[]; excluidos: number };
type ReportItem = Totales & Question & {
    dimension: string;
    sin_respuesta: number;
    no_aplica: number;
    incompletos: number;
};
export type ReportData = {
    resumen: Totales & { encuestas: number; establecimientos: number; excluidos: number };
    dimensiones: (Grupo & { nombre: string })[];
    items: ReportItem[];
};

export const resultLabels = {
    danger: 'Por mejorar',
    warning: 'En proceso',
    success: 'Aceptable',
    neutral: 'Sin datos válidos',
} as const;

export function resultStatus(t: Totals) {
    const scaled = 100 * (t.validos - t.satisfechos);
    const tone: keyof typeof resultLabels = !t.validos ? 'neutral'
        : scaled > 60 * t.validos ? 'danger' : scaled >= 40 * t.validos ? 'warning' : 'success';
    return { tone, label: resultLabels[tone] };
}

export function StatusBadge({ totals }: { totals: Totals }) {
    const status = resultStatus(totals);
    return <span className={`result-badge ${status.tone}`}><span aria-hidden="true">●</span> {status.label}</span>;
}

const percent = (rate: number | null) => rate === null ? '—' : `${(rate * 100).toFixed(1)} %`;
const count = new Intl.NumberFormat('es-PE').format;
const pairs = (n: number) => n === 1 ? '1 par' : `${count(n)} pares`;

export function SatisfactionBar({ totals: t }: { totals: Totales }) {
    if (t.satisfaccion === null) return <span className="report-empty-bar">Sin pares válidos</span>;

    const positive = percent(t.satisfaccion);
    const negative = percent(t.insatisfaccion);
    return <span className="report-chart" role="img"
        aria-label={`Satisfacción ${positive} (${pairs(t.satisfechos)}). Insatisfacción ${negative} (${pairs(t.insatisfechos)}).`}>
        <span className="report-positive">{positive} <small>({count(t.satisfechos)})</small></span>
        <span className="report-negative">{negative} <small>({count(t.insatisfechos)})</small></span>
        <span className="report-track"><span style={{ width: `${100 * t.satisfaccion}%` }} /></span>
    </span>;
}

export function SatisfactionLegend() {
    return <div className="report-legend">
        <span className="report-positive">Satisfacción</span>
        <span className="report-negative">Insatisfacción</span>
    </div>;
}

export function StatusKey() {
    return <div className="report-key">
        <strong>Semáforo de insatisfacción</strong>
        <span className="success">Aceptable · menos del 40 %</span>
        <span className="warning">En proceso · 40 a 60 %</span>
        <span className="danger">Por mejorar · más del 60 %</span>
    </div>;
}

function QuestionResult({ item }: { item: ReportItem }) {
    return <li className="report-question">
        <div className="report-prompt">
            <QuestionCode question={item} />
            <span>{item.percepcion ?? item.expectativa}</span>
        </div>
        <SatisfactionBar totals={item} />
        <StatusBadge totals={item} />
        <div className="report-counts">
            <strong>Válidos {count(item.validos)}</strong>
            <span>No aplica {count(item.no_aplica)}</span>
            <span>Sin respuesta {count(item.sin_respuesta)}</span>
            <span>Incompletos {count(item.incompletos)}</span>
        </div>
    </li>;
}

export default function ResultsOverview({ resumen: r, dimensiones, items }: ReportData) {
    return <div className="report-overview">
        <section aria-label="Resultados generales" className="report-kpis">
            <article>
                <span><ClipboardCheck aria-hidden="true" /> Encuestas realizadas</span>
                <strong>{count(r.encuestas)}</strong>
            </article>
            <article>
                <span><Building2 aria-hidden="true" /> Establecimientos participantes</span>
                <strong>{count(r.establecimientos)}</strong>
            </article>
            <article className="report-positive">
                <span><ThumbsUp aria-hidden="true" /> Satisfacción</span>
                <strong>{percent(r.satisfaccion)}</strong>
            </article>
            <article className="report-negative">
                <span><ThumbsDown aria-hidden="true" /> Insatisfacción</span>
                <strong>{percent(r.insatisfaccion)}</strong>
            </article>
        </section>
        <section className="report-dimensions" aria-labelledby="dimensions-title">
            <div className="report-heading">
                <div>
                    <h2 id="dimensions-title">Resultados por dimensión</h2>
                    <p>Despliega una dimensión para ver sus preguntas. Las cifras entre paréntesis indican la cantidad de pares.</p>
                </div>
                <SatisfactionLegend />
            </div>
            {r.validos ? <div className="report-base">
                <strong>{count(r.validos)} pares válidos</strong>
                <span>{count(r.satisfechos)} satisfechos</span>
                <span>{count(r.insatisfechos)} insatisfechos</span>
                <span>{count(r.excluidos)} excluidos</span>
            </div> : <p className="report-base" role="status">{r.encuestas
                ? 'No hay pares válidos para calcular los porcentajes.'
                : 'No hay encuestas con los filtros seleccionados.'}</p>}
            {dimensiones.map(d => <details className="report-dimension" key={d.nombre}>
                <summary>
                    <span className="report-label">
                        <strong>{d.nombre}</strong>
                        <small>{d.preguntas.length} preguntas · {count(d.validos)} pares válidos</small>
                    </span>
                    <SatisfactionBar totals={d} />
                    <StatusBadge totals={d} />
                    <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <div className="report-breakdown">
                    <div className="report-subtotal">
                        <strong>{d.nombre} · Detalle por pregunta</strong>
                        <span>{count(d.validos)} pares válidos · {count(d.excluidos)} excluidos</span>
                    </div>
                    <ul>
                        {items.filter(item => d.preguntas.includes(item.numero)).map(item =>
                            <QuestionResult key={item.numero} item={item} />)}
                    </ul>
                    <p>Selecciona el código para leer la expectativa y la percepción. Un par excluido puede figurar en varias categorías, por lo que sus conteos no se suman.</p>
                </div>
            </details>)}
            <StatusKey />
        </section>
    </div>;
}
