import { CalendarDays, CheckCircle2, CircleAlert, Clock3, Target } from 'lucide-react';
import { useState } from 'react';
import type { RespondentData } from './RespondentStats';

const states = {
    idle: { label: 'Sin avance', tone: 'danger', icon: CircleAlert },
    progress: { label: 'En curso', tone: 'warning', icon: Clock3 },
    reached: { label: 'Meta alcanzada', tone: 'success', icon: CheckCircle2 },
};
type Filter = 'all' | 'pending' | keyof typeof states;
type Account = RespondentData['cuentas'][number];
const count = new Intl.NumberFormat('es-PE').format;
const rate = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 }).format;

function percentage(done: number, target: number) {
    const value = rate(100 * done / target);
    if (done < target && value === '100') return '< 100 %';
    if (done > target && value === '100') return '> 100 %';
    if (done > 0 && value === '0') return '< 0.1 %';
    return value + ' %';
}

function progress(account: Account) {
    const pending = Math.max(0, account.meta - account.realizadas);
    const state: keyof typeof states = !pending ? 'reached' : account.realizadas ? 'progress' : 'idle';
    return { ...account, pending, state, ratio: account.realizadas / account.meta };
}

function GoalRow({ person, allPeriods }: { person: ReturnType<typeof progress>; allPeriods: boolean }) {
    const { icon: Icon, tone, label } = states[person.state];
    const extra = person.realizadas - person.meta;
    const fraction = `${count(person.realizadas)} de ${count(person.meta)}`;
    return <li className={`goals-row ${tone}`}>
        <div className="goals-person">
            <strong>{person.nombre}</strong>
            {!person.activo && <span>Cuenta inactiva</span>}
            <small>{person.establecimiento} · Microred {person.microred}</small>
            {allPeriods && <small>En todos los periodos · {count(person.encuestas)} {person.encuestas === 1 ? 'encuesta' : 'encuestas'}</small>}
        </div>
        <div className="goals-progress">
            <div><span>{fraction}</span><strong>{percentage(person.realizadas, person.meta)}</strong></div>
            <div className="goals-track" role="progressbar" aria-label={`Avance de ${person.nombre}`}
                aria-valuemin={0} aria-valuemax={person.meta} aria-valuenow={Math.min(person.realizadas, person.meta)}
                aria-valuetext={`${fraction} encuestas`}>
                <span style={{ width: `${Math.min(100, person.ratio * 100)}%` }} />
            </div>
        </div>
        <div className="goals-pending">
            <strong>{count(person.pending)}</strong> {person.pending === 1 ? 'pendiente' : 'pendientes'}
            {extra > 0 && <small>+{count(extra)} {extra === 1 ? 'adicional' : 'adicionales'}</small>}
        </div>
        <span className="result-badge"><Icon aria-hidden="true" size={15} />{label}</span>
    </li>;
}

export default function GoalProgress({ data, allPeriods }: { data: RespondentData; allPeriods: boolean }) {
    const [filter, setFilter] = useState<Filter>('all');
    const [order, setOrder] = useState('pending');
    const people = data.cuentas.map(progress);
    const target = people.reduce((sum, p) => sum + p.meta, 0);
    const recorded = people.reduce((sum, p) => sum + p.realizadas, 0);
    const pending = people.reduce((sum, p) => sum + p.pending, 0);
    const credited = target - pending;
    const extra = recorded - credited;
    const reached = people.filter(p => p.state === 'reached').length;
    const filters: [Filter, string, number][] = [
        ['all', 'Todos', people.length],
        ['pending', 'Con pendientes', people.length - reached],
        ['idle', states.idle.label, people.filter(p => p.state === 'idle').length],
        ['progress', states.progress.label, people.filter(p => p.state === 'progress').length],
        ['reached', states.reached.label, reached],
    ];
    const visible = people.filter(p => filter === 'all' || (filter === 'pending' ? p.pending > 0 : filter === p.state))
        .sort((a, b) => {
            const byName = a.nombre.localeCompare(b.nombre, 'es') || a.id - b.id;
            if (order === 'name') return byName;
            if (order === 'progress') return a.ratio - b.ratio || byName;
            return b.pending - a.pending || a.ratio - b.ratio || byName;
        });

    return <section className="goals-panel" aria-labelledby="goals-title">
        <div className="goals-intro">
            <div>
                <h2 id="goals-title">Avance de metas por digitador</h2>
                <p>La meta individual corresponde al establecimiento actual de cada digitador.</p>
            </div>
            {data.periodo_meta && <strong><CalendarDays size={16} aria-hidden="true" />{data.periodo_meta.nombre}</strong>}
        </div>
        {!data.periodo_meta ? <p role="status" className="goals-empty">Selecciona un periodo para consultar las metas.</p>
            : !people.length ? <p role="status" className="goals-empty">No hay digitadores con los filtros seleccionados.</p>
            : <>
                {allPeriods && <p className="goals-period">Aunque seleccionaste todos los periodos, las metas se calculan solo para {data.periodo_meta.nombre}.</p>}
                <div className="goals-summary" role="group" aria-label="Resumen del avance de metas">
                    <div className="goals-coverage">
                        <span><Target size={16} aria-hidden="true" /> Avance de encuestas</span>
                        <strong>{percentage(credited, target)}</strong>
                        <small>{count(credited)} de {count(target)} requeridas</small>
                        <div className="goals-track" aria-hidden="true"><span style={{ width: `${100 * credited / target}%` }} /></div>
                    </div>
                    <div className={pending ? 'danger' : 'success'}>
                        <span>Encuestas pendientes</span>
                        <strong>{count(pending)}</strong>
                        <small>{pending ? `${people.length - reached} ${people.length - reached === 1 ? 'digitador con pendientes' : 'digitadores con pendientes'}` : 'Todas las metas se cumplieron'}</small>
                    </div>
                    <div className="success">
                        <span>Metas alcanzadas</span>
                        <strong>{count(reached)} de {count(people.length)}</strong>
                        <small>{percentage(reached, people.length)} de digitadores</small>
                    </div>
                    <div>
                        <span>Encuestas registradas</span>
                        <strong>{count(recorded)}</strong>
                        <small>{count(extra)} por encima de las metas individuales</small>
                    </div>
                </div>
                <div className="goals-toolbar">
                    <div role="group" aria-label="Filtrar digitadores por avance">
                        {filters.map(([key, label, number]) => <button key={key} type="button" aria-pressed={key === filter}
                            onClick={() => setFilter(key)}>{label} <span>{number}</span></button>)}
                    </div>
                    <label>Ordenar por
                        <select value={order} onChange={event => setOrder(event.target.value)}>
                            <option value="pending">Más pendientes</option>
                            <option value="progress">Menor avance</option>
                            <option value="name">Nombre A–Z</option>
                        </select>
                    </label>
                </div>
                {visible.length ? <ol className="goals-list" aria-label="Metas individuales">
                    {visible.map(person => <GoalRow key={person.id} person={person} allPeriods={allPeriods} />)}
                </ol> : <p role="status" className="goals-empty">No hay digitadores en este grupo. Selecciona «Todos» para ver la lista completa.</p>}
                <p className="goals-note">Las encuestas adicionales de un digitador no cubren los pendientes de otro. Los filtros de avance solo cambian la lista.</p>
            </>}
    </section>;
}
