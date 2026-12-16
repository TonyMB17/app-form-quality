<?php
namespace App\Support;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class ResultsData
{
    public function build(Request $r, bool $export = false): array
    {
        abort_unless($r->user()->role === 'administrador', 403);
        $ids = AmbitoEncuestas::ids($r->user());
        $periods = DB::table('periodos')->orderByDesc('abre_at')->orderByDesc('id')->get();
        $now = now('America/Lima')->format('Y-m-d H:i:s');
        $started = $periods->filter(fn ($period) => $period->estado !== 'borrador'
            && ($period->abre_at ?? $period->inicio.' 00:00:00') <= $now);
        $official = $started->firstWhere('oficial', true);
        $catalogo = DB::table('establecimientos')->whereIn('id', $ids)->orderBy('nombre')->get(['id', 'nombre', 'codigo_renipress', 'microred']);
        $filters = $r->validate([
            'periodo' => ['nullable', Rule::in(['todos', ...$periods->pluck('id')->all()])],
            'microred' => ['nullable', Rule::in($catalogo->pluck('microred')->unique()->all())],
            'eess' => ['nullable', 'integer', Rule::in($ids)],
        ]);
        // An explicit "todos" must survive filtering, pagination and Excel downloads.
        $filters['periodo'] = (string) ($filters['periodo'] ?? $official?->id ?? 'todos');
        $selected = $filters['periodo'] === 'todos' ? null : $periods->firstWhere('id', (int) $filters['periodo']);
        $eessFiltrados = $catalogo->filter(fn ($eess) =>
            (empty($filters['microred']) || $eess->microred === $filters['microred'])
            && (empty($filters['eess']) || $eess->id == $filters['eess'])
        )->pluck('id');
        $digitadores = DB::table('users as u')->join('establecimientos as s', 's.id', '=', 'u.establecimiento_id')
            ->where('u.role', 'digitador')->whereIn('s.id', $eessFiltrados)
            ->orderBy('u.name')->get(['u.id', 'u.name', 's.nombre as establecimiento', 's.microred']);
        $filters = array_merge($filters, $r->validate([
            'digitador' => ['nullable', 'integer', Rule::in($digitadores->pluck('id')->all())],
        ]));
        $q = DB::table('encuestas as e')->join('establecimientos as s', 's.id', '=', 'e.establecimiento_id')->whereIn('s.id', $ids);
        if ($selected) $q->where('e.periodo_id', $selected->id);
        if (!empty($filters['microred'])) $q->where('s.microred', $filters['microred']);
        if (!empty($filters['eess'])) $q->where('s.id', $filters['eess']);
        if (!empty($filters['digitador'])) $q->where('e.user_id', $filters['digitador']);
        $total = (clone $q)->count();
        $eessTotal = (clone $q)->distinct()->count('s.id');
        $numeric = "r.expectativa IN ('1','2','3','4','5','6','7') AND r.percepcion IN ('1','2','3','4','5','6','7')";
        $counts = DB::table('respuestas as r')->whereIn('r.encuesta_id', (clone $q)->select('e.id'))
            ->select('r.item')->selectRaw("SUM(CASE WHEN {$numeric} THEN 1 ELSE 0 END) as validos")
            ->selectRaw("SUM(CASE WHEN {$numeric} AND CAST(r.percepcion AS DECIMAL) >= CAST(r.expectativa AS DECIMAL) THEN 1 ELSE 0 END) as satisfechos")
            ->selectRaw("SUM(CASE WHEN r.expectativa IS NULL OR r.percepcion IS NULL THEN 1 ELSE 0 END) as incompletos")
            ->selectRaw("SUM(CASE WHEN r.expectativa = 'No aplica' OR r.percepcion = 'No aplica' THEN 1 ELSE 0 END) as no_aplica")
            ->selectRaw("SUM(CASE WHEN r.expectativa = 'Sin respuesta' OR r.percepcion = 'Sin respuesta' THEN 1 ELSE 0 END) as sin_respuesta")
            ->groupBy('r.item')->get()->keyBy('item');
        $items = array_map(function ($item) use ($counts) {
            $c = $counts->get($item['numero']);
            return $item + ResultMetrics::fromCounts((int) ($c->validos ?? 0), (int) ($c->satisfechos ?? 0)) + [
                'sin_respuesta' => (int) ($c->sin_respuesta ?? 0),
                'incompletos' => (int) ($c->incompletos ?? 0),
                'no_aplica' => (int) ($c->no_aplica ?? 0),
            ];
        }, EncuestaItems::all());
        $dimensions = collect($items)->groupBy('dimension')->map(fn ($rows, $name) => [
            'nombre' => $name,
            'preguntas' => $rows->pluck('numero')->all(),
        ] + ResultMetrics::aggregate($rows->all(), $total))->values();
        // Aggregate only surveys in the same authorized, filtered query as the overview.
        $groupCounts = DB::table('respuestas as r')->join('encuestas as ge', 'ge.id', '=', 'r.encuesta_id')
            ->whereIn('ge.id', (clone $q)->select('e.id'))
            ->select('ge.establecimiento_id', 'r.item')
            ->selectRaw("SUM(CASE WHEN {$numeric} THEN 1 ELSE 0 END) as validos")
            ->selectRaw("SUM(CASE WHEN {$numeric} AND CAST(r.percepcion AS DECIMAL) >= CAST(r.expectativa AS DECIMAL) THEN 1 ELSE 0 END) as satisfechos")
            ->groupBy('ge.establecimiento_id', 'r.item')->get()->groupBy('establecimiento_id');
        $surveyCounts = (clone $q)->select('s.id')->selectRaw('COUNT(*) as total')->groupBy('s.id')->pluck('total', 'id');
        $comparison = $catalogo->filter(fn ($s) => (empty($filters['microred']) || $s->microred === $filters['microred']) && (empty($filters['eess']) || $s->id == $filters['eess']))
            ->map(function ($s) use ($groupCounts, $surveyCounts, $items) {
                $rows = collect($groupCounts->get($s->id, []))->keyBy('item');
                return ['id' => $s->id, 'nombre' => $s->nombre, 'codigo' => $s->codigo_renipress, 'microred' => $s->microred,
                    'encuestas' => (int) ($surveyCounts[$s->id] ?? 0),
                    'items' => array_map(fn ($i) => ['numero' => $i['numero'], 'dimension' => $i['dimension'],
                        'validos' => (int) ($rows->get($i['numero'])->validos ?? 0),
                        'satisfechos' => (int) ($rows->get($i['numero'])->satisfechos ?? 0)], $items)];
            })->values();
        $demographicLabels = [
            'condicion' => ['Usuario', 'Acompañante'], 'sexo' => ['Masculino', 'Femenino'],
            'estudios' => ['Analfabeto', 'Primaria', 'Secundaria', 'Superior técnico', 'Superior universitario'],
            'seguro' => ['SIS', 'Ninguno', 'Otro'],
            'paciente' => ['Nuevo', 'Continuador'],
            'personal' => ['Médico', 'Obstetra', 'Enfermera', 'Psicólogo', 'Odontólogo', 'Otros'],
        ];
        $demographics = [];
        foreach ($demographicLabels as $field => $labels) {
            // Keep the same categories and order across filters, including zero counts.
            $buckets = $total ? array_fill_keys($labels, 0) : [];
            $countsByValue = (clone $q)->select("e.{$field} as valor")->selectRaw('COUNT(*) as total')->groupBy("e.{$field}")->get();
            foreach ($countsByValue as $row) {
                $label = $labels[(int) $row->valor - 1] ?? 'Sin dato';
                $buckets[$label] = ($buckets[$label] ?? 0) + (int) $row->total;
            }
            $demographics[$field] = collect($buckets)->map(fn ($n, $label) => ['nombre' => $label, 'total' => $n])->values();
        }
        $byUser = (clone $q)->select('e.user_id')->selectRaw('COUNT(*) as total')->groupBy('e.user_id')->pluck('total', 'user_id');
        $periodoMeta = $selected ?? $started->first(fn ($periodo) => SurveyAccess::open($periodo)) ?? $started->first();
        $avanceMeta = DB::table('encuestas')->whereIn('establecimiento_id', $comparison->pluck('id'))
            ->where('periodo_id', $periodoMeta->id ?? 0)
            ->select('user_id')->selectRaw('COUNT(*) as total')->groupBy('user_id')->pluck('total', 'user_id');
        $accounts = DB::table('users as u')->join('establecimientos as s', 's.id', '=', 'u.establecimiento_id')
            ->where('u.role', 'digitador')->whereIn('s.id', $comparison->pluck('id'))
            ->orderBy('u.name')->get(['u.id', 'u.name', 's.nombre as establecimiento', 's.microred', 's.meta_encuestas'])
            ->when(!empty($filters['digitador']), fn ($users) => $users->where('id', $filters['digitador']))
            ->map(fn ($u) => ['id' => $u->id, 'nombre' => $u->name, 'establecimiento' => $u->establecimiento, 'microred' => $u->microred,
                'encuestas' => (int) ($byUser[$u->id] ?? 0), 'realizadas' => (int) ($avanceMeta[$u->id] ?? 0), 'meta' => (int) $u->meta_encuestas])->values();
        return [
            'datos_generales' => ['distribuciones' => $demographics, 'cuentas' => $accounts, 'microredes' => (clone $q)->select('s.microred as nombre')->selectRaw('COUNT(*) as total')->groupBy('s.microred')->get(),
                'periodo_meta' => $periodoMeta ? ['id' => $periodoMeta->id, 'nombre' => $periodoMeta->nombre] : null],
            'filtros' => $filters,
            'periodos' => $periods->map(fn ($period) => [
                'id' => $period->id, 'nombre' => $period->nombre, 'oficial' => (bool) $period->oficial,
            ]),
            'periodo_seleccionado' => $selected?->nombre,
            'digitadores' => $digitadores->map(fn ($u) => ['id' => $u->id, 'nombre' => $u->name, 'establecimiento' => $u->establecimiento]),
            'comparacion' => $comparison, 'catalogo' => $catalogo, 'items' => $items, 'dimensiones' => $dimensions,
            'resumen' => ['encuestas' => $total, 'establecimientos' => $eessTotal] + ResultMetrics::aggregate($items, $total),
            'buen_trato' => ResultMetrics::buenTrato($items, $total),
            'encuestas' => $export ? null : (clone $q)->select('e.id', 'e.numero', 'e.fecha', 's.nombre as establecimiento')->orderByDesc('e.id')->paginate(15)->withQueryString(),
            'periodos_incluidos' => $export ? DB::table('periodos')->whereIn('id', (clone $q)->select('e.periodo_id'))->orderBy('abre_at')->pluck('nombre')->all() : [],
            'actualizado' => now('America/Lima')->format('d/m/Y H:i:s'),
            'es_digitador' => false,
        ];
    }
}
