import { CircleAlert, CircleCheck, CircleDashed, CircleMinus } from 'lucide-react';
import { useState } from 'react';
import QuestionCode from './QuestionCode';
import { resultLabels, resultStatus, StatusBadge, type ReportData, type Totales } from './ResultsOverview';

const levels = [
    { tone: 'danger', range: 'Más del 60 %', icon: CircleAlert },
    { tone: 'warning', range: 'Del 40 al 60 %', icon: CircleDashed },
    { tone: 'success', range: 'Menos del 40 %', icon: CircleCheck },
    { tone: 'neutral', range: 'Sin pares válidos', icon: CircleMinus },
] as const;
type Tone = keyof typeof resultLabels;
const count = new Intl.NumberFormat('es-PE').format;
const percent = (rate: number | null) => rate === null ? '—' : `${(rate * 100).toFixed(1)} %`;

function MatrixMetrics({ totals: t }: { totals: Totales }) {
    return <>
        <div className="matrix-metric">
            <span>Satisfacción</span>
            <div><strong>{percent(t.satisfaccion)}</strong>
                {t.validos > 0 && <small>{count(t.satisfechos)} de {count(t.validos)}</small>}
            </div>
        </div>
        <div className="matrix-metric matrix-score">
            <span>Insatisfacción</span>
            <div><strong>{percent(t.insatisfaccion)}</strong>
                {t.validos > 0 && <small>{count(t.insatisfechos)} de {count(t.validos)}</small>}
            </div>
            {t.insatisfaccion !== null && <div className="matrix-track" aria-hidden="true">
                <span style={{ width: `${100 * t.insatisfaccion}%` }} />
            </div>}
        </div>
        <StatusBadge totals={t} />
    </>;
}

export default function ImprovementMatrix({ resumen, dimensiones, items }: ReportData) {
    const [selected, setSelected] = useState<Tone | null>(null);
    const questions = items.map(item => ({ item, tone: resultStatus(item).tone }));
    const visible = selected ? questions.filter(q => q.tone === selected) : questions;

    return <section className="improvement-matrix" aria-labelledby="matrix-title">
        <div className="matrix-intro">
            <div>
                <h2 id="matrix-title">Matriz de mejora</h2>
                <p>El semáforo usa el porcentaje de insatisfacción antes de redondear.</p>
            </div>
            {resumen.encuestas > 0 && <div className={`matrix-overall ${resultStatus(resumen).tone}`}>
                <span>Insatisfacción general</span>
                <strong>{percent(resumen.insatisfaccion)}</strong>
                <StatusBadge totals={resumen} />
            </div>}
        </div>
        {!resumen.encuestas ? <p className="matrix-empty" role="status">No hay encuestas con los filtros seleccionados.</p> : <>
            <div className="matrix-filters" role="group" aria-label="Filtrar preguntas por estado">
                {levels.map(({ tone, range, icon: Icon }) => {
                    const total = questions.filter(q => q.tone === tone).length;
                    return <button type="button" key={tone} className={tone} aria-pressed={selected === tone}
                        disabled={!total && selected !== tone} onClick={() => setSelected(selected === tone ? null : tone)}>
                        <Icon size={18} aria-hidden="true" />
                        <span>{resultLabels[tone]}</span>
                        <strong>{total}</strong>
                        <small>{range}</small>
                    </button>;
                })}
            </div>
            <div className="matrix-scope">
                <span role="status">{selected
                    ? visible.length
                        ? `${visible.length} de ${items.length} preguntas · ${resultLabels[selected]}. Los totales y el Excel incluyen todos los estados.`
                        : `Ninguna pregunta está en «${resultLabels[selected]}» con los filtros actuales.`
                    : `${items.length} preguntas en ${dimensiones.length} dimensiones. Selecciona un estado para filtrar las preguntas.`}</span>
                {selected && <button type="button" onClick={() => setSelected(null)}>Ver todas</button>}
            </div>
            {dimensiones.map(group => {
                const rows = visible.filter(({ item }) => group.preguntas.includes(item.numero));
                if (!rows.length) return null;
                return <article className="matrix-group" aria-label={group.nombre} key={group.nombre}>
                    <header className={`matrix-line ${resultStatus(group).tone}`}>
                        <div>
                            <h3>{group.nombre}</h3>
                            <small>{group.preguntas.length} preguntas · {count(group.validos)} pares válidos</small>
                        </div>
                        <MatrixMetrics totals={group} />
                    </header>
                    <ul>
                        {rows.map(({ item, tone }) => <li className={`matrix-line ${tone}`} key={item.numero}>
                            <QuestionCode question={item} />
                            <span className="matrix-text">{item.percepcion ?? item.expectativa}</span>
                            <MatrixMetrics totals={item} />
                        </li>)}
                    </ul>
                </article>;
            })}
        </>}
    </section>;
}
