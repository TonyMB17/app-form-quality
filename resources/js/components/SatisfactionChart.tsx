import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList } from 'recharts';
import type { ReportData } from './ResultsOverview';
import { percent, resultStatus } from './resultMetrics';

const count = new Intl.NumberFormat('es-PE').format;
const toneColor = { success: '#227454', warning: '#875800', danger: '#b13945', neutral: '#706879' };

export default function SatisfactionChart({ dimensiones }: Pick<ReportData, 'dimensiones'>) {
    const data = dimensiones.filter(d => d.satisfaccion !== null).map(d => ({
        ...d,
        fill: toneColor[resultStatus(d).tone],
        percentage: percent(d.satisfaccion),
    }));
    if (!data.length) return null;

    return <section className="satisfaction-chart" aria-labelledby="satisfaction-title">
        <h2 id="satisfaction-title">Satisfacción por dimensión</h2>
        <p>El color indica el nivel de insatisfacción. Solo se grafican dimensiones con pares válidos.</p>
        <ResponsiveContainer width="100%" height={data.length * 54 + 30}>
            <BarChart layout="vertical" data={data} margin={{ top: 0, right: 57, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" domain={[0, 1]} ticks={[0, 0.5, 1]}
                    tickFormatter={value => `${value * 100} %`} tick={{ fontSize: 11, fill: '#62566e' }}
                    axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="nombre" width={102} interval={0}
                    tick={{ fontSize: 12, fill: '#30283e', fontWeight: 600 }}
                    axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: '#f6f3fa' }} isAnimationActive={false}
                    content={({ active, label }) => {
                        const item = data.find(d => d.nombre === label);
                        if (!active || !item) return null;
                        return <div className="dimension-tooltip" role="tooltip">
                            <strong>{item.nombre}</strong>
                            <span>{item.percentage} de satisfacción</span>
                            <span>{count(item.satisfechos)} de {count(item.validos)} pares válidos</span>
                            <span>{resultStatus(item).label}</span>
                        </div>;
                    }} />
                <Bar dataKey="satisfaccion" name="Satisfacción" radius={[0, 5, 5, 0]} barSize={20} isAnimationActive={false}>
                    <LabelList dataKey="percentage" position="right" offset={6} fill="#30283e" fontSize={12} fontWeight={700} />
                </Bar>
            </BarChart>
        </ResponsiveContainer>
    </section>;
}
