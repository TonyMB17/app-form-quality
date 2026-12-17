export type Totals = { validos: number; satisfechos: number };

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

const percentage = new Intl.NumberFormat('es-PE', {
    style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1,
});

export function percent(rate: number | null) {
    return rate === null ? '—' : percentage.format(rate).replace(/\s*%$/, ' %');
}
