import { useState } from 'react';
import QuestionCode from './QuestionCode';
import {
    SatisfactionBar, SatisfactionLegend, StatusBadge, StatusKey,
    type Grupo, type ReportData,
} from './ResultsOverview';
import { resultStatus } from './resultMetrics';

type Props = { group: Grupo; items: ReportData['items']; surveys: number };
const count = new Intl.NumberFormat('es-PE').format;

function pairSummary(valid: number, excluded: number) {
    const base = valid === 1 ? '1 par válido' : `${count(valid)} pares válidos`;
    return `${base} · ${count(excluded)} ${excluded === 1 ? 'excluido' : 'excluidos'}`;
}

export default function GoodCare({ group, items, surveys }: Props) {
    const [prioritize, setPrioritize] = useState(false);
    const questions = items.filter(item => group.preguntas.includes(item.numero));
    if (prioritize) {
        questions.sort((a, b) => (b.insatisfaccion ?? -1) - (a.insatisfaccion ?? -1) || a.numero - b.numero);
    }

    return <section className="report-overview good-care" aria-labelledby="care-title">
        <div className="care-intro">
            <div>
                <h2 id="care-title">Buen trato</h2>
                <p>Seis preguntas de cinco dimensiones. El resultado conjunto se calcula sobre todos sus pares válidos.</p>
            </div>
            {group.validos > 0 && <div className="comparison-view-switch" role="group" aria-label="Orden de las preguntas">
                <button type="button" aria-pressed={!prioritize} onClick={() => setPrioritize(false)}>Orden original</button>
                <button type="button" aria-pressed={prioritize} onClick={() => setPrioritize(true)}>Mayor insatisfacción</button>
            </div>}
        </div>

        {!surveys ? <p role="status" className="care-empty">No hay encuestas con los filtros seleccionados.</p> :
            <div className="care-panel">
                <div className="care-guide">
                    <SatisfactionLegend />
                    <p>Las cantidades entre paréntesis corresponden a pares de expectativa y percepción.</p>
                </div>
                <div className="care-line care-total">
                    <div>
                        <h3>Resultado conjunto</h3>
                        <small>{count(surveys)} {surveys === 1 ? 'encuesta' : 'encuestas'} · {pairSummary(group.validos, group.excluidos)}</small>
                    </div>
                    <SatisfactionBar totals={group} />
                    <StatusBadge totals={group} />
                </div>
                <ol aria-label="Comparación de preguntas de buen trato">
                    {questions.map(item => <li key={item.numero} className={`care-line ${resultStatus(item).tone}`}>
                        <QuestionCode question={item} />
                        <div className="care-question">
                            <strong>{item.dimension}</strong>
                            <span>{item.percepcion ?? item.expectativa}</span>
                        </div>
                        <div className="care-distribution">
                            <SatisfactionBar totals={item} />
                            <small>{pairSummary(item.validos, surveys - item.validos)}</small>
                        </div>
                        <StatusBadge totals={item} />
                    </li>)}
                </ol>
                <StatusKey />
            </div>}
    </section>;
}
