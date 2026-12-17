import { ChartNoAxesColumn, ChevronDown, ContactRound, GraduationCap, MapPinned,
    ShieldCheck, Stethoscope, Users, VenusAndMars, type LucideIcon } from 'lucide-react';

type Bucket = { nombre: string; total: number };
type Account = { id: number; activo: boolean; nombre: string; establecimiento: string; microred: string; encuestas: number; realizadas: number; meta: number };
export type RespondentData = {
    distribuciones: Record<'condicion' | 'sexo' | 'paciente' | 'seguro' | 'estudios' | 'personal', Bucket[]>;
    microredes: Bucket[];
    cuentas: Account[];
    periodo_meta: { id: number; nombre: string } | null;
};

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
