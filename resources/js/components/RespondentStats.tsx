import { ChartNoAxesColumn, ChevronDown, ContactRound, GraduationCap, MapPinned,
    ShieldCheck, Stethoscope, Users, VenusAndMars, type LucideIcon } from 'lucide-react';

type Bucket = { nombre: string; total: number };
type Account = { id: number; nombre: string; establecimiento: string; microred: string; encuestas: number; realizadas: number; meta: number };
export type RespondentData = {
    distribuciones: Record<'condicion' | 'sexo' | 'paciente' | 'seguro' | 'estudios' | 'personal', Bucket[]>;
    microredes: Bucket[];
    cuentas: Account[];
    periodo_meta: { id: number; nombre: string } | null;
};

export function GoalProgress({ data }: { data: RespondentData }) {
    const progress = (cuenta: Account) => cuenta.meta ? 100 * cuenta.realizadas / cuenta.meta : 0;
    const cuentas = [...data.cuentas].sort((a, b) => progress(a) - progress(b) || a.nombre.localeCompare(b.nombre, 'es'));
    const reached = cuentas.filter(cuenta => cuenta.realizadas >= cuenta.meta).length;
    const progressing = cuentas.filter(cuenta => cuenta.realizadas > 0 && cuenta.realizadas < cuenta.meta).length;
    const idle = cuentas.filter(cuenta => cuenta.realizadas === 0).length;
    return <section className="respondent-stats">
        <div className="accounts-heading"><div><p className="eyebrow">Actividad de digitación</p><h2>Avance de metas por digitador</h2><p>{data.periodo_meta ? `Avance en ${data.periodo_meta.nombre}. Quienes necesitan atención aparecen primero.` : 'Selecciona un periodo para consultar las metas.'}</p></div><span>{data.periodo_meta?.nombre ?? 'Sin periodo'}</span></div>
        {data.periodo_meta && <div className="goal-summary" aria-label="Resumen del avance de metas"><div className="is-reached"><strong>{reached}</strong><span>Meta alcanzada</span></div><div className="is-progress"><strong>{progressing}</strong><span>En curso</span></div><div className="is-idle"><strong>{idle}</strong><span>Sin avance</span></div></div>}
        {!cuentas.length
            ? <p className="notice">No hay cuentas digitadoras en este ámbito.</p>
            : <ol className="account-ranking account-goal-list">{cuentas.map((cuenta, index) => {
                const percentage = Math.round(progress(cuenta));
                const capped = Math.min(100, percentage);
                const status = !data.periodo_meta ? 'unavailable' : cuenta.realizadas >= cuenta.meta ? 'reached' : cuenta.realizadas > 0 ? 'progress' : 'idle';
                const label = status === 'reached' ? 'Meta alcanzada' : status === 'progress' ? `${cuenta.meta - cuenta.realizadas} pendientes` : status === 'idle' ? 'Sin avance' : 'Sin periodo';
                return <li className={`account-ranking-row account-progress-row is-${status}`} key={cuenta.id}>
                    <span className="account-rank">{index + 1}</span>
                    <div className="account-identity"><strong>{cuenta.nombre}</strong><span>{cuenta.establecimiento} · Microred {cuenta.microred}</span><small>{cuenta.encuestas} {cuenta.encuestas === 1 ? 'encuesta en los filtros' : 'encuestas en los filtros'}</small></div>
                    <div className="account-goal"><div className="account-goal-heading"><span>Avance de meta</span><strong>{cuenta.realizadas}<small> / {cuenta.meta}</small></strong></div><div className="account-goal-track" role="progressbar" aria-label={`Avance de ${cuenta.nombre}: ${cuenta.realizadas} de ${cuenta.meta} encuestas`} aria-valuemin={0} aria-valuemax={cuenta.meta} aria-valuenow={Math.min(cuenta.realizadas, cuenta.meta)}><span style={{width: `${capped}%`}} /></div><div className="account-goal-status"><span>{label}</span><strong>{percentage} %</strong></div></div>
                </li>;
            })}</ol>}
        <p className="account-footnote">El avance corresponde al periodo indicado y usa la meta vigente de cada establecimiento.</p>
    </section>;
}

type ChartProps = {
    title: string;
    rows: Bucket[];
    total: number;
    icon?: LucideIcon;
    stacked?: boolean;
};

const count = new Intl.NumberFormat('es-PE').format;

function DistributionChart({ title, rows, total, icon: Icon, stacked = false }: ChartProps) {
    const categories = rows.map(row => ({
        ...row,
        percentage: 100 * row.total / total,
        className: row.nombre === 'Sin dato' ? 'is-missing' : undefined,
    }));
    return <article className={stacked ? 'profile-split' : 'profile-bars'} aria-label={title}>
        {Icon && <h3><Icon size={18} aria-hidden="true" />{title}</h3>}
        {stacked && <div className="profile-stack" aria-hidden="true">
            {categories.map(row => <span key={row.nombre} className={row.className}
                style={{ width: `${row.percentage}%` }} />)}
        </div>}
        <ul>
            {categories.map(row => <li key={row.nombre} className={row.className}>
                <span className="profile-category">{row.nombre}</span>
                {!stacked && <span className="profile-meter" aria-hidden="true">
                    <span style={{ width: `${row.percentage}%` }} />
                </span>}
                <span className="profile-count">{count(row.total)}<span className="sr-only"> {row.total === 1 ? 'encuesta' : 'encuestas'}</span></span>
                <strong>{row.percentage.toFixed(1)} %</strong>
            </li>)}
        </ul>
    </article>;
}

export default function RespondentStats({ data, total }: { data: RespondentData; total: number }) {
    const { distribuciones: groups } = data;
    const networks = [...data.microredes].sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));
    return <section className="survey-profile" aria-labelledby="profile-title">
        <div className="profile-intro">
            <div>
                <h2 id="profile-title">Perfil de las personas encuestadas</h2>
                <p>Cada porcentaje se calcula sobre el total de encuestas que coinciden con los filtros.</p>
            </div>
            <div className="profile-sample"><span>Muestra total</span><strong>{count(total)}</strong> {total === 1 ? 'encuesta' : 'encuestas'}</div>
        </div>
        {!total ? <div role="status" className="profile-empty">
            <ChartNoAxesColumn size={28} aria-hidden="true" />
            <strong>No hay encuestas con los filtros seleccionados.</strong>
            <span>Prueba con otro periodo o cambia los filtros del tablero.</span>
        </div> : <>
            <div className="profile-composition">
                <DistributionChart title="Condición del encuestado" icon={Users} rows={groups.condicion} total={total} stacked />
                <DistributionChart title="Sexo" icon={VenusAndMars} rows={groups.sexo} total={total} stacked />
                <DistributionChart title="Tipo de paciente" icon={ContactRound} rows={groups.paciente} total={total} stacked />
                <DistributionChart title="Tipo de seguro" icon={ShieldCheck} rows={groups.seguro} total={total} stacked />
            </div>
            <div className="profile-comparisons">
                <DistributionChart title="Nivel de estudios" icon={GraduationCap} rows={groups.estudios} total={total} />
                <DistributionChart title="Personal que realizó la atención" icon={Stethoscope} rows={groups.personal} total={total} />
            </div>
            {networks.length > 0 && <details className="profile-networks">
                <summary><MapPinned size={18} aria-hidden="true" /> Encuestas por microred
                    <span>{networks.length} {networks.length === 1 ? 'microred' : 'microredes'}</span>
                    <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <DistributionChart title="Microred de atención" rows={networks} total={total} />
            </details>}
        </>}
    </section>;
}
